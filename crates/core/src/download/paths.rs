use std::path::{Path, PathBuf};

use super::error::DownloadError;

/// Une `relative` (una ruta de HF, siempre con `/`) a `base` rechazando todo
/// lo que pueda escapar de `base`.
pub fn safe_join(base: &Path, relative: &str) -> Result<PathBuf, DownloadError> {
    if relative.is_empty() || relative.contains('\\') {
        return Err(DownloadError::UnsafePath);
    }
    relative
        .split('/')
        .try_fold(base.to_path_buf(), |path, component| {
            if is_safe_component(component) {
                Ok(path.join(component))
            } else {
                Err(DownloadError::UnsafePath)
            }
        })
}

/// Regla mínima para ubicar en disco una ruta ya guardada: solo rechaza lo que
/// puede escapar de `base`. A diferencia de `safe_join`, admite nombres que
/// Windows no admite, para poder limpiar unidades creadas antes de esas reglas.
pub(crate) fn join_without_traversal(base: &Path, relative: &str) -> Option<PathBuf> {
    if relative.is_empty() || relative.contains('\\') {
        return None;
    }
    relative
        .split('/')
        .try_fold(base.to_path_buf(), |path, component| {
            is_traversal_free(component).then(|| path.join(component))
        })
}

// Los dos puntos cubren los prefijos de unidad (`Path::join("C:x")` sustituye la
// base en Windows) y los flujos alternativos de NTFS.
fn is_traversal_free(component: &str) -> bool {
    !matches!(component, "" | "." | "..") && !component.contains(':')
}

// Se rechaza en todas las plataformas lo que Windows no admite: así el resultado
// es el mismo en Windows y macOS, no fallan tarde al crear el fichero y no hay
// colisiones con `dest_key`, que recorta puntos y espacios finales.
fn is_safe_component(component: &str) -> bool {
    is_traversal_free(component)
        && !ends_with_dot_or_space(component)
        && !has_forbidden_char(component)
        && !is_reserved_windows_name(component)
}

fn ends_with_dot_or_space(component: &str) -> bool {
    component.ends_with(['.', ' '])
}

fn has_forbidden_char(component: &str) -> bool {
    component
        .chars()
        .any(|c| c.is_ascii_control() || matches!(c, '<' | '>' | '"' | '|' | '?' | '*'))
}

fn is_reserved_windows_name(component: &str) -> bool {
    let stem = component.split('.').next().unwrap_or_default().trim_end();
    let upper = stem.to_uppercase();
    matches!(upper.as_str(), "CON" | "PRN" | "AUX" | "NUL") || is_numbered_device(&upper)
}

fn is_numbered_device(upper: &str) -> bool {
    ["COM", "LPT"].iter().any(|prefix| {
        upper.strip_prefix(prefix).is_some_and(|n| {
            matches!(
                n,
                "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "¹" | "²" | "³"
            )
        })
    })
}

