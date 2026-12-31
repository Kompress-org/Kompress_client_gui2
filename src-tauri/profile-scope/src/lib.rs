//! The profile the signed-in person works in, and the boundary around it.
//!
//! The active profile changes only through [`ActiveProfile::select`], which the
//! app calls when the person chooses a profile. Every command is checked against
//! it by [`Scope::check_command`]: it may touch the active profile and the shared
//! one, and nothing else unless [`commands::MAY_LEAVE_SCOPE`] names it.

mod active;
pub mod commands;
mod scope;

pub use active::{ActiveProfile, Owner};
pub use scope::{SHARED_PROFILE, Scope, ScopeError};
