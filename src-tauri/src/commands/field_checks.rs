//! Checks the TUI runs on a record before saving it, run here with the same
//! code so both clients accept and refuse the same values.

use common::field_type::FieldType;
use email_address::EmailAddress;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use tui_canvas::{
    EmailAddressField, FieldSemantic, FieldSemanticDiagnosticSeverity, IbanField,
    PhoneNumberCountry, PhoneNumberExtensionField, PhoneNumberField,
};

#[derive(Deserialize)]
pub struct FieldValue {
    field_type: String,
    value: String,
}

#[derive(Serialize)]
pub struct FieldValueCheck {
    /// The first error the value has under its field type's checks.
    error: Option<String>,
    /// The domain of a valid email address, `None` for any other value.
    email_domain: Option<String>,
}

/// What its field type's checks say about each value. `phone_country` is the
/// user's default country for numbers written without a calling code; an empty
/// or unknown one means international.
#[tauri::command]
pub fn field_value_checks(
    items: Vec<FieldValue>,
    phone_country: String,
) -> Result<Vec<FieldValueCheck>, String> {
    let country = parse_phone_country(&phone_country);
    items
        .iter()
        .map(|item| {
            let field_type = FieldType::parse(&item.field_type).map_err(super::command_error)?;
            Ok(FieldValueCheck {
                error: first_error(&field_type, country, &item.value),
                email_domain: email_domain(&field_type, &item.value),
            })
        })
        .collect()
}

/// Today (`YYYY-MM-DD`) in `timezone` when `value` is one of config.toml's
/// `[date_words]` today words, `None` for any other value. Without a known
/// timezone the error is the hint to show.
#[tauri::command]
pub fn today_word_date(value: String, timezone: String) -> Result<Option<String>, String> {
    let config = super::settings::load_document().map(|(doc, ..)| doc.to_string());
    today_word_in(config, &value, &timezone, jiff::Timestamp::now())
}

/// A broken config only matters for text typed as a word, i.e. with letters
/// in it: dates, whole or half typed, never get its error.
fn today_word_in(
    config: Result<String, String>,
    value: &str,
    timezone: &str,
    now: jiff::Timestamp,
) -> Result<Option<String>, String> {
    let words = config.and_then(|config| {
        kompress_app::date_words::DateWords::from_config(&config)
            .map_err(|error| format!("Invalid [date_words] in config.toml: {error}"))
    });
    let words = match words {
        Ok(words) => words,
        Err(error) if value.chars().any(char::is_alphabetic) => return Err(error),
        Err(_) => return Ok(None),
    };
    match words.today(value, Some(timezone), now) {
        None => Ok(None),
        Some(Ok(today)) => Ok(Some(today.to_string())),
        Some(Err(hint)) => Err(hint.to_string()),
    }
}

/// The translation key of what keeps an `fx_rules` row from being saved,
/// `None` when it can be saved.
#[tauri::command]
pub fn fx_rule_issue(values: HashMap<String, String>) -> Option<&'static str> {
    common::fx_rule::validate(|key| values.get(key).map_or("", String::as_str))
        .err()
        .map(common::fx_rule::FxRuleProblem::message_key)
}

fn first_error(
    field_type: &FieldType,
    country: Option<PhoneNumberCountry>,
    raw: &str,
) -> Option<String> {
    let diagnostics = match field_type {
        FieldType::Phone => country
            .map(PhoneNumberField::with_default_country)
            .unwrap_or_else(PhoneNumberField::international)
            .diagnostics(raw),
        FieldType::PhoneExtension => PhoneNumberExtensionField.diagnostics(raw),
        FieldType::Iban => IbanField::new().diagnostics(raw),
        FieldType::EmailAddress => EmailAddressField::new().diagnostics(raw),
        _ => return None,
    };
    diagnostics
        .into_iter()
        .find(|diagnostic| diagnostic.severity == FieldSemanticDiagnosticSeverity::Error)
        .map(|diagnostic| diagnostic.message)
}

fn email_domain(field_type: &FieldType, raw: &str) -> Option<String> {
    if *field_type != FieldType::EmailAddress {
        return None;
    }
    raw.parse::<EmailAddress>().ok().map(|address| address.domain().to_string())
}

