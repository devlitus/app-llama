//! Abstracción del proceso de llama-server y su implementación con tokio.
use std::ffi::OsString;
use std::io;
use std::path::{Path, PathBuf};
use std::process::Stdio;
#[cfg(windows)]
use std::sync::Arc;

use async_trait::async_trait;
use tokio::io::{AsyncBufReadExt, AsyncRead, BufReader};
use tokio::process::{Child, Command};
use tokio::sync::mpsc;

use super::logs::Stream;
#[cfg(windows)]
use super::windows_job::KillOnCloseJob;

const OUTPUT_CHANNEL_CAPACITY: usize = 256;

#[derive(Debug, thiserror::Error)]
pub enum SpawnError {
    #[error("no se encontró el binario de llama-server: {0}")]
    NotFound(PathBuf),
    #[error("no se pudo lanzar llama-server")]
    Io(#[source] io::Error),
}

pub trait ProcessSpawner: Send + Sync {
    fn spawn(
        &self,
        program: &Path,
        args: &[OsString],
    ) -> Result<Box<dyn ServerProcess>, SpawnError>;
}

#[async_trait]
pub trait ServerProcess: Send {
    /// Entrega el receptor de líneas de salida; solo la primera llamada devuelve `Some`.
    ///
    /// Quien lo toma debe drenarlo de forma continua (si el canal se llena, `llama-server`
    /// se bloquea al escribir) y conservarlo mientras viva el proceso (si lo suelta, se deja
    /// de leer la salida y en macOS el hijo recibiría SIGPIPE). `ProcessOwner`, en el
    /// supervisor, cumple ambas cosas.
    fn take_output(&mut self) -> Option<mpsc::Receiver<(Stream, String)>>;
    /// Espera a que el proceso termine; `None` si no hay código de salida (p. ej. señal o `kill`).
    async fn wait(&mut self) -> Option<i32>;
    async fn kill(&mut self) -> io::Result<()>;
}

#[derive(Debug, Default, Clone)]
pub struct TokioSpawner {
    /// En Windows, job que mata al servidor si la app muere sin pararlo.
    #[cfg(windows)]
    job: Option<Arc<KillOnCloseJob>>,
}

impl TokioSpawner {
    /// Lanzador que asigna cada proceso a un Job Object con kill-on-close.
    #[cfg(windows)]
    pub fn with_kill_on_close_job() -> io::Result<Self> {
        Ok(Self {
            job: Some(Arc::new(KillOnCloseJob::new()?)),
        })
    }

    /// Asigna el hijo al job. Si falla, el arranque sigue (quedan `kill_on_drop` y la
    /// parada al salir) y se devuelve la línea de log que lo explica.
    #[cfg(windows)]
    fn assign_to_job(&self, child: &Child) -> Option<String> {
        let job = self.job.as_ref()?;
        let outcome = child
            .raw_handle()
            .ok_or_else(|| io::Error::other("el proceso ya terminó"))
            .and_then(|handle| job.assign(handle));
        outcome.err().map(|error| job_failure_line(&error))
    }

    #[cfg(not(windows))]
    fn assign_to_job(&self, _child: &Child) -> Option<String> {
        None
    }
}

#[cfg(windows)]
fn job_failure_line(error: &io::Error) -> String {
    format!("[app-llama] no se pudo asignar llama-server al Job Object: {error}")
}

impl ProcessSpawner for TokioSpawner {
    fn spawn(
        &self,
        program: &Path,
        args: &[OsString],
    ) -> Result<Box<dyn ServerProcess>, SpawnError> {
        if !program.is_file() {
            return Err(SpawnError::NotFound(program.to_path_buf()));
        }
        let mut command = Command::new(program);
        command
            .args(args)
            .kill_on_drop(true)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        crate::runtime::hide_console_async(&mut command);
        let child = command
            .spawn()
            .map_err(|error| spawn_error(program, error))?;
        let startup_note = self.assign_to_job(&child);
        Ok(Box::new(TokioProcess::new(child, startup_note)))
    }
}

/// El binario puede desaparecer entre la comprobación previa y el lanzamiento.
fn spawn_error(program: &Path, error: io::Error) -> SpawnError {
    match error.kind() {
        io::ErrorKind::NotFound => SpawnError::NotFound(program.to_path_buf()),
        _ => SpawnError::Io(error),
    }
}

/// Canal con la salida del proceso; `startup_note` se emite como primera línea de stderr.
fn output_channel<O, E>(
    startup_note: Option<String>,
    stdout: Option<O>,
    stderr: Option<E>,
) -> mpsc::Receiver<(Stream, String)>
where
    O: AsyncRead + Unpin + Send + 'static,
    E: AsyncRead + Unpin + Send + 'static,
{
    let (tx, rx) = mpsc::channel(OUTPUT_CHANNEL_CAPACITY);
    if let Some(note) = startup_note {
        // El canal está vacío y recién creado: no puede estar lleno ni cerrado.
        let _ = tx.try_send((Stream::Stderr, note));
    }
    if let Some(stdout) = stdout {
        tokio::spawn(pump_lines(stdout, Stream::Stdout, tx.clone()));
    }
    if let Some(stderr) = stderr {
        tokio::spawn(pump_lines(stderr, Stream::Stderr, tx));
    }
    rx
}

struct TokioProcess {
    child: Child,
    output: Option<mpsc::Receiver<(Stream, String)>>,
}

impl TokioProcess {
    fn new(mut child: Child, startup_note: Option<String>) -> Self {
        let output = output_channel(startup_note, child.stdout.take(), child.stderr.take());
        Self {
            child,
            output: Some(output),
        }
    }
}

#[async_trait]
impl ServerProcess for TokioProcess {
    fn take_output(&mut self) -> Option<mpsc::Receiver<(Stream, String)>> {
        self.output.take()
    }

