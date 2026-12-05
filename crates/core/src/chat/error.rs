use super::ChatErrorKind;

#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
pub enum ChatError {
    #[error("el servidor no está listo para chatear")]
    NotReady,
    #[error("ya hay una generación en curso")]
    AlreadyGenerating,
    #[error("no se pudo conectar con el servidor: {0}")]
    Connect(String),
    #[error("el servidor respondió {status}: {message}")]
    Http { status: u16, message: String },
    #[error("error del servidor durante la generación: {0}")]
    Server(String),
    #[error("la respuesta se cortó antes de terminar")]
    Interrupted,
    #[error("respuesta del servidor no válida: {0}")]
    Protocol(String),
    #[error("parámetros de muestreo no válidos")]
    InvalidSampling,
}

impl ChatError {
    pub fn kind(&self) -> ChatErrorKind {
        match self {
            Self::NotReady => ChatErrorKind::NotReady,
            Self::AlreadyGenerating => ChatErrorKind::AlreadyGenerating,
            Self::Connect(_) => ChatErrorKind::Connect,
            Self::Http { .. } => ChatErrorKind::Http,
            Self::Server(_) => ChatErrorKind::Server,
            Self::Interrupted => ChatErrorKind::Interrupted,
            Self::Protocol(_) => ChatErrorKind::Protocol,
            Self::InvalidSampling => ChatErrorKind::InvalidSampling,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::chat::ChatErrorKind;

    #[test]
    fn kind_refleja_cada_variante() {
        let cases = [
            (ChatError::NotReady, ChatErrorKind::NotReady),
            (
                ChatError::AlreadyGenerating,
                ChatErrorKind::AlreadyGenerating,
            ),
            (ChatError::Connect("x".into()), ChatErrorKind::Connect),
            (
                ChatError::Http {
                    status: 400,
                    message: "x".into(),
                },
                ChatErrorKind::Http,
            ),
            (ChatError::Server("x".into()), ChatErrorKind::Server),
            (ChatError::Interrupted, ChatErrorKind::Interrupted),
            (ChatError::Protocol("x".into()), ChatErrorKind::Protocol),
            (ChatError::InvalidSampling, ChatErrorKind::InvalidSampling),
        ];
        for (error, kind) in cases {
            assert_eq!(error.kind(), kind);
        }
    }
}
