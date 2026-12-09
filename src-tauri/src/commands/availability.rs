use kompress_app::availability::{
    AccountingFacts, Availability, NavFacts, SectionAvailability, accounting_sections, nav_entry,
};

#[tauri::command]
pub fn accounting_availability(facts: AccountingFacts) -> Vec<SectionAvailability> {
    accounting_sections(facts)
}

#[tauri::command]
pub fn nav_availability(entries: Vec<NavFacts>, can_manage_profile: bool) -> Vec<Availability> {
    entries
        .into_iter()
        .map(|entry| nav_entry(entry, can_manage_profile))
        .collect()
}
