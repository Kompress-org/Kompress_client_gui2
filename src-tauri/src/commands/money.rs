//! Money and decimal calculations the browser asks for. Every amount is parsed
//! and calculated with the shared `common` money types, so the page shows
//! exactly what the server would compute.

use common::iso_money::{
    format_decimal, money_from_strings, money_text, parse_decimal_exact, round_money,
};
use common::money::MoneyRounding;
use common::proto::kompress::single_entry_accounting as single_entry;
use serde::Serialize;

#[derive(Debug, Serialize, PartialEq, Eq)]
pub struct ParsedDecimal {
    /// The native decimal spelling, retaining its scale.
    pub value: String,
    pub is_zero: bool,
}

/// Parses decimal text using the shared boundary and returns its native spelling.
#[tauri::command]
pub fn decimal_parse(value: String) -> Result<ParsedDecimal, String> {
    let parsed = parse_decimal_exact(&value)?;
    Ok(ParsedDecimal { value: format_decimal(&parsed), is_zero: parsed.is_zero() })
}

/// The exact total of amounts in one currency.
#[tauri::command]
pub fn money_sum(currency: String, amounts: Vec<String>) -> Result<String, String> {
    let mut total = money_from_strings(&currency, "0")?;
    for amount in amounts {
        total = total.add(money_from_strings(&currency, &amount)?).map_err(|error| error.to_string())?;
    }
    Ok(money_text(&total))
}

/// The smaller of two nonnegative amounts in one currency, as it was written.
#[tauri::command]
pub fn money_minimum(currency: String, left: String, right: String) -> Result<String, String> {
    let first = money_from_strings(&currency, &left)?;
    let second = money_from_strings(&currency, &right)?;
    if first.is_negative() || second.is_negative() {
        return Err("Invalid positive amount".into());
    }
    Ok(if first.lte(&second).map_err(|error| error.to_string())? { left } else { right })
}

/// Money change less income plus expense in the accounting currency; zero when
/// an ordinary posting is fully classified. A line without a known category
/// classifies nothing.
#[tauri::command]
pub fn single_entry_unclassified(
    lines: Vec<single_entry::PostingLine>,
    categories: Vec<single_entry::Category>,
    currency: String,
) -> Result<String, String> {
    let zero = money_from_strings(&currency, "0")?;
    let mut difference = zero;
    for line in &lines {
        let amount = match line.amount_accounting.as_ref() {
            None => zero,
            Some(value) => {
                let amount = common::iso_money::money_from_proto(value)?;
                if amount.currency() != zero.currency() {
                    return Err(format!("Expected money in {currency}, got {}", value.currency));
                }
                amount
            }
        };
        if round_money(amount, MoneyRounding::HalfUp) != amount {
            return Err(format!(
                "Enter at most {} decimal places in {currency}",
                amount.currency().exponent
            ));
        }
        let target =
            single_entry::LineTarget::try_from(line.target).map_err(|error| error.to_string())?;
        let kind = categories
            .iter()
            .find(|category| category.id == line.category_id)
            .and_then(|category| single_entry::CategoryKind::try_from(category.kind).ok());
        difference = match (target, kind) {
            (single_entry::LineTarget::CashAccount | single_entry::LineTarget::Transit, _) => {
                difference.add(amount).map_err(|error| error.to_string())?
            }
            (single_entry::LineTarget::Category, Some(single_entry::CategoryKind::Income)) => {
                difference.sub(amount).map_err(|error| error.to_string())?
            }
            (single_entry::LineTarget::Category, Some(single_entry::CategoryKind::Expense)) => {
                difference.add(amount).map_err(|error| error.to_string())?
            }
            _ => difference,
        };
    }
    Ok(money_text(&difference))
}

#[cfg(test)]
mod tests {
    use super::*;
    use single_entry::{Category, CategoryKind, LineTarget, PostingLine};

    fn line(target: LineTarget, amount: &str, category: &str) -> PostingLine {
        PostingLine {
            target: target as i32,
            category_id: category.into(),
            amount_accounting: if amount.is_empty() { None } else { Some(common::proto::kompress::common::Money { amount: amount.into(), currency: "EUR".into() }) },
            ..Default::default()
        }
    }

