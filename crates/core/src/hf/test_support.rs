//! Utilidades compartidas por los tests del módulo `hf`.
use reqwest::Url;

use crate::download::test_support::ClosedPort;

/// URL base de un puerto en el que nadie escucha, junto al guard que lo
/// mantiene reservado: debe vivir hasta la última petición del test.
/// `MockServer` devuelve el puerto a un pool y sigue escuchando, así que no
/// sirve para simular un rechazo de conexión.
pub(crate) fn closed_port_base() -> (ClosedPort, Url) {
    let closed = ClosedPort::reserve();
    let base = Url::parse(&closed.url("/")).unwrap();
    (closed, base)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn closed_port_base_rechaza_conexion() {
        let (_closed, base) = closed_port_base();
        let host = base.host_str().unwrap();
        let port = base.port().unwrap();
        assert!(std::net::TcpStream::connect((host, port)).is_err());
    }
}
