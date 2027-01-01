//! Connected tables: the saved setup, the review of one source record and the buttons on it.
use common::proto::kompress::connect_tables::{
    self as api, connect_tables_review_client::ConnectTablesReviewClient,
    connect_tables_setup_client::ConnectTablesSetupClient,
};
use tauri::State;

use crate::{commands::command_error, state::AppState, wire::Wire};

fn request<T>(
    state: &State<'_, AppState>,
    payload: T,
) -> Result<(tonic::transport::Channel, tonic::Request<T>), String> {
    let guard = crate::state::lock_state(&state.grpc, "connection")?;
    let client = guard.as_ref().ok_or("not connected")?;
    let request = kompress_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok((client.channel.clone(), request))
}

macro_rules! commands {
    ($($client:ident { $($name:ident: $method:ident($input:ident) -> $output:ident;)+ })+) => {$($(
        #[tauri::command]
        pub async fn $name(
            state: State<'_, AppState>, payload: Wire<api::$input>,
        ) -> Result<Wire<api::$output>, String> {
            let (channel, request) = request(&state, payload.0)?;
            Ok(Wire($client::new(channel).$method(request).await.map_err(command_error)?.into_inner()))
        }
    )+)+};
}

commands! {
    ConnectTablesSetupClient {
        connect_list: list_connections(ConnectionsRequest) -> Connections;
        connect_put: put_connection(PutConnectionRequest) -> Connection;
        connect_delete: delete_connection(DeleteConnectionRequest) -> DeleteConnectionResponse;
    }
    ConnectTablesReviewClient {
        connect_sources: list_sources(SourcesRequest) -> Sources;
        connect_preview: preview_review(ReviewRequest) -> Review;
        connect_allow: allow_review(AllowRequest) -> Allowed;
        connect_reopen: reopen_row(ReopenRowRequest) -> ReopenRowResponse;
        connect_button: get_button(ButtonRequest) -> ButtonStatus;
        connect_press: press_button(ButtonRequest) -> ButtonResult;
    }
}

/// The connections of a blueprint file, read by [`super::blueprint::connections`]. Only the way
/// to the page is this one's, so that whole numbers of a file arrive as they are written there.
/// Two functions of one crate cannot share the name of a command, so this one is renamed to it.
#[tauri::command(rename = "read_blueprint_connections")]
pub fn connect_read_blueprint(path: String) -> Result<Wire<Vec<api::Connection>>, String> {
    super::blueprint::connections::read_blueprint_connections(path).map(Wire)
}

#[cfg(test)]
mod tests {
    use common::proto::kompress::common::{CellValue, LinkValue, cell_value::Kind};
    use serde_json::{Value, json};

    use super::api::{self, value};
    use crate::wire::{from_json, to_json};

    const WIDE: i64 = 9_007_199_254_740_993;

    fn table(id: i64) -> api::Table {
        api::Table { id, name: "Stock".into(), global: false }
    }

    fn column(id: i64, name: &str) -> api::Column {
        api::Column { table: Some(table(WIDE)), id, name: name.into() }
    }

    fn fixed(kind: Kind) -> api::Value {
        api::Value { kind: Some(value::Kind::Fixed(CellValue { kind: Some(kind) })), only_when: Vec::new() }
    }

    /// A connection with IDs and whole numbers at every depth the setup can reach.
    fn connection() -> api::Connection {
        let pair = |value| api::Pair { column: Some(column(WIDE + 1, "Item")), value: Some(value), ..Default::default() };
        let lookup = api::Value {
            kind: Some(value::Kind::Lookup(api::Lookup {
                table: Some(table(i64::MAX)),
                find: vec![api::Match { pairs: vec![pair(fixed(Kind::Integer(-WIDE)))], only_when: Vec::new() }],
            })),
            only_when: Vec::new(),
        };
        let first = api::Value {
            kind: Some(value::Kind::First(api::Values { values: vec![lookup, fixed(Kind::Link(LinkValue { id: WIDE }))] })),
            only_when: Vec::new(),
        };
        api::Connection {
            name: "Issue".into(),
            revision: WIDE,
            source: Some(table(WIDE + 2)),
            groups: vec![api::Group {
                key: "goods".into(),
                targets: vec![api::Target { key: "issue".into(), table: Some(table(WIDE)), pairs: vec![pair(first)], ..Default::default() }],
                main: "issue".into(),
                link_back: Some(column(0, "Taken from")),
                ..Default::default()
            }],
            ..Default::default()
        }
    }

    #[test]
    fn a_connection_keeps_every_id_and_number_there_and_back() {
        let page = to_json(connection()).unwrap();
        let target = &page["groups"][0]["targets"][0];
        assert_eq!(page["revision"], WIDE.to_string());
        assert_eq!(target["pairs"][0]["column"]["id"], (WIDE + 1).to_string());
        let values = &target["pairs"][0]["value"]["kind"]["First"]["values"];
        assert_eq!(values[0]["kind"]["Lookup"]["table"]["id"], i64::MAX.to_string());
        assert_eq!(values[0]["kind"]["Lookup"]["find"][0]["pairs"][0]["value"]["kind"]["Fixed"]["kind"]["Integer"], (-WIDE).to_string());
        assert_eq!(values[1]["kind"]["Fixed"]["kind"]["Link"]["id"], WIDE.to_string());
        assert_eq!(page["groups"][0]["link_back"]["id"], "0", "a column the save creates");
        let saved: api::PutConnectionRequest = from_json(json!({ "connection": page, "previous_name": "" })).unwrap();
        assert_eq!(saved.connection, Some(connection()));
    }

