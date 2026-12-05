//! Comandos del chat: reenvían a la UI, por un `Channel`, la respuesta en streaming
//! del llama-server en marcha.
use std::sync::Arc;

use app_llama_core::chat::{
    CancellationToken, ChatError, ChatEvent, ChatMessage, GenerationRegistry, Sampling,
    SamplingOverride, StreamOutcome, build_http_client, build_request, stream_chat,
    validate_override,
};
use app_llama_core::server::{RunningServer, endpoint_url};
use tauri::State;
use tauri::ipc::Channel;

use super::error::ErrorPayload;
use super::server::ServerAppState;

pub struct ChatAppState {
    http: reqwest::Client,
    registry: Arc<GenerationRegistry>,
}

pub fn production_state() -> Result<ChatAppState, reqwest::Error> {
    Ok(ChatAppState {
        http: build_http_client()?,
        registry: Arc::new(GenerationRegistry::default()),
    })
}

/// Petición ya validada y con la generación registrada. Es dueña de sus datos para
/// poder moverse a la tarea que hace el streaming.
struct PreparedSend {
    endpoint: String,
    sampling: Sampling,
    system_prompt: Option<String>,
    messages: Vec<ChatMessage>,
    cancel: CancellationToken,
}

/// Comprueba `ready` y valida el muestreo antes de registrar, para que un rechazo
/// no ocupe el registro.
fn prepare_send(
    server: Option<RunningServer>,
    registry: &GenerationRegistry,
    request_id: u64,
    system_prompt: Option<&str>,
    messages: &[ChatMessage],
    sampling: &SamplingOverride,
) -> Result<PreparedSend, ChatError> {
    let running = server
        .filter(|server| server.ready)
        .ok_or(ChatError::NotReady)?;
    validate_override(sampling)?;
    let cancel = registry.start(request_id)?;
    Ok(PreparedSend {
        endpoint: endpoint_url(running.port),
        sampling: Sampling::from(&running.profile).with_override(sampling),
        system_prompt: system_prompt.map(str::to_owned),
        messages: messages.to_vec(),
        cancel,
    })
}

fn to_terminal_event(result: Result<StreamOutcome, ChatError>) -> ChatEvent {
    match result {
        Ok(StreamOutcome::Completed {
            finish_reason,
            timings,
        }) => ChatEvent::Done {
            finish_reason,
            timings,
        },
        Ok(StreamOutcome::Cancelled) => ChatEvent::Cancelled,
        Err(error) => ChatEvent::Error {
            kind: error.kind(),
            message: event_message(error),
        },
    }
}

/// El mensaje que envía llama-server (p. ej. "exceeds context") es lo que la UI debe
/// mostrar; el resto de errores usa el mensaje genérico para no filtrar detalle de E/S.
fn event_message(error: ChatError) -> String {
    match error {
        ChatError::Server(detail) => format!("El servidor falló durante la respuesta: {detail}"),
        ChatError::Http { message, .. } => {
            format!("El servidor rechazó la petición: {message}")
        }
        other => ErrorPayload::from(other).message,
    }
}

/// Libera el hueco del registro al salir, también si la tarea entra en pánico.
struct FinishGuard {
    registry: Arc<GenerationRegistry>,
    request_id: u64,
}

impl Drop for FinishGuard {
    fn drop(&mut self) {
        self.registry.finish(self.request_id);
    }
}

/// Emite los deltas y exactamente un evento terminal. El registro se libera antes de
/// emitirlo: la UI puede enviar otro mensaje en cuanto lo recibe.
async fn run_generation(
    http: &reqwest::Client,
    prepared: PreparedSend,
    registry: Arc<GenerationRegistry>,
    request_id: u64,
    mut sink: impl FnMut(ChatEvent),
) {
    let guard = FinishGuard {
        registry,
        request_id,
    };
    let request = build_request(
        prepared.system_prompt.as_deref(),
        &prepared.messages,
        prepared.sampling,
    );
    let result = stream_chat(
        http,
        &prepared.endpoint,
        &request,
        &prepared.cancel,
        &mut sink,
    )
    .await;
    drop(guard);
    sink(to_terminal_event(result));
}

