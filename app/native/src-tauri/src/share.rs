//! What leaves the app: a file it made, through the phone's share sheet (Save to Files, AirDrop, a message), and a link,
//! in the phone's browser.

use tauri::{ipc::InvokeBody, ipc::Request, WebviewWindow};

/// A file's name as it may be: one name, no path.
fn plain_name(name: &str) -> Option<String> {
    let name = name.replace(['/', '\\', ':'], "-");
    (!name.trim_matches('.').trim().is_empty()).then_some(name)
}

/// Whether a link may leave the app: the web and mail, nothing that opens another app by a scheme of its own.
fn is_outside(address: &str) -> bool {
    let address = address.to_ascii_lowercase();
    ["https://", "http://", "mailto:"].iter().any(|start| address.starts_with(start))
}

/// Offers the body (`name` in the headers, percent-encoded) as a file to save or send; an error when no sheet showed.
/// (async: it waits for the main thread, where the sheet is shown)
#[tauri::command]
pub async fn file_share(window: WebviewWindow, request: Request<'_>) -> Result<String, String> {
    let InvokeBody::Raw(data) = request.body() else { return Err("no file".into()) };
    let name = request.headers().get("name").and_then(|name| name.to_str().ok()).unwrap_or_default();
    let name = percent_encoding::percent_decode_str(name).decode_utf8().map_err(|error| error.to_string())?;
    let name = plain_name(&name).ok_or("no name")?;
    // (the last one shared goes: the system has made its own copy by then)
    let folder = std::env::temp_dir().join("Share");
    let _ = std::fs::remove_dir_all(&folder);
    std::fs::create_dir_all(&folder).map_err(|error| error.to_string())?;
    let path = folder.join(name);
    std::fs::write(&path, data).map_err(|error| error.to_string())?;
    show_sheet(window, path)
}

/// Shows the sheet, and says how: from the screen the page is in, else the one in front in its window, else one made for it.
#[cfg(target_os = "ios")]
fn show_sheet(window: WebviewWindow, path: std::path::PathBuf) -> Result<String, String> {
    let path = path.to_string_lossy().into_owned();
    let mut said = Vec::new();
    for way in [sheet::Way::Own, sheet::Way::Front, sheet::Way::New] {
        let (tell, told) = std::sync::mpsc::channel::<Result<String, String>>();
        let path = path.clone();
        window.with_webview(move |view| unsafe { sheet::present(view.inner(), &path, way, tell) }).map_err(|error| error.to_string())?;
        // (the first sheet of all takes the system a while)
        match told.recv_timeout(std::time::Duration::from_secs(8)) {
            Ok(Ok(how)) => return Ok(format!("{way:?}: {how}; before it: {}", said.join("; "))),
            Ok(Err(why)) => said.push(format!("{way:?}: {why}")),
            Err(_) => said.push(format!("{way:?}: no answer")),
        }
    }
    Err(said.join("; "))
}

#[cfg(target_os = "ios")]
mod sheet {
    use block2::RcBlock;
    use objc2::{class, msg_send, rc::Retained, runtime::{AnyObject, Bool}};
    use objc2_foundation::{NSArray, NSString, NSURL};
    use std::{cell::RefCell, rc::Rc, sync::mpsc::Sender};

    #[derive(Clone, Copy, Debug)]
    pub enum Way {
        Own,
        Front,
        New,
    }

    type Object = Retained<AnyObject>;

    /// The view controller the page's view is in, going up from it.
    unsafe fn own_controller(web: &AnyObject) -> Option<Object> {
        let mut next: Option<Object> = msg_send![web, nextResponder];
        while let Some(now) = next {
            let is: bool = msg_send![&*now, isKindOfClass: class!(UIViewController)];
            if is {
                return Some(now);
            }
            next = msg_send![&*now, nextResponder];
        }
        None
    }

    /// What is in front over a controller, or itself.
    unsafe fn front_of(mut controller: Object) -> Object {
        while let Some(over) = { let over: Option<Object> = msg_send![&*controller, presentedViewController]; over } {
            controller = over;
        }
        controller
    }

    /// Where things stand, in words, for when it doesn't work.
    unsafe fn describe(controller: &AnyObject) -> String {
        let view: Option<Object> = msg_send![controller, view];
        let window: Option<Object> = match &view {
            Some(view) => msg_send![&**view, window],
            None => None,
        };
        let scene: Option<Object> = match &window {
            Some(window) => msg_send![&**window, windowScene],
            None => None,
        };
        let state: isize = match &scene {
            Some(scene) => msg_send![&**scene, activationState],
            None => -9,
        };
        let over: Option<Object> = msg_send![controller, presentedViewController];
        let over = over.map_or("nothing".into(), |over| over.class().name().to_string_lossy().into_owned());
        format!("{} in window {}, scene state {state}, over it {over}", controller.class().name().to_string_lossy(), window.is_some())
    }

