use std::sync::{Arc, Mutex};

use crate::grpc::GrpcClient;

pub(crate) fn lock_state<'a, T>(state: &'a Mutex<T>, label: &str) -> Result<std::sync::MutexGuard<'a, T>, String> {
    state.lock().map_err(|_| format!("{label} state lock is poisoned"))
}

pub struct AppState {
    pub connections: tokio::sync::Mutex<crate::connection_management::Manager>,
    pub grpc: Arc<Mutex<Option<GrpcClient>>>,
    pub endpoint: Arc<Mutex<String>>,
    pub auth_token: Arc<Mutex<Option<String>>>,
    pub auth_server_id: Arc<Mutex<Option<String>>>,
    pub imports: crate::commands::import_workflow::ImportJobs,
}

impl AppState {
    pub fn new() -> Self {
        let endpoint = std::env::var("GRPC_ENDPOINT")
            .ok()
            .or_else(configured_endpoint)
            .unwrap_or_else(|| komp_app::transport::DEFAULT_GRPC_ENDPOINT.into());
        Self {
            connections: tokio::sync::Mutex::new(Default::default()),
            grpc: Arc::new(Mutex::new(None)),
            endpoint: Arc::new(Mutex::new(endpoint)),
            auth_token: Arc::new(Mutex::new(None)),
            auth_server_id: Arc::new(Mutex::new(None)),
            imports: crate::commands::import_workflow::ImportJobs::default(),
        }
    }
}

fn configured_endpoint() -> Option<String> {
    let text = std::fs::read_to_string(crate::storage::config_file().ok()?).ok()?;
    let doc: toml_edit::DocumentMut = text.parse().ok()?;
    doc.as_table()
        .get("connection")
        .and_then(toml_edit::Item::as_table)
        .and_then(|connection| connection.get("grpc_endpoint"))
        .and_then(toml_edit::Item::as_str)
        .or_else(|| {
            doc.as_table()
                .get("grpc_endpoint")
                .and_then(toml_edit::Item::as_str)
        })
        .map(str::to_owned)
}

impl Default for AppState {
    fn default() -> Self {
        Self::new()
    }
}
