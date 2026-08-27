use std::sync::{Arc, Mutex};
use tokio::sync::OnceCell;

use crate::grpc::GrpcClient;

pub struct AppState {
  pub grpc: Arc<Mutex<Option<GrpcClient>>>,
  pub endpoint: Arc<Mutex<String>>,
  pub auth_token: Arc<Mutex<Option<String>>>,
}

impl AppState {
  pub fn new() -> Self {
    let endpoint = std::env::var("GRPC_ENDPOINT").unwrap_or_else(|_| "http://[::1]:50051".into());
    Self {
      grpc: Arc::new(Mutex::new(None)),
      endpoint: Arc::new(Mutex::new(endpoint)),
      auth_token: Arc::new(Mutex::new(None)),
    }
  }
}

impl Default for AppState {
  fn default() -> Self { Self::new() }
}
