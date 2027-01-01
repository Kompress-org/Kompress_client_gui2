//! Records what the app reports through `tracing`, on the error output and in
//! one log file a day.

#[cfg(test)]
mod tests;

use anyhow::Result;
use std::path::Path;
use tracing::{Subscriber, level_filters::LevelFilter};
use tracing_appender::rolling::{RollingFileAppender, Rotation};
use tracing_subscriber::{filter::Targets, fmt, prelude::*};

/// Only these crates are recorded, and only from `info` up. Other crates trace
/// typed text, requests and tokens, so no setting or variable turns them on.
const RECORDED_CRATES: [&str; 2] = ["client_gui2_lib", "kompress_app"];
const KEPT_LOG_FILES: usize = 14;

/// Starts recording. Without a log file the error output still gets everything.
pub fn init() {
    let opened = crate::storage::ensure_state_dir()
        .and_then(|state_dir| open_log_file(&state_dir));
    let (file, failure) = match opened {
        Ok(file) => (Some(file), None),
        Err(error) => (None, Some(error)),
    };
    if let Err(error) = tracing::subscriber::set_global_default(subscriber(file)) {
        eprintln!("Could not start client diagnostics: {error}");
    }
    if let Some(error) = failure {
        tracing::error!(%error, "client diagnostics are not written to a file");
    }
}

/// Opens today's file in `logs` and removes the oldest ones. Only the user can
/// read the directory, because errors can name servers and files.
fn open_log_file(state_dir: &Path) -> Result<RollingFileAppender> {
    let directory = state_dir.join("logs");
    let mut builder = std::fs::DirBuilder::new();
    builder.recursive(true);
    #[cfg(unix)]
    std::os::unix::fs::DirBuilderExt::mode(&mut builder, 0o700);
    builder.create(&directory)?;

    Ok(RollingFileAppender::builder()
        .rotation(Rotation::DAILY)
        .filename_prefix("client-diagnostics")
        .filename_suffix("log")
        .max_log_files(KEPT_LOG_FILES)
        .build(directory)?)
}

/// Writes every event before it returns. Tauri ends the process without running
/// destructors, so a buffered writer would lose the last events.
fn subscriber(file: Option<RollingFileAppender>) -> impl Subscriber + Send + Sync {
    let recorded = RECORDED_CRATES.map(|name| (name, LevelFilter::INFO));
    tracing_subscriber::registry()
        .with(Targets::new().with_targets(recorded))
        .with(
            fmt::layer()
                .with_ansi(false)
                .with_writer(std::io::stderr)
                // Reporting a closed error output on the error output panics.
                .log_internal_errors(false),
        )
        .with(file.map(|file| fmt::layer().with_ansi(false).with_writer(file)))
}
