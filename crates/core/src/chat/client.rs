//! Cliente de streaming de `/v1/chat/completions`.

use std::time::Duration;

use futures_util::StreamExt;
use tokio_util::sync::CancellationToken;

use super::{ChatError, ChatEvent, ChatRequest, SseDecoder, StreamItem, Timings, decode_data};

const CONNECT_TIMEOUT: Duration = Duration::from_secs(5);

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum StreamOutcome {
    Completed {
        finish_reason: Option<String>,
        timings: Option<Timings>,
    },
    Cancelled,
}

/// Sin timeout total: una respuesta larga es normal. El cliente ignora el
/// proxy del sistema para que no intercepte `127.0.0.1`.
pub fn build_http_client() -> Result<reqwest::Client, reqwest::Error> {
    reqwest::Client::builder()
        .no_proxy()
        .connect_timeout(CONNECT_TIMEOUT)
        .build()
}

/// Emite solo `Delta` y `Reasoning`; el evento terminal lo decide quien llama.
pub async fn stream_chat(
    http: &reqwest::Client,
    endpoint: &str,
    request: &ChatRequest<'_>,
    cancel: &CancellationToken,
    mut sink: impl FnMut(ChatEvent),
) -> Result<StreamOutcome, ChatError> {
    if cancel.is_cancelled() {
        return Ok(StreamOutcome::Cancelled);
    }
    let response = tokio::select! {
        biased;
        () = cancel.cancelled() => return Ok(StreamOutcome::Cancelled),
        response = post(http, endpoint, request) => response?,
    };
    if !response.status().is_success() {
        return Err(http_error(response).await);
    }
    consume(response, cancel, &mut sink).await
}

async fn post(
    http: &reqwest::Client,
    endpoint: &str,
    request: &ChatRequest<'_>,
) -> Result<reqwest::Response, ChatError> {
    http.post(format!("{endpoint}/chat/completions"))
        .json(request)
        .send()
        .await
        .map_err(|error| {
            if error.is_connect() {
                ChatError::Connect(error.to_string())
            } else {
                ChatError::Interrupted
            }
        })
}

async fn http_error(response: reqwest::Response) -> ChatError {
    let status = response.status().as_u16();
    let body = response.text().await.unwrap_or_default();
    ChatError::Http {
        status,
        message: error_message(&body),
    }
}

/// `error.message` del JSON de llama.cpp, o el cuerpo en crudo si no lo es.
fn error_message(body: &str) -> String {
    serde_json::from_str::<serde_json::Value>(body)
        .ok()
        .and_then(|json| json.pointer("/error/message")?.as_str().map(str::to_owned))
        .unwrap_or_else(|| body.to_owned())
}

async fn consume(
    response: reqwest::Response,
    cancel: &CancellationToken,
    sink: &mut impl FnMut(ChatEvent),
) -> Result<StreamOutcome, ChatError> {
    let mut stream = response.bytes_stream();
    let mut decoder = SseDecoder::new();
    let mut finish_reason = None;
    let mut last_timings = None;
    loop {
        let next = tokio::select! {
            biased;
            () = cancel.cancelled() => return Ok(StreamOutcome::Cancelled),
            next = stream.next() => next,
        };
        let Some(chunk) = next else {
            return end_of_stream(finish_reason, last_timings);
        };
        let bytes = chunk.map_err(|_| ChatError::Interrupted)?;
        let events = decoder
            .push(&bytes)
            .map_err(|error| ChatError::Protocol(error.to_string()))?;
        for event in events {
            for item in decode_data(&event.data)? {
                match item {
                    StreamItem::Delta(content) => sink(ChatEvent::Delta { content }),
                    StreamItem::Reasoning(content) => sink(ChatEvent::Reasoning { content }),
                    StreamItem::Finish(reason) => finish_reason = reason,
                    StreamItem::Timings(timings) => last_timings = Some(timings),
                    StreamItem::Done => {
                        return Ok(StreamOutcome::Completed {
                            finish_reason,
                            timings: last_timings,
                        });
                    }
                    StreamItem::Ignore => {}
                }
            }
        }
    }
}