    async fn wait(&mut self) -> Option<i32> {
        self.child
            .wait()
            .await
            .ok()
            .and_then(|status| status.code())
    }

    async fn kill(&mut self) -> io::Result<()> {
        self.child.kill().await
    }
}

/// Lee por bytes hasta `\n` (tolera UTF-8 inválido) y envía cada línea sin su terminador.
async fn pump_lines<R>(reader: R, stream: Stream, tx: mpsc::Sender<(Stream, String)>)
where
    R: AsyncRead + Unpin,
{
    let mut reader = BufReader::new(reader);
    let mut buf = Vec::new();
    loop {
        buf.clear();
        match reader.read_until(b'\n', &mut buf).await {
            Ok(0) | Err(_) => return,
            Ok(_) => {
                if tx.send((stream, decode_line(&buf))).await.is_err() {
                    return;
                }
            }
        }
    }
}

fn decode_line(raw: &[u8]) -> String {
    let without_lf = raw.strip_suffix(b"\n").unwrap_or(raw);
    let without_crlf = without_lf.strip_suffix(b"\r").unwrap_or(without_lf);
    String::from_utf8_lossy(without_crlf).into_owned()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::server::test_support::{FakeProcess, FakeSpawner};
    use futures_util::FutureExt;

    async fn collect(rx: &mut mpsc::Receiver<(Stream, String)>) -> Vec<(Stream, String)> {
        let mut all = Vec::new();
        while let Some(item) = rx.recv().await {
            all.push(item);
        }
        all
    }

    async fn pump(bytes: &[u8]) -> Vec<String> {
        let (tx, mut rx) = mpsc::channel(16);
        pump_lines(bytes, Stream::Stdout, tx).await;
        collect(&mut rx).await.into_iter().map(|(_, l)| l).collect()
    }

    fn lines_of(received: &[(Stream, String)], stream: Stream) -> Vec<&str> {
        received
            .iter()
            .filter(|(s, _)| *s == stream)
            .map(|(_, l)| l.as_str())
            .collect()
    }

    #[cfg(windows)]
    #[test]
    fn linea_de_fallo_del_job_incluye_el_motivo() {
        let error = io::Error::other("acceso denegado");
        assert_eq!(
            job_failure_line(&error),
            "[app-llama] no se pudo asignar llama-server al Job Object: acceso denegado"
        );
    }

    #[test]
    fn binario_inexistente_da_not_found() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("no-existe");
        let result = TokioSpawner::default().spawn(&path, &[]);
        assert!(matches!(result, Err(SpawnError::NotFound(ref p)) if *p == path));
    }

    #[test]
    fn directorio_como_binario_da_not_found() {
        let dir = tempfile::tempdir().unwrap();
        let result = TokioSpawner::default().spawn(dir.path(), &[]);
        assert!(matches!(result, Err(SpawnError::NotFound(ref p)) if p == dir.path()));
    }

