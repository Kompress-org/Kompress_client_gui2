//! gRPC client – port of `komp_ac/client-gui/src/services/grpc_client.rs`
//! Single shared tonic Channel, auth token injected as Bearer metadata.

use anyhow::{Context, Result};
use common::proto::komp_ac::{
  analytics::analytics_service_client::AnalyticsServiceClient,
  accounting::accounting_client::AccountingClient,
  document_data::document_data_service_client::DocumentDataServiceClient,
  ecb::ecb_service_client::EcbServiceClient,
  exchange_rates::exchange_rate_service_client::ExchangeRateServiceClient,
  search::searcher_client::SearcherClient,
  search2::search2_client::Search2Client,
  table_definition::table_definition_client::TableDefinitionClient,
  table_script::table_script_client::TableScriptClient,
  table_structure::table_structure_service_client::TableStructureServiceClient,
  table_validation::table_validation_service_client::TableValidationServiceClient,
  tables_data::tables_data_client::TablesDataClient,
};
use std::time::Duration;
use tonic::{transport::{Channel, Endpoint}, Request, metadata::MetadataValue};

#[derive(Clone)]
pub struct GrpcClient {
  pub channel: Channel,
  pub table_structure: TableStructureServiceClient<Channel>,
  pub table_definition: TableDefinitionClient<Channel>,
  pub table_script: TableScriptClient<Channel>,
  pub tables_data: TablesDataClient<Channel>,
  pub document_data: DocumentDataServiceClient<Channel>,
  pub search: SearcherClient<Channel>,
  pub search2: Search2Client<Channel>,
  pub table_validation: TableValidationServiceClient<Channel>,
  pub accounting: AccountingClient<Channel>,
  pub exchange_rate: ExchangeRateServiceClient<Channel>,
  pub ecb: EcbServiceClient<Channel>,
  pub analytics: AnalyticsServiceClient<Channel>,
  pub auth_token: Option<String>,
}

impl GrpcClient {
  pub async fn connect(endpoint_url: &str) -> Result<Self> {
    let endpoint = Endpoint::from_shared(endpoint_url.to_string())
      .context("GRPC_ENDPOINT is not a valid URI")?
      .connect_timeout(Duration::from_secs(5))
      .tcp_keepalive(Some(Duration::from_secs(30)))
      .keep_alive_while_idle(true)
      .http2_keep_alive_interval(Duration::from_secs(15))
      .keep_alive_timeout(Duration::from_secs(5));
    let channel = endpoint.connect().await.context("Failed to create gRPC channel")?;
    Self::from_channel(channel)
  }

  pub fn from_channel(channel: Channel) -> Result<Self> {
    Ok(Self {
      table_structure: TableStructureServiceClient::new(channel.clone()),
      table_definition: TableDefinitionClient::new(channel.clone()),
      table_script: TableScriptClient::new(channel.clone()),
      tables_data: TablesDataClient::new(channel.clone()),
      document_data: DocumentDataServiceClient::new(channel.clone()),
      search: SearcherClient::new(channel.clone()),
      search2: Search2Client::new(channel.clone()),
      table_validation: TableValidationServiceClient::new(channel.clone()),
      accounting: AccountingClient::new(channel.clone()),
      exchange_rate: ExchangeRateServiceClient::new(channel.clone()),
      ecb: EcbServiceClient::new(channel.clone()),
      analytics: AnalyticsServiceClient::new(channel.clone()),
      channel,
      auth_token: None,
    })
  }

  pub fn authenticated_request<T>(&self, msg: T) -> Result<Request<T>> {
    let token = self.auth_token.as_deref().context("Authentication required")?;
    let mut req = Request::new(msg);
    let val = MetadataValue::try_from(format!("Bearer {token}")).context("Failed to encode auth header")?;
    req.metadata_mut().insert("authorization", val);
    Ok(req)
  }

