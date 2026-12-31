use std::collections::HashMap;
use std::sync::{Arc, Mutex, MutexGuard};

use common::proto::kompress::table_structure::TableStructureResponse;

use crate::grpc::GrpcClient;

pub(crate) fn lock_state<'a, T>(state: &'a Mutex<T>, label: &str) -> Result<std::sync::MutexGuard<'a, T>, String> {
    state.lock().map_err(|_| format!("{label} state lock is poisoned"))
}

pub struct AppState {
    pub record_streams: Mutex<HashMap<u32, tauri::async_runtime::JoinHandle<()>>>,
    pub company_streams: Mutex<HashMap<u32, tokio::task::JoinHandle<()>>>,
    pub connections: tokio::sync::Mutex<crate::connection_management::Manager>,
    pub grpc: Arc<Mutex<Option<GrpcClient>>>,
    pub endpoint: Arc<Mutex<String>>,
    pub auth_token: Arc<Mutex<Option<String>>>,
    pub auth_server_id: Arc<Mutex<Option<String>>>,
    pub imports: crate::commands::import_workflow::ImportJobs,
    pub table_structures: TableStructureCache,
    pub active_profile: profile_scope::ActiveProfile,
}

impl AppState {
    pub fn new() -> Self {
        let endpoint = std::env::var("GRPC_ENDPOINT")
            .ok()
            .or_else(configured_endpoint)
            .unwrap_or_else(|| kompress_app::transport::DEFAULT_GRPC_ENDPOINT.into());
        Self {
            record_streams: Mutex::new(HashMap::new()),
            company_streams: Mutex::new(HashMap::new()),
            connections: tokio::sync::Mutex::new(Default::default()),
            grpc: Arc::new(Mutex::new(None)),
            endpoint: Arc::new(Mutex::new(endpoint)),
            auth_token: Arc::new(Mutex::new(None)),
            auth_server_id: Arc::new(Mutex::new(None)),
            imports: crate::commands::import_workflow::ImportJobs::default(),
            table_structures: TableStructureCache::default(),
            active_profile: profile_scope::ActiveProfile::new(
                crate::storage::active_profiles_file().ok(),
            ),
        }
    }

    /// The session `client` speaks for: its server and its sign-in.
    pub(crate) fn session_scope(&self, client: &GrpcClient) -> Result<SessionScope, String> {
        let endpoint = lock_state(&self.endpoint, "endpoint")?.clone();
        Ok(SessionScope {
            endpoint,
            server_id: lock_state(&self.auth_server_id, "auth server id")?.clone(),
            token: client.auth_token.clone(),
        })
    }

    /// The table's structure from the server, remembered for later saves.
    pub(crate) async fn fetch_table_structure(
        &self,
        client: &mut GrpcClient,
        profile_name: &str,
        table_name: &str,
    ) -> Result<TableStructureResponse, String> {
        let scope = self.session_scope(client)?;
        let generation = self.table_structures.generation();
        let structure = client
            .get_table_structure(profile_name.to_owned(), table_name.to_owned())
            .await
            .map_err(crate::commands::command_error)?;
        self.table_structures
            .insert(generation, scope, profile_name, table_name, &structure);
        Ok(structure)
    }
}

/// Which signed-in session a remembered structure belongs to.
#[derive(PartialEq, Eq)]
pub struct SessionScope {
    endpoint: String,
    server_id: Option<String>,
    token: Option<String>,
}

/// Table structures fetched in this session, so a save does not ask the server
/// again for the structure its table was opened with. Only the session that
/// fetched them sees them.
#[derive(Default)]
pub struct TableStructureCache {
    remembered: Mutex<RememberedStructures>,
}

#[derive(Default)]
struct RememberedStructures {
    scope: Option<SessionScope>,
    /// Counts what was forgotten, so a structure fetched before is not kept after.
    generation: u64,
    tables: HashMap<(String, String), TableStructureResponse>,
}

impl RememberedStructures {
    fn forget_all(&mut self) {
        self.scope = None;
        self.generation += 1;
        self.tables.clear();
    }
}

impl TableStructureCache {
    fn remembered(&self) -> MutexGuard<'_, RememberedStructures> {
        self.remembered.lock().unwrap_or_else(|poisoned| {
            let mut remembered = poisoned.into_inner();
            remembered.forget_all();
            self.remembered.clear_poison();
            remembered
        })
    }

    pub fn get(
        &self,
        scope: &SessionScope,
        profile_name: &str,
        table_name: &str,
    ) -> Option<TableStructureResponse> {
        let remembered = self.remembered();
        if remembered.scope.as_ref() != Some(scope) {
            return None;
        }
        remembered
            .tables
            .get(&(profile_name.to_owned(), table_name.to_owned()))
            .cloned()
    }

    fn generation(&self) -> u64 {
        self.remembered().generation
    }

    /// Keeps a structure fetched at `generation`, unless something was forgotten since.
    fn insert(
        &self,
        generation: u64,
        scope: SessionScope,
        profile_name: &str,
        table_name: &str,
        structure: &TableStructureResponse,
    ) {
        let mut remembered = self.remembered();
        if remembered.generation != generation {
            return;
        }
        if remembered.scope.as_ref() != Some(&scope) {
            remembered.tables.clear();
            remembered.scope = Some(scope);
        }
        remembered.tables.insert(
            (profile_name.to_owned(), table_name.to_owned()),
            structure.clone(),
        );
    }

    pub fn evict(&self, profile_name: &str, table_name: &str) {
        let mut remembered = self.remembered();
        remembered.generation += 1;
        remembered
            .tables
            .remove(&(profile_name.to_owned(), table_name.to_owned()));
    }

    pub fn clear(&self) {
        self.remembered().forget_all();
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
