use anyhow::{anyhow, Result};
use common::proto::komp_ac::auth::{
  AddRoleRequest, AssignUserRoleRequest, AuthResponse, AuthorizationSnapshot, GrantPermissionRequest,
  ListGrantableObjectsRequest, ListRolePermissionsRequest, ListRolesRequest, ListUsersRequest, LoginRequest,
  LoginResponse, LogoutRequest, RemoveRoleRequest, ResetUserPasswordRequest, RevokePermissionRequest,
  RevokeUserSessionsRequest, ChangePasswordRequest, RegisterRequest,
  auth_service_client::AuthServiceClient,
};
use tonic::{metadata::MetadataValue, Request, transport::Channel};

#[derive(Clone)]
pub struct AuthClient { client: AuthServiceClient<Channel> }

fn bearer(token: &str) -> Result<MetadataValue<tonic::metadata::Ascii>> {
  MetadataValue::try_from(format!("Bearer {token}")).map_err(|e| anyhow!("{e}"))
}

impl AuthClient {
  pub async fn with_channel(channel: Channel) -> Result<Self> {
    Ok(Self { client: AuthServiceClient::new(channel) })
  }
  pub async fn login(&mut self, identifier: String, password: String) -> Result<LoginResponse> {
    let req = Request::new(LoginRequest { identifier, password });
    Ok(self.client.login(req).await?.into_inner())
  }
  pub async fn register(&mut self, username: String, email: String, password: String, password_confirmation: String, timezone: String, phone_country: String) -> Result<AuthResponse> {
    let req = Request::new(RegisterRequest { username, email, password, password_confirmation, timezone, phone_country });
    Ok(self.client.register(req).await?.into_inner())
  }
  pub async fn change_password(&mut self, token: &str, current_password: String, new_password: String, new_password_confirmation: String) -> Result<()> {
    let mut req = Request::new(ChangePasswordRequest { current_password, new_password, new_password_confirmation });
    req.metadata_mut().insert("authorization", bearer(token)?);
    self.client.change_password(req).await?;
    Ok(())
  }
  pub async fn logout(&mut self, token: &str) -> Result<()> {
    let mut req = Request::new(LogoutRequest {});
    req.metadata_mut().insert("authorization", bearer(token)?);
    self.client.logout(req).await?;
    Ok(())
  }
  pub async fn reset_user_password(&mut self, token: &str, username: String, new_password: String, new_password_confirmation: String) -> Result<()> {
    let mut req = Request::new(ResetUserPasswordRequest { username, new_password, new_password_confirmation });
    req.metadata_mut().insert("authorization", bearer(token)?);
    self.client.reset_user_password(req).await?;
    Ok(())
  }
  pub async fn get_authorization(&mut self, token: &str) -> Result<AuthorizationSnapshot> {
    let mut req = Request::new(common::proto::komp_ac::auth::GetAuthorizationRequest {});
    req.metadata_mut().insert("authorization", bearer(token)?);
    Ok(self.client.get_authorization(req).await?.into_inner())
  }
  pub async fn list_roles(&mut self, token: &str) -> Result<Vec<common::proto::komp_ac::auth::Role>> {
    let mut req = Request::new(ListRolesRequest {});
    req.metadata_mut().insert("authorization", bearer(token)?);
    Ok(self.client.list_roles(req).await?.into_inner().roles)
  }
  pub async fn add_role(&mut self, token: &str, name: String, parent: String) -> Result<()> {
    let mut req = Request::new(AddRoleRequest { name, parent });
    req.metadata_mut().insert("authorization", bearer(token)?);
    self.client.add_role(req).await?;
    Ok(())
  }
  pub async fn remove_role(&mut self, token: &str, name: String) -> Result<()> {
    let mut req = Request::new(RemoveRoleRequest { name });
    req.metadata_mut().insert("authorization", bearer(token)?);
    self.client.remove_role(req).await?;
    Ok(())
  }
  pub async fn grant_permission(&mut self, token: &str, role: String, object: String, action: String) -> Result<()> {
    let mut req = Request::new(GrantPermissionRequest { role, object, action });
    req.metadata_mut().insert("authorization", bearer(token)?);
    self.client.grant_permission(req).await?;
    Ok(())
  }
  pub async fn revoke_permission(&mut self, token: &str, role: String, object: String, action: String) -> Result<()> {
    let mut req = Request::new(RevokePermissionRequest { role, object, action });
    req.metadata_mut().insert("authorization", bearer(token)?);
    self.client.revoke_permission(req).await?;
    Ok(())
  }
  pub async fn try_revoke_permission(&mut self, token: &str, role: String, object: String, action: String) -> Result<bool> {
    let mut req = Request::new(RevokePermissionRequest { role, object, action });
    req.metadata_mut().insert("authorization", bearer(token)?);
    match self.client.revoke_permission(req).await {
      Ok(_) => Ok(true),
      Err(s) if s.code() == tonic::Code::NotFound => Ok(false),
      Err(s) => Err(s.into()),
    }
  }
  pub async fn list_role_permissions(&mut self, token: &str, role: String) -> Result<common::proto::komp_ac::auth::RolePermissions> {
    let mut req = Request::new(ListRolePermissionsRequest { role });
    req.metadata_mut().insert("authorization", bearer(token)?);
    Ok(self.client.list_role_permissions(req).await?.into_inner())
  }
  pub async fn list_grantable_objects(&mut self, token: &str, target_role: String) -> Result<Vec<common::proto::komp_ac::auth::GrantableObject>> {
    let mut req = Request::new(ListGrantableObjectsRequest { target_role });
    req.metadata_mut().insert("authorization", bearer(token)?);
    Ok(self.client.list_grantable_objects(req).await?.into_inner().objects)
  }
  pub async fn assign_user_role(&mut self, token: &str, username: String, role: String) -> Result<()> {
    let mut req = Request::new(AssignUserRoleRequest { username, role });
    req.metadata_mut().insert("authorization", bearer(token)?);
    self.client.assign_user_role(req).await?;
    Ok(())
  }
  pub async fn list_users(&mut self, token: &str) -> Result<Vec<common::proto::komp_ac::auth::UserSummary>> {
    let mut req = Request::new(ListUsersRequest {});
    req.metadata_mut().insert("authorization", bearer(token)?);
    Ok(self.client.list_users(req).await?.into_inner().users)
  }
  pub async fn revoke_user_sessions(&mut self, token: &str, username: String) -> Result<()> {
    let mut req = Request::new(RevokeUserSessionsRequest { username });
    req.metadata_mut().insert("authorization", bearer(token)?);
    self.client.revoke_user_sessions(req).await?;
    Ok(())
  }
}