    #[test]
    fn numbers_of_a_file_reach_the_page_as_they_are_written() {
        let folder = std::env::temp_dir().join(format!("kompress-connect-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir(&folder).unwrap();
        let path = folder.join("sales.kompress-connections.json");
        let pair = json!({ "column": { "name": "Code" }, "value": { "kind": { "Fixed": { "kind": { "Integer": WIDE } } } } });
        let contents = json!({
            "format": "kompress-table-connections", "version": 1,
            "table_connections": [{ "name": "Issue", "source": { "name": "Orders" }, "groups": [
                { "key": "goods", "targets": [{ "key": "issue", "table": { "name": "Stock" }, "pairs": [pair] }], "main": "issue" },
            ] }],
        }).to_string();
        std::fs::write(&path, &contents).unwrap();
        let read = super::connect_read_blueprint(path.to_str().unwrap().into());
        let unchanged = std::fs::read_to_string(&path).unwrap();
        std::fs::remove_dir_all(&folder).unwrap();

        let page = serde_json::to_value(read.unwrap()).unwrap();
        let target = &page[0]["groups"][0]["targets"][0];
        assert_eq!(target["pairs"][0]["value"]["kind"]["Fixed"]["kind"]["Integer"], WIDE.to_string());
        // A file names its tables and columns. The page sees that none of them has an ID here.
        assert_eq!((&page[0]["source"]["id"], &target["table"]["id"]), (&json!("0"), &json!("0")));
        assert_eq!(unchanged, contents);
    }

    #[test]
    fn what_the_page_leaves_out_gets_its_default() {
        let new: api::PutConnectionRequest = from_json(json!({ "connection": {
            "profile": "2027", "name": "Issue", "revision": "0", "source": { "id": "7", "name": "Orders", "global": false },
            "conditions": [], "groups": [], "year_dates": [],
        } })).unwrap();
        let connection = new.connection.unwrap();
        assert_eq!((connection.revision, connection.follow), (0, false));
        let page: api::SourcesRequest = from_json(json!({ "profile": "2027", "connection": "Issue", "waiting_only": true, "limit": 25 })).unwrap();
        assert_eq!((page.before, page.ids.len(), page.limit), (0, 0, 25));
    }

    #[test]
    fn an_answer_names_the_exact_rows_and_columns() {
        let answer = json!({
            "group": "goods", "source_row": WIDE.to_string(), "choice": 1,
            "main_rows": [WIDE.to_string(), (WIDE + 1).to_string()], "rows": { "card": i64::MAX.to_string() }, "create": [],
            "inputs": { "pieces": { "kind": { "Integer": WIDE.to_string() } } },
            "accepted": [{ "target": "issue", "row": WIDE.to_string(), "column": "12", "after": { "kind": { "Link": { "id": "13" } } } }],
            "typed": [{ "target": "issue", "column": (WIDE + 1).to_string(), "value": { "kind": { "Text": "12" } } }],
        });
        let review = json!({ "profile": "2027", "connection": "Issue", "source": "42", "answers": [answer] });
        let request: api::ReviewRequest = from_json(review.clone()).unwrap();
        let answer = &request.answers[0];
        assert_eq!((answer.source_row, answer.main_rows.as_slice(), answer.rows["card"]), (WIDE, [WIDE, WIDE + 1].as_slice(), i64::MAX));
        assert_eq!(answer.inputs["pieces"].kind, Some(Kind::Integer(WIDE)));
        assert_eq!((answer.accepted[0].row, answer.accepted[0].column, answer.typed[0].column), (WIDE, 12, WIDE + 1));
        // A number went through a double. Nobody can tell any more which record it meant.
        for place in ["/source", "/answers/0/source_row", "/answers/0/main_rows/0", "/answers/0/rows/card"] {
            let mut rounded = review.clone();
            *rounded.pointer_mut(place).unwrap() = Value::from(WIDE);
            assert!(from_json::<api::ReviewRequest>(rounded).is_err(), "{place}");
        }
    }

    #[test]
    fn counters_and_states_stay_numbers() {
        let page = to_json(api::Sources {
            sources: vec![api::Source { id: WIDE, rows: 4, linked: 3, left_out: 1, ..Default::default() }],
            next_before: 0,
        }).unwrap();
        assert_eq!(page["sources"][0]["id"], WIDE.to_string());
        assert_eq!((&page["sources"][0]["rows"], &page["sources"][0]["linked"]), (&json!(4), &json!(3)));
        assert_eq!(page["next_before"], "0", "no older page");
        let result = to_json(api::ButtonResult {
            outcome: api::ButtonOutcome::Shortage.into(),
            differences: vec![api::Difference { item: WIDE, required: "2.5".into(), ..Default::default() }],
        }).unwrap();
        assert_eq!(result["outcome"], 2);
        assert_eq!(result["differences"][0]["item"], WIDE.to_string());
    }
}