fn parse_phone_country(value: &str) -> Option<PhoneNumberCountry> {
    let normalized = value.trim().to_ascii_uppercase();
    if normalized.is_empty() {
        return None;
    }
    normalized
        .parse::<PhoneNumberCountry>()
        .inspect_err(|_| tracing::warn!("Ignoring invalid phone country '{normalized}'"))
        .ok()
}

#[cfg(test)]
mod tests {
    use super::{email_domain, first_error, fx_rule_issue, parse_phone_country, today_word_in};
    use common::field_type::FieldType;
    use std::collections::HashMap;

    #[test]
    fn a_broken_date_words_config_only_flags_typed_words() {
        let now = "2026-11-16T10:00:00Z".parse().unwrap();
        let broken = || Ok("[date_words]\ntoday = \"dnes\"".to_string());
        for date in ["2026-11-16", "16-11", ""] {
            assert_eq!(today_word_in(broken(), date, "UTC", now), Ok(None), "{date}");
        }
        let error = today_word_in(broken(), "dnes", "UTC", now).unwrap_err();
        assert!(error.starts_with("Invalid [date_words]"), "{error}");

        let unreadable = Err("Failed to read config.toml".to_string());
        assert_eq!(today_word_in(unreadable.clone(), "2026-11-16", "UTC", now), Ok(None));
        assert_eq!(today_word_in(unreadable, "today", "UTC", now), Err("Failed to read config.toml".to_string()));

        let valid = Ok("[date_words]\ntoday = [\"today\", \"dnes\"]".to_string());
        assert_eq!(today_word_in(valid, "dnes", "UTC", now), Ok(Some("2026-11-16".to_string())));
    }

    #[test]
    fn iban_checksum_is_checked() {
        assert_eq!(first_error(&FieldType::Iban, None, "SK31 1200 0000 1987 4263 7541"), None);
        assert!(first_error(&FieldType::Iban, None, "SK32 1200 0000 1987 4263 7541").is_some());
        assert_eq!(first_error(&FieldType::Iban, None, " "), None);
    }

    #[test]
    fn phone_numbers_use_the_default_country() {
        let sk = parse_phone_country(" sk ");
        assert!(sk.is_some());
        assert_eq!(first_error(&FieldType::Phone, sk, "0905 123 456"), None);
        assert!(first_error(&FieldType::Phone, sk, "12").is_some());
        assert_eq!(parse_phone_country(""), None);
        assert_eq!(parse_phone_country("nowhere"), None);
    }

    #[test]
    fn extensions_take_up_to_twenty_digits() {
        assert_eq!(first_error(&FieldType::PhoneExtension, None, "123"), None);
        assert!(first_error(&FieldType::PhoneExtension, None, "12a").is_some());
        assert!(first_error(&FieldType::PhoneExtension, None, &"1".repeat(21)).is_some());
    }

    #[test]
    fn email_addresses_use_tui_canvas_validation() {
        assert_eq!(first_error(&FieldType::EmailAddress, None, "user@example.com"), None);
        assert_eq!(first_error(&FieldType::EmailAddress, None, "user@localhost"), None);
        assert_eq!(first_error(&FieldType::EmailAddress, None, " "), None);
        assert!(first_error(&FieldType::EmailAddress, None, "not-an-email").is_some());
        assert!(first_error(&FieldType::EmailAddress, None, "user@my_host.sk").is_some());
        assert!(first_error(&FieldType::EmailAddress, None, "user@[firma.sk]").is_some());
    }

    #[test]
    fn email_domains_are_read_from_valid_addresses() {
        for address in ["user@firma.sk", "\"a@b\"@firma.sk"] {
            assert_eq!(email_domain(&FieldType::EmailAddress, address).as_deref(), Some("firma.sk"), "{address}");
        }
        assert_eq!(email_domain(&FieldType::EmailAddress, "user@my_host.sk"), None);
        assert_eq!(email_domain(&FieldType::Text, "user@firma.sk"), None);
    }

    #[test]
    fn other_types_have_no_checks_here() {
        assert_eq!(first_error(&FieldType::Text, None, "anything"), None);
    }

    #[test]
    fn fx_rules_report_their_translation_key() {
        let values = HashMap::from([("account".to_string(), "1".to_string())]);
        assert_eq!(fx_rule_issue(values), Some("forms-fx-mode-required"));
    }
}