    #[tokio::test]
    async fn fake_emite_lineas_en_orden() {
        let (mut process, control) = FakeProcess::new();
        control.emit(Stream::Stdout, "a");
        control.emit(Stream::Stderr, "e");
        control.emit(Stream::Stdout, "b");
        control.emit(Stream::Stdout, "c");
        let mut rx = process.take_output().unwrap();
        drop(control);
        drop(process);
        let received = collect(&mut rx).await;
        assert_eq!(received.len(), 4);
        assert_eq!(lines_of(&received, Stream::Stdout), ["a", "b", "c"]);
        assert_eq!(lines_of(&received, Stream::Stderr), ["e"]);
    }

    #[test]
    fn fake_take_output_solo_una_vez() {
        let (mut process, _control) = FakeProcess::new();
        assert!(process.take_output().is_some());
        assert!(process.take_output().is_none());
    }

    #[tokio::test]
    async fn fake_kill_provoca_salida() {
        let (mut process, control) = FakeProcess::new();
        process.kill().await.unwrap();
        assert_eq!(process.wait().await, None);
        assert!(control.killed());
    }

    #[tokio::test]
    async fn fake_ignorando_kill_no_termina() {
        let (mut process, control) = FakeProcess::ignoring_kill();
        process.kill().await.unwrap();
        assert!(control.killed());
        assert!(process.wait().now_or_never().is_none());
        control.exit(Some(0));
        assert_eq!(process.wait().await, Some(0));
    }

    #[tokio::test]
    async fn fake_salida_con_codigo() {
        let (mut process, control) = FakeProcess::new();
        control.exit(Some(1));
        assert_eq!(process.wait().await, Some(1));
    }

    #[test]
    fn fake_spawner_registra_argumentos() {
        let (process, _control) = FakeProcess::new();
        let spawner = FakeSpawner::new(vec![Ok(process)]);
        let args = vec![OsString::from("--port"), OsString::from("8080")];
        assert!(spawner.spawn(Path::new("srv"), &args).is_ok());
        assert_eq!(spawner.calls(), vec![(PathBuf::from("srv"), args)]);
    }

    #[tokio::test]
    async fn quita_lf_y_crlf_de_las_lineas() {
        assert_eq!(pump(b"uno\r\ndos\ntres").await, ["uno", "dos", "tres"]);
    }

    #[tokio::test]
    async fn conserva_lineas_vacias_y_cr_interior() {
        assert_eq!(pump(b"a\rb\n\nc\n").await, ["a\rb", "", "c"]);
    }

    #[tokio::test]
    async fn utf8_invalido_se_reemplaza() {
        assert_eq!(pump(b"ok\xff\n").await, ["ok\u{fffd}"]);
    }

    #[test]
    fn error_not_found_del_spawn_es_not_found() {
        let error = io::Error::from(io::ErrorKind::NotFound);
        let result = spawn_error(Path::new("srv"), error);
        assert!(matches!(result, SpawnError::NotFound(ref p) if p == Path::new("srv")));
    }

    #[test]
    fn otro_error_del_spawn_es_io() {
        let error = io::Error::from(io::ErrorKind::PermissionDenied);
        let result = spawn_error(Path::new("srv"), error);
        assert!(
            matches!(result, SpawnError::Io(ref e) if e.kind() == io::ErrorKind::PermissionDenied)
        );
    }

    #[tokio::test]
    async fn nota_de_arranque_sale_la_primera() {
        let mut rx = output_channel(Some("nota".into()), Some(&b"x\n"[..]), Some(&b"e\n"[..]));
        let received = collect(&mut rx).await;
        assert_eq!(received.len(), 3);
        assert_eq!(received[0], (Stream::Stderr, "nota".to_string()));
        assert_eq!(lines_of(&received, Stream::Stdout), ["x"]);
        assert_eq!(lines_of(&received, Stream::Stderr), ["nota", "e"]);
    }

    #[tokio::test]
    async fn sin_nota_solo_salida_del_proceso() {
        let mut rx = output_channel(None, Some(&b"x\n"[..]), None::<&[u8]>);
        assert_eq!(collect(&mut rx).await, [(Stream::Stdout, "x".to_string())]);
    }

    #[tokio::test]
    async fn sin_flujos_el_canal_se_cierra() {
        let mut rx = output_channel(Some("n".into()), None::<&[u8]>, None::<&[u8]>);
        assert_eq!(collect(&mut rx).await, [(Stream::Stderr, "n".to_string())]);
    }

    #[tokio::test]
    async fn pump_etiqueta_el_stream() {
        let (tx, mut rx) = mpsc::channel(4);
        pump_lines(&b"x\n"[..], Stream::Stderr, tx).await;
        assert_eq!(rx.recv().await, Some((Stream::Stderr, "x".to_string())));
    }
}
