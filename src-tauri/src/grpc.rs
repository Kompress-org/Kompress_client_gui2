use anyhow::Result;
use tonic::transport::Channel;

pub use kompress_app::grpc::{GrpcClient, PostOperation};

pub async fn channel_for(endpoint: &str) -> Result<Channel> {
    kompress_app::transport::connect_channel(endpoint).await
}