/// Nunca incluye detalle de E/S ni de la respuesta del servidor.
impl From<ChatError> for ErrorPayload {
    fn from(error: ChatError) -> Self {
        let (code, message) = match error {
            ChatError::NotReady => ("NotReady", "El servidor no está listo"),
            ChatError::AlreadyGenerating => ("AlreadyGenerating", "Ya hay una respuesta en curso"),
            ChatError::Connect(_) => ("Connect", "No se pudo conectar con el servidor"),
            ChatError::Http { .. } => ("Http", "El servidor rechazó la petición"),
            ChatError::Server(_) => ("Server", "El servidor falló durante la respuesta"),
            ChatError::Interrupted => ("Interrupted", "La respuesta se interrumpió"),
            ChatError::Protocol(_) => ("Protocol", "Respuesta del servidor no válida"),
            ChatError::InvalidSampling => ("InvalidSampling", "Parámetros de muestreo no válidos"),
        };
        Self {
            code,
            message: message.to_owned(),
        }
    }
}

#[tauri::command]
pub async fn chat_send(
    server: State<'_, ServerAppState>,
    chat: State<'_, ChatAppState>,
    request_id: u64,
    system_prompt: Option<String>,
    messages: Vec<ChatMessage>,
    sampling: SamplingOverride,
    on_event: Channel<ChatEvent>,
) -> Result<(), ErrorPayload> {
    let prepared = prepare_send(
        server.running().await,
        &chat.registry,
        request_id,
        system_prompt.as_deref(),
        &messages,
        &sampling,
    )?;
    let http = chat.http.clone();
    let registry = Arc::clone(&chat.registry);
    tauri::async_runtime::spawn(async move {
        run_generation(&http, prepared, registry, request_id, move |event| {
            let _ = on_event.send(event);
        })
        .await;
    });
    Ok(())
}

