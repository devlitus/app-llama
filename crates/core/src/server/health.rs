//! Sonda de salud de llama-server (`GET /health`).
use std::time::Duration;

use async_trait::async_trait;
use serde_json::Value;

const PROBE_TIMEOUT: Duration = Duration::from_secs(2);

/// Estado que llama-server declara a través de `/health`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum HealthStatus {
    Ready,
    Loading,
    Failed(String),
}

/// Resultado de una sonda: respuesta del servidor o ausencia de respuesta.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ProbeResult {
    Status(HealthStatus),
    Unreachable,
}

/// Interpreta la respuesta de `/health`.
pub fn parse_health(status: u16, body: &str) -> HealthStatus {
    match status {
        200 => HealthStatus::Ready,
        503 => HealthStatus::Loading,
        code => HealthStatus::Failed(error_message(body).unwrap_or_else(|| format!("HTTP {code}"))),
    }
}

fn error_message(body: &str) -> Option<String> {
    let json: Value = serde_json::from_str(body).ok()?;
    json.get("error")?
        .get("message")?
        .as_str()
        .map(str::to_owned)
}

#[async_trait]
pub trait HealthProbe: Send + Sync {
    async fn probe(&self, port: u16) -> ProbeResult;
}

pub struct HttpHealthProbe {
    client: reqwest::Client,
}

impl HttpHealthProbe {
    /// El cliente ignora el proxy del sistema para que no intercepte `127.0.0.1`.
    pub fn new() -> Result<Self, reqwest::Error> {
        let client = reqwest::Client::builder()
            .no_proxy()
            .timeout(PROBE_TIMEOUT)
            .build()?;
        Ok(Self { client })
    }
}

#[async_trait]
impl HealthProbe for HttpHealthProbe {
    async fn probe(&self, port: u16) -> ProbeResult {
        let Ok(response) = self
            .client
            .get(format!("http://127.0.0.1:{port}/health"))
            .send()
            .await
        else {
            return ProbeResult::Unreachable;
        };
        let status = response.status().as_u16();
        let body = response.text().await.unwrap_or_default();
        ProbeResult::Status(parse_health(status, &body))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use wiremock::matchers::{method, path};
    use wiremock::{Mock, MockServer, ResponseTemplate};

    const LOADING_BODY: &str =
        r#"{"error":{"code":503,"message":"Loading model","type":"unavailable_error"}}"#;

    #[test]
    fn health_200_ok() {
        assert_eq!(
            parse_health(200, r#"{"status": "ok"}"#),
            HealthStatus::Ready
        );
    }

    #[test]
    fn health_200_cuerpo_vacio() {
        assert_eq!(parse_health(200, ""), HealthStatus::Ready);
    }

    #[test]
    fn health_503_cargando() {
        assert_eq!(parse_health(503, LOADING_BODY), HealthStatus::Loading);
    }

    #[test]
    fn health_503_sin_cuerpo() {
        assert_eq!(parse_health(503, ""), HealthStatus::Loading);
    }

    #[test]
    fn health_500_con_mensaje() {
        let body = r#"{"error":{"code":500,"message":"boom","type":"server_error"}}"#;
        assert_eq!(parse_health(500, body), HealthStatus::Failed("boom".into()));
    }

    #[test]
    fn health_404_sin_json() {
        assert_eq!(
            parse_health(404, "not found"),
            HealthStatus::Failed("HTTP 404".into())
        );
    }

    async fn probe_against(server: &MockServer) -> ProbeResult {
        HttpHealthProbe::new()
            .unwrap()
            .probe(server.address().port())
            .await
    }

    async fn server_answering(status: u16, body: &str) -> MockServer {
        let server = MockServer::start().await;
        Mock::given(method("GET"))
            .and(path("/health"))
            .respond_with(ResponseTemplate::new(status).set_body_string(body))
            .mount(&server)
            .await;
        server
    }

    #[tokio::test]
    async fn sonda_contra_servidor_local_listo() {
        let server = server_answering(200, r#"{"status":"ok"}"#).await;
        assert_eq!(
            probe_against(&server).await,
            ProbeResult::Status(HealthStatus::Ready)
        );
    }

    #[tokio::test]
    async fn sonda_contra_servidor_local_cargando() {
        let server = server_answering(503, LOADING_BODY).await;
        assert_eq!(
            probe_against(&server).await,
            ProbeResult::Status(HealthStatus::Loading)
        );
    }

    #[tokio::test]
    async fn sonda_pide_la_ruta_health() {
        let server = MockServer::start().await;
        Mock::given(method("GET"))
            .and(path("/health"))
            .respond_with(ResponseTemplate::new(200))
            .expect(1)
            .mount(&server)
            .await;
        probe_against(&server).await;
        server.verify().await;
    }

    #[tokio::test]
    async fn sonda_puerto_cerrado() {
        let port = {
            let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
            listener.local_addr().unwrap().port()
        };
        let probe = HttpHealthProbe::new().unwrap();
        assert_eq!(probe.probe(port).await, ProbeResult::Unreachable);
    }
}
