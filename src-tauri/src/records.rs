//! `save_records`: Records' numbers as a CSV, into `<Downloads>\APG Post-It\Records\`.
//!
//! The WebView saves one download per window and quietly refuses the next
//! (Chromium's guard against a page downloading many files), so the Records
//! screen's CSV button saves through here instead, every time. A CSV of the
//! same name is replaced: the same period saved again is the newest copy.

use std::path::{Path, PathBuf};

use tauri::{AppHandle, Manager};

use crate::{names, photos};

/// The folder under `<Downloads>\APG Post-It\` the CSVs go in.
pub const RECORDS_FOLDER: &str = "Records";
/// Far more than a year of agents' rows. A request for more is a bug, not a CSV.
const MAX_CSV_BYTES: usize = 5 * 1024 * 1024;

/// Saves `csv` as `<name>.csv` and answers with the file's full path. `name`
/// is made safe as a photo's is ("APG Post-It records 7–11 Dec 2026").
#[tauri::command]
pub async fn save_records(app: AppHandle, name: String, csv: String) -> Result<String, String> {
    let downloads = app
        .path()
        .download_dir()
        .map_err(|e| format!("Could not find your Downloads folder: {e}"))?;
    tauri::async_runtime::spawn_blocking(move || save_csv(&downloads, &name, &csv))
        .await
        .map_err(|e| format!("Could not save the CSV: {e}."))?
        .map(|path| path.to_string_lossy().into_owned())
}

/// What `save_records` does once it has the folder, apart from the window so it can be tested.
pub(crate) fn save_csv(downloads: &Path, name: &str, csv: &str) -> Result<PathBuf, String> {
    if csv.is_empty() {
        return Err("There was nothing to save.".to_string());
    }
    if csv.len() > MAX_CSV_BYTES {
        return Err(format!(
            "The CSV is {} bytes; the most is {MAX_CSV_BYTES}. Nothing was saved.",
            csv.len()
        ));
    }
    let stem = names::safe_file_stem(name.trim().trim_end_matches(".csv"));
    let folder = downloads.join(photos::DOWNLOADS_SUBFOLDER).join(RECORDS_FOLDER);
    std::fs::create_dir_all(&folder)
        .map_err(|e| format!("Could not make the folder {}: {e}", folder.display()))?;
    names::write_replacing(&folder, &stem, "csv", csv.as_bytes())
        .map_err(|e| format!("Could not save {stem}.csv in {}: {e}.", folder.display()))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn downloads() -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "apg-records-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn saves_into_the_records_folder_and_replaces_the_same_name() {
        let dl = downloads();
        let first = save_csv(&dl, "APG Post-It records 7–11 Dec 2026", "a,b\r\n1,2\r\n").unwrap();
        assert_eq!(
            first,
            dl.join("APG Post-It").join("Records").join("APG Post-It records 7–11 Dec 2026.csv")
        );
        let again = save_csv(&dl, "APG Post-It records 7–11 Dec 2026.csv", "a,b\r\n3,4\r\n").unwrap();
        assert_eq!(again, first);
        assert_eq!(std::fs::read_to_string(&first).unwrap(), "a,b\r\n3,4\r\n");
        let _ = std::fs::remove_dir_all(&dl);
    }

    #[test]
    fn a_name_windows_refuses_is_made_safe() {
        let dl = downloads();
        let path = save_csv(&dl, "a/b:c", "x\r\n").unwrap();
        assert_eq!(path.parent().unwrap(), dl.join("APG Post-It").join("Records"));
        assert!(!path.file_name().unwrap().to_string_lossy().contains(['/', ':']));
        let _ = std::fs::remove_dir_all(&dl);
    }

    #[test]
    fn refuses_an_empty_csv() {
        let dl = downloads();
        assert!(save_csv(&dl, "x", "").is_err());
        assert!(!dl.join("APG Post-It").exists());
        let _ = std::fs::remove_dir_all(&dl);
    }
}
