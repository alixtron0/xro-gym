mod backup;
mod commands;
mod db;
mod models;
mod protocol;
mod sensor;

use crate::backup::perform_backup;
use crate::db::{init_db, DbState};
use crate::sensor::{start_sensor_server, SensorHub};
use std::sync::Mutex;
use tauri::{Manager, RunEvent};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .setup(|app| {
            let data_dir = app
                .path()
                .app_data_dir()
                .unwrap_or_else(|_| std::path::PathBuf::from("."));
            let db_path = data_dir.join("xro-gym.db");
            let mut conn = init_db(&db_path).expect("failed to initialize sqlite database");

            // Support headless one-shot migration: xro-gym.exe --migrate <legacy_export.json>
            let args: Vec<String> = std::env::args().collect();
            if let Some(pos) = args.iter().position(|a| a == "--migrate") {
                if let Some(json_file) = args.get(pos + 1) {
                    match commands::migrate::run_legacy_import(&mut conn, std::path::Path::new(json_file)) {
                        Ok(summary) => println!("{summary}"),
                        Err(err) => eprintln!("Migration error: {err}"),
                    }
                    std::process::exit(0);
                }
            }

            // Support headless one-shot cleanup of leaked dev transactions: xro-gym.exe --clean-dev-tx
            if args.iter().any(|a| a == "--clean-dev-tx") {
                let del_dev = conn
                    .execute(
                        "DELETE FROM transactions WHERE member_id IN (SELECT id FROM members WHERE is_dev = 1 OR id > 4511)",
                        [],
                    )
                    .unwrap_or(0);
                let _ = conn.execute(
                    "UPDATE members SET is_dev = 1 WHERE id > 4511",
                    [],
                );
                let upd_sub = conn
                    .execute(
                        "UPDATE subscriptions SET plan_price = 0, card_fee = 0, program_fee = 0, total_price = 0, paid_total = 0, debt_amount = 0 WHERE member_id IN (SELECT id FROM members WHERE is_dev = 1)",
                        [],
                    )
                    .unwrap_or(0);
                println!("Cleaned {del_dev} dev transaction(s) and zeroed {upd_sub} dev subscription(s).");
                std::process::exit(0);
            }

            // Auto-import expired-session ("jalase sokhte") patch if bundled next to xro-gym.exe
            commands::migrate::auto_apply_expired_subs_patch(&mut conn);

            let tcp_port: u16 = conn
                .query_row("SELECT value FROM settings WHERE key = 'behavior'", [], |r| {
                    r.get::<_, String>(0)
                })
                .ok()
                .and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok())
                .and_then(|v| v["tcp_port"].as_u64())
                .unwrap_or(12345) as u16;

            let sensor_log_path = data_dir.join("sensor_debug.log");
            app.manage(DbState {
                conn: Mutex::new(conn),
                db_path,
                session_date: commands::today_str(),
            });

            let hub = SensorHub::with_log_path(Some(sensor_log_path));
            app.manage(hub.clone());
            start_sensor_server(app.handle().clone(), hub, tcp_port);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::members::list_members,
            commands::members::get_member_detail,
            commands::members::save_member,
            commands::members::delete_member,
            commands::members::attach_card,
            commands::members::detach_card,
            commands::members::register_subscription,
            commands::members::activate_subscription_now,
            commands::members::delete_subscription,
            commands::members::delete_transaction,
            commands::members::settle_debt,
            commands::members::edit_subscription,
            commands::members::get_member_subscriptions,
            commands::members::get_member_transactions,
            commands::members::get_member_checkins,
            commands::members::start_finger_enroll,
            commands::members::cancel_finger_enroll,
            commands::members::list_member_fingerprints,
            commands::members::delete_member_fingerprint,
            commands::checkins::handle_scan,
            commands::checkins::list_today_checkins,
            commands::checkins::manual_checkin,
            commands::checkins::manual_checkout,
            commands::checkins::switch_member_locker,
            commands::checkins::create_drop_in,
            commands::checkins::start_drop_in_finger_enroll,
            commands::checkins::end_sans_checkout_all,
            commands::lockers::list_lockers,
            commands::lockers::update_locker_status,
            commands::lockers::resize_lockers,
            commands::lockers::open_locker,
            commands::lockers::bulk_release_lockers,
            commands::lockers::bulk_open_lockers,
            commands::reports::get_notebook,
            commands::reports::get_mali_report,
            commands::settings::get_all_settings,
            commands::settings::save_setting,
            commands::settings::verify_password,
            commands::settings::change_password,
            commands::settings::list_sans,
            commands::settings::save_sans,
            commands::settings::delete_sans,
            commands::settings::list_plans,
            commands::settings::save_plan,
            commands::settings::delete_plan,
            commands::settings::list_devices,
            commands::settings::save_device,
            commands::settings::delete_device,
            commands::settings::trigger_backup,
            commands::settings::test_sensor_beep,
            commands::settings::push_cloud_sync,
            commands::settings::list_bank_cards,
            commands::settings::save_bank_card,
            commands::settings::update_bank_card,
            commands::settings::delete_bank_card,
            commands::settings::diagnose_network,
            commands::settings::auto_fix_network,
            commands::settings::apply_template,
            commands::settings::optimize_sensor_fingerprints,
            commands::settings::gym_arrival_setup,
            commands::buffet::list_buffet_items,
            commands::buffet::save_buffet_item,
            commands::buffet::delete_buffet_item,
            commands::buffet::create_buffet_order,
            commands::buffet::list_member_buffet_orders,
            commands::buffet::settle_buffet_order,
            commands::migrate::import_legacy_json,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(|app_handle, event| {
        if let RunEvent::Exit = event {
            if let Some(state) = app_handle.try_state::<DbState>() {
                if let Ok(conn) = state.conn.lock() {
                    let auto_bk = conn
                        .query_row("SELECT value FROM settings WHERE key = 'backup'", [], |r| {
                            r.get::<_, String>(0)
                        })
                        .ok()
                        .and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok())
                        .and_then(|v| v["auto_backup_on_close"].as_bool())
                        .unwrap_or(true);
                    if auto_bk {
                        if let Ok(p) = perform_backup(&conn, &state.db_path) {
                            println!("Auto backup completed on exit: {p}");
                        }
                    }
                }
            }
        }
    });
}
