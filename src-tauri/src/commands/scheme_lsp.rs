use std::collections::HashMap;
use std::process::Stdio;
use std::sync::{
    Mutex,
    atomic::{AtomicU64, Ordering},
};
use tauri::{State, ipc::Channel};
use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader};
use tokio::sync::{mpsc, oneshot};

#[derive(serde::Serialize, Clone)]
#[serde(tag = "kind", content = "value", rename_all = "snake_case")]
pub enum LspEvent {
    Message(String),
    Closed(String),
}

struct Session {
    owner: String,
    messages: mpsc::Sender<String>,
    _stop: oneshot::Sender<()>,
}

#[derive(Default)]
pub struct SchemeLspSessions {
    next: AtomicU64,
    sessions: Mutex<HashMap<u64, Session>>,
}

impl SchemeLspSessions {
    pub fn close_window(&self, owner: &str) -> Result<(), String> {
        crate::state::lock_state(&self.sessions, "Scheme LSP sessions")?
            .retain(|_, session| session.owner != owner);
        Ok(())
    }
}

async fn read_message<R: tokio::io::AsyncBufRead + Unpin>(
    reader: &mut R,
) -> Result<String, String> {
    let mut length = None;
    let mut total = 0;
    loop {
        let mut line = String::new();
        let read = reader
            .read_line(&mut line)
            .await
            .map_err(|error| error.to_string())?;
        if read == 0 {
            return Err("Scheme language server closed its output".into());
        }
        total += read;
        if total > 8192 {
            return Err("LSP header is too large".into());
        }
        if line == "\r\n" || line == "\n" {
            break;
        }
        if let Some((name, value)) = line.split_once(':') {
            if name.eq_ignore_ascii_case("Content-Length") {
                length = Some(
                    value
                        .trim()
                        .parse::<usize>()
                        .map_err(|error| error.to_string())?,
                );
            }
        }
    }
    let length = length
        .filter(|length| *length <= 16 * 1024 * 1024)
        .ok_or("Invalid LSP Content-Length")?;
    let mut bytes = vec![0; length];
    reader
        .read_exact(&mut bytes)
        .await
        .map_err(|error| error.to_string())?;
    String::from_utf8(bytes).map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn start_scheme_lsp(
    state: State<'_, SchemeLspSessions>,
    window: tauri::WebviewWindow,
    events: Channel<LspEvent>,
) -> Result<u64, String> {
    let directory = crate::storage::state_dir()
        .map_err(|error| error.to_string())?
        .join("scheme-lsp");
    tokio::fs::create_dir_all(&directory)
        .await
        .map_err(|error| error.to_string())?;
    let mut child = tokio::process::Command::new("steel-language-server")
    .current_dir(directory)
    .stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null())
    .kill_on_drop(true).spawn()
    .map_err(|error| format!("Cannot start steel-language-server. Install it and make it available on PATH: {error}"))?;
    let mut stdin = child.stdin.take().ok_or("Missing LSP input")?;
    let stdout = child.stdout.take().ok_or("Missing LSP output")?;
    let (messages, mut incoming) = mpsc::channel::<String>(64);
    let (stop, stopped) = oneshot::channel();
    let session_id = state.next.fetch_add(1, Ordering::Relaxed);
    crate::state::lock_state(&state.sessions, "Scheme LSP sessions")?.insert(
        session_id,
        Session {
            owner: window.label().into(),
            messages,
            _stop: stop,
        },
    );
    tauri::async_runtime::spawn(async move {
        let reader_events = events.clone();
        let mut reader = tokio::spawn(async move {
            let mut reader = BufReader::new(stdout);
            loop {
                let message = read_message(&mut reader).await?;
                reader_events
                    .send(LspEvent::Message(message))
                    .map_err(|error| error.to_string())?;
            }
            #[allow(unreachable_code)]
            Ok::<(), String>(())
        });
        let mut writer = tokio::spawn(async move {
            while let Some(message) = incoming.recv().await {
                let header = format!("Content-Length: {}\r\n\r\n", message.len());
                stdin
                    .write_all(header.as_bytes())
                    .await
                    .map_err(|error| error.to_string())?;
                stdin
                    .write_all(message.as_bytes())
                    .await
                    .map_err(|error| error.to_string())?;
                stdin.flush().await.map_err(|error| error.to_string())?;
            }
            Ok::<(), String>(())
        });
        tokio::select! {
          _ = stopped => {}
          _ = child.wait() => {}
          _ = &mut reader => {}
          _ = &mut writer => {}
        }
        reader.abort();
        writer.abort();
        let _ = child.kill().await;
        let _ = child.wait().await;
        let _ = events.send(LspEvent::Closed("Scheme language server stopped".into()));
    });
    Ok(session_id)
}

#[tauri::command]
pub async fn send_scheme_lsp(
    state: State<'_, SchemeLspSessions>,
    window: tauri::WebviewWindow,
    session_id: u64,
    message: String,
) -> Result<(), String> {
    if message.len() > 16 * 1024 * 1024 {
        return Err("LSP message is too large".into());
    }
    let sender = {
        let sessions = crate::state::lock_state(&state.sessions, "Scheme LSP sessions")?;
        let session = sessions
            .get(&session_id)
            .filter(|session| session.owner == window.label())
            .ok_or("LSP session is closed")?;
        session.messages.clone()
    };
    sender
        .send(message)
        .await
        .map_err(|_| "LSP session is closed".into())
}

#[tauri::command]
pub fn stop_scheme_lsp(
    state: State<'_, SchemeLspSessions>,
    window: tauri::WebviewWindow,
    session_id: u64,
) -> Result<(), String> {
    let mut sessions = crate::state::lock_state(&state.sessions, "Scheme LSP sessions")?;
    if sessions
        .get(&session_id)
        .is_some_and(|session| session.owner == window.label())
    {
        sessions.remove(&session_id);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn reads_utf8_frames_without_consuming_the_next_message() {
        let body = r#"{"text":"ž😀"}"#;
        let input = format!(
            "Content-Length: {}\r\nContent-Type: application/vscode-jsonrpc; charset=utf-8\r\n\r\n{}Content-Length: 2\r\n\r\n{{}}",
            body.len(),
            body
        );
        let mut reader = BufReader::new(input.as_bytes());
        assert_eq!(read_message(&mut reader).await.unwrap(), body);
        assert_eq!(read_message(&mut reader).await.unwrap(), "{}");
    }

    #[tokio::test]
    async fn rejects_missing_lengths_and_truncated_messages() {
        assert!(
            read_message(&mut BufReader::new(&b"\r\n"[..]))
                .await
                .is_err()
        );
        assert!(
            read_message(&mut BufReader::new(&b"Content-Length: 10\r\n\r\n{}"[..]))
                .await
                .is_err()
        );
    }
}
