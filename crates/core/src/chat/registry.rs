use std::sync::{Mutex, MutexGuard, PoisonError};

use tokio_util::sync::CancellationToken;

use super::ChatError;

/// Generación de chat en curso. Solo puede haber una; la cancelada se
/// considera libre para que una nueva no espere al cierre de la anterior.
#[derive(Default)]
pub struct GenerationRegistry {
    active: Mutex<Option<(u64, CancellationToken)>>,
}

impl GenerationRegistry {
    pub fn start(&self, id: u64) -> Result<CancellationToken, ChatError> {
        let mut active = self.lock();
        if active
            .as_ref()
            .is_some_and(|(_, token)| !token.is_cancelled())
        {
            return Err(ChatError::AlreadyGenerating);
        }
        let token = CancellationToken::new();
        *active = Some((id, token.clone()));
        Ok(token)
    }

    pub fn cancel(&self, id: u64) -> bool {
        match self.lock().as_ref() {
            Some((active_id, token)) if *active_id == id => {
                token.cancel();
                true
            }
            _ => false,
        }
    }

    pub fn finish(&self, id: u64) {
        let mut active = self.lock();
        if active
            .as_ref()
            .is_some_and(|(active_id, _)| *active_id == id)
        {
            *active = None;
        }
    }

    // Un pánico ajeno no debe bloquear el chat: el estado sigue siendo válido.
    fn lock(&self) -> MutexGuard<'_, Option<(u64, CancellationToken)>> {
        self.active.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn registro_arranca_si_esta_libre() {
        let registry = GenerationRegistry::default();
        let token = registry.start(1).unwrap();
        assert!(!token.is_cancelled());
    }

    #[test]
    fn registro_rechaza_segunda_generacion() {
        let registry = GenerationRegistry::default();
        registry.start(1).unwrap();
        assert_eq!(registry.start(2).unwrap_err(), ChatError::AlreadyGenerating);
    }

    #[test]
    fn registro_cancela_id_coincidente() {
        let registry = GenerationRegistry::default();
        let token = registry.start(1).unwrap();
        assert!(registry.cancel(1));
        assert!(token.is_cancelled());
    }

    #[test]
    fn registro_cancelar_otro_id_no_hace_nada() {
        let registry = GenerationRegistry::default();
        let token = registry.start(1).unwrap();
        assert!(!registry.cancel(2));
        assert!(!token.is_cancelled());
    }

    #[test]
    fn registro_finish_libera_el_hueco() {
        let registry = GenerationRegistry::default();
        registry.start(1).unwrap();
        registry.finish(1);
        assert!(registry.start(2).is_ok());
    }

    #[test]
    fn registro_finish_de_id_antiguo_mantiene_la_activa() {
        let registry = GenerationRegistry::default();
        registry.start(1).unwrap();
        registry.finish(9);
        assert_eq!(registry.start(2).unwrap_err(), ChatError::AlreadyGenerating);
    }

    #[test]
    fn registro_cancelar_sin_activa() {
        let registry = GenerationRegistry::default();
        assert!(!registry.cancel(1));
    }

    #[test]
    fn registro_admite_nueva_si_la_activa_esta_cancelada() {
        let registry = GenerationRegistry::default();
        registry.start(1).unwrap();
        registry.cancel(1);
        assert!(registry.start(2).is_ok());
    }

    #[test]
    fn registro_finish_de_la_cancelada_no_libera_la_nueva() {
        let registry = GenerationRegistry::default();
        registry.start(1).unwrap();
        registry.cancel(1);
        registry.start(2).unwrap();
        registry.finish(1);
        assert_eq!(registry.start(3).unwrap_err(), ChatError::AlreadyGenerating);
    }
}
