use crate::state::AppState;
use common::proto::kompress::document_data::RenderedDocumentPdf;
use common::typst_contract::RenderInput;
use tauri::State;

#[derive(serde::Serialize)]
pub struct RenderedInvoicePdf {
    pub(super) pdf: Vec<u8>,
    pub(super) compiler_version: String,
}

#[derive(serde::Serialize)]
pub struct TypstStatus {
    available: bool,
    version: String,
    error: String,
}

struct RenderWorkspace(std::path::PathBuf);

impl Drop for RenderWorkspace {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn render_workspace() -> Result<RenderWorkspace, String> {
    use std::sync::atomic::{AtomicU64, Ordering};
    static NEXT_WORKSPACE: AtomicU64 = AtomicU64::new(1);
    let nonce = NEXT_WORKSPACE.fetch_add(1, Ordering::Relaxed);
    let timestamp = jiff::Timestamp::now().as_nanosecond();
    let path = std::env::temp_dir().join(format!(
        "kompress-typst-{}-{timestamp}-{nonce}",
        std::process::id()
    ));
    std::fs::create_dir(&path)
        .map_err(|e| format!("Failed to create isolated Typst workspace: {e}"))?;
    Ok(RenderWorkspace(path))
}

fn typst_executable() -> std::ffi::OsString {
    std::env::var_os("KOMPRESS_TYPST")
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| "typst".into())
}

#[tauri::command]
pub async fn get_typst_status() -> TypstStatus {
    tokio::task::spawn_blocking(typst_status_blocking)
        .await
        .unwrap_or_else(|error| TypstStatus {
            available: false,
            version: String::new(),
            error: format!("Failed to inspect the Typst compiler: {error}"),
        })
}

fn typst_status_blocking() -> TypstStatus {
    match std::process::Command::new(typst_executable())
        .arg("--version")
        .output()
    {
        Ok(output) if output.status.success() => TypstStatus {
            available: true,
            version: String::from_utf8_lossy(&output.stdout).trim().to_string(),
            error: String::new(),
        },
        Ok(output) => TypstStatus {
            available: false,
            version: String::new(),
            error: String::from_utf8_lossy(&output.stderr).trim().to_string(),
        },
        Err(error) => TypstStatus {
            available: false,
            version: String::new(),
            error: format!("Install 'typst' or set KOMPRESS_TYPST to its executable path: {error}"),
        },
    }
}

#[tauri::command]
pub async fn render_template(_state: State<'_, AppState>, path: String) -> Result<String, String> {
    std::fs::read_to_string(&path).map_err(|e| format!("Failed to read template '{}': {e}", path))
}

