//! Read-only map projections. The current record service owns every value and permission.

mod copies;
mod metadata;
mod rows;

pub use copies::{CopySource, copies};
pub use metadata::{Column, Table, catalog, columns};
pub use rows::{Cursor, Page, Row, children, row};

use anyhow::{Result, ensure};
use serde::Serialize;
use std::io::{self, Write};

// Bound the serialized bytes too. A short list of fields can still contain attachments,
// large equations or unusually long names. Never send half a JSON document to the view.
const MAX_REPLY: usize = 1024 * 1024;

struct Reply(Vec<u8>);

impl Write for Reply {
    fn write(&mut self, bytes: &[u8]) -> io::Result<usize> {
        if bytes.len() > MAX_REPLY - self.0.len() {
            return Err(io::Error::other("Record map reply exceeds its size limit"));
        }
        self.0.extend_from_slice(bytes);
        Ok(bytes.len())
    }

    fn flush(&mut self) -> io::Result<()> {
        Ok(())
    }
}

pub fn json(value: impl Serialize) -> Result<String> {
    let mut reply = Reply(Vec::new());
    serde_json::to_writer(&mut reply, &value)?;
    Ok(String::from_utf8(reply.0)?)
}

fn name(value: &str) -> Result<()> {
    ensure!(!value.trim().is_empty() && value.len() <= 1024, "Invalid map name");
    Ok(())
}

#[cfg(test)]
mod tests;
