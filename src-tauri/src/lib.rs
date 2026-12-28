//! APG Post-It's Rust shell.
//!
//! Rust does only what the WebView can't (docs/plans/TAURI-PLAN.md §2). Every rule —
//! the posting-text split, the checks, the cooldown, queues — is TypeScript, so it can
//! move to a Cloud Function as it is. What lives here:
//!
//! - `save_photos`: photos from Google Drive into `Downloads\APG Post-It\<listing>`,
//!   a WebP saved as a JPG, each step sent to the window as `photos-progress`.
//! - `copy_photo`: one of those photos onto the clipboard, to paste into Facebook.
//! - `photo_data` / `copy_image` / `save_images`: the flyer's pictures. A photo as
//!   JPEG bytes the page can draw on a canvas and still save, and the PNG pages it
//!   makes onto the clipboard or into the listing's photo folder.
//! - `save_records`: Records' numbers as a CSV, into `Downloads\APG Post-It\Records`.
//! - `read_key` / `write_key`: the person's key, kept by the OS credential store.
//! - `quit`: on a Mac, quitting closes the window, so the page asks first.
//! - The plugins, each scoped in `capabilities/default.json`: the clipboard (write
//!   only), HTTP (Google only), the file system (the app's own folders only),
//!   dialogs, opening links and the photo folders, one window per PC, the
//!   window's place and size, a small settings store, and signed updates with
//!   a restart.

mod copy_photo;
mod hosts;
mod images;
mod key;
mod names;
mod photos;
#[cfg(target_os = "macos")]
mod quit;
mod records;

use tauri::Manager;

#[cfg(desktop)]
use tauri_plugin_window_state::StateFlags;

/// The one window, as labelled in `tauri.conf.json`.
const MAIN_WINDOW: &str = "main";

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default();

    #[cfg(desktop)]
    {
        builder = builder
            // Registered first, as the plugin requires: a second launch hands over
            // to the first and exits, and the first comes to the front.
            .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
                bring_to_front(app);
            }))
            // Restores the window's place, size and maximised state before it is
            // shown, so it never opens in one place and jumps to another.
            .plugin(
                tauri_plugin_window_state::Builder::default()
                    .with_state_flags(
                        StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED,
                    )
                    .build(),
            )
            // New versions from the releases repo, signed with the app's key
            // (tauri.conf.json `plugins.updater`); the app offers them, never forces.
            .plugin(tauri_plugin_updater::Builder::new().build());
    }

    builder
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_store::Builder::default().build())
        // Restart after an update is installed.
        .plugin(tauri_plugin_process::init())
        // Windows notifications: posts waiting too long for approval.
        .plugin(tauri_plugin_notification::init())
        .invoke_handler(tauri::generate_handler![
            photos::save_photos,
            copy_photo::copy_photo,
            images::photo_data,
            images::copy_image,
            images::save_images,
            records::save_records,
            key::read_key,
            key::write_key,
        ])
        .setup(|app| {
            // The window starts hidden (tauri.conf.json) so it can be put back
            // where it was first. Its background is the theme's, so showing it
            // before the page has painted is dark, not a white flash.
            bring_to_front(app.handle());
            #[cfg(target_os = "macos")]
            quit::ask_first(app.handle())?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("APG Post-It could not start");
}

fn bring_to_front<R: tauri::Runtime>(app: &tauri::AppHandle<R>) {
    let Some(window) = app.get_webview_window(MAIN_WINDOW) else {
        return;
    };
    // Only when minimised: restoring a window that isn't would un-maximise it.
    if window.is_minimized().unwrap_or(false) {
        let _ = window.unminimize();
    }
    let _ = window.show();
    let _ = window.set_focus();
}
