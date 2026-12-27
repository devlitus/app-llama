//! Detección de puerto ocupado y sugerencia de un puerto alternativo.
use std::io;
use std::net::{Ipv4Addr, SocketAddr, TcpListener};

use socket2::{Domain, Socket, Type};

const SUGGESTION_RANGE: u32 = 20;

pub trait PortChecker: Send + Sync {
    fn is_free(&self, port: u16) -> bool;
}

/// Comprueba el puerto enlazándolo en el bucle local y en el comodín.
pub struct TcpPortChecker;

impl PortChecker for TcpPortChecker {
    fn is_free(&self, port: u16) -> bool {
        // En Windows y macOS un bind a 127.0.0.1 convive con un proceso que
        // escucha en 0.0.0.0, así que hay que probar ambas direcciones.
        TcpListener::bind((Ipv4Addr::LOCALHOST, port)).is_ok()
            && bound_without_listening(Ipv4Addr::UNSPECIFIED, port).is_ok()
    }
}

/// Enlaza el puerto sin `listen`: escuchar fuera del bucle local hace que el
/// Firewall de Windows pida permiso al usuario.
fn bound_without_listening(address: Ipv4Addr, port: u16) -> io::Result<Socket> {
    let socket = Socket::new(Domain::IPV4, Type::STREAM, None)?;
    // Como `std`: sin esto, las conexiones en TIME_WAIT dan el puerto por
    // ocupado. Solo en Unix, porque en Windows permite compartir un puerto en
    // uso y rompería la detección.
    #[cfg(unix)]
    socket.set_reuse_address(true)?;
    socket.bind(&SocketAddr::from((address, port)).into())?;
    Ok(socket)
}

/// Primer puerto libre entre `start + 1` y `start + 20`, sin pasar de 65535.
pub fn suggest_free_port(start: u16, checker: &dyn PortChecker) -> Option<u16> {
    let first = u32::from(start) + 1;
    let last = u32::from(start) + SUGGESTION_RANGE;
    // `try_from` corta el recorrido al pasar de 65535 sin desbordar.
    (first..=last)
        .map_while(|port| u16::try_from(port).ok())
        .find(|&port| checker.is_free(port))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;
    use std::net::TcpStream;
    use std::sync::Mutex;

    struct FakeChecker {
        busy: Option<HashSet<u16>>,
        queried: Mutex<Vec<u16>>,
    }

    impl FakeChecker {
        fn busy(ports: &[u16]) -> Self {
            Self {
                busy: Some(ports.iter().copied().collect()),
                queried: Mutex::new(Vec::new()),
            }
        }

        fn all_busy() -> Self {
            Self {
                busy: None,
                queried: Mutex::new(Vec::new()),
            }
        }

        fn queried(&self) -> Vec<u16> {
            self.queried.lock().map(|q| q.clone()).unwrap_or_default()
        }
    }

    impl PortChecker for FakeChecker {
        fn is_free(&self, port: u16) -> bool {
            if let Ok(mut queried) = self.queried.lock() {
                queried.push(port);
            }
            self.busy.as_ref().is_some_and(|b| !b.contains(&port))
        }
    }

    fn listener() -> TcpListener {
        TcpListener::bind(("127.0.0.1", 0)).expect("bind de test")
    }

    #[test]
    fn puerto_ocupado_se_detecta() {
        let held = listener();
        let port = held.local_addr().expect("addr").port();
        assert!(!TcpPortChecker.is_free(port));
    }

    #[test]
    fn puerto_ocupado_en_todas_las_interfaces_se_detecta() {
        let held = TcpListener::bind(("0.0.0.0", 0)).expect("bind de test");
        let port = held.local_addr().expect("addr").port();
        assert!(!TcpPortChecker.is_free(port));
    }

    #[test]
    fn puerto_liberado_esta_libre() {
        let held = listener();
        let port = held.local_addr().expect("addr").port();
        drop(held);
        assert!(TcpPortChecker.is_free(port));
    }

    // En Windows el bind no distingue TIME_WAIT: solo Unix puede regresar.
    #[cfg(unix)]
    #[test]
    fn puerto_con_conexiones_en_time_wait_esta_libre() {
        use std::io::Read;

        let held = listener();
        let port = held.local_addr().expect("addr").port();
        let mut client = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).expect("conexión de test");
        let (server_side, _) = held.accept().expect("accept de test");
        // Quien cierra primero se queda en TIME_WAIT: tiene que ser el servidor.
        drop(server_side);
        assert_eq!(client.read(&mut [0]).expect("EOF de test"), 0);
        drop(client);
        drop(held);
        assert!(TcpPortChecker.is_free(port));
    }

    #[test]
    fn reserva_sin_escuchar_no_acepta_conexiones() {
        let reserved = bound_without_listening(Ipv4Addr::UNSPECIFIED, 0).expect("reserva de test");
        let port = reserved
            .local_addr()
            .expect("addr")
            .as_socket()
            .expect("addr IP")
            .port();
        assert!(TcpStream::connect((Ipv4Addr::LOCALHOST, port)).is_err());
    }

    #[test]
    fn reserva_sin_escuchar_choca_con_un_oyente() {
        let held = TcpListener::bind(("0.0.0.0", 0)).expect("bind de test");
        let port = held.local_addr().expect("addr").port();
        let error = bound_without_listening(Ipv4Addr::UNSPECIFIED, port)
            .expect_err("el puerto está ocupado");
        assert_eq!(error.kind(), io::ErrorKind::AddrInUse);
    }

    #[test]
    fn sugiere_el_siguiente_libre() {
        let checker = FakeChecker::busy(&[8081, 8082]);
        assert_eq!(suggest_free_port(8080, &checker), Some(8083));
        assert_eq!(checker.queried(), vec![8081, 8082, 8083]);
    }

    #[test]
    fn sin_puertos_libres_en_rango() {
        let checker = FakeChecker::all_busy();
        assert_eq!(suggest_free_port(8080, &checker), None);
        assert_eq!(checker.queried(), (8081..=8100).collect::<Vec<u16>>());
    }

    #[test]
    fn no_desborda_en_65535() {
        let checker = FakeChecker::all_busy();
        assert_eq!(suggest_free_port(65530, &checker), None);
        assert_eq!(checker.queried(), (65531..=65535).collect::<Vec<u16>>());
    }

    #[test]
    fn el_puerto_inicial_no_se_sugiere() {
        let checker = FakeChecker::busy(&[]);
        assert_eq!(suggest_free_port(8080, &checker), Some(8081));
    }

    #[test]
    fn el_ultimo_puerto_del_rango_es_valido() {
        let busy: Vec<u16> = (8081..=8099).collect();
        let checker = FakeChecker::busy(&busy);
        assert_eq!(suggest_free_port(8080, &checker), Some(8100));
    }
}
