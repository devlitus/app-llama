use tauri::{AppHandle, Manager, PhysicalPosition, PhysicalRect, PhysicalSize, Runtime};

pub(crate) fn exceeds_work_area(outer: PhysicalSize<u32>, work_area: PhysicalSize<u32>) -> bool {
    outer.width > work_area.width || outer.height > work_area.height
}

/// Rectángulo normal (el de «Restaurar») que se fija antes de maximizar.
#[derive(Debug, PartialEq)]
pub(crate) struct RestoreBounds {
    pub(crate) inner: PhysicalSize<u32>,
    pub(crate) position: PhysicalPosition<i32>,
}

pub(crate) fn window_frame(
    outer: PhysicalSize<u32>,
    inner: PhysicalSize<u32>,
) -> PhysicalSize<u32> {
    PhysicalSize::new(
        outer.width.saturating_sub(inner.width),
        outer.height.saturating_sub(inner.height),
    )
}

/// El 90 % de la longitud, redondeando hacia abajo y sin desbordar `u32`.
fn ninety_percent(length: u32) -> u32 {
    length - length / 10
}

/// Mitad del espacio sobrante, como desplazamiento desde el inicio del área útil.
/// Como mucho `u32::MAX / 2 == i32::MAX`, así que la conversión no falla nunca.
fn centering_offset(work: u32, target: u32) -> i32 {
    i32::try_from((work - target) / 2).unwrap_or(i32::MAX)
}

/// Rectángulo normal que ocupa el 90 % del área útil, centrado en ella. Devuelve `None` si
/// el área útil está vacía o si el exterior objetivo no deja área de cliente.
pub(crate) fn restore_bounds(
    work_area: &PhysicalRect<i32, u32>,
    frame: PhysicalSize<u32>,
) -> Option<RestoreBounds> {
    let work = work_area.size;
    if work.width == 0 || work.height == 0 {
        return None;
    }
    let outer = PhysicalSize::new(ninety_percent(work.width), ninety_percent(work.height));
    if outer.width <= frame.width || outer.height <= frame.height {
        return None;
    }
    Some(RestoreBounds {
        inner: PhysicalSize::new(outer.width - frame.width, outer.height - frame.height),
        position: PhysicalPosition::new(
            work_area
                .position
                .x
                .saturating_add(centering_offset(work.width, outer.width)),
            work_area
                .position
                .y
                .saturating_add(centering_offset(work.height, outer.height)),
        ),
    })
}

/// Tauri no ajusta la ventana al monitor: si no cabe, se maximiza para que la barra de
/// título quede visible. Antes se fija un rectángulo normal dentro del área útil: si no,
/// «Restaurar» devolvería la ventana a su tamaño original, fuera de la pantalla (#174).
/// Cualquier fallo de la API de ventana o de monitor se ignora.
pub(crate) fn fit_main_window<R: Runtime>(app: &AppHandle<R>) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let (Ok(Some(monitor)), Ok(outer)) = (window.current_monitor(), window.outer_size()) else {
        return;
    };
    let work_area = monitor.work_area();
    if !exceeds_work_area(outer, work_area.size) {
        return;
    }
    if let Ok(inner) = window.inner_size()
        && let Some(bounds) = restore_bounds(work_area, window_frame(outer, inner))
    {
        let _ = window.set_size(bounds.inner);
        let _ = window.set_position(bounds.position);
    }
    let _ = window.maximize();
}

#[cfg(test)]
mod tests {
    use super::*;

    const WINDOW: PhysicalSize<u32> = PhysicalSize::new(1616, 1039);

    #[test]
    fn ventana_cabe_en_pantalla_grande() {
        assert!(!exceeds_work_area(WINDOW, PhysicalSize::new(2560, 1392)));
    }

    #[test]
    fn ventana_igual_al_area_cabe() {
        assert!(!exceeds_work_area(WINDOW, WINDOW));
    }

    #[test]
    fn ventana_sin_alto_suficiente() {
        assert!(exceeds_work_area(WINDOW, PhysicalSize::new(1920, 1032)));
    }

    #[test]
    fn ventana_sin_ancho_suficiente() {
        assert!(exceeds_work_area(WINDOW, PhysicalSize::new(1600, 1392)));
    }

    #[test]
    fn ventana_en_pantalla_pequena() {
        assert!(exceeds_work_area(WINDOW, PhysicalSize::new(1366, 728)));
    }

    #[test]
    fn area_vacia_maximiza() {
        assert!(exceeds_work_area(WINDOW, PhysicalSize::new(0, 0)));
    }

    fn area(x: i32, y: i32, width: u32, height: u32) -> PhysicalRect<i32, u32> {
        PhysicalRect {
            position: PhysicalPosition::new(x, y),
            size: PhysicalSize::new(width, height),
        }
    }

    const FRAME: PhysicalSize<u32> = PhysicalSize::new(16, 39);
    const NO_FRAME: PhysicalSize<u32> = PhysicalSize::new(0, 0);

    fn bounds(inner: (u32, u32), position: (i32, i32)) -> Option<RestoreBounds> {
        Some(RestoreBounds {
            inner: PhysicalSize::new(inner.0, inner.1),
            position: PhysicalPosition::new(position.0, position.1),
        })
    }

    #[test]
    fn marco_es_exterior_menos_interior() {
        let frame = window_frame(PhysicalSize::new(1616, 1039), PhysicalSize::new(1600, 1000));
        assert_eq!(frame, PhysicalSize::new(16, 39));
    }

    #[test]
    fn marco_satura_si_interior_mayor() {
        let frame = window_frame(PhysicalSize::new(100, 100), PhysicalSize::new(120, 90));
        assert_eq!(frame, PhysicalSize::new(0, 10));
    }

    #[test]
    fn restaurar_en_pantalla_pequena() {
        assert_eq!(
            restore_bounds(&area(0, 0, 1366, 728), FRAME),
            bounds((1214, 617), (68, 36))
        );
    }

    #[test]
    fn restaurar_en_monitor_desplazado() {
        assert_eq!(
            restore_bounds(&area(-1920, 40, 1920, 1032), FRAME),
            bounds((1712, 890), (-1824, 91))
        );
    }

    #[test]
    fn restaurar_con_tamano_impar() {
        assert_eq!(
            restore_bounds(&area(0, 0, 1001, 701), NO_FRAME),
            bounds((901, 631), (50, 35))
        );
    }

    #[test]
    fn restaurar_sin_area_util() {
        assert_eq!(restore_bounds(&area(0, 0, 0, 728), FRAME), None);
        assert_eq!(restore_bounds(&area(0, 0, 1366, 0), FRAME), None);
    }

    #[test]
    fn restaurar_marco_mayor_que_objetivo() {
        assert_eq!(restore_bounds(&area(0, 0, 10, 10), FRAME), None);
    }

    #[test]
    fn restaurar_marco_igual_al_objetivo() {
        assert_eq!(
            restore_bounds(&area(0, 0, 100, 100), PhysicalSize::new(90, 10)),
            None
        );
    }

    #[test]
    fn restaurar_posicion_satura() {
        assert_eq!(
            restore_bounds(&area(i32::MAX - 10, 0, 1000, 1000), NO_FRAME),
            bounds((900, 900), (i32::MAX, 50))
        );
    }

    #[test]
    fn restaurar_area_enorme_sin_desborde() {
        assert_eq!(
            restore_bounds(&area(0, 0, u32::MAX, u32::MAX), NO_FRAME),
            bounds((3_865_470_566, 3_865_470_566), (214_748_364, 214_748_364))
        );
    }
}