    pub unsafe fn present(web: *mut std::ffi::c_void, path: &str, way: Way, tell: Sender<Result<String, String>>) {
        let web = &*(web as *const AnyObject);
        // a window of its own, kept until the sheet is done
        let extra: Rc<RefCell<Option<Object>>> = Rc::new(RefCell::new(None));
        let window: Option<Object> = msg_send![web, window];
        let controller = match way {
            Way::Own => own_controller(web),
            Way::Front => window.and_then(|window| { let root: Option<Object> = msg_send![&*window, rootViewController]; root }).map(|root| front_of(root)),
            Way::New => window.and_then(|window| {
                let scene: Option<Object> = msg_send![&*window, windowScene];
                let scene = scene?;
                let made: *mut AnyObject = msg_send![class!(UIWindow), alloc];
                let made: *mut AnyObject = msg_send![made, initWithWindowScene: &*scene];
                let made = Retained::from_raw(made)?;
                let root: Object = msg_send![class!(UIViewController), new];
                let _: () = msg_send![&*made, setRootViewController: &*root];
                let _: () = msg_send![&*made, makeKeyAndVisible];
                *extra.borrow_mut() = Some(made);
                Some(root)
            }),
        };
        let Some(controller) = controller else {
            let _ = tell.send(Err("no controller".into()));
            return;
        };
        let url = NSURL::fileURLWithPath(&NSString::from_str(path));
        let item_list = NSArray::from_retained_slice(&[url]);
        let none: Option<&AnyObject> = None;
        let sheet: *mut AnyObject = msg_send![class!(UIActivityViewController), alloc];
        let sheet: *mut AnyObject = msg_send![sheet, initWithActivityItems: &*item_list, applicationActivities: none];
        let Some(sheet) = Retained::from_raw(sheet) else {
            let _ = tell.send(Err("no sheet made".into()));
            return;
        };
        let kept = extra.clone();
        let finished = RcBlock::new(move |_kind: *mut AnyObject, _completed: Bool, _returned: *mut AnyObject, _error: *mut AnyObject| {
            if let Some(window) = kept.borrow_mut().take() {
                let _: () = msg_send![&*window, setHidden: true];
            }
        });
        let _: () = msg_send![&*sheet, setCompletionWithItemsHandler: &*finished];
        // (an iPad shows it beside something)
        let beside: Option<Object> = msg_send![&*sheet, popoverPresentationController];
        if let Some(beside) = beside {
            let view: Option<Object> = msg_send![&*controller, view];
            if let Some(view) = view {
                let _: () = msg_send![&*beside, setSourceView: &*view];
            }
        }
        // told once it is on screen, which may be after this returns: nothing over the controller yet says nothing
        let from = controller.clone();
        let shown = tell.clone();
        let done = RcBlock::new(move || {
            let _ = shown.send(Ok(describe(&from)));
        });
        let _: () = msg_send![&*controller, presentViewController: &*sheet, animated: true, completion: &*done];
        // still nothing after a while: said, so the next way is tried
        let extra = extra.clone();
        let late = RcBlock::new(move |_timer: *mut AnyObject| {
            let over: Option<Object> = msg_send![&*controller, presentedViewController];
            if over.is_none() {
                if let Some(window) = extra.borrow_mut().take() {
                    let _: () = msg_send![&*window, setHidden: true];
                }
                let _ = tell.send(Err(describe(&controller)));
            } else {
                let _ = tell.send(Ok(format!("slowly, {}", describe(&controller))));
            }
        });
        let _: Option<Object> = msg_send![class!(NSTimer), scheduledTimerWithTimeInterval: 5.0f64, repeats: false, block: &*late];
    }
}

#[cfg(not(target_os = "ios"))]
fn show_sheet(_window: WebviewWindow, _path: std::path::PathBuf) -> Result<String, String> {
    Err("no share sheet here".into())
}

/// Opens a link outside the app.
#[tauri::command]
pub fn link_open(window: WebviewWindow, address: String) -> Result<(), String> {
    if !is_outside(&address) {
        return Err("not a link to the web or mail".into());
    }
    open_address(window, address)
}