/// Renders a plain-text template locally, with the same engine the server
/// uses when it previews and archives the document.
#[tauri::command]
pub fn render_text_invoice(template_source: String, data_json: String) -> Result<String, String> {
    let data: serde_json::Value = serde_json::from_str(&data_json)
        .map_err(|e| format!("Invoice data is not valid JSON: {e}"))?;
    common::text_template::render(&template_source, &data).map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn render_invoice_pdf(
    template_source: String,
    data_json: String,
) -> Result<RenderedInvoicePdf, String> {
    tokio::task::spawn_blocking(move || render_invoice_pdf_blocking(&template_source, &data_json))
        .await
        .map_err(|error| format!("Typst rendering task failed: {error}"))?
}

// Only the native issuance path can supply the server's draft and template.
pub(super) async fn render_issue_pdf(
    snapshot_id: i64,
    template_version_id: i64,
    template_source: String,
    data_json: String,
) -> Result<RenderedDocumentPdf, String> {
    tokio::task::spawn_blocking(move || {
        let input = RenderInput {
            snapshot_id,
            template_version_id,
            template_source: &template_source,
            data_json: &data_json,
        };
        let rendered = render_invoice_pdf_blocking(input.template_source, input.data_json)?;
        Ok(input.rendered_pdf(rendered.pdf, rendered.compiler_version))
    })
    .await
    .map_err(|error| format!("Typst rendering task failed: {error}"))?
}

#[tauri::command]
pub async fn preview_invoice_draft(
    template_source: String,
    data_json: String,
) -> Result<Vec<Vec<u8>>, String> {
    tokio::task::spawn_blocking(move || -> Result<Vec<Vec<u8>>, String> {
        let workspace = prepare_invoice(&template_source, &data_json)?;
        let main = workspace.0.join("main.typ");
        compile(&workspace, &main, &workspace.0.join("page-{n}.png"))?;
        let mut pages = Vec::new();
        loop {
            let path = workspace.0.join(format!("page-{}.png", pages.len() + 1));
            if !path.exists() && !pages.is_empty() {
                return Ok(pages);
            }
            pages.push(std::fs::read(path).map_err(|error| error.to_string())?);
        }
    })
    .await
    .map_err(|error| format!("Typst preview failed: {error}"))?
}

fn prepare_invoice(template_source: &str, data_json: &str) -> Result<RenderWorkspace, String> {
    if !regex::Regex::new(r"(?m)#let\s+kompress_render\s*\(")
        .map_err(|error| format!("Invalid render-contract regex: {error}"))?
        .is_match(template_source)
    {
        return Err("This template does not expose '#let kompress_render(data) = ...'. Publish a render-capable template version before creating a PDF.".into());
    }
    let data: serde_json::Value = serde_json::from_str(data_json)
        .map_err(|e| format!("Invoice data is not valid JSON: {e}"))?;
    if !data.is_object() {
        return Err("Invoice data must be a JSON object".into());
    }

    let workspace = render_workspace()?;
    let template_path = workspace.0.join("template.typ");
    let data_path = workspace.0.join("invoice-data.json");
    let main_path = workspace.0.join("main.typ");
    std::fs::write(&template_path, template_source)
        .map_err(|e| format!("Failed to prepare the Typst template: {e}"))?;
    std::fs::write(&data_path, data_json)
        .map_err(|e| format!("Failed to prepare invoice data: {e}"))?;
    std::fs::write(&main_path, "#import \"template.typ\": kompress_render\n#let kompress_data = json(\"invoice-data.json\")\n#kompress_render(kompress_data)\n")
    .map_err(|e| format!("Failed to prepare the Typst render entrypoint: {e}"))?;

    Ok(workspace)
}

fn render_invoice_pdf_blocking(
    template_source: &str,
    data_json: &str,
) -> Result<RenderedInvoicePdf, String> {
    let workspace = prepare_invoice(template_source, data_json)?;
    let pdf = compile_pdf(&workspace, &workspace.0.join("main.typ"), &workspace.0.join("invoice.pdf"))?;
    let compiler = typst_status_blocking();
    if !compiler.available || compiler.version.is_empty() {
        return Err(format!("Could not identify the Typst compiler: {}", compiler.error));
    }
    Ok(RenderedInvoicePdf {
        pdf,
        compiler_version: compiler.version,
    })
}

#[derive(serde::Serialize)]
pub struct RenderedTextPdf {
    pdf: Vec<u8>,
    /// More than one means the text does not fit on one page.
    pages: u32,
}

#[tauri::command]
pub async fn render_text_pdf(
    text: String,
    layout: Option<common::text_pdf::TextPdfLayout>,
) -> Result<RenderedTextPdf, String> {
    let layout = layout.unwrap_or_default();
    layout.validate()?;
    tokio::task::spawn_blocking(move || {
        let workspace = render_workspace()?;
        let main_path = workspace.0.join("main.typ");
        let output_path = workspace.0.join("document.pdf");
        std::fs::write(workspace.0.join("document.txt"), text)
            .map_err(|e| format!("Failed to prepare document text: {e}"))?;
        std::fs::write(&main_path, text_pdf_main(&layout))
            .map_err(|e| format!("Failed to prepare the Typst render entrypoint: {e}"))?;
        let pdf = compile_pdf(&workspace, &main_path, &output_path)?;
        let pages = page_count(&workspace, &main_path)?;
        Ok(RenderedTextPdf { pdf, pages })
    })
    .await
    .map_err(|error| format!("Typst rendering task failed: {error}"))?
}

fn text_pdf_main(layout: &common::text_pdf::TextPdfLayout) -> String {
    use common::text_pdf::{Orientation, Paper};
    let paper = match layout.paper {
        Paper::A4 => "a4",
        Paper::Letter => "us-letter",
    };
    let flipped = layout.orientation == Orientation::Landscape;
    format!(
        "#set page(paper: \"{paper}\", flipped: {flipped}, margin: (top: {}mm, right: {}mm, bottom: {}mm, left: {}mm))\n#show raw: set text(font: \"DejaVu Sans Mono\", size: {}pt)\n#raw(read(\"document.txt\"), block: true)\n#context [#metadata(counter(page).final().first()) <kompress-pages>]\n",
        layout.margin_top_mm, layout.margin_right_mm, layout.margin_bottom_mm,
        layout.margin_left_mm, layout.font_size_pt,
    )
}

/// The page count the entrypoint records in its `<kompress-pages>` label.
fn page_count(workspace: &RenderWorkspace, main_path: &std::path::Path) -> Result<u32, String> {
    let output = std::process::Command::new(typst_executable())
        .current_dir(&workspace.0)
        .arg("query")
        .arg("--root")
        .arg(&workspace.0)
        .arg(main_path)
        .arg("<kompress-pages>")
        .arg("--field")
        .arg("value")
        .arg("--one")
        .output()
        .map_err(|e| format!("Could not start the Typst compiler: {e}"))?;
    if !output.status.success() {
        return Err(format!(
            "Typst could not count the pages:\n{}",
            String::from_utf8_lossy(&output.stderr).chars().take(8000).collect::<String>()
        ));
    }
    String::from_utf8_lossy(&output.stdout)
        .trim()
        .parse()
        .map_err(|e| format!("Typst returned an invalid page count: {e}"))
}

fn compile(
    workspace: &RenderWorkspace,
    main_path: &std::path::Path,
    output_path: &std::path::Path,
) -> Result<(), String> {
    let executable = typst_executable();
    let output = std::process::Command::new(&executable)
    .current_dir(&workspace.0)
    .arg("compile")
    .arg("--root")
    .arg(&workspace.0)
    .arg(&main_path)
    .arg(&output_path)
    .output()
    .map_err(|e| format!("Could not start the Typst compiler. Install 'typst' or set KOMPRESS_TYPST to its executable path: {e}"))?;
    if !output.status.success() {
        let diagnostics = String::from_utf8_lossy(&output.stderr);
        return Err(format!(
            "Typst could not render this invoice:\n{}",
            diagnostics.chars().take(8000).collect::<String>()
        ));
    }
    Ok(())
}

fn compile_pdf(
    workspace: &RenderWorkspace,
    main_path: &std::path::Path,
    output_path: &std::path::Path,
) -> Result<Vec<u8>, String> {
    compile(workspace, main_path, output_path)?;
    let pdf = std::fs::read(&output_path)
        .map_err(|e| format!("Typst reported success but its PDF could not be read: {e}"))?;
    if !pdf.starts_with(b"%PDF-") {
        return Err("Typst output was not a valid PDF".into());
    }
    Ok(pdf)
}

#[cfg(test)]
mod tests {
    use super::render_workspace;

    #[tokio::test]
    #[ignore = "requires the Typst executable"]
    async fn native_issue_pdf_matches_only_the_reviewed_input() {
        let input = common::typst_contract::RenderInput {
            snapshot_id: 31,
            template_version_id: 7,
            template_source: "#let kompress_fields = (\"amount\",)\n#let kompress_render(data) = [EUR #(data.amount)]",
            data_json: r#"{"amount":"150.00"}"#,
        };
        let pdf = super::render_issue_pdf(
            input.snapshot_id, input.template_version_id, input.template_source.into(), input.data_json.into(),
        ).await.unwrap();
        assert!(pdf.content.starts_with(b"%PDF-"));
        assert!(input.matches_pdf(&pdf));
        let edited = common::typst_contract::RenderInput { data_json: r#"{"amount":"200.00"}"#, ..input };
        assert!(!edited.matches_pdf(&pdf));
    }

    #[test]
    fn text_pdf_entrypoint_uses_layout_and_reads_text_as_data() {
        let mut layout = common::text_pdf::TextPdfLayout::default();
        assert_eq!(super::text_pdf_main(&layout), "#set page(paper: \"a4\", flipped: false, margin: (top: 25mm, right: 15mm, bottom: 20mm, left: 25mm))\n#show raw: set text(font: \"DejaVu Sans Mono\", size: 10pt)\n#raw(read(\"document.txt\"), block: true)\n#context [#metadata(counter(page).final().first()) <kompress-pages>]\n");
        layout.paper = common::text_pdf::Paper::Letter;
        layout.orientation = common::text_pdf::Orientation::Landscape;
        assert!(super::text_pdf_main(&layout).contains("paper: \"us-letter\", flipped: true"));
    }

    #[test]
    fn render_workspace_is_isolated_and_removed_on_drop() {
        let path = {
            let workspace = render_workspace().expect("workspace");
            assert!(workspace.0.starts_with(std::env::temp_dir()));
            workspace.0.clone()
        };
        assert!(!path.exists());
    }
}