/// Algunos servidores cierran sin `[DONE]`; con `finish_reason` visto la
/// respuesta está completa.
fn end_of_stream(
    finish_reason: Option<String>,
    timings: Option<Timings>,
) -> Result<StreamOutcome, ChatError> {
    if finish_reason.is_some() {
        Ok(StreamOutcome::Completed {
            finish_reason,
            timings,
        })
    } else {
        Err(ChatError::Interrupted)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::chat::test_support::{End, Reply, sse_server};
    use crate::chat::{ChatMessage, Role, Sampling, Timings, build_request};
    use crate::download::test_support::closed_port;
    use serde_json::json;
    use tokio::sync::oneshot::error::TryRecvError;

    const SAMPLING: Sampling = Sampling {
        temperature: 0.3,
        top_p: 0.8,
        max_tokens: None,
    };

    fn data(json: &str) -> Vec<u8> {
        format!("data: {json}\n\n").into_bytes()
    }

    fn content(text: &str) -> Vec<u8> {
        data(&json!({"choices":[{"delta":{"content":text}}]}).to_string())
    }

    fn reasoning(text: &str) -> Vec<u8> {
        data(&json!({"choices":[{"delta":{"reasoning_content":text}}]}).to_string())
    }

    fn finish_stop() -> Vec<u8> {
        data(r#"{"choices":[{"delta":{},"finish_reason":"stop"}]}"#)
    }

    fn done() -> Vec<u8> {
        data("[DONE]")
    }

    fn reference() -> Vec<Vec<u8>> {
        vec![
            data(r#"{"choices":[{"delta":{"role":"assistant"}}]}"#),
            content("Ho"),
            content("la"),
            finish_stop(),
            done(),
        ]
    }

    fn stream_reply(chunks: Vec<Vec<u8>>, end: End) -> Reply {
        Reply::Stream { chunks, end }
    }

    fn message(role: Role, text: &str) -> ChatMessage {
        ChatMessage {
            role,
            content: text.into(),
        }
    }

    fn delta(text: &str) -> ChatEvent {
        ChatEvent::Delta {
            content: text.into(),
        }
    }

    fn completed_stop() -> StreamOutcome {
        StreamOutcome::Completed {
            finish_reason: Some("stop".into()),
            timings: None,
        }
    }

    const TIMINGS_JSON: &str =
        r#""timings":{"prompt_n":1000,"cache_n":200,"predicted_n":412,"predicted_ms":10842.3}"#;

    fn completed_with_timings() -> StreamOutcome {
        StreamOutcome::Completed {
            finish_reason: Some("stop".into()),
            timings: Some(Timings {
                prompt_n: 1000,
                cache_n: 200,
                predicted_n: 412,
                predicted_ms: 10842,
            }),
        }
    }

    fn finish_stop_with_timings() -> Vec<u8> {
        data(&format!(
            r#"{{"choices":[{{"delta":{{}},"finish_reason":"stop"}}],{TIMINGS_JSON}}}"#
        ))
    }

    async fn run(
        endpoint: &str,
        cancel: &CancellationToken,
        mut on_event: impl FnMut(&ChatEvent),
    ) -> (Vec<ChatEvent>, Result<StreamOutcome, ChatError>) {
        let history = [message(Role::User, "Hola")];
        let request = build_request(None, &history, SAMPLING);
        let http = build_http_client().unwrap();
        let mut events = Vec::new();
        let outcome = stream_chat(&http, endpoint, &request, cancel, |event| {
            on_event(&event);
            events.push(event);
        })
        .await;
        (events, outcome)
    }

    async fn run_plain(endpoint: &str) -> (Vec<ChatEvent>, Result<StreamOutcome, ChatError>) {
        run(endpoint, &CancellationToken::new(), |_| {}).await
    }

    #[tokio::test]
    async fn stream_emite_deltas_en_orden_y_termina() {
        let server = sse_server(stream_reply(reference(), End::Close)).await;
        let (events, outcome) = run_plain(&server.endpoint()).await;
        assert_eq!(events, vec![delta("Ho"), delta("la")]);
        assert_eq!(outcome, Ok(completed_stop()));
    }

    #[tokio::test]
    async fn stream_tolera_cortes_a_mitad_de_evento() {
        let chunks = reference().concat().chunks(3).map(<[u8]>::to_vec).collect();
        let server = sse_server(stream_reply(chunks, End::Close)).await;
        let (events, outcome) = run_plain(&server.endpoint()).await;
        assert_eq!(events, vec![delta("Ho"), delta("la")]);
        assert_eq!(outcome, Ok(completed_stop()));
    }

    #[tokio::test]
    async fn servidor_recibe_el_cuerpo_esperado() {
        let server = sse_server(stream_reply(reference(), End::Close)).await;
        let history = [
            message(Role::User, "Hola"),
            message(Role::Assistant, "Qué tal"),
        ];
        let request = build_request(Some("Sé breve"), &history, SAMPLING);
        let http = build_http_client().unwrap();
        let cancel = CancellationToken::new();
        stream_chat(&http, &server.endpoint(), &request, &cancel, |_| {})
            .await
            .unwrap();

        let captured = server.request.await.unwrap();
        assert_eq!(
            captured.request_line(),
            "POST /v1/chat/completions HTTP/1.1"
        );
        assert_eq!(captured.header("content-type"), Some("application/json"));
        let text = String::from_utf8(captured.body.clone()).unwrap();
        assert!(text.contains("\"temperature\":0.3"), "{text}");
        assert!(text.contains("\"top_p\":0.8"), "{text}");
        let sent: serde_json::Value = serde_json::from_slice(&captured.body).unwrap();
        let expected: serde_json::Value =
            serde_json::from_str(&serde_json::to_string(&request).unwrap()).unwrap();
        assert_eq!(sent, expected);
    }

    #[tokio::test]
    async fn stream_reenvia_razonamiento() {
        let chunks = vec![reasoning("r"), content("a"), done()];
        let server = sse_server(stream_reply(chunks, End::Close)).await;
        let (events, outcome) = run_plain(&server.endpoint()).await;
        let reasoning = ChatEvent::Reasoning {
            content: "r".into(),
        };
        assert_eq!(events, vec![reasoning, delta("a")]);
        assert_eq!(
            outcome,
            Ok(StreamOutcome::Completed {
                finish_reason: None,
                timings: None
            })
        );
    }

    #[tokio::test]
    async fn stream_entrega_timings_en_completed() {
        let chunks = vec![
            content("Ho"),
            content("la"),
            finish_stop_with_timings(),
            done(),
        ];
        let server = sse_server(stream_reply(chunks, End::Close)).await;
        let (events, outcome) = run_plain(&server.endpoint()).await;
        assert_eq!(events, vec![delta("Ho"), delta("la")]);
        assert_eq!(outcome, Ok(completed_with_timings()));
    }

    #[tokio::test]
    async fn stream_timings_en_trozo_aparte() {
        let separate = data(&format!(r#"{{"choices":[],{TIMINGS_JSON}}}"#));
        let chunks = vec![content("Ho"), finish_stop(), separate, done()];
        let server = sse_server(stream_reply(chunks, End::Close)).await;
        let (_, outcome) = run_plain(&server.endpoint()).await;
        assert_eq!(outcome, Ok(completed_with_timings()));
    }

    #[tokio::test]
    async fn eof_tras_finish_reason_conserva_timings() {
        let chunks = vec![content("Ho"), finish_stop_with_timings()];
        let server = sse_server(stream_reply(chunks, End::Close)).await;
        let (_, outcome) = run_plain(&server.endpoint()).await;
        assert_eq!(outcome, Ok(completed_with_timings()));
    }

    #[tokio::test]
    async fn stream_ignora_comentarios_sse() {
        let chunks = vec![
            b": ping\n\n".to_vec(),
            content("Ho"),
            b": ping\n\n".to_vec(),
            content("la"),
            finish_stop(),
            done(),
        ];
        let server = sse_server(stream_reply(chunks, End::Close)).await;
        let (events, outcome) = run_plain(&server.endpoint()).await;
        assert_eq!(events, vec![delta("Ho"), delta("la")]);
        assert_eq!(outcome, Ok(completed_stop()));
    }

    #[tokio::test]
    async fn cancelar_cierra_la_conexion_y_devuelve_cancelled() {
        let server = sse_server(stream_reply(vec![content("Ho")], End::AwaitClientEof)).await;
        let cancel = CancellationToken::new();
        let (events, outcome) = run(&server.endpoint(), &cancel, |_| cancel.cancel()).await;
        assert_eq!(events, vec![delta("Ho")]);
        assert_eq!(outcome, Ok(StreamOutcome::Cancelled));
        server.client_eof.await.unwrap();
    }

    #[tokio::test]
    async fn cancelar_antes_de_enviar_no_hace_peticion() {
        let mut server = sse_server(stream_reply(reference(), End::Close)).await;
        let cancel = CancellationToken::new();
        cancel.cancel();
        let (events, outcome) = run(&server.endpoint(), &cancel, |_| {}).await;
        assert!(events.is_empty());
        assert_eq!(outcome, Ok(StreamOutcome::Cancelled));
        assert_eq!(server.request.try_recv().unwrap_err(), TryRecvError::Empty);
    }

    #[tokio::test]
    async fn stream_cortado_sin_done_es_interrumpido() {
        let chunks = vec![content("Ho"), content("la")];
        let server = sse_server(stream_reply(chunks, End::Close)).await;
        let (events, outcome) = run_plain(&server.endpoint()).await;
        assert_eq!(events, vec![delta("Ho"), delta("la")]);
        assert_eq!(outcome, Err(ChatError::Interrupted));
    }

    #[tokio::test]
    async fn eof_tras_finish_reason_es_completado() {
        let chunks = vec![content("Ho"), finish_stop()];
        let server = sse_server(stream_reply(chunks, End::Close)).await;
        let (events, outcome) = run_plain(&server.endpoint()).await;
        assert_eq!(events, vec![delta("Ho")]);
        assert_eq!(outcome, Ok(completed_stop()));
    }

    #[tokio::test]
    async fn evento_error_es_error_de_servidor() {
        let chunks = vec![content("Ho"), data(r#"{"error":{"message":"X"}}"#)];
        let server = sse_server(stream_reply(chunks, End::Close)).await;
        let (events, outcome) = run_plain(&server.endpoint()).await;
        assert_eq!(events, vec![delta("Ho")]);
        assert_eq!(outcome, Err(ChatError::Server("X".into())));
    }

    #[tokio::test]
    async fn http_400_es_error_http() {
        let body =
            r#"{"error":{"code":400,"message":"exceeds context","type":"invalid_request_error"}}"#;
        let server = sse_server(Reply::Fixed {
            status: 400,
            body: body.into(),
        })
        .await;
        let (events, outcome) = run_plain(&server.endpoint()).await;
        assert!(events.is_empty());
        assert_eq!(
            outcome,
            Err(ChatError::Http {
                status: 400,
                message: "exceeds context".into()
            })
        );
    }

    #[tokio::test]
    async fn http_500_sin_json() {
        let server = sse_server(Reply::Fixed {
            status: 500,
            body: "oops".into(),
        })
        .await;
        let (_, outcome) = run_plain(&server.endpoint()).await;
        assert_eq!(
            outcome,
            Err(ChatError::Http {
                status: 500,
                message: "oops".into()
            })
        );
    }

    #[tokio::test]
    async fn conexion_rechazada_es_error_de_conexion() {
        let endpoint = format!("http://127.0.0.1:{}/v1", closed_port());
        let (events, outcome) = run_plain(&endpoint).await;
        assert!(events.is_empty());
        assert!(matches!(outcome, Err(ChatError::Connect(_))), "{outcome:?}");
    }

    #[tokio::test]
    async fn trozo_json_mal_formado_es_error_de_protocolo() {
        let server = sse_server(stream_reply(vec![data("{roto")], End::Close)).await;
        let (_, outcome) = run_plain(&server.endpoint()).await;
        assert!(
            matches!(outcome, Err(ChatError::Protocol(_))),
            "{outcome:?}"
        );
    }
}
