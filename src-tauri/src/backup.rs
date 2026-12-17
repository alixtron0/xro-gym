use chrono::Local;
use rusqlite::{backup::Backup, Connection};
use serde_json::Value;
use std::path::{Path, PathBuf};
use std::time::Duration;

pub fn perform_backup(conn: &Connection, db_path: &Path) -> Result<String, String> {
    let backup_cfg_str: String = conn
        .query_row("SELECT value FROM settings WHERE key = 'backup'", [], |r| r.get(0))
        .unwrap_or_else(|_| r#"{"folder":"","max_backups":5,"auto_backup_on_close":true}"#.to_string());

    let cfg: Value = serde_json::from_str(&backup_cfg_str).unwrap_or_default();
    let max_backups = cfg["max_backups"].as_u64().unwrap_or(5).max(1) as usize;
    let folder_str = cfg["folder"].as_str().unwrap_or("").trim();

    let backup_dir: PathBuf = if folder_str.is_empty() {
        db_path
            .parent()
            .unwrap_or_else(|| Path::new("."))
            .join("backups")
    } else {
        PathBuf::from(folder_str)
    };

    std::fs::create_dir_all(&backup_dir).map_err(|e| format!("Failed to create backup dir: {e}"))?;

    let stamp = Local::now().format("%Y%m%d_%H%M%S").to_string();
    let target = backup_dir.join(format!("xro-gym_{stamp}.db"));

    let mut dst = Connection::open(&target).map_err(|e| format!("Failed to open backup file: {e}"))?;
    {
        let backup = Backup::new(conn, &mut dst).map_err(|e| format!("Backup init failed: {e}"))?;
        backup
            .run_to_completion(100, Duration::from_millis(10), None)
            .map_err(|e| format!("Backup execution failed: {e}"))?;
    }

    prune_old_backups(&backup_dir, max_backups);
    Ok(target.to_string_lossy().to_string())
}

fn prune_old_backups(dir: &Path, keep: usize) {
    let Ok(entries) = std::fs::read_dir(dir) else { return };
    let mut files: Vec<PathBuf> = entries
        .filter_map(|e| e.ok().map(|x| x.path()))
        .filter(|p| {
            p.file_name()
                .and_then(|n| n.to_str())
                .map(|s| s.starts_with("xro-gym_") && s.ends_with(".db"))
                .unwrap_or(false)
        })
        .collect();

    files.sort();
    if files.len() > keep {
        let remove_count = files.len() - keep;
        for old in files.into_iter().take(remove_count) {
            let _ = std::fs::remove_file(old);
        }
    }
}
