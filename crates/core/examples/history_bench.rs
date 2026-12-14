//! Benchmark reproducible de la apertura del historial. Fuera del gate: medir
//! tiempo real en un test chocaría con R3.
//!
//! cargo run --release -p app-llama-core --example history_bench -- \
//!     --messages 1000 --reps 50 --max-median-ms 50

use std::path::Path;
use std::process::ExitCode;
use std::time::{Duration, Instant};

use app_llama_core::history::{
    HistoryStore, MessageState, NewTurn, OpenOptions, SystemWallClock, TurnOutcome,
};

const USER_BYTES: usize = 200;
const ASSISTANT_BYTES: usize = 2048;
const BUSY_TIMEOUT: Duration = Duration::from_secs(1);
const EXIT_OVER_THRESHOLD: u8 = 1;
const EXIT_FAILURE: u8 = 2;

#[derive(Debug, PartialEq, Eq)]
struct BenchConfig {
    messages: usize,
    reps: usize,
    max_median_ms: u64,
}

impl Default for BenchConfig {
    fn default() -> Self {
        Self {
            messages: 1000,
            reps: 50,
            max_median_ms: 50,
        }
    }
}

fn parse_args(args: &[String]) -> Result<BenchConfig, String> {
    let mut config = BenchConfig::default();
    let mut iter = args.iter();
    while let Some(flag) = iter.next() {
        let value = iter
            .next()
            .ok_or_else(|| format!("falta el valor de {flag}"))?;
        match flag.as_str() {
            "--messages" => config.messages = parse_messages(value)?,
            "--reps" => config.reps = parse_min(flag, value, 1)? as usize,
            "--max-median-ms" => config.max_median_ms = parse_min(flag, value, 1)?,
            other => return Err(format!("argumento desconocido: {other}")),
        }
    }
    Ok(config)
}

fn parse_min(flag: &str, value: &str, min: u64) -> Result<u64, String> {
    match value.parse::<u64>() {
        Ok(parsed) if parsed >= min => Ok(parsed),
        _ => Err(format!("{flag} debe ser un entero >= {min}, no «{value}»")),
    }
}

fn parse_messages(value: &str) -> Result<usize, String> {
    let parsed = parse_min("--messages", value, 2)?;
    if !parsed.is_multiple_of(2) {
        return Err(format!("--messages debe ser par, no «{value}»"));
    }
    Ok(parsed as usize)
}

/// Rango más cercano: el elemento en la posición `ceil(p/100 · n)`.
fn percentile(samples: &mut [Duration], percent: usize) -> Duration {
    samples.sort();
    let rank = (percent * samples.len()).div_ceil(100).max(1);
    samples.get(rank - 1).copied().unwrap_or_default()
}

fn median(samples: &mut [Duration]) -> Duration {
    samples.sort();
    let middle = samples.len() / 2;
    match (samples.get(middle.wrapping_sub(1)), samples.get(middle)) {
        (Some(low), Some(high)) if samples.len().is_multiple_of(2) => (*low + *high) / 2,
        (_, Some(value)) => *value,
        _ => Duration::ZERO,
    }
}

fn millis(duration: Duration) -> f64 {
    duration.as_micros() as f64 / 1000.0
}

fn report(label: &str, median: Duration, p95: Duration) -> String {
    format!(
        "{label}: mediana {:.2} ms, p95 {:.2} ms",
        millis(median),
        millis(p95)
    )
}

fn exceeds(median: Duration, max_median_ms: u64) -> bool {
    median > Duration::from_millis(max_median_ms)
}

fn fixed_text(prefix: &str, index: usize, bytes: usize) -> String {
    let mut text = format!("{prefix} {index} ");
    text.truncate(bytes);
    text.push_str(&"x".repeat(bytes - text.len()));
    text
}

fn open_store(path: &Path) -> Result<HistoryStore, String> {
    let options = OpenOptions {
        busy_timeout: BUSY_TIMEOUT,
    };
    HistoryStore::open(path, options, Box::new(SystemWallClock))
        .map(|opened| opened.store)
        .map_err(|error| error.to_string())
}

/// Devuelve el id de la conversación creada. El store se cierra al salir, para
/// que el bloqueo exclusivo no haga fallar las aperturas medidas.
fn populate(path: &Path, turns: usize) -> Result<i64, String> {
    let mut store = open_store(path)?;
    let mut conversation_id = None;
    for index in 0..turns {
        let started = store
            .start_turn(NewTurn {
                conversation_id,
                model_file: Some("bench.gguf".into()),
                user_content: fixed_text("usuario", index, USER_BYTES),
            })
            .map_err(|error| error.to_string())?;
        conversation_id = Some(started.conversation.id);
        let outcome = TurnOutcome {
            content: fixed_text("asistente", index, ASSISTANT_BYTES),
            reasoning: String::new(),
            state: MessageState::Complete,
            error: None,
            finish_reason: None,
            timings: None,
        };
        store
            .finish_turn(started.assistant_message_id, &outcome)
            .map_err(|error| error.to_string())?;
    }
    conversation_id.ok_or_else(|| "no se creó ninguna conversación".to_string())
}

