//! The table a person prepares a file for. Its ID and the revision of its import rules are
//! read once, with the columns, and stay with the import up to the last chunk. Every later
//! step finds the table by its name again, so it has to be asked whether it is still the same.

use common::domain::{ImportContractRef, ImportRevision, TableId};
use common::proto::kompress::table_structure::GetTableImportDescriptorResponse;
use serde::{Deserialize, Serialize};

use super::command_error;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ImportContract {
    table_id: TableId,
    import_revision: ImportRevision,
}

impl From<ImportContractRef> for ImportContract {
    fn from(contract: ImportContractRef) -> Self {
        Self { table_id: contract.table_id, import_revision: contract.revision }
    }
}

impl ImportContract {
    pub(super) fn of(descriptor: &GetTableImportDescriptorResponse) -> Result<Self, String> {
        ImportContractRef::try_from(descriptor).map(Into::into).map_err(command_error)
    }

    /// The reviewed contract itself, for the chunks. It is never exchanged for `current`, the
    /// one that answers to the name now. The person has to read the columns of that table first.
    pub(super) fn still_current(self, table: &str, current: ImportContractRef) -> Result<ImportContractRef, String> {
        let reviewed = ImportContractRef { table_id: self.table_id, revision: self.import_revision };
        if current == reviewed {
            return Ok(reviewed);
        }
        let change = if current.table_id == reviewed.table_id { ContractChange::Changed } else { ContractChange::Replaced };
        Err(change.refusal(table))
    }
}

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "snake_case")]
enum ContractChange {
    /// The same table with other fields, scripts or rules.
    Changed,
    /// Another table under the same name.
    Replaced,
}

impl ContractChange {
    fn refusal(self, table: &str) -> String {
        let (key, message) = match self {
            Self::Changed => ("import-contract-changed", "changed after the mapping was prepared"),
            Self::Replaced => ("import-contract-replaced", "was replaced by another table"),
        };
        serde_json::json!({
            "kind": "import_contract",
            "change": self,
            "message": format!("Table '{table}' {message}"),
            "i18n_key": key,
            "args": { "table": table },
        })
        .to_string()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, json};

    const WIDE: i64 = 9_007_199_254_740_993;

    fn descriptor(table_id: i64, import_revision: i64) -> GetTableImportDescriptorResponse {
        GetTableImportDescriptorResponse {
            table_name: "Orders".into(), table_id, import_revision, ..Default::default()
        }
    }

    /// What the page keeps between reading the columns and the import.
    fn reviewed(descriptor: &GetTableImportDescriptorResponse) -> ImportContract {
        let json = serde_json::to_value(ImportContract::of(descriptor).unwrap()).unwrap();
        serde_json::from_value(json).unwrap()
    }

    fn answer(reviewed: ImportContract, now: &GetTableImportDescriptorResponse) -> Result<ImportContractRef, String> {
        reviewed.still_current(&now.table_name, ImportContractRef::try_from(now).unwrap())
    }

    fn refusal(reviewed: ImportContract, now: &GetTableImportDescriptorResponse) -> Value {
        serde_json::from_str(&answer(reviewed, now).unwrap_err()).unwrap()
    }

    #[test]
    fn the_chunks_name_the_table_and_the_revision_the_columns_were_read_from() {
        let read = descriptor(WIDE, WIDE + 1);
        let json = serde_json::to_value(ImportContract::of(&read).unwrap()).unwrap();
        assert_eq!(json, json!({ "tableId": WIDE.to_string(), "importRevision": (WIDE + 1).to_string() }));

        let contract = answer(reviewed(&read), &read).unwrap();
        for _ in 0..2 {
            let chunk = contract.stage_request("import".into(), "Orders".into(), Vec::new());
            assert_eq!((chunk.table_id, chunk.expected_import_revision), (WIDE, WIDE + 1));
        }
    }

    #[test]
    fn a_table_recreated_under_the_same_name_and_revision_is_refused() {
        let refused = refusal(reviewed(&descriptor(WIDE, 1)), &descriptor(WIDE + 1, 1));
        assert_eq!(refused["kind"], "import_contract");
        assert_eq!(refused["change"], "replaced");
        assert_eq!(refused["i18n_key"], "import-contract-replaced");
        assert_eq!(refused["args"], json!({ "table": "Orders" }));
    }

    #[test]
    fn a_changed_script_or_rule_is_refused() {
        // Scripts and rules advance this revision alone, an earlier one is just as wrong.
        for now in [WIDE + 1, WIDE - 1] {
            let refused = refusal(reviewed(&descriptor(7, WIDE)), &descriptor(7, now));
            assert_eq!(refused["change"], "changed");
            assert_eq!(refused["i18n_key"], "import-contract-changed");
        }
    }

    #[test]
    fn a_contract_is_never_guessed() {
        for incomplete in [descriptor(0, 1), descriptor(7, 0)] {
            assert!(ImportContract::of(&incomplete).is_err());
        }
        for argument in [
            json!({ "tableId": "7" }),
            json!({ "tableId": WIDE, "importRevision": "1" }),
            json!({ "tableId": "7", "importRevision": "1", "tableName": "Orders" }),
        ] {
            assert!(serde_json::from_value::<ImportContract>(argument.clone()).is_err(), "{argument}");
        }
    }
}
