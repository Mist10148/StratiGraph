#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
#[tauri::command]
fn file_limit() -> usize {
    strata::MAX_FILE
}
fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![file_limit])
        .run(tauri::generate_context!())
        .expect("launch StratiGraph");
}
