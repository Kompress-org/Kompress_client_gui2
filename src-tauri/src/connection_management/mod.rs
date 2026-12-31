use crate::{grpc::GrpcClient, state::{AppState, lock_state}};
use anyhow::{Context, Result, ensure};
use common::proto::kompress::connection_management::{ClientKind, DeviceSession};
#[cfg(test)]
use kompress_app::connection_management::runtime::discovery_endpoints;
use kompress_app::connection_management::{
    Connection, ManagedSession, Registry, Startup, Store,
    model::ServerIdentityChanged,
    runtime::{VerifiedConnection, local_fallback, probe},
};
use serde::Serialize;
use std::sync::Arc;
use tauri::State;
use uuid::Uuid;

#[derive(Default)]
pub struct Manager {
    initialized: bool,
    pub selected: Option<Uuid>,
    pub session: Option<Arc<ManagedSession>>,
    pub pending_login: Option<kompress_app::connection_management::runtime::PendingLogin>,
    verified: Option<VerifiedConnection>,
    discovery_endpoint: Option<String>,
}
pub fn store() -> Result<Store> {
    let dir = crate::storage::shared_config_dir()?.join("connection_management");
    kompress_app::ssh_tunnel::configure_storage_dir(dir.clone());
    Ok(Store::new(dir))
}
impl Manager {
    fn initialize(&mut self, endpoint: &str) -> Result<()> {
        if self.initialized {
            return Ok(());
        }
        let store = store()?;
        self.selected = store.load()?.select_startup()?.map(|c| c.id);
        self.discovery_endpoint = Some(endpoint.to_owned());
        self.initialized = true;
        Ok(())
    }
    pub fn selected(&mut self, state: &AppState) -> Result<Uuid> {
        self.initialize(&lock_state(&state.endpoint, "endpoint").map_err(anyhow::Error::msg)?)?;
        self.selected
            .context("Choose a saved connection before signing in")
    }
}
fn error(e: anyhow::Error) -> String {
    crate::commands::command_error(e)
}
fn is_connection_interruption(error: &anyhow::Error) -> bool {
    error.chain().any(|cause| {
        cause.downcast_ref::<tonic::Status>().is_some_and(|status| {
            matches!(status.code(), tonic::Code::Unavailable | tonic::Code::DeadlineExceeded)
        })
    })
}
pub async fn clear(state: &AppState, manager: &mut Manager) -> Result<(), String> {
    state.table_structures.clear();
    manager.verified = None;
    if let Some(pending) = manager.pending_login.take() {
        let _ = pending.cancel().await;
    }
    if let Some(session) = manager.session.take() {
        session.close().await;
    }
    let mut failure = None;
    for result in [
        lock_state(&state.grpc, "grpc").map(|mut value| *value = None),
        lock_state(&state.auth_token, "auth token").map(|mut value| *value = None),
        lock_state(&state.auth_server_id, "auth server id").map(|mut value| *value = None),
    ] {
        if let Err(error) = result {
            failure.get_or_insert(error);
        }
    }
    match failure {
        Some(error) => Err(error),
        None => Ok(()),
    }
}
#[derive(Serialize)]
pub struct AuthResponse {
    pub user_id: String,
    pub role: String,
    pub username: String,
    pub permissions_len: usize,
    pub timezone: String,
    pub phone_country: String,
    pub server_id: String,
    pub requires_security_setup: bool,
    /// The profile the person works in. None until they choose one.
    pub active_profile: Option<String>,
}
#[derive(Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum LoginReply {
    Authenticated { session: AuthResponse },
    SecondFactor,
}

