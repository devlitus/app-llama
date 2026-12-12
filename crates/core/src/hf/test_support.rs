//! Utilidades compartidas por los tests del módulo `hf`.
use reqwest::Url;

/// URL base de un puerto en el que nadie escucha. `MockServer` devuelve el
/// puerto a un pool y sigue escuchando, así que no sirve para simular un
/// rechazo de conexión.
pub(crate) fn closed_port_base() -> Url {
    let port = crate::download::test_support::closed_port();
    Url::parse(&format!("http://127.0.0.1:{port}/")).unwrap()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn closed_port_base_rechaza_conexion() {
        let base = closed_port_base();
        let host = base.host_str().unwrap();
        let port = base.port().unwrap();
        assert!(std::net::TcpStream::connect((host, port)).is_err());
    }
}
