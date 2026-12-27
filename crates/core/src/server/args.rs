//! Argumentos de línea de comandos de llama-server y URL del endpoint.
use crate::config::{FlashAttn, GpuLayers, ModelProfile};
use std::ffi::OsString;
use std::path::Path;

const LOOPBACK_HOST: &str = "127.0.0.1";

/// Cada valor es un `OsString` propio: la ruta del modelo viaja sin pasar por un shell.
pub fn build_args(model: &Path, profile: &ModelProfile) -> Vec<OsString> {
    let mut args = Vec::new();
    push_pair(&mut args, "--model", model);
    push_pair(&mut args, "--host", LOOPBACK_HOST);
    push_pair(&mut args, "--port", profile.port.to_string());
    push_pair(&mut args, "--ctx-size", profile.ctx_size.to_string());
    if let Some(layers) = gpu_layers_value(profile.n_gpu_layers) {
        push_pair(&mut args, "--n-gpu-layers", layers);
    }
    if let Some(threads) = profile.threads {
        push_pair(&mut args, "--threads", threads.to_string());
    }
    push_pair(&mut args, "--batch-size", profile.batch_size.to_string());
    if let Some(flash_attn) = flash_attn_value(profile.flash_attn) {
        push_pair(&mut args, "--flash-attn", flash_attn);
    }
    if let Some(template) = &profile.chat_template {
        push_pair(&mut args, "--chat-template", template);
    }
    push_pair(&mut args, "--temp", profile.temperature.to_string());
    push_pair(&mut args, "--top-p", profile.top_p.to_string());
    push_pair(&mut args, "--top-k", profile.top_k.to_string());
    push_pair(&mut args, "--min-p", profile.min_p.to_string());
    push_pair(
        &mut args,
        "--repeat-penalty",
        profile.repeat_penalty.to_string(),
    );
    args
}

pub fn endpoint_url(port: u16) -> String {
    format!("http://{LOOPBACK_HOST}:{port}/v1")
}

fn push_pair(args: &mut Vec<OsString>, flag: &str, value: impl Into<OsString>) {
    args.push(flag.into());
    args.push(value.into());
}

fn gpu_layers_value(layers: GpuLayers) -> Option<String> {
    match layers {
        GpuLayers::Auto => None,
        GpuLayers::All => Some("all".to_string()),
        GpuLayers::Exact(n) => Some(n.to_string()),
    }
}

fn flash_attn_value(flash_attn: FlashAttn) -> Option<&'static str> {
    match flash_attn {
        FlashAttn::Auto => None,
        FlashAttn::On => Some("on"),
        FlashAttn::Off => Some("off"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::{FlashAttn, GpuLayers, ModelHints, ModelProfile, default_profile};
    use std::ffi::OsString;
    use std::path::{Path, PathBuf};

    fn os(args: &[&str]) -> Vec<OsString> {
        args.iter().map(OsString::from).collect()
    }

    fn contains_pair(args: &[OsString], flag: &str, value: &str) -> bool {
        args.windows(2)
            .any(|pair| pair[0] == flag && pair[1] == value)
    }

    fn contains_flag(args: &[OsString], flag: &str) -> bool {
        args.iter().any(|arg| arg == flag)
    }

    #[test]
    fn args_perfil_por_defecto() {
        let hints = ModelHints {
            context_length: Some(32768),
            block_count: None,
            has_chat_template: true,
            ..ModelHints::default()
        };
        let args = build_args(Path::new("m.gguf"), &default_profile(&hints));
        assert_eq!(
            args,
            os(&[
                "--model",
                "m.gguf",
                "--host",
                "127.0.0.1",
                "--port",
                "8080",
                "--ctx-size",
                "8192",
                "--batch-size",
                "2048",
                "--temp",
                "0.8",
                "--top-p",
                "0.95",
                "--top-k",
                "40",
                "--min-p",
                "0.05",
                "--repeat-penalty",
                "1"
            ])
        );
    }

    #[test]
    fn args_perfil_completo() {
        let profile = ModelProfile {
            ctx_size: 4096,
            n_gpu_layers: GpuLayers::Exact(20),
            threads: Some(8),
            batch_size: 512,
            port: 9000,
            flash_attn: FlashAttn::On,
            chat_template: Some("chatml".to_string()),
            temperature: 0.2,
            top_p: 0.9,
            top_k: 20,
            min_p: 0.0,
            repeat_penalty: 1.05,
        };
        assert_eq!(
            build_args(Path::new("m.gguf"), &profile),
            os(&[
                "--model",
                "m.gguf",
                "--host",
                "127.0.0.1",
                "--port",
                "9000",
                "--ctx-size",
                "4096",
                "--n-gpu-layers",
                "20",
                "--threads",
                "8",
                "--batch-size",
                "512",
                "--flash-attn",
                "on",
                "--chat-template",
                "chatml",
                "--temp",
                "0.2",
                "--top-p",
                "0.9",
                "--top-k",
                "20",
                "--min-p",
                "0",
                "--repeat-penalty",
                "1.05"
            ])
        );
    }

    #[test]
    fn args_gpu_all() {
        let profile = ModelProfile {
            n_gpu_layers: GpuLayers::All,
            ..ModelProfile::default()
        };
        let args = build_args(Path::new("m.gguf"), &profile);
        assert!(contains_pair(&args, "--n-gpu-layers", "all"));
    }

    #[test]
    fn args_gpu_auto_sin_flag() {
        let args = build_args(Path::new("m.gguf"), &ModelProfile::default());
        assert!(!contains_flag(&args, "--n-gpu-layers"));
    }

    #[test]
    fn args_flash_off() {
        let profile = ModelProfile {
            flash_attn: FlashAttn::Off,
            ..ModelProfile::default()
        };
        let args = build_args(Path::new("m.gguf"), &profile);
        assert!(contains_pair(&args, "--flash-attn", "off"));
    }

    #[test]
    fn args_flash_auto_sin_flag() {
        let args = build_args(Path::new("m.gguf"), &ModelProfile::default());
        assert!(!contains_flag(&args, "--flash-attn"));
    }

    #[test]
    fn args_threads_auto_sin_flag() {
        let profile = ModelProfile {
            threads: None,
            ..ModelProfile::default()
        };
        let args = build_args(Path::new("m.gguf"), &profile);
        assert!(!contains_flag(&args, "--threads"));
    }

    #[test]
    fn args_ruta_con_espacios_es_un_solo_argumento() {
        let model = PathBuf::from("Mis modelos").join("m.gguf");
        let args = build_args(&model, &ModelProfile::default());
        assert_eq!(args[0], "--model");
        assert_eq!(args[1], model.as_os_str());
    }

    #[test]
    fn args_temperatura_entera() {
        let profile = ModelProfile {
            temperature: 1.0,
            ..ModelProfile::default()
        };
        let args = build_args(Path::new("m.gguf"), &profile);
        assert!(contains_pair(&args, "--temp", "1"));
    }

    #[test]
    fn endpoint_con_puerto() {
        assert_eq!(endpoint_url(8080), "http://127.0.0.1:8080/v1");
    }

    #[test]
    fn endpoint_puerto_maximo() {
        assert_eq!(endpoint_url(65535), "http://127.0.0.1:65535/v1");
    }
}