#[derive(Serialize)]
#[serde(tag = "state", rename_all = "snake_case")]
pub enum ConnectReply {
    Choose,
    Unavailable {
        connection: Option<Connection>,
        message: String,
    },
    IdentityChanged {
        connection: Connection,
        expected: Uuid,
        actual: Uuid,
        endpoint: String,
    },
    SignIn {
        connection: Connection,
        session_error: Option<String>,
    },
    Authenticated {
        connection: Connection,
        session: AuthResponse,
    },
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ConnectIntent {
    Startup,
    Retry,
}

fn connection_for_intent(registry: &Registry, intent: ConnectIntent) -> Result<Option<Uuid>> {
    match intent {
        ConnectIntent::Startup => Ok(registry.select_startup()?.map(|connection| connection.id)),
        ConnectIntent::Retry => {
            let recent = registry
                .connections
                .iter()
                .filter(|connection| connection.last_connected_at.is_some())
                .max_by_key(|connection| connection.last_connected_at);
            Ok(recent
                .map(|connection| connection.id)
                .or(registry.default_connection)
                .or_else(|| (registry.connections.len() == 1).then(|| registry.connections[0].id)))
        }
    }
}

#[tauri::command]
pub async fn connect_saved(
    state: State<'_, AppState>,
    intent: ConnectIntent,
) -> Result<ConnectReply, String> {
    let mut manager = state.connections.lock().await;
    manager
        .initialize(&lock_state(&state.endpoint, "endpoint")?)
        .map_err(error)?;
    let store = store().map_err(error)?;
    let registry = store.load().map_err(error)?;
    if manager.selected.is_none() {
        manager.selected = connection_for_intent(&registry, intent).map_err(error)?;
    }
    if manager.selected.is_none() {
        if !registry.connections.is_empty() {
            return Ok(ConnectReply::Choose);
        }
        let endpoint = manager
            .discovery_endpoint
            .clone()
            .unwrap_or_else(|| kompress_app::transport::DEFAULT_GRPC_ENDPOINT.into());
        match VerifiedConnection::discover(store.clone(), &endpoint).await {
            Ok(verified) => {
                manager.selected = Some(verified.connection.id);
                manager.verified = Some(verified);
            }
            Err(error) => {
                return Ok(ConnectReply::Unavailable {
                    connection: None,
                    message: format!("{error:#}"),
                });
            }
        }
    }
    let id = manager.selected.context("Choose a server").map_err(error)?;
    let mut connection = store
        .load()
        .and_then(|r| r.get(id).cloned())
        .map_err(error)?;
    *lock_state(&state.endpoint, "endpoint")? = connection.endpoint.clone();
    let mut session_error = None;
    if let Some(session) = &manager.session {
        match session.renew(false).await {
            Ok(()) => {
                return Ok(ConnectReply::Authenticated {
                    connection,
                    session: response(&state, session).map_err(error)?,
                });
            }
            Err(failure) if session.failure().is_none() && is_connection_interruption(&failure) => {
                return Ok(ConnectReply::Unavailable {
                    connection: Some(connection),
                    message: error(failure),
                });
            }
            Err(error) => {
                session_error = Some(format!(
                    "Saved sign-in could not be restored. Sign in again.\n{error:#}"
                ));
                clear(&state, &mut manager).await?;
            }
        }
    }
    let opened = match manager.verified.take() {
        Some(verified) => Ok(verified),
        None => VerifiedConnection::open_detected(store.clone(), id).await,
    };
    connection = store
        .load()
        .and_then(|r| r.get(id).cloned())
        .map_err(error)?;
    *lock_state(&state.endpoint, "endpoint")? = connection.endpoint.clone();
    let verified = match opened {
        Ok(verified) => verified,
        Err(error) => {
            if let Some(changed) = error.downcast_ref::<ServerIdentityChanged>() {
                return Ok(ConnectReply::IdentityChanged {
                    connection,
                    expected: changed.expected,
                    actual: changed.actual,
                    endpoint: changed.endpoint.clone(),
                });
            }
            return Ok(ConnectReply::Unavailable {
                connection: Some(connection),
                message: format!("{error:#}"),
            });
        }
    };
    match verified.restore().await {
        Ok(Some(session)) => Ok(ConnectReply::Authenticated {
            connection,
            session: activate(&state, &mut manager, session).map_err(error)?,
        }),
        Ok(None) => Ok(ConnectReply::SignIn {
            connection,
            session_error,
        }),
        Err(error) => Ok(ConnectReply::SignIn {
            connection,
            session_error: Some(format!(
                "Saved sign-in could not be restored. Sign in again.\n{error:#}"
            )),
        }),
    }
}

#[tauri::command]
pub async fn detect_local_connection(state: State<'_, AppState>) -> Result<Connection, String> {
    let _manager = state.connections.lock().await;
    kompress_app::connection_management::runtime::detect_local(&store().map_err(error)?)
        .await
        .map_err(error)
}

#[tauri::command]
pub async fn test_saved_connection(state: State<'_, AppState>, id: Uuid) -> Result<(), String> {
    let connection = {
        let _manager = state.connections.lock().await;
        store()
            .and_then(|s| s.load())
            .and_then(|r| r.get(id).cloned())
            .map_err(error)?
    };
    match probe(&connection).await {
        Ok(_) => Ok(()),
        Err(failure) if failure.downcast_ref::<ServerIdentityChanged>().is_some() => {
            Err(error(failure))
        }
        Err(failure) => match local_fallback(&connection) {
            Some(alternate) => probe(&alternate).await.map(|_| ()).map_err(|other| {
                if other.downcast_ref::<ServerIdentityChanged>().is_some() {
                    error(other)
                } else {
                    error(
                        failure.context(format!("The other local address also failed: {other:#}")),
                    )
                }
            }),
            None => Err(error(failure)),
        },
    }
}

#[tauri::command]
pub async fn trust_server_identity(
    state: State<'_, AppState>,
    id: Uuid,
    expected: Uuid,
    actual: Uuid,
    endpoint: String,
) -> Result<(), String> {
    let mut manager = state.connections.lock().await;
    if manager.selected != Some(id) || manager.session.is_some() || manager.pending_login.is_some()
    {
        return Err("Disconnect before trusting a different server".into());
    }
    let store = store().map_err(error)?;
    kompress_app::connection_management::runtime::trust_server_identity(
        &store, id, expected, actual, endpoint,
    )
    .await
    .map_err(error)?;
    manager.verified = None;
    Ok(())
}
pub(crate) fn accept_login(
    state: &AppState,
    manager: &mut Manager,
    attempt: kompress_app::connection_management::runtime::LoginAttempt,
) -> Result<LoginReply> {
    use kompress_app::connection_management::runtime::LoginAttempt;
    match attempt {
        LoginAttempt::Complete(session) => Ok(LoginReply::Authenticated {
            session: activate(state, manager, session)?,
        }),
        LoginAttempt::SecondFactor(pending) => {
            manager.pending_login = Some(pending);
            Ok(LoginReply::SecondFactor)
        }
    }
}
fn response(state: &AppState, session: &ManagedSession) -> Result<AuthResponse> {
    let view = session.view()?;
    Ok(AuthResponse {
        active_profile: state.active_profile.scope().active().map(str::to_owned),
        user_id: view.user_id,
        role: view.role,
        username: view.username,
        permissions_len: 0,
        timezone: view.timezone,
        phone_country: view.phone_country,
        server_id: view.server_id,
        requires_security_setup: view.requires_security_setup,
    })
}
pub(crate) fn activate(
    state: &AppState,
    manager: &mut Manager,
    session: Arc<ManagedSession>,
) -> Result<AuthResponse> {
    let view = session.view()?;
    let mut grpc = GrpcClient::from_channel(session.channel.clone())?;
    grpc.auth_token = Some(session.handle.clone());
    let mut grpc_state = lock_state(&state.grpc, "grpc").map_err(anyhow::Error::msg)?;
    let mut auth_token = lock_state(&state.auth_token, "auth token").map_err(anyhow::Error::msg)?;
    let mut auth_server_id = lock_state(&state.auth_server_id, "auth server id").map_err(anyhow::Error::msg)?;
    *grpc_state = Some(grpc);
    *auth_token = Some(session.handle.clone());
    *auth_server_id = Some(session.server.to_string());
    state.table_structures.clear();
    state.active_profile.signed_in(profile_scope::Owner {
        server_id: view.server_id,
        user_id: view.user_id,
    });
    let result = response(state, &session)?;
    manager.session = Some(session);
    Ok(result)
}

#[tauri::command]
pub async fn connections(state: State<'_, AppState>) -> Result<Registry, String> {
    let mut manager = state.connections.lock().await;
    manager
        .initialize(&lock_state(&state.endpoint, "endpoint")?)
        .map_err(error)?;
    store().and_then(|s| s.load()).map_err(error)
}
#[tauri::command]
pub async fn repair_connection_history(state: State<'_, AppState>) -> Result<(), String> {
    let _manager = state.connections.lock().await;
    store().and_then(|store| store.repair_history()).map_err(error)
}

#[tauri::command]
pub async fn save_connection(
    state: State<'_, AppState>,
    mut connection: Connection,
) -> Result<(), String> {
    let manager = state.connections.lock().await;
    connection.endpoint =
        kompress_app::connection_management::model::normalize_endpoint(&connection.endpoint)
            .map_err(error)?;
    connection.name = connection.name.trim().to_owned();
    let endpoint = connection.endpoint.clone();
    let mut previous_endpoint: Option<String> = None;
    store()
        .and_then(|s| {
            s.update(|r| {
                connection.validate()?;
                if let Some(existing) = r.connections.iter_mut().find(|c| c.id == connection.id) {
                    ensure!(
                        !existing.managed,
                        "Connection is managed by your administrator"
                    );
                    ensure!(
                        existing.server_id == connection.server_id && !connection.managed,
                        "Create a new connection to trust a different server"
                    );
                    ensure!(
                        manager.selected != Some(connection.id)
                            || manager.session.is_none()
                            || existing.endpoint == connection.endpoint,
                        "Disconnect before changing the active server address"
                    );
                    if existing.endpoint != connection.endpoint {
                        previous_endpoint = Some(existing.endpoint.clone());
                    }
                    existing.name = connection.name;
                    existing.endpoint = connection.endpoint;
                } else {
                    ensure!(
                        !connection.managed,
                        "Managed connections must come from administrator configuration"
                    );
                    connection.server_id = None;
                    connection.last_connected_at = None;
                    connection.remembered_username = None;
                    r.connections.push(connection);
                }
                Ok(())
            })
        })
        .map_err(error)?;
    if let Some(previous) = previous_endpoint {
        if kompress_app::ssh_tunnel::is_ssh_endpoint(&previous) {
            kompress_app::ssh_tunnel::invalidate_tunnel(&previous).await;
        }
    }
    if kompress_app::ssh_tunnel::is_ssh_endpoint(&endpoint) {
        kompress_app::ssh_tunnel::invalidate_tunnel(&endpoint).await;
    }
    Ok(())
}
#[tauri::command]
pub async fn remove_connection(state: State<'_, AppState>, id: Uuid) -> Result<(), String> {
    let mut manager = state.connections.lock().await;
    if manager.selected == Some(id) {
        if manager.session.is_some() {
            return Err("Sign out before removing the current server".into());
        }
        clear(&state, &mut manager).await?;
    }
    let store = store().map_err(error)?;
    let saved = store
        .load()
        .and_then(|r| r.get(id).cloned())
        .map_err(error)?;
    if saved.managed {
        return Err("Connection is managed by your administrator".into());
    }
    let endpoint = saved.endpoint.clone();
    let lease = store.exclusive_lease(id).map_err(error)?;
    if let Some(server) = saved.server_id {
        let credential_store = store.clone();
        tokio::task::spawn_blocking(move || {
            let _lease = lease;
            kompress_app::connection_management::credentials::forget_all(&credential_store, id, server)
        })
        .await
        .map_err(|_| "Credential cleanup worker failed".to_string())?
        .map_err(error)?;
    }
    store.update(|r| r.remove(id)).map_err(error)?;
    if manager.selected == Some(id) {
        manager.selected = None;
    }
    if kompress_app::ssh_tunnel::is_ssh_endpoint(&endpoint) {
        let clear_target = endpoint.clone();
        let _ = tokio::task::spawn_blocking(move || {
            let _ = kompress_app::ssh_tunnel::clear_tunnel_auth(&clear_target);
        })
        .await;
        kompress_app::ssh_tunnel::invalidate_tunnel(&endpoint).await;
    }
    Ok(())
}
#[tauri::command]
pub async fn connection_startup(
    state: State<'_, AppState>,
    default_connection: Option<Uuid>,
    startup: Startup,
) -> Result<(), String> {
    let _manager = state.connections.lock().await;
    store()
        .and_then(|s| {
            s.update(|r| {
                r.default_connection = default_connection;
                r.startup = startup;
                Ok(())
            })
        })
        .map_err(error)
}
#[tauri::command]
pub async fn select_connection(state: State<'_, AppState>, id: Uuid) -> Result<String, String> {
    let mut manager = state.connections.lock().await;
    manager
        .initialize(&lock_state(&state.endpoint, "endpoint")?)
        .map_err(error)?;
    if state.imports.has_running() {
        return Err("Wait for the active import to finish before switching connections".into());
    }
    let connection = store()
        .and_then(|s| s.load())
        .and_then(|r| r.get(id).cloned())
        .map_err(error)?;
    if manager.selected == Some(id) && manager.session.is_some() {
        return Ok(connection.endpoint);
    }
    manager.verified = None;
    let verified = VerifiedConnection::open_detected(store().map_err(error)?, id)
        .await
        .map_err(error)?;
    let endpoint = verified.connection.endpoint.clone();
    clear(&state, &mut manager).await?;
    manager.verified = Some(verified);
    manager.selected = Some(id);
    manager.initialized = true;
    *lock_state(&state.endpoint, "endpoint")? = endpoint.clone();
    Ok(endpoint)
}
#[tauri::command]
pub fn export_connections() -> Result<String, String> {
    store().and_then(|s| s.export()).map_err(error)
}
#[tauri::command]
pub fn import_connections(document: String) -> Result<(), String> {
    store().and_then(|s| s.import(&document)).map_err(error)
}
#[tauri::command]
pub async fn get_endpoint(state: State<'_, AppState>) -> Result<String, String> {
    let mut manager = state.connections.lock().await;
    manager
        .initialize(&lock_state(&state.endpoint, "endpoint")?)
        .map_err(error)?;
    let endpoint = match manager.selected {
        Some(id) => store()
            .and_then(|s| s.load())
            .and_then(|r| r.get(id).map(|c| c.endpoint.clone()))
            .map_err(error)?,
        None => String::new(),
    };
    if !endpoint.is_empty() {
        *lock_state(&state.endpoint, "endpoint")? = endpoint.clone();
    }
    Ok(endpoint)
}
#[tauri::command]
pub async fn set_endpoint(state: State<'_, AppState>, endpoint: String) -> Result<String, String> {
    if state.connections.lock().await.session.is_some() {
        return Err("Use Connections and devices to switch an authenticated connection".into());
    }
    let endpoint =
        kompress_app::connection_management::model::normalize_endpoint(&endpoint).map_err(error)?;
    let store = store().map_err(error)?;
    let id = store
        .update(|r| {
            if let Some(c) = r.connections.iter().find(|c| c.endpoint == endpoint) {
                return Ok(c.id);
            }
            let c = Connection::new(endpoint.clone(), &endpoint)?;
            let id = c.id;
            r.connections.push(c);
            Ok(id)
        })
        .map_err(error)?;
    select_connection(state, id).await
}
#[tauri::command]
pub async fn test_connection(
    state: State<'_, AppState>,
    endpoint: String,
) -> Result<String, String> {
    let mut manager = state.connections.lock().await;
    let id = manager.selected(&state).map_err(error)?;
    let saved = store()
        .and_then(|s| s.load())
        .and_then(|r| r.get(id).cloned())
        .map_err(error)?;
    if !endpoint.is_empty() && endpoint != saved.endpoint {
        return Err("Select the saved connection before testing it".into());
    }
    probe(&saved).await.map_err(error)?;
    Ok("ready".into())
}
#[tauri::command]
pub async fn login(
    state: State<'_, AppState>,
    username: String,
    password: String,
    remember: Option<bool>,
    device_label: Option<String>,
) -> Result<LoginReply, String> {
    let mut manager = state.connections.lock().await;
    let id = manager.selected(&state).map_err(error)?;
    clear(&state, &mut manager).await?;
    let verified = VerifiedConnection::open(store().map_err(error)?, id)
        .await
        .map_err(error)?;
    let session = verified
        .login(
            username,
            password,
            ClientKind::Desktop,
            device_label.unwrap_or_else(|| "Desktop".into()),
            env!("CARGO_PKG_VERSION").into(),
            remember.unwrap_or(false),
        )
        .await
        .map_err(error)?;
    accept_login(&state, &mut manager, session).map_err(error)
}
#[tauri::command]
pub async fn register(
    state: State<'_, AppState>,
    username: String,
    email: String,
    password: String,
    confirmation: String,
    timezone: String,
    phone_country: String,
) -> Result<AuthResponse, String> {
    {
        let mut manager = state.connections.lock().await;
        let id = manager.selected(&state).map_err(error)?;
        let verified = VerifiedConnection::open(store().map_err(error)?, id)
            .await
            .map_err(error)?;
        let mut auth = kompress_app::auth::AuthClient::with_channel(verified.channel.clone())
            .await
            .map_err(error)?;
        auth.register(
            username.clone(),
            email,
            Some(password.clone()),
            Some(confirmation),
            timezone,
            phone_country,
        )
        .await
        .map_err(error)?;
    }
    match login(state, username, password, Some(false), None).await? {
        LoginReply::Authenticated { session } => Ok(session),
        LoginReply::SecondFactor => Err("Sign in to complete authenticator verification".into()),
    }
}
#[tauri::command]
pub async fn restore_session(
    state: State<'_, AppState>,
    refresh: bool,
) -> Result<Option<AuthResponse>, String> {
    let mut manager = state.connections.lock().await;
    if let Some(session) = &manager.session {
        session.renew(refresh).await.map_err(error)?;
        return Ok(Some(response(&state, session).map_err(error)?));
    }
    let id = manager.selected(&state).map_err(error)?;
    let verified = match manager.verified.take() {
        Some(verified) => verified,
        None => VerifiedConnection::open_detected(store().map_err(error)?, id)
            .await
            .map_err(error)?,
    };
    let saved = verified.restore().await.map_err(error)?;
    saved
        .map(|session| activate(&state, &mut manager, session).map_err(error))
        .transpose()
}
#[tauri::command]
pub async fn recover_session(state: State<'_, AppState>) -> Result<Option<AuthResponse>, String> {
    let mut manager = state.connections.lock().await;
    if let Some(session) = &manager.session {
        match session.renew(true).await {
            Ok(()) => return Ok(Some(response(&state, session).map_err(error)?)),
            Err(failure) if session.failure().is_none() && is_connection_interruption(&failure) => {
                return Err(error(failure));
            }
            Err(_) => {}
        }
    }
    clear(&state, &mut manager).await?;
    Ok(None)
}
#[tauri::command]
pub async fn reconnect_session(state: State<'_, AppState>) -> Result<Option<AuthResponse>, String> {
    let mut manager = state.connections.lock().await;
    if let Some(session) = &manager.session {
        let renewed = match session.reachable().await {
            Ok(()) => session.renew(false).await,
            Err(failure) => Err(failure),
        };
        match renewed {
            Ok(()) => return Ok(Some(response(&state, session).map_err(error)?)),
            Err(failure) if session.failure().is_none() && is_connection_interruption(&failure) => {
                return Err(error(failure));
            }
            Err(_) => {}
        }
    }
    clear(&state, &mut manager).await?;
    Ok(None)
}
#[tauri::command]
pub async fn logout(state: State<'_, AppState>) -> Result<(), String> {
    let mut manager = state.connections.lock().await;
    let result = match &manager.session {
        Some(session) => session.logout().await.map_err(error),
        None => Ok(()),
    };
    // A session that only expired keeps its profile for the same person signing in again.
    state.active_profile.signed_out();
    clear(&state, &mut manager).await?;
    result
}
#[tauri::command]
pub async fn change_password(
    state: State<'_, AppState>,
    current: String,
    replacement: String,
    confirmation: String,
) -> Result<(), String> {
    let manager = state.connections.lock().await;
    let session = manager.session.as_ref().ok_or("Sign in first")?;
    let mut auth = kompress_app::auth::AuthClient::with_channel(session.channel.clone())
        .await
        .map_err(error)?;
    auth.change_password(&session.handle, current, replacement, confirmation)
        .await
        .map_err(error)?;
    Ok(())
}
#[tauri::command]
pub async fn device_sessions(
    state: State<'_, AppState>,
    user_id: Option<String>,
) -> Result<Vec<DeviceSession>, String> {
    let manager = state.connections.lock().await;
    manager
        .session
        .as_ref()
        .ok_or("Sign in first")?
        .list_sessions(user_id.unwrap_or_default())
        .await
        .map_err(error)
}
#[tauri::command]
pub async fn revoke_device_session(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let mut manager = state.connections.lock().await;
    let session = manager.session.as_ref().ok_or("Sign in first")?;
    let current = session.view().map_err(error)?.session_id == id;
    let result = session.revoke(id).await.map_err(error);
    if current {
        clear(&state, &mut manager).await?;
    }
    result
}
#[tauri::command]
pub async fn revoke_all_device_sessions(state: State<'_, AppState>) -> Result<(), String> {
    let mut manager = state.connections.lock().await;
    manager
        .session
        .as_ref()
        .ok_or("Sign in first")?
        .revoke_all()
        .await
        .map_err(error)?;
    clear(&state, &mut manager).await?;
    Ok(())
}
#[tauri::command]
pub async fn connection_activity(state: State<'_, AppState>) -> Result<(), String> {
    let manager = state.connections.lock().await;
    if let Some(session) = &manager.session {
        session.touch().await.map_err(error)?;
    }
    Ok(())
}

#[derive(Serialize)]
#[serde(tag = "state", rename_all = "snake_case")]
pub enum ConnectionHealth {
    SignedOut,
    Active {
        failure: Option<String>,
        requires_security_setup: bool,
    },
}
#[tauri::command]
pub async fn connection_failure(state: State<'_, AppState>) -> Result<ConnectionHealth, String> {
    let manager = state.connections.lock().await;
    Ok(match &manager.session {
        Some(session) => ConnectionHealth::Active {
            failure: session.failure(),
            requires_security_setup: session.view().map_err(error)?.requires_security_setup,
        },
        None => ConnectionHealth::SignedOut,
    })
}

#[tauri::command]
pub async fn active_connection(state: State<'_, AppState>) -> Result<Option<Connection>, String> {
    let mut manager = state.connections.lock().await;
    manager
        .initialize(&lock_state(&state.endpoint, "endpoint")?)
        .map_err(error)?;
    manager
        .selected
        .map(|id| {
            store()
                .and_then(|s| s.load())
                .and_then(|r| r.get(id).cloned())
                .map_err(error)
        })
        .transpose()
}

#[tauri::command]
pub async fn ssh_tunnel_auth_status(
    endpoint: String,
) -> Result<kompress_app::ssh_tunnel::SshTunnelAuthStatus, String> {
    store().map_err(error)?;
    tokio::task::spawn_blocking(move || kompress_app::ssh_tunnel::tunnel_auth_status(&endpoint))
        .await
        .map_err(|_| "SSH tunnel credential worker failed".to_string())?
        .map_err(error)
}

#[tauri::command]
pub async fn save_ssh_tunnel_auth(
    endpoint: String,
    auth: kompress_app::ssh_tunnel::SshTunnelAuth,
) -> Result<kompress_app::ssh_tunnel::SshTunnelAuthStatus, String> {
    store().map_err(error)?;
    let target = endpoint.clone();
    let status = tokio::task::spawn_blocking(move || {
        kompress_app::ssh_tunnel::save_tunnel_auth(&target, auth)
    })
    .await
    .map_err(|_| "SSH tunnel credential worker failed".to_string())?
    .map_err(error)?;
    kompress_app::ssh_tunnel::invalidate_tunnel(&endpoint).await;
    Ok(status)
}

#[tauri::command]
pub async fn clear_ssh_tunnel_auth(endpoint: String) -> Result<(), String> {
    store().map_err(error)?;
    let target = endpoint.clone();
    tokio::task::spawn_blocking(move || kompress_app::ssh_tunnel::clear_tunnel_auth(&target))
        .await
        .map_err(|_| "SSH tunnel credential worker failed".to_string())?
        .map_err(error)?;
    kompress_app::ssh_tunnel::invalidate_tunnel(&endpoint).await;
    Ok(())
}

#[tauri::command]
pub async fn trust_ssh_host_key(
    endpoint: String,
    expected_fingerprint: Option<String>,
    new_fingerprint: String,
) -> Result<(), String> {
    store().map_err(error)?;
    let target = endpoint.clone();
    tokio::task::spawn_blocking(move || {
        kompress_app::ssh_tunnel::trust_host_key(
            &target,
            expected_fingerprint.as_deref(),
            &new_fingerprint,
        )
    })
    .await
    .map_err(|_| "SSH host key worker failed".to_string())?
    .map_err(error)?;
    kompress_app::ssh_tunnel::invalidate_tunnel(&endpoint).await;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn connection_interruptions_are_classified_by_grpc_status() {
        for code in [tonic::Code::Unavailable, tonic::Code::DeadlineExceeded] {
            let failure = anyhow::Error::new(tonic::Status::new(code, "server stopped"))
                .context("session identity lookup failed");
            assert!(is_connection_interruption(&failure));
        }
        for code in [tonic::Code::Unauthenticated, tonic::Code::PermissionDenied, tonic::Code::Internal] {
            assert!(!is_connection_interruption(&tonic::Status::new(code, "failure").into()));
        }
        assert!(!is_connection_interruption(&anyhow::anyhow!("server unavailable")));
    }

    #[test]
    fn retry_reopens_last_connection_even_when_startup_asks() {
        let mut older = Connection::new("Older server".into(), "http://127.0.0.1:50052").unwrap();
        older.last_connected_at = Some(jiff::Timestamp::from_second(100).unwrap());
        let mut local = Connection::new("Local server".into(), "http://[::1]:50051").unwrap();
        local.last_connected_at = Some(jiff::Timestamp::from_second(200).unwrap());
        let registry = Registry {
            startup: Startup::Ask,
            default_connection: Some(older.id),
            connections: vec![local.clone(), older],
            ..Registry::default()
        };
        assert_eq!(
            connection_for_intent(&registry, ConnectIntent::Startup).unwrap(),
            None
        );
        assert_eq!(
            connection_for_intent(&registry, ConnectIntent::Retry).unwrap(),
            Some(local.id)
        );
    }

    #[test]
    fn retry_uses_only_saved_server_without_connection_history() {
        let local = Connection::new("Local server".into(), "http://[::1]:50051").unwrap();
        let registry = Registry {
            startup: Startup::Ask,
            connections: vec![local.clone()],
            ..Registry::default()
        };
        assert_eq!(
            connection_for_intent(&registry, ConnectIntent::Retry).unwrap(),
            Some(local.id)
        );
    }

    #[test]
    fn retry_does_not_guess_between_servers_without_history_or_default() {
        let first = Connection::new("First".into(), "http://127.0.0.1:50051").unwrap();
        let second = Connection::new("Second".into(), "http://127.0.0.1:50052").unwrap();
        let mut registry = Registry {
            connections: vec![first.clone(), second],
            ..Registry::default()
        };
        assert_eq!(
            connection_for_intent(&registry, ConnectIntent::Retry).unwrap(),
            None
        );
        registry.default_connection = Some(first.id);
        assert_eq!(
            connection_for_intent(&registry, ConnectIntent::Retry).unwrap(),
            Some(first.id)
        );
        assert_eq!(
            connection_for_intent(&Registry::default(), ConnectIntent::Retry).unwrap(),
            None
        );
    }

    #[test]
    fn default_discovery_checks_both_loopback_families() {
        assert_eq!(
            discovery_endpoints(kompress_app::transport::DEFAULT_GRPC_ENDPOINT),
            vec!["http://[::1]:50051", "http://127.0.0.1:50051"]
        );
        assert_eq!(
            discovery_endpoints(""),
            discovery_endpoints(kompress_app::transport::DEFAULT_GRPC_ENDPOINT)
        );
    }

    #[test]
    fn explicit_addresses_do_not_fall_back_to_another_server() {
        for endpoint in ["https://office.example:50051", "http://127.0.0.1:50052"] {
            assert_eq!(discovery_endpoints(endpoint), vec![endpoint]);
        }
    }

    #[test]
    fn local_address_fallback_preserves_identity_and_respects_managed_addresses() {
        let mut connection =
            Connection::new("Local".into(), kompress_app::transport::DEFAULT_GRPC_ENDPOINT).unwrap();
        let identity = Uuid::new_v4();
        connection.server_id = Some(identity);
        let alternate = local_fallback(&connection).unwrap();
        assert_eq!(alternate.endpoint, "http://127.0.0.1:50051");
        assert_eq!(alternate.id, connection.id);
        assert_eq!(alternate.server_id, Some(identity));
        assert!(alternate.verify_identity(Uuid::new_v4()).is_err());
        assert_eq!(
            local_fallback(&alternate).unwrap().endpoint,
            connection.endpoint
        );
        connection.managed = true;
        assert!(local_fallback(&connection).is_none());
        connection.managed = false;
        connection.endpoint = "https://office.example:50051".into();
        assert!(local_fallback(&connection).is_none());
    }
}
