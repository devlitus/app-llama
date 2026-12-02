use tauri::{AppHandle, Manager, PhysicalSize, Runtime};

pub(crate) fn exceeds_work_area(outer: PhysicalSize<u32>, work_area: PhysicalSize<u32>) -> bool {
    outer.width > work_area.width || outer.height > work_area.height
}

/// Tauri no ajusta la ventana al monitor: si no cabe, se maximiza para que la barra de
/// título quede visible. Cualquier fallo de la API de ventana o de monitor se ignora.
pub(crate) fn fit_main_window<R: Runtime>(app: &AppHandle<R>) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let (Ok(Some(monitor)), Ok(outer)) = (window.current_monitor(), window.outer_size()) else {
        return;
    };
    if exceeds_work_area(outer, monitor.work_area().size) {
        let _ = window.maximize();
    }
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
}
