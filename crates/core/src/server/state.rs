//! Máquina de estados del servidor: pura, sin E/S ni reloj.
use serde::{Deserialize, Serialize};
use thiserror::Error;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum ErrorKind {
    PortBusy,
    BinaryNotFound,
    SpawnFailed,
    Exited,
    Unreachable,
    HealthFailed,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum ServerState {
    Stopped,
    Starting {
        port: u16,
    },
    Ready {
        port: u16,
    },
    Stopping,
    Error {
        kind: ErrorKind,
        message: String,
        suggested_port: Option<u16>,
    },
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ServerEvent {
    Start {
        port: u16,
    },
    HealthLoading,
    HealthReady,
    Fail {
        kind: ErrorKind,
        message: String,
        suggested_port: Option<u16>,
    },
    ProcessExited {
        code: Option<i32>,
        tail: Vec<String>,
    },
    StopRequested,
    StopCompleted,
}

#[derive(Debug, Clone, PartialEq, Eq, Error)]
#[error("transición no válida desde {state:?} con {event:?}")]
pub struct InvalidTransition {
    pub state: ServerState,
    pub event: ServerEvent,
}

/// Calcula el siguiente estado.
///
/// - `Start` se admite desde `Stopped` y `Error`.
/// - `Fail` solo se admite desde `Stopped`, `Starting` y `Ready`.
/// - `ProcessExited` durante `Stopping` es esperado, por eso no cambia el
///   estado.
/// - En `Error` se rechazan `Fail`, `StopRequested` y `ProcessExited`, para
///   conservar la causa original.
pub fn transition(
    state: &ServerState,
    event: ServerEvent,
) -> Result<ServerState, InvalidTransition> {
    use ServerEvent as E;
    use ServerState as S;

    match (state, event) {
        (S::Stopped | S::Error { .. }, E::Start { port }) => Ok(S::Starting { port }),
        (S::Starting { port }, E::HealthLoading) => Ok(S::Starting { port: *port }),
        (S::Starting { port }, E::HealthReady) => Ok(S::Ready { port: *port }),
        (
            S::Stopped | S::Starting { .. } | S::Ready { .. },
            E::Fail {
                kind,
                message,
                suggested_port,
            },
        ) => Ok(S::Error {
            kind,
            message,
            suggested_port,
        }),
        (S::Starting { .. } | S::Ready { .. }, E::ProcessExited { code, tail }) => Ok(S::Error {
            kind: ErrorKind::Exited,
            message: exit_message(code, &tail),
            suggested_port: None,
        }),
        (S::Stopping, E::ProcessExited { .. }) => Ok(S::Stopping),
        (S::Starting { .. } | S::Ready { .. }, E::StopRequested) => Ok(S::Stopping),
        (S::Stopping, E::StopCompleted) => Ok(S::Stopped),
        (state, event) => Err(InvalidTransition {
            state: state.clone(),
            event,
        }),
    }
}

fn exit_message(code: Option<i32>, tail: &[String]) -> String {
    let headline = match code {
        Some(code) => format!("llama-server terminó con el código {code}"),
        None => "llama-server terminó sin código de salida".to_owned(),
    };
    std::iter::once(headline)
        .chain(tail.iter().cloned())
        .collect::<Vec<_>>()
        .join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn error(kind: ErrorKind) -> ServerState {
        ServerState::Error {
            kind,
            message: "m".into(),
            suggested_port: None,
        }
    }

    fn exited(code: Option<i32>, tail: &[&str]) -> ServerEvent {
        ServerEvent::ProcessExited {
            code,
            tail: tail.iter().map(|l| (*l).to_owned()).collect(),
        }
    }

    fn fail(kind: ErrorKind) -> ServerEvent {
        ServerEvent::Fail {
            kind,
            message: "m".into(),
            suggested_port: None,
        }
    }

    fn starting() -> ServerState {
        ServerState::Starting { port: 8080 }
    }

    fn ready() -> ServerState {
        ServerState::Ready { port: 8080 }
    }

    fn exit_message(state: ServerState) -> String {
        match state {
            ServerState::Error {
                kind: ErrorKind::Exited,
                message,
                ..
            } => message,
            other => panic!("se esperaba Error{{Exited}}, llegó {other:?}"),
        }
    }

    #[test]
    fn parado_inicia() {
        let next = transition(&ServerState::Stopped, ServerEvent::Start { port: 8080 });
        assert_eq!(next, Ok(starting()));
    }

    #[test]
    fn error_reinicia() {
        let next = transition(&error(ErrorKind::Exited), ServerEvent::Start { port: 8080 });
        assert_eq!(next, Ok(starting()));
    }

    #[test]
    fn cargando_sigue_cargando() {
        assert_eq!(
            transition(&starting(), ServerEvent::HealthLoading),
            Ok(starting())
        );
    }

    #[test]
    fn cargando_pasa_a_listo() {
        assert_eq!(
            transition(&starting(), ServerEvent::HealthReady),
            Ok(ready())
        );
    }

    #[test]
    fn cargando_falla() {
        let next = transition(&starting(), fail(ErrorKind::Unreachable));
        assert_eq!(next, Ok(error(ErrorKind::Unreachable)));
    }

    #[test]
    fn cargando_proceso_termina() {
        let next = transition(&starting(), exited(Some(1), &["a", "b"])).unwrap();
        let message = exit_message(next);
        assert_eq!(message, "llama-server terminó con el código 1\na\nb");
    }

    #[test]
    fn listo_proceso_termina() {
        let next = transition(&ready(), exited(None, &[])).unwrap();
        assert!(exit_message(next).contains("sin código de salida"));
    }

    #[test]
    fn cargando_se_para() {
        assert_eq!(
            transition(&starting(), ServerEvent::StopRequested),
            Ok(ServerState::Stopping)
        );
    }

    #[test]
    fn listo_se_para() {
        assert_eq!(
            transition(&ready(), ServerEvent::StopRequested),
            Ok(ServerState::Stopping)
        );
    }

    #[test]
    fn parando_completa() {
        assert_eq!(
            transition(&ServerState::Stopping, ServerEvent::StopCompleted),
            Ok(ServerState::Stopped)
        );
    }

    #[test]
    fn parando_ignora_salida_del_proceso() {
        assert_eq!(
            transition(&ServerState::Stopping, exited(Some(1), &[])),
            Ok(ServerState::Stopping)
        );
    }

    #[test]
    fn parando_rechaza_fail() {
        let next = transition(&ServerState::Stopping, fail(ErrorKind::Unreachable));
        assert!(matches!(next, Err(InvalidTransition { .. })));
    }

    #[test]
    fn error_rechaza_fail_parada_y_salida() {
        let state = error(ErrorKind::Exited);
        let events = [
            fail(ErrorKind::Unreachable),
            ServerEvent::StopRequested,
            exited(Some(1), &[]),
        ];
        for event in events {
            assert_eq!(
                transition(&state, event.clone()),
                Err(InvalidTransition {
                    state: state.clone(),
                    event,
                })
            );
        }
    }

    #[test]
    fn listo_no_reinicia() {
        let next = transition(&ready(), ServerEvent::Start { port: 9000 });
        assert!(matches!(next, Err(InvalidTransition { .. })));
    }

    #[test]
    fn cargando_no_reinicia() {
        let next = transition(&starting(), ServerEvent::Start { port: 9000 });
        assert!(matches!(next, Err(InvalidTransition { .. })));
    }

    #[test]
    fn parado_no_para() {
        let next = transition(&ServerState::Stopped, ServerEvent::StopRequested);
        assert!(matches!(next, Err(InvalidTransition { .. })));
    }

    #[test]
    fn parado_ignora_health() {
        let next = transition(&ServerState::Stopped, ServerEvent::HealthReady);
        assert!(matches!(next, Err(InvalidTransition { .. })));
    }

    #[test]
    fn fallo_antes_de_lanzar_con_sugerencia() {
        let event = ServerEvent::Fail {
            kind: ErrorKind::PortBusy,
            message: "El puerto 8080 está ocupado".into(),
            suggested_port: Some(8081),
        };
        assert_eq!(
            transition(&ServerState::Stopped, event),
            Ok(ServerState::Error {
                kind: ErrorKind::PortBusy,
                message: "El puerto 8080 está ocupado".into(),
                suggested_port: Some(8081),
            })
        );
    }
}