  // ---- table_structure ----
  pub async fn get_table_structure(&mut self, profile_name: String, table_name: String) -> Result<common::proto::komp_ac::table_structure::TableStructureResponse> {
    let resp = self.get_table_structures(profile_name.clone(), vec![table_name.clone()]).await?;
    resp.table_structures.into_iter().find_map(|(k,v)| (k==table_name).then_some(v)).ok_or_else(|| anyhow::anyhow!("missing table {table_name}"))
  }
  pub async fn get_table_structures(&mut self, profile_name: String, table_names: Vec<String>) -> Result<common::proto::komp_ac::table_structure::GetTableStructureResponse> {
    let req = self.authenticated_request(common::proto::komp_ac::table_structure::GetTableStructureRequest{ profile_name, table_names })?;
    Ok(self.table_structure.get_table_structure(req).await.context("GetTableStructure failed")?.into_inner())
  }
  pub async fn get_table_import_descriptor(&mut self, profile_name: String, table_name: String) -> Result<common::proto::komp_ac::table_structure::GetTableImportDescriptorResponse> {
    let req = self.authenticated_request(common::proto::komp_ac::table_structure::GetTableImportDescriptorRequest { profile_name, table_name })?;
    Ok(self.table_structure.get_table_import_descriptor(req).await.context("GetTableImportDescriptor failed")?.into_inner())
  }
  // ---- table_definition ----
  pub async fn get_profile_tree(&mut self) -> Result<common::proto::komp_ac::table_definition::ProfileTreeResponse> {
    let req = self.authenticated_request(common::proto::komp_ac::common::Empty{})?;
    Ok(self.table_definition.get_profile_tree(req).await.context("GetProfileTree failed")?.into_inner())
  }
  pub async fn get_table_catalog(&mut self, profile_name: Option<String>) -> Result<common::proto::komp_ac::table_definition::GetTableCatalogResponse> {
    let req = self.authenticated_request(common::proto::komp_ac::table_definition::GetTableCatalogRequest{ profile_name })?;
    Ok(self.table_definition.get_table_catalog(req).await.context("GetTableCatalog failed")?.into_inner())
  }
  pub async fn list_column_types(&mut self) -> Result<common::proto::komp_ac::table_definition::ListColumnTypesResponse> {
    let req = self.authenticated_request(common::proto::komp_ac::common::Empty{})?;
    Ok(self.table_definition.list_column_types(req).await.context("ListColumnTypes failed")?.into_inner())
  }
  pub async fn get_profile_details(&mut self, profile_name: String) -> Result<common::proto::komp_ac::table_definition::GetProfileDetailsResponse> {
    let req = self.authenticated_request(common::proto::komp_ac::table_definition::GetProfileDetailsRequest{ profile_name })?;
    Ok(self.table_definition.get_profile_details(req).await.context("GetProfileDetails failed")?.into_inner())
  }
  pub async fn post_table_definition(&mut self, req: common::proto::komp_ac::table_definition::PostTableDefinitionRequest) -> Result<common::proto::komp_ac::table_definition::TableDefinitionResponse> {
    let req = self.authenticated_request(req)?;
    Ok(self.table_definition.post_table_definition(req).await.context("PostTableDefinition failed")?.into_inner())
  }
  pub async fn put_table_definition(&mut self, req: common::proto::komp_ac::table_definition::PutTableDefinitionRequest) -> Result<common::proto::komp_ac::table_definition::PutTableDefinitionResponse> {
    let req = self.authenticated_request(req)?;
    Ok(self.table_definition.put_table_definition(req).await.context("PutTableDefinition failed")?.into_inner())
  }
  pub async fn add_table_columns(&mut self, req: common::proto::komp_ac::table_definition::AddTableColumnsRequest) -> Result<common::proto::komp_ac::table_definition::TableDefinitionResponse> {
    let req = self.authenticated_request(req)?;
    Ok(self.table_definition.add_table_columns(req).await.context("AddTableColumns failed")?.into_inner())
  }
  pub async fn delete_table(&mut self, req: common::proto::komp_ac::table_definition::DeleteTableRequest) -> Result<common::proto::komp_ac::table_definition::DeleteTableResponse> {
    let req = self.authenticated_request(req)?;
    Ok(self.table_definition.delete_table(req).await.context("DeleteTable failed")?.into_inner())
  }
  pub async fn copy_profile(&mut self, req: common::proto::komp_ac::table_definition::CopyProfileRequest) -> Result<common::proto::komp_ac::table_definition::CopyProfileResponse> {
    let req = self.authenticated_request(req)?;
    Ok(self.table_definition.copy_profile(req).await.context("CopyProfile failed")?.into_inner())
  }
  pub async fn get_column_alias_rename_history(&mut self, req: common::proto::komp_ac::table_definition::GetColumnAliasRenameHistoryRequest) -> Result<common::proto::komp_ac::table_definition::GetColumnAliasRenameHistoryResponse> {
    let req = self.authenticated_request(req)?;
    Ok(self.table_definition.get_column_alias_rename_history(req).await.context("GetColumnAliasRenameHistory failed")?.into_inner())
  }
  pub async fn create_invoice_template_table(&mut self, req: common::proto::komp_ac::table_definition::CreateInvoiceTemplateTableRequest) -> Result<common::proto::komp_ac::table_definition::CreateInvoiceTemplateTableResponse> {
    let req = self.authenticated_request(req)?;
    Ok(self.table_definition.create_invoice_template_table(req).await.context("CreateInvoiceTemplateTable failed")?.into_inner())
  }
  pub async fn set_column_presentation(&mut self, req: common::proto::komp_ac::table_definition::SetColumnPresentationRequest) -> Result<common::proto::komp_ac::table_definition::SetColumnPresentationResponse> {
    let req = self.authenticated_request(req)?;
    Ok(self.table_definition.set_column_presentation(req).await.context("SetColumnPresentation failed")?.into_inner())
  }
  // ---- exchange_rates / ecb ----
  pub async fn get_profile_exchange_rate_settings(&mut self, profile_name: String) -> Result<common::proto::komp_ac::exchange_rates::ProfileExchangeRateSettings> {
    let req = self.authenticated_request(common::proto::komp_ac::exchange_rates::GetProfileExchangeRateSettingsRequest{ profile_name })?;
    Ok(self.exchange_rate.get_profile_exchange_rate_settings(req).await.context("GetProfileExchangeRateSettings failed")?.into_inner())
  }
  pub async fn add_profile_currency_source(&mut self, profile_name: String, currency: String, source_id: String, make_default: bool) -> Result<common::proto::komp_ac::exchange_rates::ProfileForeignCurrency> {
    let req = self.authenticated_request(common::proto::komp_ac::exchange_rates::AddProfileCurrencySourceRequest{ profile_name, currency, source_id, make_default })?;
    Ok(self.exchange_rate.add_profile_currency_source(req).await.context("AddProfileCurrencySource failed")?.into_inner())
  }
  pub async fn list_rate_sources(&mut self) -> Result<common::proto::komp_ac::exchange_rates::ListRateSourcesResponse> {
    let req = self.authenticated_request(common::proto::komp_ac::common::Empty{})?;
    Ok(self.exchange_rate.list_rate_sources(req).await.context("ListRateSources failed")?.into_inner())
  }
  pub async fn preview_direct_conversion(&mut self, req: common::proto::komp_ac::exchange_rates::PreviewDirectConversionRequest) -> Result<common::proto::komp_ac::exchange_rates::PreviewDirectConversionResponse> {
    let req = self.authenticated_request(req)?;
    Ok(self.exchange_rate.preview_direct_conversion(req).await.context("PreviewDirectConversion failed")?.into_inner())
  }
  pub async fn list_conversion_evidence(&mut self, req: common::proto::komp_ac::exchange_rates::ListConversionEvidenceRequest) -> Result<common::proto::komp_ac::exchange_rates::ListConversionEvidenceResponse> {
    let req = self.authenticated_request(req)?;
    Ok(self.exchange_rate.list_conversion_evidence(req).await.context("ListConversionEvidence failed")?.into_inner())
  }
  pub async fn get_ecb_pipeline_status(&mut self, batch_limit: i32) -> Result<common::proto::komp_ac::ecb::GetEcbPipelineStatusResponse> {
    let req = self.authenticated_request(common::proto::komp_ac::ecb::GetEcbPipelineStatusRequest{ batch_limit })?;
    Ok(self.ecb.get_ecb_pipeline_status(req).await.context("GetEcbPipelineStatus failed")?.into_inner())
  }
  // ---- analytics ----
  pub async fn get_analytics_catalog(&mut self, profile_name: String) -> Result<common::proto::komp_ac::analytics::GetAnalyticsCatalogResponse> {
    let req = self.authenticated_request(common::proto::komp_ac::analytics::GetAnalyticsCatalogRequest{ profile_name })?;
    Ok(self.analytics.get_analytics_catalog(req).await.context("GetAnalyticsCatalog failed")?.into_inner())
  }
  pub async fn execute_analytics_query(&mut self, profile_name: String, sql: String, max_rows: u32) -> Result<tonic::codec::Streaming<common::proto::komp_ac::analytics::AnalyticsResultBatch>> {
    let req = self.authenticated_request(common::proto::komp_ac::analytics::ExecuteAnalyticsQueryRequest{ profile_name, sql, max_rows })?;
    Ok(self.analytics.execute_analytics_query(req).await.context("ExecuteAnalyticsQuery failed")?.into_inner())
  }
  // ---- tables_data ----
  pub async fn get_table_data_count(&mut self, profile_name: String, table_name: String) -> Result<u64> {
    let req = self.authenticated_request(common::proto::komp_ac::tables_data::GetTableDataCountRequest{ profile_name, table_name })?;
    let c = self.tables_data.get_table_data_count(req).await.context("GetTableDataCount failed")?.into_inner().count;
    Ok(u64::try_from(c).unwrap_or(0))
  }
  pub async fn get_last_table_data(&mut self, profile_name: String, table_name: String, navigation_mode: common::proto::komp_ac::tables_data::RowNavigationMode) -> Result<common::proto::komp_ac::tables_data::GetLastTableDataResponse> {
    let req = self.authenticated_request(common::proto::komp_ac::tables_data::GetLastTableDataRequest{
      profile_name,
      table_name,
      navigation_mode: navigation_mode as i32,
    })?;
    Ok(self.tables_data.get_last_table_data(req).await.context("GetLastTableData failed")?.into_inner())
  }
  pub async fn get_table_data(&mut self, profile_name: String, table_name: String, id: i64) -> Result<common::proto::komp_ac::tables_data::GetTableDataResponse> {
    let req = self.authenticated_request(common::proto::komp_ac::tables_data::GetTableDataRequest{ profile_name, table_name, id })?;
    Ok(self.tables_data.get_table_data(req).await.context("GetTableData failed")?.into_inner())
  }
  pub async fn get_table_data_for_navigation(&mut self, profile_name: String, table_name: String, id: i64, navigation_mode: common::proto::komp_ac::tables_data::RowNavigationMode) -> Result<common::proto::komp_ac::tables_data::GetTableDataResponse> {
    let req = self.authenticated_request(common::proto::komp_ac::tables_data::GetTableDataByPositionRequest{
      profile_name,
      table_name,
      position: 0,
      record_id: id,
      navigation_mode: navigation_mode as i32,
    })?;
    Ok(self.tables_data.get_table_data_by_position(req).await.context("GetTableDataForNavigation failed")?.into_inner())
  }
  pub async fn get_table_data_version(&mut self, profile_name: String, table_name: String, id: i64, version: i64) -> Result<common::proto::komp_ac::tables_data::GetTableDataResponse> {
    let req = self.authenticated_request(common::proto::komp_ac::tables_data::GetTableDataVersionRequest{ profile_name, table_name, id, version })?;
    Ok(self.tables_data.get_table_data_version(req).await.context("GetTableDataVersion failed")?.into_inner())
  }
  pub async fn get_adjacent_table_data(&mut self, profile_name: String, table_name: String, anchor_id: i64, direction: common::proto::komp_ac::tables_data::RowIdDirection, navigation_mode: common::proto::komp_ac::tables_data::RowNavigationMode, anchor_position: u64) -> Result<common::proto::komp_ac::tables_data::GetAdjacentTableDataResponse> {
    let req = self.authenticated_request(common::proto::komp_ac::tables_data::GetAdjacentTableDataRequest{
      profile_name,
      table_name,
      anchor_id,
      direction: direction as i32,
      navigation_mode: navigation_mode as i32,
      anchor_position,
    })?;
    Ok(self.tables_data.get_adjacent_table_data(req).await.context("GetAdjacentTableData failed")?.into_inner())
  }
  pub async fn post_table_data(&mut self, profile_name: String, table_name: String, data: std::collections::HashMap<String, common::proto::google::protobuf::Value>, op: PostOperation) -> Result<common::proto::komp_ac::tables_data::PostTableDataResponse> {
    let mut req = self.authenticated_request(common::proto::komp_ac::tables_data::PostTableDataRequest{ profile_name, table_name, data })?;
    op.add_metadata(&mut req)?;
    Ok(self.tables_data.post_table_data(req).await.context("PostTableData failed")?.into_inner())
  }
  pub async fn put_table_data(&mut self, profile_name: String, table_name: String, id: i64, data: std::collections::HashMap<String, common::proto::google::protobuf::Value>, expected_revision: i64) -> Result<common::proto::komp_ac::tables_data::PutTableDataResponse> {
    let req = self.authenticated_request(common::proto::komp_ac::tables_data::PutTableDataRequest{ profile_name, table_name, id, data, expected_revision })?;
    Ok(self.tables_data.put_table_data(req).await.context("PutTableData failed")?.into_inner())
  }
  pub async fn delete_table_data(&mut self, profile_name: String, table_name: String, record_id: i64, expected_revision: i64) -> Result<common::proto::komp_ac::tables_data::DeleteTableDataResponse> {
    let req = self.authenticated_request(common::proto::komp_ac::tables_data::DeleteTableDataRequest{ profile_name, table_name, record_id, expected_revision })?;
    Ok(self.tables_data.delete_table_data(req).await.context("DeleteTableData failed")?.into_inner())
  }
  pub async fn archive_table_data(&mut self, req: common::proto::komp_ac::tables_data::ArchiveTableDataRequest) -> Result<common::proto::komp_ac::tables_data::ArchiveTableDataResponse> {
    let req = self.authenticated_request(req)?;
    Ok(self.tables_data.archive_table_data(req).await.context("ArchiveTableData failed")?.into_inner())
  }
  pub async fn begin_table_data_import(&mut self, profile_name: String) -> Result<common::proto::komp_ac::tables_data::BeginTableDataImportResponse> {
    let req = self.authenticated_request(common::proto::komp_ac::tables_data::BeginTableDataImportRequest { profile_name })?;
    Ok(self.tables_data.begin_table_data_import(req).await.context("BeginTableDataImport failed")?.into_inner())
  }
  pub async fn stage_table_data_import(&mut self, req: common::proto::komp_ac::tables_data::StageTableDataImportRequest) -> Result<common::proto::komp_ac::tables_data::StageTableDataImportResponse> {
    let req = self.authenticated_request(req)?;
    Ok(self.tables_data.stage_table_data_import(req).await.context("StageTableDataImport failed")?.into_inner())
  }
  pub async fn commit_table_data_import(&mut self, import_id: String) -> Result<common::proto::komp_ac::tables_data::CommitTableDataImportResponse> {
    for attempt in 0..2 {
      let req = self.authenticated_request(common::proto::komp_ac::tables_data::CommitTableDataImportRequest { import_id: import_id.clone() })?;
      match self.tables_data.commit_table_data_import(req).await {
        Ok(r) => return Ok(r.into_inner()),
        Err(s) if attempt == 0 && matches!(s.code(), tonic::Code::Cancelled | tonic::Code::Unknown | tonic::Code::DeadlineExceeded | tonic::Code::Internal | tonic::Code::Unavailable) => {}
        Err(s) => return Err(s).context("CommitTableDataImport failed")?,
      }
    }
    unreachable!()
  }
  pub async fn abort_table_data_import(&mut self, import_id: String) -> Result<common::proto::komp_ac::tables_data::AbortTableDataImportResponse> {
    let req = self.authenticated_request(common::proto::komp_ac::tables_data::AbortTableDataImportRequest { import_id })?;
    Ok(self.tables_data.abort_table_data_import(req).await.context("AbortTableDataImport failed")?.into_inner())
  }
  // ---- document_data ----
  pub async fn get_documents(&mut self, req: common::proto::komp_ac::document_data::GetDocumentsRequest) -> Result<common::proto::komp_ac::document_data::GetDocumentsResponse> {
    let req = self.authenticated_request(req)?;
    Ok(self.document_data.get_documents(req).await.context("GetDocuments failed")?.into_inner())
  }
  pub async fn get_document(&mut self, req: common::proto::komp_ac::document_data::GetDocumentRequest) -> Result<common::proto::komp_ac::document_data::GetDocumentResponse> {
    let req = self.authenticated_request(req)?;
    Ok(self.document_data.get_document(req).await.context("GetDocument failed")?.into_inner())
  }
  pub async fn get_document_version(&mut self, req: common::proto::komp_ac::document_data::GetDocumentVersionRequest) -> Result<common::proto::komp_ac::document_data::GetDocumentVersionResponse> {
    let req = self.authenticated_request(req)?;
    Ok(self.document_data.get_document_version(req).await.context("GetDocumentVersion failed")?.into_inner())
  }
  pub async fn save_document(&mut self, req: common::proto::komp_ac::document_data::SaveDocumentRequest) -> Result<common::proto::komp_ac::document_data::SaveDocumentResponse> {
    let req = self.authenticated_request(req)?;
    Ok(self.document_data.save_document(req).await.context("SaveDocument failed")?.into_inner())
  }
  pub async fn update_document(&mut self, req: common::proto::komp_ac::document_data::UpdateDocumentRequest) -> Result<common::proto::komp_ac::document_data::UpdateDocumentResponse> {
    let req = self.authenticated_request(req)?;
    Ok(self.document_data.update_document(req).await.context("UpdateDocument failed")?.into_inner())
  }
  // ---- search ----
  pub async fn search(&mut self, profile_name: String, table_name: Option<String>, free_query: String, must: Vec<common::proto::komp_ac::search::ColumnConstraint>, limit: Option<u32>, offset: Option<u32>, order: Option<common::proto::komp_ac::search::SearchOrder>) -> Result<common::proto::komp_ac::search::SearchResponse> {
    let req = self.authenticated_request(common::proto::komp_ac::search::SearchRequest{ profile_name, table_name, free_query, must, limit, offset, order, version_scope: 0 })?;
    Ok(self.search.search(req).await.context("Search failed")?.into_inner())
  }
  pub async fn search_versions(&mut self, profile_name: String, table_name: Option<String>, free_query: String, limit: Option<u32>, offset: Option<u32>, version_scope: common::proto::komp_ac::search::SearchVersionScope) -> Result<common::proto::komp_ac::search::SearchResponse> {
    let req = self.authenticated_request(common::proto::komp_ac::search::SearchRequest{ profile_name, table_name, free_query, must: vec![], limit, offset, order: None, version_scope: version_scope as i32 })?;
    Ok(self.search.search(req).await.context("SearchVersions failed")?.into_inner())
  }
  pub async fn search_table(&mut self, request: common::proto::komp_ac::search2::Search2Request) -> Result<common::proto::komp_ac::search2::Search2Response> {
    let request = self.authenticated_request(request)?;
    Ok(self.search2.search_table(request).await.context("SearchTable failed")?.into_inner())
  }
  pub async fn search_journals(&mut self, profile_name: String, name_query: String, page_size: i32, page_token: String) -> Result<common::proto::komp_ac::accounting::SearchJournalsResponse> {
    let req = self.authenticated_request(common::proto::komp_ac::accounting::SearchJournalsRequest{ profile_name, name_query, page_size, page_token })?;
    Ok(self.accounting.search_journals(req).await.context("SearchJournals failed")?.into_inner())
  }
  pub async fn get_journal(&mut self, profile_name: String, journal_id: i64) -> Result<common::proto::komp_ac::accounting::Journal> {
    let req = self.authenticated_request(common::proto::komp_ac::accounting::GetJournalRequest { profile_name, journal_id, include_deleted: false })?;
    Ok(self.accounting.get_journal(req).await.context("GetJournal failed")?.into_inner())
  }
  // ---- table_script ----
  pub async fn get_table_scripts(&mut self, profile_name: String, table_name: String) -> Result<common::proto::komp_ac::table_script::GetTableScriptsResponse> {
    let req = self.authenticated_request(common::proto::komp_ac::table_script::GetTableScriptsRequest{ profile_name, table_name })?;
    Ok(self.table_script.get_table_scripts(req).await.context("GetTableScripts failed")?.into_inner())
  }
  pub async fn post_table_script(&mut self, req: common::proto::komp_ac::table_script::PostTableScriptRequest) -> Result<common::proto::komp_ac::table_script::TableScriptResponse> {
    let req = self.authenticated_request(req)?;
    Ok(self.table_script.post_table_script(req).await.context("PostTableScript failed")?.into_inner())
  }
  // ---- table_validation ----
  pub async fn get_table_validation(&mut self, profile_name: String, table_name: String) -> Result<common::proto::komp_ac::table_validation::TableValidationResponse> {
    let req = self.authenticated_request(common::proto::komp_ac::table_validation::GetTableValidationRequest{ profile_name, table_name })?;
    Ok(self.table_validation.get_table_validation(req).await.context("GetTableValidation failed")?.into_inner())
  }
  pub async fn upsert_validation_rule(&mut self, req: common::proto::komp_ac::table_validation::UpsertValidationRuleRequest) -> Result<common::proto::komp_ac::table_validation::UpsertValidationRuleResponse> {
    let req = self.authenticated_request(req)?;
    Ok(self.table_validation.upsert_validation_rule(req).await.context("UpsertValidationRule failed")?.into_inner())
  }
  pub async fn upsert_validation_set(&mut self, req: common::proto::komp_ac::table_validation::UpsertValidationSetRequest) -> Result<common::proto::komp_ac::table_validation::UpsertValidationSetResponse> {
    let req = self.authenticated_request(req)?;
    Ok(self.table_validation.upsert_validation_set(req).await.context("UpsertValidationSet failed")?.into_inner())
  }
  pub async fn apply_validation_set(&mut self, req: common::proto::komp_ac::table_validation::ApplyValidationSetRequest) -> Result<common::proto::komp_ac::table_validation::ApplyValidationSetResponse> {
    let req = self.authenticated_request(req)?;
    Ok(self.table_validation.apply_validation_set(req).await.context("ApplyValidationSet failed")?.into_inner())
  }
  pub async fn list_validation_rules(&mut self, profile_name: String) -> Result<common::proto::komp_ac::table_validation::ListValidationRulesResponse> {
    let req = self.authenticated_request(common::proto::komp_ac::table_validation::ListValidationRulesRequest{ profile_name })?;
    Ok(self.table_validation.list_validation_rules(req).await.context("ListValidationRules failed")?.into_inner())
  }
  pub async fn list_validation_sets(&mut self, profile_name: String) -> Result<common::proto::komp_ac::table_validation::ListValidationSetsResponse> {
    let req = self.authenticated_request(common::proto::komp_ac::table_validation::ListValidationSetsRequest{ profile_name })?;
    Ok(self.table_validation.list_validation_sets(req).await.context("ListValidationSets failed")?.into_inner())
  }
  pub async fn update_field_validation(&mut self, profile_name: String, table_name: String, data_key: String, validation: common::proto::komp_ac::table_validation::FieldValidation) -> Result<common::proto::komp_ac::table_validation::UpdateFieldValidationResponse> {
    let req = self.authenticated_request(common::proto::komp_ac::table_validation::UpdateFieldValidationRequest{ profile_name, table_name, data_key, validation: Some(validation) })?;
    Ok(self.table_validation.update_field_validation(req).await.context("UpdateFieldValidation failed")?.into_inner())
  }
  pub async fn get_table_data_by_position(&mut self, profile_name: String, table_name: String, position: i32) -> Result<common::proto::komp_ac::tables_data::GetTableDataResponse> {
    let req = self.authenticated_request(common::proto::komp_ac::tables_data::GetTableDataByPositionRequest{
      profile_name,
      table_name,
      position,
      record_id: 0,
      navigation_mode: common::proto::komp_ac::tables_data::RowNavigationMode::Position as i32,
    })?;
    Ok(self.tables_data.get_table_data_by_position(req).await.context("GetTableDataByPosition failed")?.into_inner())
  }
  pub async fn get_table_update_impact(&mut self, req: common::proto::komp_ac::tables_data::TableUpdateImpactRequest) -> Result<common::proto::komp_ac::tables_data::TableUpdateImpactResponse> {
    let req = self.authenticated_request(req)?;
    Ok(self.tables_data.get_table_update_impact(req).await.context("GetTableUpdateImpact failed")?.into_inner())
  }
  pub async fn put_table_data_confirmed(&mut self, req: common::proto::komp_ac::tables_data::PutTableDataConfirmedRequest) -> Result<common::proto::komp_ac::tables_data::PutTableDataResponse> {
    let req = self.authenticated_request(req)?;
    Ok(self.tables_data.put_table_data_confirmed(req).await.context("PutTableDataConfirmed failed")?.into_inner())
  }
}