    fn categories() -> Vec<Category> {
        vec![
            Category {
                id: "1".into(),
                kind: CategoryKind::Income as i32,
                ..Default::default()
            },
            Category {
                id: "2".into(),
                kind: CategoryKind::Expense as i32,
                ..Default::default()
            },
        ]
    }

    fn unclassified(lines: Vec<PostingLine>, currency: &str) -> Result<String, String> {
        single_entry_unclassified(lines.into_iter().map(|mut line| {
            if let Some(amount) = &mut line.amount_accounting { amount.currency = currency.into(); }
            line
        }).collect(), categories(), currency.into())
    }

    #[test]
    fn unclassified_is_money_change_less_income_plus_expense() {
        let cash = |amount| line(LineTarget::CashAccount, amount, "");
        let category = |amount, id| line(LineTarget::Category, amount, id);
        assert_eq!(
            unclassified(vec![cash("120"), category("100", "1")], "EUR").unwrap(),
            "20.00"
        );
        assert_eq!(
            unclassified(vec![cash("-0.1"), category("0.10", "2")], "EUR").unwrap(),
            "0.00"
        );
        assert_eq!(
            unclassified(vec![line(LineTarget::Obligation, "100", ""), category("100", "1")], "EUR")
                .unwrap(),
            "-100.00"
        );
        assert_eq!(
            unclassified(vec![cash("50"), category("50", "")], "EUR").unwrap(),
            "50.00",
            "a line without a category classifies nothing"
        );
        assert_eq!(
            unclassified(vec![line(LineTarget::Transit, "-0.05", "")], "EUR").unwrap(),
            "-0.05"
        );
        assert!(unclassified(vec![cash("1.001")], "EUR").is_err());
        assert_eq!(
            unclassified(vec![cash("1200"), category("1000", "1")], "JPY").unwrap(),
            "200"
        );
        assert!(unclassified(vec![cash("0.5")], "JPY").is_err(), "yen have no decimal places");
        assert_eq!(unclassified(vec![cash("0.25")], "CZK").unwrap(), "0.25");
    }

    #[test]
    fn unclassified_rejects_currency_mismatch_and_accepts_missing_amount() {
        let value = line(LineTarget::CashAccount, "1", "");
        assert!(single_entry_unclassified(vec![value], categories(), "USD".into()).is_err());
        assert_eq!(unclassified(vec![line(LineTarget::CashAccount, "", "")], "EUR").unwrap(), "0.00");
    }

    #[test]
    fn sums_and_minimums_stay_exact_in_one_currency() {
        assert_eq!(
            money_sum(
                "EUR".into(),
                vec!["3000".into(), "-1400".into(), "500".into()]
            )
            .unwrap(),
            "2100.00"
        );
        assert_eq!(
            money_sum("EUR".into(), vec!["900".into(), "50.5".into()]).unwrap(),
            "950.50"
        );
        assert_eq!(money_sum("EUR".into(), vec![]).unwrap(), "0.00");
        assert!(money_sum("EUR".into(), vec![" 1".into()]).is_err());
        assert!(money_sum("eur".into(), vec!["1".into()]).is_err());
        let minimum =
            |left: &str, right: &str| money_minimum("EUR".into(), left.into(), right.into());
        assert_eq!(minimum("40.00", "100.00").unwrap(), "40.00");
        assert_eq!(
            minimum("9007199254740993.01", "9007199254740993.02").unwrap(),
            "9007199254740993.01"
        );
        assert_eq!(
            minimum("0.00000000000000000000000001", "0.01").unwrap(),
            "0.00000000000000000000000001"
        );
        assert!(minimum("-1", "1").is_err());
    }

    #[test]
    fn decimals_use_native_spelling_and_preserve_scale() {
        assert_eq!(
            decimal_parse("-0.00".into()).unwrap(),
            ParsedDecimal {
                value: "0.00".into(),
                is_zero: true
            }
        );
        assert!(!decimal_parse("12.5".into()).unwrap().is_zero);
        assert!(decimal_parse("1,5".into()).is_err());
        assert!(decimal_parse("1e2".into()).is_err());
    }
}
