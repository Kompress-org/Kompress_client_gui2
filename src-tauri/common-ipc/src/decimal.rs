use rust_decimal::Decimal;

pub fn parse_decimal_exact(value: &str) -> Result<Decimal, String> {
    if value.is_empty() || value.len() > 128 {
        return Err("Decimal must contain between 1 and 128 characters".to_string());
    }
    let unsigned = value.strip_prefix('-').unwrap_or(value);
    let mut parts = unsigned.split('.');
    let integer = parts.next().unwrap_or_default();
    let fraction = parts.next();
    if unsigned.is_empty()
        || parts.next().is_some()
        || integer.is_empty()
        || !integer.bytes().all(|byte| byte.is_ascii_digit())
        || fraction.is_some_and(|part| part.is_empty() || !part.bytes().all(|byte| byte.is_ascii_digit()))
    {
        return Err("Decimal must use canonical base-10 notation".to_string());
    }
    Decimal::from_str_exact(value).map_err(|error| error.to_string())
}

pub fn is_decimal_data_type(data_type: &str) -> bool {
    data_type.trim().eq_ignore_ascii_case("NUMERIC")
}

