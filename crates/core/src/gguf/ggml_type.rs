//! Tamaño de bloque y de tipo de cada `enum ggml_type`, para calcular cuántos
//! bytes ocupa un tensor sin leerlo.
//!
//! Fuente (verificada el 2026-11-28 en la rama `master` de ggml-org/llama.cpp):
//! `ggml/include/ggml.h` (`enum ggml_type`, `GGML_TYPE_COUNT` = 44),
//! `ggml/src/ggml.c` (`type_traits[]`) y `ggml/src/ggml-common.h`.
//! Los ids no coinciden con los de `general.file_type` (`file_type.rs`).

const QK_K: u64 = 256;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum GgmlTypeLayout {
    /// Un bloque de `block_size` elementos ocupa `type_size` bytes.
    Known { block_size: u64, type_size: u64 },
    /// Tipo retirado (`blck_size = 0` en ggml): llama.cpp no carga ficheros que lo usen.
    Retired,
    /// Id fuera de la tabla: puede ser un tipo más nuevo que esta versión.
    Unknown,
}

const fn known(block_size: u64, type_size: u64) -> GgmlTypeLayout {
    GgmlTypeLayout::Known {
        block_size,
        type_size,
    }
}

pub fn ggml_type_layout(id: u32) -> GgmlTypeLayout {
    match id {
        0 => known(1, 4),       // F32
        1 => known(1, 2),       // F16
        2 => known(32, 18),     // Q4_0
        3 => known(32, 20),     // Q4_1
        6 => known(32, 22),     // Q5_0
        7 => known(32, 24),     // Q5_1
        8 => known(32, 34),     // Q8_0
        9 => known(32, 36),     // Q8_1
        10 => known(QK_K, 84),  // Q2_K
        11 => known(QK_K, 110), // Q3_K
        12 => known(QK_K, 144), // Q4_K
        13 => known(QK_K, 176), // Q5_K
        14 => known(QK_K, 210), // Q6_K
        15 => known(QK_K, 292), // Q8_K
        16 => known(QK_K, 66),  // IQ2_XXS
        17 => known(QK_K, 74),  // IQ2_XS
        18 => known(QK_K, 98),  // IQ3_XXS
        19 => known(QK_K, 50),  // IQ1_S
        20 => known(32, 18),    // IQ4_NL
        21 => known(QK_K, 110), // IQ3_S
        22 => known(QK_K, 82),  // IQ2_S
        23 => known(QK_K, 136), // IQ4_XS
        24 => known(1, 1),      // I8
        25 => known(1, 2),      // I16
        26 => known(1, 4),      // I32
        27 => known(1, 8),      // I64
        28 => known(1, 8),      // F64
        29 => known(QK_K, 56),  // IQ1_M
        30 => known(1, 2),      // BF16
        34 => known(QK_K, 54),  // TQ1_0
        35 => known(QK_K, 66),  // TQ2_0
        39 => known(32, 17),    // MXFP4
        40 => known(64, 36),    // NVFP4
        41 => known(128, 18),   // Q1_0
        42 => known(64, 18),    // Q2_0
        43 => known(1, 1),      // F8_E4M3
        4 | 5 | 31..=33 | 36..=38 => GgmlTypeLayout::Retired,
        _ => GgmlTypeLayout::Unknown,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tabla_ggml_con_literales() {
        let expected = [
            (0, known(1, 4)),
            (1, known(1, 2)),
            (2, known(32, 18)),
            (3, known(32, 20)),
            (6, known(32, 22)),
            (7, known(32, 24)),
            (8, known(32, 34)),
            (9, known(32, 36)),
            (10, known(256, 84)),
            (11, known(256, 110)),
            (12, known(256, 144)),
            (13, known(256, 176)),
            (14, known(256, 210)),
            (15, known(256, 292)),
            (16, known(256, 66)),
            (17, known(256, 74)),
            (18, known(256, 98)),
            (19, known(256, 50)),
            (20, known(32, 18)),
            (21, known(256, 110)),
            (22, known(256, 82)),
            (23, known(256, 136)),
            (24, known(1, 1)),
            (25, known(1, 2)),
            (26, known(1, 4)),
            (27, known(1, 8)),
            (28, known(1, 8)),
            (29, known(256, 56)),
            (30, known(1, 2)),
            (34, known(256, 54)),
            (35, known(256, 66)),
            (39, known(32, 17)),
            (40, known(64, 36)),
            (41, known(128, 18)),
            (42, known(64, 18)),
            (43, known(1, 1)),
        ];
        for (id, layout) in expected {
            assert_eq!(ggml_type_layout(id), layout, "id {id}");
        }
    }

    #[test]
    fn tipos_ggml_retirados() {
        for id in [4, 5, 31, 32, 33, 36, 37, 38] {
            assert_eq!(ggml_type_layout(id), GgmlTypeLayout::Retired, "id {id}");
        }
    }

    #[test]
    fn tipos_ggml_desconocidos() {
        for id in [44, 1000, u32::MAX] {
            assert_eq!(ggml_type_layout(id), GgmlTypeLayout::Unknown, "id {id}");
        }
    }

    #[test]
    fn tabla_ggml_cubre_los_44_ids() {
        let layouts: Vec<_> = (0..44).map(ggml_type_layout).collect();
        let retired = layouts.iter().filter(|l| **l == GgmlTypeLayout::Retired);
        let unknown = layouts.iter().filter(|l| **l == GgmlTypeLayout::Unknown);
        assert_eq!(retired.count(), 8);
        assert_eq!(unknown.count(), 0);
        let known = layouts
            .iter()
            .filter(|l| matches!(l, GgmlTypeLayout::Known { .. }));
        assert_eq!(known.count(), 36);
    }
}
