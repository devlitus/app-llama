//! Servidor SSE mínimo para los tests del cliente de chat.

use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::oneshot;

/// Lo que el servidor de test responde a la única petición que atiende.
pub enum Reply {
    /// `200` con `Transfer-Encoding: chunked`: un trozo HTTP por elemento.
    Stream { chunks: Vec<Vec<u8>>, end: End },
    /// Estado y cuerpo fijos, para los casos de error HTTP.
    Fixed { status: u16, body: String },
}

/// Cómo termina un `Reply::Stream` tras el último trozo.
#[derive(Clone, Copy)]
pub enum End {
    /// Cierra el socket.
    Close,
    /// Mantiene la conexión abierta hasta que el cliente la cierra.
    AwaitClientEof,
}

#[derive(Debug)]
pub struct CapturedRequest {
    pub head: String,
    pub body: Vec<u8>,
}

impl CapturedRequest {
    pub fn request_line(&self) -> &str {
        self.head.lines().next().unwrap_or_default()
    }

    pub fn header(&self, name: &str) -> Option<&str> {
        self.head.lines().skip(1).find_map(|line| {
            let (key, value) = line.split_once(':')?;
            key.eq_ignore_ascii_case(name).then(|| value.trim())
        })
    }
}

pub struct SseServer {
    port: u16,
    pub request: oneshot::Receiver<CapturedRequest>,
    /// Se resuelve cuando el servidor lee EOF del cliente.
    pub client_eof: oneshot::Receiver<()>,
    _task: AbortOnDrop,
}

impl SseServer {
    pub fn endpoint(&self) -> String {
        format!("http://127.0.0.1:{}/v1", self.port)
    }
}

/// Aparte de `SseServer` para poder mover sus receptores fuera.
struct AbortOnDrop(tokio::task::JoinHandle<()>);

impl Drop for AbortOnDrop {
    fn drop(&mut self) {
        self.0.abort();
    }
}

pub async fn sse_server(reply: Reply) -> SseServer {
    let listener = TcpListener::bind("127.0.0.1:0")
        .await
        .expect("puerto efímero");
    let port = listener.local_addr().expect("dirección local").port();
    let (request_tx, request) = oneshot::channel();
    let (eof_tx, client_eof) = oneshot::channel();
    let task = tokio::spawn(async move {
        let Ok((mut stream, _)) = listener.accept().await else {
            return;
        };
        let Some(captured) = read_request(&mut stream).await else {
            return;
        };
        let _ = request_tx.send(captured);
        serve(&mut stream, reply, eof_tx).await;
    });
    SseServer {
        port,
        request,
        client_eof,
        _task: AbortOnDrop(task),
    }
}

async fn serve(stream: &mut TcpStream, reply: Reply, eof_tx: oneshot::Sender<()>) {
    match reply {
        Reply::Fixed { status, body } => {
            let response = format!(
                "HTTP/1.1 {status} Test\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            );
            let _ = stream.write_all(response.as_bytes()).await;
            let _ = stream.shutdown().await;
        }
        Reply::Stream { chunks, end } => {
            let head = "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\n\
                        Transfer-Encoding: chunked\r\n\r\n";
            let _ = stream.write_all(head.as_bytes()).await;
            for chunk in chunks {
                if write_chunk(stream, &chunk).await.is_err() {
                    return;
                }
            }
            match end {
                End::Close => {
                    let _ = stream.write_all(b"0\r\n\r\n").await;
                    let _ = stream.shutdown().await;
                }
                End::AwaitClientEof => {
                    wait_for_eof(stream).await;
                    let _ = eof_tx.send(());
                }
            }
        }
    }
}

async fn write_chunk(stream: &mut TcpStream, chunk: &[u8]) -> std::io::Result<()> {
    stream
        .write_all(format!("{:x}\r\n", chunk.len()).as_bytes())
        .await?;
    stream.write_all(chunk).await?;
    stream.write_all(b"\r\n").await?;
    stream.flush().await
}

async fn wait_for_eof(stream: &mut TcpStream) {
    let mut buffer = [0u8; 64];
    while matches!(stream.read(&mut buffer).await, Ok(read) if read > 0) {}
}

async fn read_request(stream: &mut TcpStream) -> Option<CapturedRequest> {
    let mut received = Vec::new();
    let mut buffer = [0u8; 1024];
    let head_end = loop {
        if let Some(position) = received.windows(4).position(|window| window == b"\r\n\r\n") {
            break position + 4;
        }
        let read = stream.read(&mut buffer).await.ok()?;
        if read == 0 {
            return None;
        }
        received.extend_from_slice(&buffer[..read]);
    };
    let head = String::from_utf8_lossy(&received[..head_end]).into_owned();
    let mut captured = CapturedRequest {
        head,
        body: received[head_end..].to_vec(),
    };
    let length: usize = captured
        .header("content-length")
        .and_then(|value| value.parse().ok())
        .unwrap_or(0);
    while captured.body.len() < length {
        let read = stream.read(&mut buffer).await.ok()?;
        if read == 0 {
            return None;
        }
        captured.body.extend_from_slice(&buffer[..read]);
    }
    Some(captured)
}