#[derive(Debug, Clone)]
pub struct PostOperation { pub idempotency_key: uuid::Uuid, pub created_at: jiff::Timestamp }
impl PostOperation {
  pub fn new() -> Self { Self { idempotency_key: uuid::Uuid::new_v4(), created_at: jiff::Timestamp::now() } }
  pub fn add_metadata<T>(&self, req: &mut tonic::Request<T>) -> anyhow::Result<()> {
    use anyhow::Context;
    req.metadata_mut().insert("idempotency-key", self.idempotency_key.to_string().parse().context("idempotency-key")?);
    req.metadata_mut().insert("operation-created-at", self.created_at.to_string().parse().context("operation-created-at")?);
    Ok(())
  }
}
impl From<PostOperation> for PostOperationLike { fn from(p: PostOperation) -> Self { PostOperationLike(p) } }
pub struct PostOperationLike(PostOperation);
impl PostOperationLike {
  pub fn new() -> Self { Self(PostOperation::new()) }
  pub fn add_metadata<T>(&self, req: &mut tonic::Request<T>) -> anyhow::Result<()> { self.0.add_metadata(req) }
}
impl From<PostOperationLike> for PostOperation { fn from(p: PostOperationLike) -> Self { p.0 } }

pub async fn channel_for(endpoint: &str) -> Result<Channel> {
  Endpoint::from_shared(endpoint.to_string())
    .context("invalid endpoint")?
    .connect_timeout(Duration::from_secs(5))
    .connect()
    .await
    .context("gRPC connect failed")
}
