use anyhow::Result;
use tonic::transport::Channel;

pub use komp_app::grpc::{GrpcClient, PostOperation};

pub async fn channel_for(endpoint: &str) -> Result<Channel> {
    komp_app::transport::connect_channel(endpoint).await
}
