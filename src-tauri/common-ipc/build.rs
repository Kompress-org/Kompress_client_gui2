fn main() -> Result<(), Box<dyn std::error::Error>> {
    let upstream = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../../komp_ac/common/proto");
    let names = [
        "accounting.proto",
        "common.proto",
        "document_data.proto",
        "ecb.proto",
        "exchange_rates.proto",
        "analytics.proto",
        "auth.proto",
        "backup.proto",
        "search.proto",
        "search2.proto",
        "table_definition.proto",
        "table_script.proto",
        "table_structure.proto",
        "table_validation.proto",
        "tables_data.proto",
    ];
    let protos: Vec<_> = names.iter().map(|name| upstream.join(name)).collect();

    tonic_prost_build::configure()
        .build_server(false)
        .compile_well_known_types(true)
        .type_attribute(".", "#[derive(serde::Serialize, serde::Deserialize)]")
        .compile_protos(&protos, &[upstream.clone()])?;

    println!("cargo:rerun-if-changed=build.rs");
    for proto in &protos {
        println!("cargo:rerun-if-changed={}", proto.display());
    }
    Ok(())
}