/// Ruta del fichero parcial: añade `.part` al nombre completo.
pub fn part_path(final_path: &Path) -> PathBuf {
    let mut name = final_path.as_os_str().to_os_string();
    name.push(".part");
    PathBuf::from(name)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn unsafe_path(relative: &str) -> bool {
        matches!(
            safe_join(Path::new("base"), relative),
            Err(DownloadError::UnsafePath)
        )
    }

    #[test]
    fn safe_join_ruta_simple() {
        let tmp = tempfile::TempDir::new().unwrap();
        let joined = safe_join(tmp.path(), "a/b.gguf").unwrap();
        assert_eq!(joined, tmp.path().join("a").join("b.gguf"));
    }

    #[test]
    fn safe_join_rechaza_padre() {
        assert!(unsafe_path("../x.gguf"));
    }

    #[test]
    fn safe_join_rechaza_padre_intermedio() {
        assert!(unsafe_path("a/../../x"));
    }

    #[test]
    fn safe_join_rechaza_punto() {
        assert!(unsafe_path("./x.gguf"));
        assert!(unsafe_path("a/./x.gguf"));
    }

    #[test]
    fn safe_join_rechaza_absoluta() {
        assert!(unsafe_path("/etc/x"));
        assert!(unsafe_path("C:\\x"));
        assert!(unsafe_path("C:x"));
    }

    #[test]
    fn safe_join_rechaza_barra_invertida() {
        assert!(unsafe_path("a\\b.gguf"));
    }

    #[test]
    fn safe_join_rechaza_vacia() {
        assert!(unsafe_path(""));
        assert!(unsafe_path("a//b"));
    }

    fn accepted(relative: &str) -> bool {
        let base = Path::new("base");
        safe_join(base, relative).is_ok_and(|joined| {
            joined
                == relative
                    .split('/')
                    .fold(base.to_path_buf(), |p, c| p.join(c))
        })
    }

    #[test]
    fn safe_join_rechaza_reservados_windows() {
        for name in [
            "CON.gguf",
            "con.gguf",
            "nul",
            "Q8/COM1.gguf",
            "LPT9.x.gguf",
            "COM0.gguf",
            "COM¹.gguf",
            "lpt³.gguf",
            "aux .gguf",
            "PRN",
        ] {
            assert!(unsafe_path(name), "{name}");
        }
    }

    #[test]
    fn safe_join_acepta_nombres_parecidos_a_reservados() {
        for name in [
            "CONSOLE.gguf",
            "COM10.gguf",
            "xcon.gguf",
            "con-x.gguf",
            "LPT.gguf",
            "nul_q4.gguf",
        ] {
            assert!(accepted(name), "{name}");
        }
    }

    #[test]
    fn safe_join_rechaza_punto_o_espacio_final() {
        for name in ["x.gguf.", "x.gguf ", "Q8_0./m.gguf", "Q8 /m.gguf"] {
            assert!(unsafe_path(name), "{name}");
        }
    }

    #[test]
    fn safe_join_rechaza_controles() {
        for name in [
            "a\tb.gguf",
            "a\nb.gguf",
            "a\rb.gguf",
            "a\u{0}b.gguf",
            "a\u{7f}b.gguf",
        ] {
            assert!(unsafe_path(name), "{name:?}");
        }
    }

    #[test]
    fn safe_join_rechaza_caracteres_prohibidos_en_windows() {
        for name in [
            "a<b.gguf",
            "a>b.gguf",
            "a\"b.gguf",
            "a|b.gguf",
            "a?b.gguf",
            "a*b.gguf",
        ] {
            assert!(unsafe_path(name), "{name}");
        }
    }

    #[test]
    fn safe_join_acepta_espacios_internos_y_no_ascii() {
        for name in ["a b.gguf", "Ñ.gguf", "m#1.gguf", "Q4 K/m.gguf"] {
            assert!(accepted(name), "{name}");
        }
    }

    fn joined(base: &Path, relative: &str) -> PathBuf {
        relative
            .split('/')
            .fold(base.to_path_buf(), |p, c| p.join(c))
    }

    #[test]
    fn sin_recorrido_acepta_nombres_que_d1_rechaza() {
        let base = Path::new("base");
        for name in [
            "a?b.gguf",
            "a*b.gguf",
            "CON.gguf",
            "x.gguf.",
            "Q8 /m.gguf",
            "a\tb.gguf",
            "Q4/a<b.gguf",
        ] {
            assert_eq!(
                join_without_traversal(base, name),
                Some(joined(base, name)),
                "{name:?}"
            );
        }
    }

    #[test]
    fn sin_recorrido_rechaza_recorrido() {
        for name in [
            "../m.gguf",
            "a/../m.gguf",
            "./m.gguf",
            "a/./m.gguf",
            "a//m.gguf",
            "m.gguf/",
            "/m.gguf",
            "",
            "a\\m.gguf",
            "C:m.gguf",
            "x/C:/m.gguf",
        ] {
            assert_eq!(
                join_without_traversal(Path::new("base"), name),
                None,
                "{name:?}"
            );
        }
    }

    #[test]
    fn part_path_anade_sufijo() {
        assert_eq!(
            part_path(Path::new("dir").join("m.gguf").as_path()),
            Path::new("dir").join("m.gguf.part")
        );
    }
}
