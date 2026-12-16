//! Caché de sesión con capacidad fija y desalojo del más antiguo (FIFO).
use std::collections::{HashMap, VecDeque};
use std::hash::Hash;
use std::sync::{Mutex, MutexGuard, PoisonError};

struct State<K, V> {
    entries: HashMap<K, V>,
    insertion_order: VecDeque<K>,
}

/// Sin reloj ni TTL: vive lo que dure la sesión. Reinsertar una clave
/// existente actualiza su valor pero no cambia su turno de desalojo.
pub struct BoundedCache<K, V> {
    capacity: usize,
    state: Mutex<State<K, V>>,
}

impl<K: Eq + Hash + Clone, V: Clone> BoundedCache<K, V> {
    pub fn new(capacity: usize) -> Self {
        Self {
            capacity,
            state: Mutex::new(State {
                entries: HashMap::new(),
                insertion_order: VecDeque::new(),
            }),
        }
    }

    pub fn get(&self, key: &K) -> Option<V> {
        self.lock().entries.get(key).cloned()
    }

    pub fn insert(&self, key: K, value: V) {
        if self.capacity == 0 {
            return;
        }
        let mut state = self.lock();
        if state.entries.insert(key.clone(), value).is_some() {
            return;
        }
        state.insertion_order.push_back(key);
        if state.entries.len() > self.capacity
            && let Some(oldest) = state.insertion_order.pop_front()
        {
            state.entries.remove(&oldest);
        }
    }

    fn lock(&self) -> MutexGuard<'_, State<K, V>> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cache_guarda_y_lee() {
        let cache = BoundedCache::new(2);
        cache.insert("a", 1);
        assert_eq!(cache.get(&"a"), Some(1));
    }

    #[test]
    fn cache_ausente() {
        let cache: BoundedCache<&str, i32> = BoundedCache::new(2);
        assert_eq!(cache.get(&"a"), None);
    }

    #[test]
    fn cache_desaloja_el_mas_antiguo() {
        let cache = BoundedCache::new(2);
        cache.insert("a", 1);
        cache.insert("b", 2);
        cache.insert("c", 3);
        assert_eq!(cache.get(&"a"), None);
        assert_eq!(cache.get(&"b"), Some(2));
        assert_eq!(cache.get(&"c"), Some(3));
    }

    #[test]
    fn cache_reinsertar_actualiza() {
        let cache = BoundedCache::new(2);
        cache.insert("a", 1);
        cache.insert("b", 2);
        cache.insert("a", 2);
        assert_eq!(cache.get(&"a"), Some(2));
        cache.insert("c", 3);
        assert_eq!(cache.get(&"a"), None);
        assert_eq!(cache.get(&"b"), Some(2));
        assert_eq!(cache.get(&"c"), Some(3));
    }

    #[test]
    fn cache_capacidad_cero() {
        let cache = BoundedCache::new(0);
        cache.insert("a", 1);
        assert_eq!(cache.get(&"a"), None);
    }

    #[test]
    fn cache_es_send_y_sync() {
        fn assert_send_sync<T: Send + Sync>() {}
        assert_send_sync::<BoundedCache<(String, String), String>>();
    }
}
