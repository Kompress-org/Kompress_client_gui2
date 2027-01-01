//! How values cross to the interface and back.
//!
//! JavaScript keeps a number as a double, which holds whole numbers only up to 2^53. Every
//! 64-bit integer therefore crosses as decimal text, decided by its Rust type and never by
//! the name of its field. Narrower integers and enum values stay numbers.
//!
//! A command that takes one ID or revision by itself uses its type from [`common::domain`],
//! which crosses the same way.

mod read;
mod write;
#[cfg(test)]
mod tests;

use serde::{Deserialize, Deserializer, Serialize, Serializer, de::DeserializeOwned};
use serde_json::Value;

use crate::commands::command_error;

/// A whole response, for a command that adds to it before it answers. `value` keeps its
/// Rust types: a `Value` already forgot which of its numbers were 64-bit.
pub(crate) fn to_json<T: Serialize>(value: T) -> Result<Value, String> {
    serde_json::to_value(Wire(value)).map_err(command_error)
}

/// A request the interface sent as one object.
pub(crate) fn from_json<T: DeserializeOwned>(value: Value) -> Result<T, String> {
    read::from_value(value).map_err(command_error)
}

/// A request or a response whose type already says everything about it.
#[derive(Clone, Debug, PartialEq)]
pub struct Wire<T>(pub T);

impl<T: Serialize> Serialize for Wire<T> {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        write::serialize(&self.0, serializer)
    }
}

impl<'de, T: DeserializeOwned> Deserialize<'de> for Wire<T> {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let value = Value::deserialize(deserializer)?;
        read::from_value(value).map(Self).map_err(serde::de::Error::custom)
    }
}

/// An enum of a message as its number, which is how the message itself carries it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Number<E>(pub E);

impl<E: Copy + Into<i32>> Serialize for Number<E> {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_i32(self.0.into())
    }
}
