//! Tabla de `general.file_type` (`enum llama_ftype`) a etiqueta de cuantización.

/// `None` para los valores retirados (4, 5, 6, 33-35), `GUESSED` (1024) y los
/// posteriores a la tabla.
pub fn file_type_label(file_type: u32) -> Option<&'static str> {
    Some(match file_type {
        0 => "F32",
        1 => "F16",
        2 => "Q4_0",
        3 => "Q4_1",
        7 => "Q8_0",
        8 => "Q5_0",
        9 => "Q5_1",
        10 => "Q2_K",
        11 => "Q3_K_S",
        12 => "Q3_K_M",
        13 => "Q3_K_L",
        14 => "Q4_K_S",
        15 => "Q4_K_M",
        16 => "Q5_K_S",
        17 => "Q5_K_M",
        18 => "Q6_K",
        19 => "IQ2_XXS",
        20 => "IQ2_XS",
        21 => "Q2_K_S",
        22 => "IQ3_XS",
        23 => "IQ3_XXS",
        24 => "IQ1_S",
        25 => "IQ4_NL",
        26 => "IQ3_S",
        27 => "IQ3_M",
        28 => "IQ2_S",
        29 => "IQ2_M",
        30 => "IQ4_XS",
        31 => "IQ1_M",
        32 => "BF16",
        36 => "TQ1_0",
        37 => "TQ2_0",
        38 => "MXFP4_MOE",
        39 => "NVFP4",
        40 => "Q1_0",
        41 => "Q2_0",
        42 => "F8_E4M3",
        _ => return None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn file_type_conocidos() {
        let table = [
            (0, "F32"),
            (1, "F16"),
            (7, "Q8_0"),
            (15, "Q4_K_M"),
            (18, "Q6_K"),
            (19, "IQ2_XXS"),
            (30, "IQ4_XS"),
            (32, "BF16"),
            (38, "MXFP4_MOE"),
            (42, "F8_E4M3"),
        ];
        for (file_type, label) in table {
            assert_eq!(file_type_label(file_type), Some(label), "tipo {file_type}");
        }
    }

    #[test]
    fn file_type_retirados_o_desconocidos() {
        for file_type in [4, 5, 6, 33, 34, 35, 43, 1024] {
            assert_eq!(file_type_label(file_type), None, "tipo {file_type}");
        }
    }

    #[test]
    fn file_type_cubre_toda_la_tabla_del_plan() {
        let labels = [
            (2, "Q4_0"),
            (3, "Q4_1"),
            (8, "Q5_0"),
            (9, "Q5_1"),
            (10, "Q2_K"),
            (11, "Q3_K_S"),
            (12, "Q3_K_M"),
            (13, "Q3_K_L"),
            (14, "Q4_K_S"),
            (16, "Q5_K_S"),
            (17, "Q5_K_M"),
            (20, "IQ2_XS"),
            (21, "Q2_K_S"),
            (22, "IQ3_XS"),
            (23, "IQ3_XXS"),
            (24, "IQ1_S"),
            (25, "IQ4_NL"),
            (26, "IQ3_S"),
            (27, "IQ3_M"),
            (28, "IQ2_S"),
            (29, "IQ2_M"),
            (31, "IQ1_M"),
            (36, "TQ1_0"),
            (37, "TQ2_0"),
            (39, "NVFP4"),
            (40, "Q1_0"),
            (41, "Q2_0"),
        ];
        for (file_type, label) in labels {
            assert_eq!(file_type_label(file_type), Some(label), "tipo {file_type}");
        }
    }
}
