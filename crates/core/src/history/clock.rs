use std::time::{SystemTime, UNIX_EPOCH};

/// Reloj de pared en milisegundos desde la época Unix (UTC), inyectable en los tests.
pub trait WallClock: Send + Sync {
    fn now_ms(&self) -> i64;
}

pub struct SystemWallClock;

impl WallClock for SystemWallClock {
    /// Devuelve 0 si el reloj del sistema está antes de la época.
    fn now_ms(&self) -> i64 {
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|elapsed| i64::try_from(elapsed.as_millis()).unwrap_or(i64::MAX))
            .unwrap_or(0)
    }
}

#[cfg(test)]
pub use fake::FakeWallClock;

#[cfg(test)]
mod fake {
    use std::sync::atomic::{AtomicI64, Ordering};

    use super::WallClock;

    pub struct FakeWallClock(AtomicI64);

    impl FakeWallClock {
        pub fn new(now_ms: i64) -> Self {
            Self(AtomicI64::new(now_ms))
        }

        pub fn set(&self, now_ms: i64) {
            self.0.store(now_ms, Ordering::SeqCst);
        }

        pub fn advance(&self, delta_ms: i64) {
            self.0.fetch_add(delta_ms, Ordering::SeqCst);
        }
    }

    impl WallClock for FakeWallClock {
        fn now_ms(&self) -> i64 {
            self.0.load(Ordering::SeqCst)
        }
    }

    #[test]
    fn reloj_falso_avanza_a_demanda() {
        let clock = FakeWallClock::new(1000);
        assert_eq!(clock.now_ms(), 1000);

        clock.advance(500);
        assert_eq!(clock.now_ms(), 1500);

        clock.set(42);
        assert_eq!(clock.now_ms(), 42);
    }
}
