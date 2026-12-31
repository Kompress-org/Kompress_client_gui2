use std::fmt;

/// The profile whose tables belong to every other profile.
pub const SHARED_PROFILE: &str = "global";

/// What the person may touch right now.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Scope {
    pub(crate) active: Option<String>,
    pub(crate) sign_in: u64,
}

impl Scope {
    pub fn active(&self) -> Option<&str> {
        self.active.as_deref()
    }

    /// Changes when another person signs in, so what belongs to the one before can be dropped.
    pub fn sign_in(&self) -> u64 {
        self.sign_in
    }

    /// The shared profile is open to everyone. Any other one must be the active profile.
    pub fn contains(&self, profile: &str) -> bool {
        profile.is_empty() || profile == SHARED_PROFILE || self.active() == Some(profile)
    }

    pub fn check(&self, profile: &str) -> Result<(), ScopeError> {
        if self.contains(profile) {
            return Ok(());
        }
        Err(ScopeError {
            profile: profile.to_owned(),
            active: self.active.clone(),
        })
    }
}

/// A request for a profile the person does not work in.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ScopeError {
    profile: String,
    active: Option<String>,
}

impl fmt::Display for ScopeError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match &self.active {
            Some(active) => write!(
                f,
                "Profile {} is not available while you work in {active}",
                self.profile
            ),
            None => write!(f, "Choose a profile before opening {}", self.profile),
        }
    }
}

impl std::error::Error for ScopeError {}

impl ScopeError {
    /// The shape in which commands report their errors to the interface.
    pub fn to_json(&self) -> String {
        let key = match self.active {
            Some(_) => "profile-scope-outside",
            None => "profile-scope-none",
        };
        serde_json::json!({
            "kind": "profile_scope",
            "message": self.to_string(),
            "i18n_key": key,
            "args": { "profile": self.profile, "active": self.active.as_deref().unwrap_or_default() },
        })
        .to_string()
    }
}

impl From<ScopeError> for String {
    fn from(error: ScopeError) -> Self {
        error.to_json()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn working_in(active: &str) -> Scope {
        Scope {
            active: Some(active.into()),
            sign_in: 1,
        }
    }

    #[test]
    fn a_profile_allows_itself_and_the_shared_one_only() {
        let scope = working_in("y2026");
        assert!(scope.check("y2026").is_ok());
        assert!(scope.check("global").is_ok());
        for other in ["y2025", "Y2026", " y2026", "y2026 "] {
            assert!(scope.check(other).is_err(), "{other:?}");
        }
    }

    #[test]
    fn global_allows_only_global() {
        let scope = working_in(SHARED_PROFILE);
        assert!(scope.check("global").is_ok());
        assert!(scope.check("y2026").is_err());
    }

    #[test]
    fn without_a_profile_only_the_shared_one_is_open() {
        let scope = Scope::default();
        assert!(scope.check("global").is_ok());
        let error: serde_json::Value =
            serde_json::from_str(&scope.check("y2026").unwrap_err().to_json()).unwrap();
        assert_eq!(error["i18n_key"], "profile-scope-none");
    }

    #[test]
    fn the_error_names_both_profiles_for_the_translation() {
        let error: serde_json::Value =
            serde_json::from_str(&working_in("y2026").check("y2025").unwrap_err().to_json()).unwrap();
        assert_eq!(error["i18n_key"], "profile-scope-outside");
        assert_eq!(error["args"]["profile"], "y2025");
        assert_eq!(error["args"]["active"], "y2026");
    }
}
