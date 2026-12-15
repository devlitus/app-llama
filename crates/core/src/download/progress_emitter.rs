//! Emisor de progreso de una unidad: un único limitador para las dos fases.
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use super::clock::Clock;
use super::events::{DownloadProgress, EventSink, ProgressPhase};
use super::model::{DownloadId, FileSpec, FileStatus};
use super::progress::{Progress, ProgressReporter};

/// Progreso de una ejecución. Se comparte (`Arc`) porque el hash corre en un
/// hilo de bloqueo y su callback no puede tomar nada prestado.
///
/// Contrato: un solo reporter (un solo limitador) con el `total` de la unidad,
/// constante en las dos fases. En `Download`, `downloaded_bytes` son los bytes
/// recibidos. En `Verify`, son los bytes que no requieren hash (sin SHA256 o ya
/// verificados), contados como hechos desde el principio, más los hasheados.
#[derive(Clone)]
pub(super) struct ProgressEmitter {
    id: DownloadId,
    sink: Arc<dyn EventSink>,
    state: Arc<Mutex<EmitterState>>,
}

struct EmitterState {
    reporter: ProgressReporter,
    downloaded: u64,
    unhashed: u64,
    verified: u64,
}

impl EmitterState {
    fn verify_position(&self) -> u64 {
        self.unhashed + self.verified
    }
}

impl ProgressEmitter {
    pub(super) fn new(
        sink: Arc<dyn EventSink>,
        clock: Arc<dyn Clock>,
        id: DownloadId,
        files: &[FileSpec],
        initial: &[u64],
    ) -> Self {
        let total: u64 = files.iter().map(|file| file.expected_size).sum();
        // Toda candidata es `Pending` (lo exige `is_preexisting_candidate`).
        let hashed: u64 = files
            .iter()
            .filter(|file| file.sha256.is_some() && file.status == FileStatus::Pending)
            .map(|file| file.expected_size)
            .sum();
        let downloaded = initial.iter().sum();
        let state = EmitterState {
            reporter: ProgressReporter::new(total, downloaded, clock),
            downloaded,
            unhashed: total - hashed,
            verified: 0,
        };
        Self {
            id,
            sink,
            state: Arc::new(Mutex::new(state)),
        }
    }

    pub(super) fn downloaded(&self, bytes: u64) {
        let progress = {
            let mut state = lock(&self.state);
            state.downloaded = state.downloaded.saturating_add(bytes);
            let downloaded = state.downloaded;
            state.reporter.record_at(bytes, downloaded)
        };
        if let Some(progress) = progress {
            self.emit(&progress, ProgressPhase::Download);
        }
    }

    /// La parte vuelve a empezar de cero: la barra baja al momento a `base`.
    pub(super) fn rewind(&self, base: u64) {
        let progress = {
            let mut state = lock(&self.state);
            state.downloaded = base;
            state.reporter.rewind(base)
        };
        self.emit(&progress, ProgressPhase::Download);
    }

    pub(super) fn finish_download(&self) {
        let progress = {
            let mut state = lock(&self.state);
            let downloaded = state.downloaded;
            state.reporter.finish_at(downloaded)
        };
        self.emit(&progress, ProgressPhase::Download);
    }

    pub(super) fn verified(&self, bytes: u64) {
        let progress = {
            let mut state = lock(&self.state);
            state.verified = state.verified.saturating_add(bytes);
            let position = state.verify_position();
            state.reporter.record_at(bytes, position)
        };
        if let Some(progress) = progress {
            self.emit(&progress, ProgressPhase::Verify);
        }
    }

    pub(super) fn finish_verify(&self) {
        let progress = {
            let mut state = lock(&self.state);
            let position = state.verify_position();
            state.reporter.finish_at(position)
        };
        if progress.total > 0 {
            self.emit(&progress, ProgressPhase::Verify);
        }
    }

    fn emit(&self, progress: &Progress, phase: ProgressPhase) {
        self.sink
            .progress(&DownloadProgress::new(self.id, progress, phase));
    }
}

/// Un hilo que entró en pánico con el cerrojo no invalida los contadores.
fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

#[cfg(test)]
mod tests {
    use std::path::PathBuf;
    use std::time::Duration;

    use super::*;
    use crate::download::{FakeClock, events::RecordingSink};

    const MIB: u64 = 1_048_576;

    fn pending(size: u64, sha256: Option<&str>) -> FileSpec {
        FileSpec {
            relative_path: "m.gguf".to_string(),
            url: "http://localhost/m.gguf".to_string(),
            dest: PathBuf::from("m.gguf"),
            expected_size: size,
            sha256: sha256.map(str::to_string),
            status: FileStatus::Pending,
        }
    }

    fn emitter(files: &[FileSpec]) -> (ProgressEmitter, Arc<RecordingSink>, Arc<FakeClock>) {
        let sink = Arc::new(RecordingSink::default());
        let clock = Arc::new(FakeClock::new());
        let initial = vec![0; files.len()];
        let emitter =
            ProgressEmitter::new(sink.clone(), clock.clone(), DownloadId(1), files, &initial);
        (emitter, sink, clock)
    }

    #[test]
    fn un_solo_limitador_entre_fases() {
        let (emitter, sink, _clock) = emitter(&[pending(MIB, Some("aa"))]);

        emitter.downloaded(1024);
        emitter.verified(1024);

        let events = sink.progress();
        assert_eq!(events.len(), 1);
        assert_eq!(events[0].phase, ProgressPhase::Download);
    }

    #[test]
    fn rebobinar_no_pasa_por_el_limitador() {
        let (emitter, sink, _clock) = emitter(&[pending(MIB, Some("aa"))]);

        emitter.downloaded(1024);
        emitter.rewind(0);

        let events = sink.progress();
        assert_eq!(events.len(), 2);
        assert_eq!(events[1].phase, ProgressPhase::Download);
        assert_eq!(events[1].downloaded_bytes, 0);
    }

    #[test]
    fn verificacion_cuenta_partes_sin_hash() {
        let (emitter, sink, _clock) = emitter(&[pending(MIB, None), pending(MIB, Some("aa"))]);

        emitter.verified(524_288);

        let events = sink.progress();
        assert_eq!(events.len(), 1);
        assert_eq!(events[0].phase, ProgressPhase::Verify);
        assert_eq!(events[0].downloaded_bytes, 1_572_864);
        assert_eq!(events[0].total_bytes, 2_097_152);
    }

    #[test]
    fn final_de_verificacion_sin_total_no_emite() {
        let (emitter, sink, clock) = emitter(&[]);
        clock.advance(Duration::from_secs(1));

        emitter.finish_verify();

        assert_eq!(sink.progress(), []);
    }
}
