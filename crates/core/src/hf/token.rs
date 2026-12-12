//! Token de acceso de Hugging Face que nunca se muestra ni se registra.
use std::fmt;
#[cfg(test)]
use std::sync::{Arc, Mutex};

use keyring::Entry;

use super::error::HfError;

const PREFIX: &str = "hf_";
const MIN_BODY_LEN: usize = 30;
const REDACTED: &str = "hf_***";

fn trim_token(raw: &str) -> &str {
    raw.trim_matches(|c: char| c.is_whitespace() || c == '\u{FEFF}')
}

#[derive(Clone)]
pub struct HfToken(String);

impl HfToken {
    /// Equivale a `^hf_[A-Za-z0-9]{30,}$` tras recortar espacios Unicode y BOM (U+FEFF),
    /// igual que `trimToken` de la UI.
    pub fn parse(raw: &str) -> Result<HfToken, HfError> {
        let trimmed = trim_token(raw);
        let valid = trimmed.strip_prefix(PREFIX).is_some_and(|body| {
            body.len() >= MIN_BODY_LEN && body.chars().all(|c| c.is_ascii_alphanumeric())
        });
        if valid {
            Ok(HfToken(trimmed.to_owned()))
        } else {
            Err(HfError::InvalidToken)
        }
    }

    pub(crate) fn expose(&self) -> &str {
        &self.0
    }
}

impl fmt::Debug for HfToken {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(REDACTED)
    }
}

impl fmt::Display for HfToken {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(REDACTED)
    }
}

/// Persistencia del token del usuario.
pub trait SecretStore {
    fn get(&self) -> Result<Option<HfToken>, HfError>;
    fn set(&self, token: &HfToken) -> Result<(), HfError>;
    /// Borrar sin entrada previa no es un error.
    fn delete(&self) -> Result<(), HfError>;
}

const KEYRING_SERVICE: &str = "app-llama";
const KEYRING_ACCOUNT: &str = "huggingface-token";

/// Almacén en el llavero del sistema (Windows Credential Manager o Keychain).
pub struct KeyringStore;

impl KeyringStore {
    fn entry() -> Result<Entry, HfError> {
        Entry::new(KEYRING_SERVICE, KEYRING_ACCOUNT).map_err(secret_error)
    }
}

impl SecretStore for KeyringStore {
    fn get(&self) -> Result<Option<HfToken>, HfError> {
        match Self::entry()?.get_password() {
            Ok(raw) => HfToken::parse(&raw).map(Some),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(error) => Err(secret_error(error)),
        }
    }

    fn set(&self, token: &HfToken) -> Result<(), HfError> {
        Self::entry()?
            .set_password(token.expose())
            .map_err(secret_error)
    }

    fn delete(&self) -> Result<(), HfError> {
        match Self::entry()?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(error) => Err(secret_error(error)),
        }
    }
}

/// Los mensajes del llavero no incluyen el valor guardado.
fn secret_error(error: keyring::Error) -> HfError {
    HfError::Secret(error.to_string())
}

/// Almacén en memoria para los tests.
#[cfg(test)]
#[derive(Default)]
pub(crate) struct MemoryStore(Mutex<Option<HfToken>>);

#[cfg(test)]
impl MemoryStore {
    pub(crate) fn with_token(token: HfToken) -> Self {
        MemoryStore(Mutex::new(Some(token)))
    }

    fn slot(&self) -> std::sync::MutexGuard<'_, Option<HfToken>> {
        self.0
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }
}

#[cfg(test)]
impl SecretStore for MemoryStore {
    fn get(&self) -> Result<Option<HfToken>, HfError> {
        Ok(self.slot().clone())
    }

    fn set(&self, token: &HfToken) -> Result<(), HfError> {
        *self.slot() = Some(token.clone());
        Ok(())
    }

    fn delete(&self) -> Result<(), HfError> {
        *self.slot() = None;
        Ok(())
    }
}

/// Almacén que siempre falla, para probar la degradación.
#[cfg(test)]
pub(crate) struct FailingStore;

#[cfg(test)]
impl FailingStore {
    fn failure() -> HfError {
        HfError::Secret("almacén no disponible".to_owned())
    }
}

#[cfg(test)]
impl SecretStore for FailingStore {
    fn get(&self) -> Result<Option<HfToken>, HfError> {
        Err(Self::failure())
    }

    fn set(&self, _token: &HfToken) -> Result<(), HfError> {
        Err(Self::failure())
    }

    fn delete(&self) -> Result<(), HfError> {
        Err(Self::failure())
    }
}

/// Almacén que anota el hilo desde el que se le llama cada operación.
#[cfg(test)]
pub(crate) struct ThreadRecordingStore {
    inner: MemoryStore,
    calls: Arc<Mutex<Vec<(&'static str, std::thread::ThreadId)>>>,
}

#[cfg(test)]
impl ThreadRecordingStore {
    pub(crate) fn new(
        inner: MemoryStore,
        calls: Arc<Mutex<Vec<(&'static str, std::thread::ThreadId)>>>,
    ) -> Self {
        Self { inner, calls }
    }

    fn record(&self, operation: &'static str) {
        self.calls
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .push((operation, std::thread::current().id()));
    }
}

#[cfg(test)]
impl SecretStore for ThreadRecordingStore {
    fn get(&self) -> Result<Option<HfToken>, HfError> {
        self.record("get");
        self.inner.get()
    }

    fn set(&self, token: &HfToken) -> Result<(), HfError> {
        self.record("set");
        self.inner.set(token)
    }