#[tauri::command]
pub fn chat_cancel(chat: State<'_, ChatAppState>, request_id: u64) -> bool {
    chat.registry.cancel(request_id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use app_llama_core::chat::{ChatErrorKind, Role, SamplingOverride, Timings};
    use app_llama_core::config::ModelProfile;

    fn running(ready: bool, port: u16, profile: ModelProfile) -> Option<RunningServer> {
        Some(RunningServer {
            port,
            ready,
            profile,
            model_file: "a.gguf".to_owned(),
        })
    }

    fn ready_server() -> Option<RunningServer> {
        running(true, 8080, ModelProfile::default())
    }

    fn user(text: &str) -> ChatMessage {
        ChatMessage {
            role: Role::User,
            content: text.to_owned(),
        }
    }

    fn prepare(
        server: Option<RunningServer>,
        registry: &GenerationRegistry,
        request_id: u64,
    ) -> Result<PreparedSend, ChatError> {
        prepare_send(
            server,
            registry,
            request_id,
            None,
            &[user("Hola")],
            &SamplingOverride::default(),
        )
    }

    fn prepare_with(
        server: Option<RunningServer>,
        registry: &GenerationRegistry,
        sampling: SamplingOverride,
    ) -> Result<PreparedSend, ChatError> {
        prepare_send(server, registry, 1, None, &[user("Hola")], &sampling)
    }

    fn override_temperature(temperature: f32) -> SamplingOverride {
        SamplingOverride {
            temperature: Some(temperature),
            max_tokens: None,
        }
    }

    fn closed_port() -> u16 {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").expect("puerto libre");
        listener.local_addr().expect("dirección").port()
    }

    fn prepared_for(port: u16) -> PreparedSend {
        PreparedSend {
            endpoint: format!("http://127.0.0.1:{port}/v1"),
            sampling: Sampling::from(&ModelProfile::default()),
            system_prompt: None,
            messages: vec![user("Hola")],
            cancel: CancellationToken::new(),
        }
    }

    #[test]
    fn envio_rechazado_sin_servidor() {
        let registry = GenerationRegistry::default();
        assert_eq!(prepare(None, &registry, 1).err(), Some(ChatError::NotReady));
        assert!(registry.start(9).is_ok());
    }

    #[test]
    fn envio_rechazado_si_no_esta_listo() {
        let registry = GenerationRegistry::default();
        let server = running(false, 8080, ModelProfile::default());
        assert_eq!(
            prepare(server, &registry, 1).err(),
            Some(ChatError::NotReady)
        );
        assert!(registry.start(9).is_ok());
    }

    #[test]
    fn envio_rechazado_si_ya_genera() {
        let registry = GenerationRegistry::default();
        registry.start(1).expect("libre");
        assert_eq!(
            prepare(ready_server(), &registry, 2).err(),
            Some(ChatError::AlreadyGenerating)
        );
    }

    #[test]
    fn envio_usa_el_muestreo_del_perfil() {
        let profile = ModelProfile {
            temperature: 0.3,
            top_p: 0.8,
            ..Default::default()
        };
        let prepared = prepare(
            running(true, 8080, profile),
            &GenerationRegistry::default(),
            1,
        )
        .expect("preparado");
        assert_eq!(
            prepared.sampling,
            Sampling {
                temperature: 0.3,
                top_p: 0.8,
                max_tokens: None
            }
        );
    }

    #[test]
    fn envio_rechazado_con_muestreo_invalido() {
        let registry = GenerationRegistry::default();
        assert_eq!(
            prepare_with(ready_server(), &registry, override_temperature(2.5)).err(),
            Some(ChatError::InvalidSampling)
        );
        assert!(registry.start(9).is_ok());
    }

    #[test]
    fn envio_sin_servidor_prevalece_sobre_muestreo_invalido() {
        let registry = GenerationRegistry::default();
        assert_eq!(
            prepare_with(None, &registry, override_temperature(2.5)).err(),
            Some(ChatError::NotReady)
        );
    }

    #[test]
    fn envio_usa_la_sobrescritura_de_la_ui() {
        let profile = ModelProfile {
            temperature: 0.3,
            top_p: 0.8,
            ..Default::default()
        };
        let sampling = SamplingOverride {
            temperature: Some(0.7),
            max_tokens: Some(1024),
        };
        let prepared = prepare_with(
            running(true, 8080, profile),
            &GenerationRegistry::default(),
            sampling,
        )
        .expect("preparado");
        assert_eq!(
            prepared.sampling,
            Sampling {
                temperature: 0.7,
                top_p: 0.8,
                max_tokens: Some(1024)
            }
        );
    }

    #[test]
    fn envio_construye_la_url_del_servidor() {
        let server = running(true, 8081, ModelProfile::default());
        let prepared = prepare(server, &GenerationRegistry::default(), 1).expect("preparado");
        assert_eq!(prepared.endpoint, "http://127.0.0.1:8081/v1");
    }

    #[test]
    fn evento_terminal_por_resultado() {
        let timings = Timings {
            prompt_n: 1000,
            cache_n: 200,
            predicted_n: 412,
            predicted_ms: 10842,
        };
        assert_eq!(
            to_terminal_event(Ok(StreamOutcome::Completed {
                finish_reason: Some("stop".to_owned()),
                timings: Some(timings),
            })),
            ChatEvent::Done {
                finish_reason: Some("stop".to_owned()),
                timings: Some(timings),
            }
        );
        assert_eq!(
            to_terminal_event(Ok(StreamOutcome::Cancelled)),
            ChatEvent::Cancelled
        );
        assert!(matches!(
            to_terminal_event(Err(ChatError::Interrupted)),
            ChatEvent::Error {
                kind: ChatErrorKind::Interrupted,
                ..
            }
        ));
    }

    fn error_message(error: ChatError) -> (ChatErrorKind, String) {
        match to_terminal_event(Err(error)) {
            ChatEvent::Error { kind, message } => (kind, message),
            other => panic!("se esperaba Error, llegó {other:?}"),
        }
    }

    #[test]
    fn evento_error_del_servidor_lleva_su_mensaje() {
        let (kind, message) = error_message(ChatError::Server("X".into()));
        assert_eq!(kind, ChatErrorKind::Server);
        assert!(message.contains('X'));
    }

    #[test]
    fn evento_error_http_lleva_el_mensaje_del_servidor() {
        let (kind, message) = error_message(ChatError::Http {
            status: 400,
            message: "exceeds context".into(),
        });
        assert_eq!(kind, ChatErrorKind::Http);
        assert!(message.contains("exceeds context"));
    }

    #[test]
    fn evento_error_connect_sigue_generico() {
        let (_, message) = error_message(ChatError::Connect("C:\\secreto".into()));
        assert!(!message.contains("secreto"));
    }

    #[test]
    fn generacion_emite_un_unico_terminal_y_libera_el_registro() {
        let registry = Arc::new(GenerationRegistry::default());
        registry.start(1).expect("libre");
        let http = build_http_client().expect("cliente");
        let mut events = Vec::new();
        tauri::async_runtime::block_on(run_generation(
            &http,
            prepared_for(closed_port()),
            Arc::clone(&registry),
            1,
            |event| events.push(event),
        ));
        assert!(matches!(
            events.as_slice(),
            [ChatEvent::Error {
                kind: ChatErrorKind::Connect,
                ..
            }]
        ));
        assert!(registry.start(2).is_ok());
    }

    #[test]
    fn el_registro_ya_esta_libre_al_emitir_el_terminal() {
        let registry = Arc::new(GenerationRegistry::default());
        registry.start(1).expect("libre");
        let http = build_http_client().expect("cliente");
        let mut free_at_terminal = None;
        tauri::async_runtime::block_on(run_generation(
            &http,
            prepared_for(closed_port()),
            Arc::clone(&registry),
            1,
            |_| free_at_terminal = Some(registry.start(2).is_ok()),
        ));
        assert_eq!(free_at_terminal, Some(true));
    }

    #[test]
    fn el_guard_libera_el_registro_aunque_haya_panico() {
        let registry = Arc::new(GenerationRegistry::default());
        registry.start(1).expect("libre");
        let guarded = Arc::clone(&registry);
        let outcome = std::panic::catch_unwind(move || {
            let _guard = FinishGuard {
                registry: guarded,
                request_id: 1,
            };
            panic!("fallo simulado");
        });
        assert!(outcome.is_err());
        assert!(registry.start(2).is_ok());
    }

    #[test]
    fn error_payload_chat_codigos() {
        let cases = [
            (ChatError::NotReady, "NotReady"),
            (ChatError::AlreadyGenerating, "AlreadyGenerating"),
            (ChatError::Connect("x".into()), "Connect"),
            (
                ChatError::Http {
                    status: 400,
                    message: "x".into(),
                },
                "Http",
            ),
            (ChatError::Server("x".into()), "Server"),
            (ChatError::Interrupted, "Interrupted"),
            (ChatError::Protocol("x".into()), "Protocol"),
            (ChatError::InvalidSampling, "InvalidSampling"),
        ];
        for (error, code) in cases {
            let payload = ErrorPayload::from(error);
            assert_eq!(payload.code, code);
            assert!(!payload.message.is_empty());
        }
    }

    #[test]
    fn error_payload_muestreo_no_valido() {
        let payload = ErrorPayload::from(ChatError::InvalidSampling);
        assert_eq!(payload.code, "InvalidSampling");
        assert_eq!(payload.message, "Parámetros de muestreo no válidos");
    }

    #[test]
    fn error_payload_chat_sin_detalle_del_servidor() {
        let payload = ErrorPayload::from(ChatError::Connect("C:\\secreto".into()));
        assert!(!payload.message.contains("secreto"));
    }
}
