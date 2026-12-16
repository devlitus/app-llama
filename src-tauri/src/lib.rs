use app_llama_core::config::SettingsStore;
use tauri::Manager;

mod commands;
mod window;

pub fn register<R: tauri::Runtime>(builder: tauri::Builder<R>) -> tauri::Builder<R> {
    builder.invoke_handler(tauri::generate_handler![
        commands::app_info,
        commands::runtime::runtime_hardware,
        commands::runtime::runtime_status,
        commands::runtime::runtime_check_update,
        commands::runtime::runtime_install,
        commands::runtime::runtime_cancel_install,
        commands::runtime::runtime_use_external,
        commands::hf::hf_search,
        commands::hf::hf_search_next,
        commands::hf::hf_model_detail,
        commands::hf::hf_model_sheet,
        commands::hf::hf_open_model_page,
        commands::hf::hf_token_status,
        commands::hf::hf_token_save,
        commands::hf::hf_token_delete,
        commands::downloads::downloads_enqueue_hf,
        commands::downloads::downloads_list,
        commands::downloads::downloads_pause,
        commands::downloads::downloads_resume,
        commands::downloads::downloads_cancel,
        commands::downloads::downloads_retry,
        commands::downloads::downloads_remove,
        commands::library::library_list,
        commands::library::library_delete,
        commands::library::library_reveal,
        commands::library::library_models_dir,
        commands::library::library_set_models_dir,
        commands::library::library_import,
        commands::profiles::profile_get,
        commands::profiles::profile_save,
        commands::profiles::profile_reset,
        commands::server::server_start,
        commands::server::server_stop,
        commands::server::server_status,
        commands::server::server_logs,
        commands::server::server_endpoint,
        commands::server::server_running,
        commands::chat::chat_send,
        commands::chat::chat_cancel,
        commands::history::history_status,
        commands::history::history_list,
        commands::history::history_open,
        commands::history::history_start_turn,
        commands::history::history_finish_turn,
        commands::history::history_discard_turn,
        commands::history::history_rename,
        commands::history::history_delete,
    ])
}

fn stop_server_on_exit<R: tauri::Runtime>(app: &tauri::AppHandle<R>, event: &tauri::RunEvent) {
    if matches!(event, tauri::RunEvent::Exit)
        && let Some(server) = app.try_state::<commands::server::ServerAppState>()
    {
        server.shutdown_blocking();
    }
}