#[cfg(target_os = "ios")]
fn open_address(window: WebviewWindow, address: String) -> Result<(), String> {
    use objc2::{class, msg_send, rc::Retained, runtime::AnyObject};
    use objc2_foundation::{NSDictionary, NSString, NSURL};
    window
        .with_webview(move |_| unsafe {
            let Some(url) = NSURL::URLWithString(&NSString::from_str(&address)) else { return };
            let phone: Retained<AnyObject> = msg_send![class!(UIApplication), sharedApplication];
            let option = NSDictionary::<AnyObject, AnyObject>::new();
            let done: Option<&block2::Block<dyn Fn(objc2::runtime::Bool)>> = None;
            let _: () = msg_send![&*phone, openURL: &*url, options: &*option, completionHandler: done];
        })
        .map_err(|error| error.to_string())
}

#[cfg(not(target_os = "ios"))]
fn open_address(_window: WebviewWindow, _address: String) -> Result<(), String> {
    Err("no browser to open it with here".into())
}

/// Puts text on the phone's clipboard (for a page the system doesn't let do it itself).
#[tauri::command]
pub fn text_copy(window: WebviewWindow, text: String) -> Result<(), String> {
    #[cfg(target_os = "ios")]
    return window
        .with_webview(move |_| unsafe {
            use objc2::{class, msg_send, rc::Retained, runtime::AnyObject};
            let board: Retained<AnyObject> = msg_send![class!(UIPasteboard), generalPasteboard];
            let _: () = msg_send![&*board, setString: &*objc2_foundation::NSString::from_str(&text)];
        })
        .map_err(|error| error.to_string());
    #[cfg(not(target_os = "ios"))]
    {
        let _ = (window, text);
        Err("no clipboard here".into())
    }
}

/// Prints the page as its print styles lay it out: the phone's print sheet, which also saves a PDF; an error when none showed.
/// (async: it waits for the main thread)
#[tauri::command]
pub async fn page_print(window: WebviewWindow, name: String) -> Result<(), String> {
    #[cfg(target_os = "ios")]
    {
        let (tell, told) = std::sync::mpsc::channel::<bool>();
        window
        .with_webview(move |view| unsafe {
            use objc2::{class, msg_send, rc::Retained, runtime::{AnyObject, Bool}};
            use objc2_foundation::{NSRect, NSString};
            let web = &*(view.inner() as *const AnyObject);
            let printer: Retained<AnyObject> = msg_send![class!(UIPrintInteractionController), sharedPrintController];
            let info: Retained<AnyObject> = msg_send![class!(UIPrintInfo), printInfo];
            let _: () = msg_send![&*info, setJobName: &*NSString::from_str(&name)];
            let _: () = msg_send![&*printer, setPrintInfo: &*info];
            let layout: Retained<AnyObject> = msg_send![web, viewPrintFormatter];
            let _: () = msg_send![&*printer, setPrintFormatter: &*layout];
            let done: Option<&block2::Block<dyn Fn(*mut AnyObject, Bool, *mut AnyObject)>> = None;
            // (an iPad shows it beside something)
            let phone: Retained<AnyObject> = msg_send![class!(UIDevice), currentDevice];
            let kind: isize = msg_send![&*phone, userInterfaceIdiom];
            let shown: bool = if kind == 1 {
                let whole: NSRect = msg_send![web, bounds];
                msg_send![&*printer, presentFromRect: whole, inView: web, animated: true, completionHandler: done]
            } else {
                msg_send![&*printer, presentAnimated: true, completionHandler: done]
            };
            let _ = tell.send(shown);
        })
        .map_err(|error| error.to_string())?;
        match told.recv_timeout(std::time::Duration::from_secs(20)) {
            Ok(true) => Ok(()),
            _ => Err("the print sheet didn't show".into()),
        }
    }
    #[cfg(not(target_os = "ios"))]
    {
        let _ = (window, name);
        Err("no print sheet here".into())
    }
}

#[cfg(test)]
mod test {
    use super::{is_outside, plain_name};

    #[test]
    fn a_shared_file_has_one_plain_name() {
        assert_eq!(plain_name("Study 2027-01-01.zip").as_deref(), Some("Study 2027-01-01.zip"));
        assert_eq!(plain_name("../../a.png").as_deref(), Some("..-..-a.png"));
        assert_eq!(plain_name(".."), None);
        assert_eq!(plain_name(" "), None);
    }

    #[test]
    fn only_the_web_and_mail_open_outside() {
        assert!(is_outside("HTTPS://octaether.com"));
        assert!(is_outside("mailto:a@b.c"));
        assert!(!is_outside("file:///etc/hosts"));
        assert!(!is_outside("javascript:alert(1)"));
        assert!(!is_outside("tel:123"));
    }
}