    fn delete(&self) -> Result<(), HfError> {
        self.record("delete");
        self.inner.delete()
    }
}

/// Almacén cuyo `set` avisa al entrar y espera una señal antes de guardar.
/// Anota cada operación terminada en `done`.
#[cfg(test)]
pub(crate) struct GatedStore {
    inner: MemoryStore,
    entered: Mutex<Option<tokio::sync::oneshot::Sender<()>>>,
    release: Mutex<std::sync::mpsc::Receiver<()>>,
    done: Arc<Mutex<Vec<&'static str>>>,
}

#[cfg(test)]
impl GatedStore {
    pub(crate) fn new(
        entered: tokio::sync::oneshot::Sender<()>,
        release: std::sync::mpsc::Receiver<()>,
        done: Arc<Mutex<Vec<&'static str>>>,
    ) -> Self {
        Self {
            inner: MemoryStore::default(),
            entered: Mutex::new(Some(entered)),
            release: Mutex::new(release),
            done,
        }
    }

    fn finish(&self, operation: &'static str) {
        self.done
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .push(operation);
    }
}

#[cfg(test)]
impl SecretStore for GatedStore {
    fn get(&self) -> Result<Option<HfToken>, HfError> {
        self.inner.get()
    }

    fn set(&self, token: &HfToken) -> Result<(), HfError> {
        let entered = self
            .entered
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .take();
        if let Some(entered) = entered {
            let _ = entered.send(());
        }
        let _ = self
            .release
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .recv();
        self.inner.set(token)?;
        self.finish("set");
        Ok(())
    }

    fn delete(&self) -> Result<(), HfError> {
        self.inner.delete()?;
        self.finish("delete");
        Ok(())
    }
}

/// Almacén cuyo `get` entra en pánico una vez armado (el constructor del
/// servicio también lo llama, y ahí no debe fallar).
#[cfg(test)]
pub(crate) struct PanickingStore {
    armed: Arc<std::sync::atomic::AtomicBool>,
}

#[cfg(test)]
impl PanickingStore {
    pub(crate) fn new(armed: Arc<std::sync::atomic::AtomicBool>) -> Self {
        Self { armed }
    }
}

#[cfg(test)]
impl SecretStore for PanickingStore {
    fn get(&self) -> Result<Option<HfToken>, HfError> {
        assert!(
            !self.armed.load(std::sync::atomic::Ordering::SeqCst),
            "el almacén entró en pánico"
        );
        Ok(None)
    }

    fn set(&self, _token: &HfToken) -> Result<(), HfError> {
        Ok(())
    }

    fn delete(&self) -> Result<(), HfError> {
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn raw_token() -> String {
        format!("hf_{}", "a1B2".repeat(9))
    }

    fn assert_invalid(raw: &str) {
        assert!(matches!(HfToken::parse(raw), Err(HfError::InvalidToken)));
    }

    #[test]
    fn token_parse_valid() {
        assert!(HfToken::parse(&raw_token()).is_ok());
    }

    #[test]
    fn token_parse_trims_whitespace() {
        let token = HfToken::parse(&format!("  {}  \n", raw_token())).unwrap();
        assert_eq!(token.expose(), raw_token());
    }

    #[test]
    fn token_parse_trims_bom() {
        let token = HfToken::parse(&format!("\u{FEFF}{}", raw_token())).unwrap();
        assert_eq!(token.expose(), raw_token());
    }

    #[test]
    fn token_parse_trims_nel() {
        let token = HfToken::parse(&format!("{}\u{0085}", raw_token())).unwrap();
        assert_eq!(token.expose(), raw_token());
    }

    #[test]
    fn token_parse_bom_inside_is_invalid() {
        assert_invalid(&format!("hf_\u{FEFF}{}", "a".repeat(34)));
    }

    #[test]
    fn token_parse_wrong_prefix() {
        assert_invalid(&format!("ghp_{}", "a".repeat(34)));
    }

    #[test]
    fn token_parse_too_short() {
        assert_invalid("hf_abc");
    }

    #[test]
    fn token_parse_inner_space() {
        assert_invalid(&format!("hf_abc def{}", "a".repeat(30)));
    }

    #[test]
    fn token_parse_empty() {
        assert_invalid("");
    }

    #[test]
    fn token_debug_is_redacted() {
        let token = HfToken::parse(&raw_token()).unwrap();
        let shown = format!("{token:?}");
        assert_eq!(shown, "hf_***");
        assert!(!shown.contains(&raw_token()));
    }

    #[test]
    fn token_display_is_redacted() {
        let token = HfToken::parse(&raw_token()).unwrap();
        assert_eq!(format!("{token}"), "hf_***");
    }

    fn token() -> HfToken {
        HfToken::parse(&raw_token()).unwrap()
    }

    #[test]
    fn memory_store_roundtrip() {
        let store = MemoryStore::default();
        store.set(&token()).unwrap();
        let stored = store.get().unwrap().unwrap();
        assert_eq!(stored.expose(), raw_token());
    }

    #[test]
    fn memory_store_delete_absent_ok() {
        assert!(MemoryStore::default().delete().is_ok());
    }

    #[test]
    fn memory_store_delete_then_get() {
        let store = MemoryStore::default();
        store.set(&token()).unwrap();
        store.delete().unwrap();
        assert!(store.get().unwrap().is_none());
    }

    #[test]
    fn failing_store_always_returns_secret_error() {
        let store = FailingStore;
        assert!(matches!(store.get(), Err(HfError::Secret(_))));
        assert!(matches!(store.set(&token()), Err(HfError::Secret(_))));
        assert!(matches!(store.delete(), Err(HfError::Secret(_))));
    }

    #[test]
    fn memory_store_with_token_starts_filled() {
        let store = MemoryStore::with_token(token());
        let stored = store.get().unwrap().unwrap();
        assert_eq!(stored.expose(), raw_token());
    }
}