pub fn run() -> Result<(), tauri::Error> {
    register(tauri::Builder::default())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let runtime = commands::runtime::production_state(&app.path().app_data_dir()?)?;
            let runtime_manager = runtime.manager();
            app.manage(runtime);
            let hf = commands::hf::production_state()?;
            let service = hf.service();
            app.manage(hf);
            let local_data_dir = app.path().app_local_data_dir()?;
            let settings = SettingsStore::load(&local_data_dir)?;
            let downloads = commands::downloads::production_state(
                &local_data_dir,
                settings.models_dir(),
                settings.previous_models_dirs().to_vec(),
                service,
                app.handle().clone(),
            )?;
            let library = commands::library::production_state(
                &local_data_dir,
                settings,
                downloads.manager(),
            )?;
            let profiles = commands::profiles::production_state(&local_data_dir, library.clone())?;
            let server = commands::server::production_state(
                runtime_manager,
                profiles.clone(),
                app.handle().clone(),
            )?;
            app.manage(commands::chat::production_state()?);
            app.manage(commands::history::production_state(&local_data_dir));
            app.manage(downloads);
            app.manage(library);
            app.manage(profiles);
            app.manage(server);
            window::fit_main_window(app.handle());
            Ok(())
        })
        .build(tauri::generate_context!())?
        .run(|app, event| stop_server_on_exit(app, &event));
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tauri::test::{INVOKE_KEY, get_ipc_response, mock_builder, mock_context, noop_assets};
    use tauri::webview::InvokeRequest;
    use tauri::{
        WebviewWindowBuilder,
        ipc::{CallbackFn, InvokeBody},
    };

    // Tauri sirve la app desde `http://tauri.localhost` solo en Windows y Android;
    // en el resto de plataformas el origen local es `tauri://localhost`.
    #[cfg(any(windows, target_os = "android"))]
    const LOCAL_ORIGIN: &str = "http://tauri.localhost";
    #[cfg(not(any(windows, target_os = "android")))]
    const LOCAL_ORIGIN: &str = "tauri://localhost";

    fn invoke(cmd: &str) -> Result<tauri::ipc::InvokeResponseBody, serde_json::Value> {
        let app = register(mock_builder())
            .build(mock_context(noop_assets()))
            .expect("la app de prueba se construye");
        let webview = WebviewWindowBuilder::new(&app, "main", Default::default())
            .build()
            .expect("la ventana de prueba se construye");
        get_ipc_response(
            &webview,
            InvokeRequest {
                cmd: cmd.into(),
                callback: CallbackFn(0),
                error: CallbackFn(1),
                url: LOCAL_ORIGIN.parse().expect("url válida"),
                body: InvokeBody::default(),
                headers: Default::default(),
                invoke_key: INVOKE_KEY.to_string(),
            },
        )
    }

    #[test]
    fn ipc_app_info_responde() {
        let response = invoke("app_info").expect("app_info responde");
        let value: serde_json::Value = response.deserialize().expect("json válido");
        assert_eq!(
            value,
            serde_json::json!({"name": "app-llama", "version": "0.1.0"})
        );
    }

    // Sin estado gestionado el comando falla al extraer `State`, pero eso prueba que está
    // registrado: uno ausente da "Command … not found".
    #[test]
    fn ipc_comandos_de_servidor_y_perfil_registrados() {
        let commands = [
            "server_start",
            "server_stop",
            "server_status",
            "server_logs",
            "server_endpoint",
            "server_running",
            "profile_get",
            "profile_save",
            "profile_reset",
        ];
        for command in commands {
            let error = invoke(command).expect_err("sin estado gestionado falla");
            assert_ne!(
                error,
                serde_json::json!(format!("Command {command} not found")),
                "{command} no está registrado"
            );
        }
    }

    #[test]
    fn ipc_comandos_de_chat_registrados() {
        for command in ["chat_send", "chat_cancel"] {
            let error = invoke(command).expect_err("sin estado gestionado falla");
            assert_ne!(
                error,
                serde_json::json!(format!("Command {command} not found")),
                "{command} no está registrado"
            );
        }
    }

    #[test]
    fn ipc_comandos_de_historial_registrados() {
        let commands = [
            "history_status",
            "history_list",
            "history_open",
            "history_start_turn",
            "history_finish_turn",
            "history_discard_turn",
            "history_rename",
            "history_delete",
        ];
        for command in commands {
            let error = invoke(command).expect_err("sin estado gestionado falla");
            assert_ne!(
                error,
                serde_json::json!(format!("Command {command} not found")),
                "{command} no está registrado"
            );
        }
    }

    #[test]
    fn csp_no_permite_http_directo() {
        let config: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).expect("json válido");
        let csp = config
            .pointer("/app/security/csp")
            .and_then(serde_json::Value::as_str)
            .expect("la CSP existe");
        let connect_src = csp
            .split(';')
            .map(str::trim)
            .find_map(|directive| directive.strip_prefix("connect-src"))
            .expect("connect-src existe");
        for forbidden in ["http://127.0.0.1", "http://localhost", "*"] {
            assert!(
                !connect_src.contains(forbidden),
                "connect-src permite {forbidden}"
            );
        }
        assert!(!csp.contains("'unsafe-inline'"));
    }

    #[test]
    fn ventana_por_defecto_y_minimos() {
        let config: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).expect("json válido");
        let window = config
            .pointer("/app/windows")
            .and_then(serde_json::Value::as_array)
            .and_then(|windows| windows.iter().find(|w| w["label"] == "main"))
            .expect("la ventana main existe");
        assert_eq!(window["width"], 1600);
        assert_eq!(window["height"], 1000);
        assert_eq!(window["minWidth"], 1024);
        assert_eq!(window["minHeight"], 600);
        assert_eq!(window["center"], true);
    }

    #[test]
    fn ipc_comando_desconocido_falla() {
        let error = invoke("no_existe").expect_err("el comando no existe");
        assert_eq!(error, serde_json::json!("Command no_existe not found"));
    }
}
