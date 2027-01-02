//! The native shell: the web app (app/web) in the system's WebView, and what only a native app can do:
//! vaults as folders on a phone (vault.rs), and how the page sits in its screen (look.rs),
//! files and links that leave the app (share.rs).

mod look;
mod share;
mod vault;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default().invoke_handler(tauri::generate_handler![
        look::look_set,
        share::file_share,
        share::link_open,
        share::text_copy,
        share::page_print,
        vault::vault_list,
        vault::vault_make,
        vault::file_list,
        vault::file_time_list,
        vault::file_read,
        vault::file_write,
        vault::file_remove,
        vault::file_move,
        vault::file_make_folder
    ]);
    let builder = builder.setup(|app| Ok(look::open_window(app)?));
    #[cfg(target_os = "ios")]
    let builder = builder.on_window_event(|window, event| {
        if let tauri::WindowEvent::Resumed = event {
            look::wake(window);
        }
    });
    // a debug build plays a script in the page (script/simulator.sh); a release build has no such thing
    #[cfg(debug_assertions)]
    let builder = match std::env::var("OI_TEST_SCRIPT").ok().and_then(|path| std::fs::read_to_string(path).ok()) {
        Some(script) => builder.plugin(tauri::plugin::Builder::<tauri::Wry>::new("test").js_init_script(script).build()),
        None => builder,
    };
    builder.run(tauri::generate_context!()).expect("Octaether Ink could not start");
}
