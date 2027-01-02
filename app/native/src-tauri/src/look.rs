//! How the page sits in the phone's screen: no blurred strip under the clock, no bar over the keyboard (its arrows and
//! check mark cover the page, and a tap beside a field puts the keyboard away), and the clock and the keyboard light or
//! dark as the app's theme is.

use tauri::WebviewWindow;

/// The app's look: `Light`, `Dark`, or `System` (the phone's own).
#[tauri::command]
pub fn look_set(window: WebviewWindow, mode: String) {
    #[cfg(target_os = "ios")]
    {
        use objc2::{msg_send, rc::Retained, runtime::AnyObject};
        // UIUserInterfaceStyle
        let style: isize = match mode.as_str() {
            "Light" => 1,
            "Dark" => 2,
            _ => 0,
        };
        let _ = window.with_webview(move |view| unsafe {
            let web = &*(view.inner() as *const AnyObject);
            let screen: Option<Retained<AnyObject>> = msg_send![web, window];
            if let Some(screen) = screen {
                let _: () = msg_send![&*screen, setOverrideUserInterfaceStyle: style];
            }
        });
    }
    #[cfg(not(target_os = "ios"))]
    let _ = (window, mode);
}

/// Back from the background: iOS may have put the page away to save memory, which leaves the app blank. Then it has no
/// title; it is loaded again, and opens the vault and the note it had (the page saved them as it was left).
#[cfg(target_os = "ios")]
pub fn wake(window: &tauri::Window) {
    use tauri::Manager;
    let Some(page) = window.get_webview_window(window.label()) else { return };
    let _ = page.with_webview(|view| unsafe {
        use objc2::{msg_send, rc::Retained, runtime::AnyObject};
        let web = &*(view.inner() as *const AnyObject);
        let title: Option<Retained<objc2_foundation::NSString>> = msg_send![web, title];
        let loading: bool = msg_send![web, isLoading];
        if !loading && title.map_or(true, |title| title.is_empty()) {
            let _: Option<Retained<AnyObject>> = msg_send![web, reload];
        }
    });
}

/// The window, made here rather than from tauri.conf.json: only so can the bar over the keyboard be left out.
pub fn open_window(app: &tauri::App) -> tauri::Result<()> {
    let builder = tauri::WebviewWindowBuilder::from_config(app.handle(), &app.config().app.windows[0])?;
    #[cfg(target_os = "ios")]
    let builder = builder.with_input_accessory_view_builder(|_| None);
    let window = builder.build()?;
    #[cfg(target_os = "ios")]
    window.with_webview(|view| unsafe {
        use objc2::{msg_send, rc::Retained, runtime::AnyObject, sel};
        let web = &*(view.inner() as *const AnyObject);
        let scroll: Retained<AnyObject> = msg_send![web, scrollView];
        // (iOS 26 and later)
        let blurred: bool = msg_send![&*scroll, respondsToSelector: sel!(topEdgeEffect)];
        if blurred {
            let top: Retained<AnyObject> = msg_send![&*scroll, topEdgeEffect];
            let _: () = msg_send![&*top, setHidden: true];
            let bottom: Retained<AnyObject> = msg_send![&*scroll, bottomEdgeEffect];
            let _: () = msg_send![&*bottom, setHidden: true];
        }
    })?;
    #[cfg(not(target_os = "ios"))]
    let _ = window;
    Ok(())
}
