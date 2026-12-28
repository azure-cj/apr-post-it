//! Quitting on a Mac. ⌘Q, Quit in the Dock and logging out end the app without
//! closing its window, so the page's "Close APG Post-It?" would never show, nor its
//! warning about a queue that isn't saved. macOS asks the app before all three, and
//! this answers by closing the window instead, as Alt+F4 does on Windows. When the
//! page isn't listening the window just closes, and the app ends with it.

use std::sync::OnceLock;

use objc2::ffi::class_addMethod;
use objc2::runtime::{AnyClass, AnyObject, Imp, Sel};
use objc2::{MainThreadMarker, sel};
use objc2_app_kit::{NSApplication, NSApplicationTerminateReply};
use tauri::{AppHandle, Manager};

static APP: OnceLock<AppHandle> = OnceLock::new();

/// Called once the app has started, on the main thread. macOS asks the app's delegate,
/// which is Tauri's window library's and has no answer of its own, so this adds one.
pub fn ask_first(app: &AppHandle) -> Result<(), &'static str> {
    let main = MainThreadMarker::new().ok_or("quitting is set up off the main thread")?;
    let _ = APP.set(app.clone());
    let mac = NSApplication::sharedApplication(main);
    let delegate = mac.delegate().ok_or("the app has no delegate")?;
    let object: &AnyObject = (*delegate).as_ref();
    let class: *const AnyClass = object.class();
    // SAFETY: `should_quit` has the signature of `applicationShouldTerminate:`, which
    // "Q@:@" spells: an NSUInteger back, from the object, the selector and one object.
    // The class is a registered one, which may gain methods.
    let added = unsafe {
        let answer = std::mem::transmute::<
            extern "C-unwind" fn(&AnyObject, Sel, *mut AnyObject) -> NSApplicationTerminateReply,
            Imp,
        >(should_quit);
        class_addMethod(
            class.cast_mut(),
            sel!(applicationShouldTerminate:),
            answer,
            c"Q@:@".as_ptr(),
        )
    };
    if !added.as_bool() {
        return Err("the app's delegate already answers before quitting");
    }
    // Set again, in case macOS noted what the delegate answers when it was first set.
    mac.setDelegate(None);
    mac.setDelegate(Some(&delegate));
    Ok(())
}

extern "C-unwind" fn should_quit(
    _: &AnyObject,
    _: Sel,
    _: *mut AnyObject,
) -> NSApplicationTerminateReply {
    let Some(app) = APP.get() else {
        return NSApplicationTerminateReply::TerminateNow;
    };
    // From the Dock the window may be minimised, and the question is in it.
    crate::bring_to_front(app);
    match app.get_webview_window(crate::MAIN_WINDOW).map(|window| window.close()) {
        Some(Ok(())) => NSApplicationTerminateReply::TerminateCancel,
        _ => NSApplicationTerminateReply::TerminateNow,
    }
}