#[derive(Default)]
struct Series {
    open: Vec<Duration>,
    load: Vec<Duration>,
    total: Vec<Duration>,
}

fn measure(path: &Path, id: i64, config: &BenchConfig) -> Result<Series, String> {
    let mut series = Series::default();
    for _ in 0..config.reps {
        let start = Instant::now();
        let store = open_store(path)?;
        let opened_at = Instant::now();
        let detail = store.conversation(id).map_err(|error| error.to_string())?;
        let end = Instant::now();
        drop(store);
        if detail.messages.len() != config.messages {
            return Err(format!(
                "se cargaron {} mensajes y se esperaban {}",
                detail.messages.len(),
                config.messages
            ));
        }
        series.open.push(opened_at - start);
        series.load.push(end - opened_at);
        series.total.push(end - start);
    }
    Ok(series)
}

fn print_series(label: &str, samples: &mut [Duration]) -> Duration {
    let middle = median(samples);
    println!("{}", report(label, middle, percentile(samples, 95)));
    middle
}

fn run(config: &BenchConfig) -> Result<bool, String> {
    let dir = tempfile::tempdir().map_err(|error| error.to_string())?;
    let path = dir.path().join("history.db");
    let id = populate(&path, config.messages / 2)?;
    let mut series = measure(&path, id, config)?;
    println!("{} mensajes, {} repeticiones", config.messages, config.reps);
    print_series("apertura", &mut series.open);
    print_series("carga", &mut series.load);
    let total = print_series("total", &mut series.total);
    Ok(exceeds(total, config.max_median_ms))
}

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let config = match parse_args(&args) {
        Ok(config) => config,
        Err(message) => return fail(&message),
    };
    match run(&config) {
        Ok(false) => ExitCode::SUCCESS,
        Ok(true) => {
            eprintln!("La mediana del total supera {} ms", config.max_median_ms);
            ExitCode::from(EXIT_OVER_THRESHOLD)
        }
        Err(message) => fail(&message),
    }
}

fn fail(message: &str) -> ExitCode {
    eprintln!("{message}");
    ExitCode::from(EXIT_FAILURE)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn args(values: &[&str]) -> Vec<String> {
        values.iter().map(|value| value.to_string()).collect()
    }

    fn ms(values: &[u64]) -> Vec<Duration> {
        values.iter().map(|v| Duration::from_millis(*v)).collect()
    }

    #[test]
    fn bench_argumentos_por_defecto() {
        assert_eq!(
            parse_args(&[]),
            Ok(BenchConfig {
                messages: 1000,
                reps: 50,
                max_median_ms: 50
            })
        );
    }

    #[test]
    fn bench_argumentos_explicitos() {
        let parsed = parse_args(&args(&[
            "--messages",
            "200",
            "--reps",
            "5",
            "--max-median-ms",
            "10",
        ]));

        assert_eq!(
            parsed,
            Ok(BenchConfig {
                messages: 200,
                reps: 5,
                max_median_ms: 10
            })
        );
    }

    #[test]
    fn bench_argumentos_invalidos() {
        for invalid in [
            &["--messages", "999"][..],
            &["--messages", "0"],
            &["--reps", "0"],
            &["--max-median-ms", "x"],
            &["--max-median-ms", "0"],
            &["--reps"],
            &["--otro"],
        ] {
            assert!(parse_args(&args(invalid)).is_err(), "{invalid:?}");
        }
    }

    #[test]
    fn bench_mediana_impar_y_par() {
        assert_eq!(median(&mut ms(&[3, 1, 2])), Duration::from_millis(2));
        assert_eq!(median(&mut ms(&[4, 1, 3, 2])), Duration::from_micros(2500));
    }

    #[test]
    fn bench_p95_rango_mas_cercano() {
        let mut samples = ms(&(1..=20).collect::<Vec<_>>());

        assert_eq!(percentile(&mut samples, 95), Duration::from_millis(19));
    }

    #[test]
    fn bench_p95_un_elemento() {
        assert_eq!(percentile(&mut ms(&[7]), 95), Duration::from_millis(7));
    }

    #[test]
    fn bench_informe_formato() {
        let text = report(
            "total",
            Duration::from_micros(12_345),
            Duration::from_millis(20),
        );

        assert!(text.contains("mediana 12.35 ms"), "{text}");
        assert!(text.contains("p95 20.00 ms"), "{text}");
    }

    #[test]
    fn bench_supera_umbral() {
        assert!(exceeds(Duration::from_millis(51), 50));
        assert!(!exceeds(Duration::from_millis(50), 50));
    }
}
