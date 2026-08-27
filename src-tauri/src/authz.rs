// Client-side mirror of server RBAC – port of `komp_ac/client-gui/src/authz.rs:1`
use common::proto::komp_ac::auth::{AuthorizationSnapshot, Permission};

pub const STRUCT_PROFILE: &str = "struct:profile";
pub const STRUCT_TABLE: &str = "struct:table";
pub const STRUCT_SCRIPT: &str = "struct:script";
pub const STRUCT_VALIDATION: &str = "struct:validation";
pub const STRUCT_ROLE: &str = "struct:role";
pub const STRUCT_USER: &str = "struct:user";
pub const MANAGE: &str = "manage";
pub const READ: &str = "read";
pub const ALL_EXCHANGE_RATES: &str = "exchange-rates:*";
pub const EXPORT: &str = "export";
pub const IMPORT: &str = "import";

pub fn permissions_permit(perms: &[Permission], object: &str, action: &str) -> bool {
  perms.iter().any(|p| p.action == action && object_matches(&p.object, object))
}
pub fn permits(snap: &AuthorizationSnapshot, object: &str, action: &str) -> bool {
  permissions_permit(&snap.permissions, object, action)
}
pub fn can_manage(snap: &AuthorizationSnapshot, area: &str) -> bool {
  permits(snap, area, MANAGE)
}
pub fn can_read_exchange_rates(snap: &AuthorizationSnapshot) -> bool {
  permits(snap, ALL_EXCHANGE_RATES, READ)
}
pub fn can_transfer_anything(snap: &AuthorizationSnapshot, action: &str) -> bool {
  snap.permissions.iter().any(|p| p.action == action && p.object.starts_with("data:"))
}
pub fn outranks(actor: &str, target: &str) -> bool { rank(actor) > rank(target) }
fn rank(role: &str) -> u8 {
  match role {
    "superadmin" => 3,
    "admin" => 2,
    _ => 1,
  }
}
pub fn table_object(profile: &str, table: &str) -> String { format!("data:{profile}/{table}") }
pub fn is_direct_permission(perms: &[Permission], object: &str, action: &str) -> bool {
  perms.iter().any(|p| p.object == object && p.action == action)
}
fn object_matches(pattern: &str, object: &str) -> bool {
  match pattern.strip_suffix('*') {
    Some(prefix) => object.starts_with(prefix),
    None => pattern == object,
  }
}
