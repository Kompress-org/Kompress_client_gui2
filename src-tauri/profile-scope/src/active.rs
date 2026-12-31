use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};

use crate::Scope;

/// Who is signed in, and where. Each owner has an own active profile.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Owner {
    pub server_id: String,
    pub user_id: String,
}

impl Owner {
    fn key(&self) -> String {
        format!("{}/{}", self.server_id, self.user_id)
    }
}

#[derive(Debug, Default)]
struct State {
    owner: Option<Owner>,
    scope: Scope,
}

/// The one place that knows which profile the signed-in person works in.
///
/// The last choice of each owner is kept in `file`, so the next sign-in resumes
/// it. Nothing else ever fills it in: without a choice no profile is active.
#[derive(Debug, Default)]
pub struct ActiveProfile {
    state: Mutex<State>,
    file: Option<PathBuf>,
}

impl ActiveProfile {
    pub fn new(file: Option<PathBuf>) -> Self {
        Self {
            state: Mutex::default(),
            file,
        }
    }

    /// Every change below assigns whole values, so a poisoned state is still consistent.
    fn state(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    pub fn scope(&self) -> Scope {
        self.state().scope.clone()
    }

    /// Someone signed in. The same person keeps the profile they work in, for
    /// example after their session expired. Anyone else resumes their own last choice.
    pub fn signed_in(&self, owner: Owner) -> Scope {
        let mut state = self.state();
        if state.owner.as_ref() != Some(&owner) {
            state.scope = Scope {
                active: self.remembered().remove(&owner.key()),
                sign_in: state.scope.sign_in + 1,
            };
            state.owner = Some(owner);
        }
        state.scope.clone()
    }

    /// The person signed out. Their choice stays remembered for the next time.
    pub fn signed_out(&self) {
        let mut state = self.state();
        state.owner = None;
        state.scope = Scope {
            active: None,
            sign_in: state.scope.sign_in + 1,
        };
    }

    /// The person chose this profile.
    pub fn select(&self, profile: &str) -> Result<Scope, &'static str> {
        if profile.is_empty() {
            return Err("Choose a profile");
        }
        let mut state = self.state();
        let owner = state.owner.as_ref().ok_or("Sign in first")?.key();
        self.remember(owner, Some(profile));
        state.scope.active = Some(profile.to_owned());
        Ok(state.scope.clone())
    }

    /// This profile was deleted. Whoever worked in it has to choose another one.
    pub fn deleted(&self, profile: &str) {
        let mut state = self.state();
        if state.scope.active() != Some(profile) {
            return;
        }
        state.scope.active = None;
        if let Some(owner) = &state.owner {
            self.remember(owner.key(), None);
        }
    }

    fn remembered(&self) -> BTreeMap<String, String> {
        let Some(file) = &self.file else {
            return BTreeMap::new();
        };
        let text = match std::fs::read_to_string(file) {
            Ok(text) => text,
            Err(error) => {
                if error.kind() != std::io::ErrorKind::NotFound {
                    tracing::warn!(%error, "failed to read the last selected profiles");
                }
                return BTreeMap::new();
            }
        };
        serde_json::from_str(&text).unwrap_or_else(|error| {
            tracing::warn!(%error, "ignored unreadable last selected profiles");
            BTreeMap::new()
        })
    }

    /// Working in a profile must not fail because the choice cannot be written down.
    fn remember(&self, owner: String, profile: Option<&str>) {
        let Some(file) = &self.file else { return };
        let mut remembered = self.remembered();
        match profile {
            Some(profile) => remembered.insert(owner, profile.to_owned()),
            None => remembered.remove(&owner),
        };
        if let Err(error) = write(file, &remembered) {
            tracing::warn!(%error, "failed to remember the selected profile");
        }
    }
}

fn write(file: &Path, remembered: &BTreeMap<String, String>) -> std::io::Result<()> {
    let written = file.with_extension("json.tmp");
    std::fs::write(&written, serde_json::to_vec_pretty(remembered)?)?;
    std::fs::rename(written, file)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A file of its own for each test, removed when the test ends.
    struct Stored(PathBuf);

    impl Stored {
        fn new(test: &str) -> Self {
            let file = std::env::temp_dir().join(format!("profile-scope-{}-{test}.json", std::process::id()));
            let _ = std::fs::remove_file(&file);
            Self(file)
        }

        fn open(&self) -> ActiveProfile {
            ActiveProfile::new(Some(self.0.clone()))
        }
    }

    impl Drop for Stored {
        fn drop(&mut self) {
            let _ = std::fs::remove_file(&self.0);
        }
    }

    fn owner(user_id: &str) -> Owner {
        Owner {
            server_id: "server".into(),
            user_id: user_id.into(),
        }
    }

    #[test]
    fn nothing_is_active_until_the_person_chooses() {
        let profile = ActiveProfile::default();
        assert!(profile.select("y2026").is_err(), "nobody is signed in");
        assert_eq!(profile.signed_in(owner("ana")).active(), None);
        assert!(profile.select("").is_err());
        assert_eq!(profile.select("y2026").unwrap().active(), Some("y2026"));
        assert_eq!(profile.scope().active(), Some("y2026"));
    }

    #[test]
    fn signing_in_again_after_an_expired_session_keeps_the_profile() {
        let profile = ActiveProfile::default();
        let first = profile.signed_in(owner("ana"));
        profile.select("y2026").unwrap();
        let again = profile.signed_in(owner("ana"));
        assert_eq!(again.active(), Some("y2026"));
        assert_eq!(again.sign_in(), first.sign_in());
    }

    #[test]
    fn another_person_never_inherits_the_profile() {
        let stored = Stored::new("another-person");
        let profile = stored.open();
        let ana = profile.signed_in(owner("ana"));
        profile.select("y2026").unwrap();
        let ben = profile.signed_in(owner("ben"));
        assert_eq!(ben.active(), None);
        assert_ne!(ben.sign_in(), ana.sign_in());
        profile.select("global").unwrap();
        assert_eq!(profile.signed_in(owner("ana")).active(), Some("y2026"));
    }

    #[test]
    fn signing_out_closes_the_profile_and_the_next_start_resumes_the_choice() {
        let stored = Stored::new("sign-out");
        let profile = stored.open();
        profile.signed_in(owner("ana"));
        profile.select("y2025").unwrap();
        profile.select("y2026").unwrap();
        profile.signed_out();
        assert_eq!(profile.scope().active(), None);
        assert!(profile.select("y2026").is_err());
        assert_eq!(stored.open().signed_in(owner("ana")).active(), Some("y2026"));
    }

    #[test]
    fn deleting_the_active_profile_leaves_none_and_deleting_another_changes_nothing() {
        let stored = Stored::new("deleted");
        let profile = stored.open();
        profile.signed_in(owner("ana"));
        profile.select("y2026").unwrap();
        profile.deleted("y2025");
        assert_eq!(profile.scope().active(), Some("y2026"));
        profile.deleted("y2026");
        assert_eq!(profile.scope().active(), None);
        assert_eq!(stored.open().signed_in(owner("ana")).active(), None);
    }

    #[test]
    fn an_unreadable_file_means_no_choice() {
        let stored = Stored::new("unreadable");
        std::fs::write(&stored.0, "not json").unwrap();
        let profile = stored.open();
        assert_eq!(profile.signed_in(owner("ana")).active(), None);
        profile.select("y2026").unwrap();
        assert_eq!(stored.open().signed_in(owner("ana")).active(), Some("y2026"));
    }
}
