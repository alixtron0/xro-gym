use crate::commands::members::query_member_by_id;
use crate::commands::{add_audit_log, now_hhmm, now_time_str, today_str};
use crate::db::DbState;
use crate::models::{CheckinRow, DropInInput, ScanOutcome};
use crate::protocol::{
    build_delete_finger, build_enter_packet, build_exit_packet, build_no_operation,
    build_request_commod_packet, build_set_first_finger,
};
use crate::sensor::{PendingFingerEnroll, SensorHub};
use chrono::Datelike;
use rusqlite::{params, Connection};
use serde_json::Value;
use tauri::State;

fn parse_hhmm_minutes(t: &str) -> Option<i32> {
    let mut parts = t.trim().split(':');
    let h: i32 = parts.next()?.parse().ok()?;
    let m: i32 = parts.next()?.parse().ok()?;
    if h == 24 && m == 0 {
        return Some(1440);
    }
    if (0..=23).contains(&h) && (0..=59).contains(&m) {
        Some(h * 60 + m)
    } else {
        None
    }
}

/// Flexible sans time check: allows entering up to 45 minutes early (e.g. 07:30 for an 08:00 sans)
/// and up to 15 minutes after the scheduled end time.
fn time_in_range(now: &str, start: &str, end: &str) -> bool {
    let (Some(n), Some(s), Some(mut e)) = (
        parse_hhmm_minutes(now),
        parse_hhmm_minutes(start),
        parse_hhmm_minutes(end),
    ) else {
        if end == "00:00" || end == "24:00" {
            return now >= start;
        }
        return now >= start && now <= end;
    };
    if e == 0 {
        e = 1440;
    }
    let eff_start = (s - 45).max(0);
    let eff_end = (e + 15).min(1440);
    if e < s {
        return n >= eff_start || n <= eff_end;
    }
    n >= eff_start && n <= eff_end
}

fn allocate_locker(
    conn: &Connection,
    session_date: &str,
    algorithm: &str,
    member_id: Option<i64>,
    guest_name: &str,
) -> Option<i64> {
    if algorithm == "manual" {
        return None;
    }
    // If this member already holds an occupied locker, reuse it instead of double-allocating
    if let Some(mid) = member_id {
        if let Ok(existing) = conn.query_row(
            "SELECT number FROM lockers WHERE status = 'occupied' AND current_member_id = ?1 LIMIT 1",
            params![mid],
            |r| r.get::<_, i64>(0),
        ) {
            return Some(existing);
        }
    }

    let sql = if algorithm == "lowest" {
        "SELECT number FROM lockers
         WHERE status = 'free'
           AND number NOT IN (
             SELECT locker_number FROM checkins
             WHERE status = 'inside' AND checkin_date >= ?1 AND locker_number IS NOT NULL
           )
         ORDER BY number ASC LIMIT 1"
    } else {
        "SELECT number FROM lockers
         WHERE status = 'free'
           AND number NOT IN (
             SELECT locker_number FROM checkins
             WHERE status = 'inside' AND checkin_date >= ?1 AND locker_number IS NOT NULL
           )
         ORDER BY COALESCE(last_released_at, '1970-01-01') ASC, number ASC LIMIT 1"
    };

    for _ in 0..5 {
        let num: Option<i64> = conn.query_row(sql, params![session_date], |r| r.get(0)).ok();
        let Some(n) = num else {
            return None;
        };
        let changed = conn
            .execute(
                "UPDATE lockers
                 SET status = 'occupied', current_member_id = ?1, current_guest_name = ?2, assigned_at = datetime('now','localtime')
                 WHERE number = ?3 AND status = 'free'",
                params![member_id, guest_name, n],
            )
            .unwrap_or(0);
        if changed == 1 {
            return Some(n);
        }
    }
    None
}

fn release_locker_if_unused(conn: &Connection, session_date: &str, locker_num: i64) {
    // Only mark free if no other active 'inside' checkin still holds this locker
    let other_holder: Option<(Option<i64>, String)> = conn
        .query_row(
            "SELECT member_id, COALESCE(guest_name, '') FROM checkins
             WHERE status = 'inside' AND checkin_date >= ?1 AND locker_number = ?2
             ORDER BY id DESC LIMIT 1",
            params![session_date, locker_num],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .ok();

    if let Some((mid, gname)) = other_holder {
        let _ = conn.execute(
            "UPDATE lockers SET status = 'occupied', current_member_id = ?1, current_guest_name = ?2 WHERE number = ?3",
            params![mid, gname, locker_num],
        );
    } else {
        let _ = conn.execute(
            "UPDATE lockers SET status = 'free', current_member_id = NULL, current_guest_name = '', last_released_at = datetime('now','localtime') WHERE number = ?1",
            params![locker_num],
        );
    }
}

#[tauri::command]
pub async fn handle_scan(
    state: State<'_, DbState>,
    hub: State<'_, SensorHub>,
    card_or_finger_id: i64,
    auth_type: String,
    device_id: i64,
    source_ip: Option<String>,
    cmd_low: Option<u8>,
) -> Result<ScanOutcome, String> {
    let mut packets_to_send: Vec<(String, Vec<u8>)> = Vec::new();

    // Closure ensures every early return still sends its queued sensor reply packet!
    let outcome: ScanOutcome = (|| -> Result<ScanOutcome, String> {
        let conn = state.conn.lock().map_err(|e| e.to_string())?;
        let behavior_str: String = conn
            .query_row("SELECT value FROM settings WHERE key = 'behavior'", [], |r| r.get(0))
            .unwrap_or_else(|_| "{}".to_string());
        let behavior: Value = serde_json::from_str(&behavior_str).unwrap_or_default();
        let show_profile = behavior["show_profile_on_scan"].as_bool().unwrap_or(false);
        let locker_algo = behavior["locker_algorithm"].as_str().unwrap_or("circular");

        let src_ip = source_ip.unwrap_or_default();
        let (mut dev_ip, mut dev_role): (String, String) = if !src_ip.is_empty() {
            conn.query_row(
                "SELECT ip, role FROM devices WHERE ip = ?1 LIMIT 1",
                params![src_ip],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .or_else(|_| {
                conn.query_row(
                    "SELECT ip, role FROM devices WHERE id = ?1 LIMIT 1",
                    params![device_id],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
            })
            .unwrap_or_else(|_| (src_ip.clone(), "entrance".to_string()))
        } else {
            conn.query_row(
                "SELECT ip, role FROM devices WHERE id = ?1 LIMIT 1",
                params![device_id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap_or_else(|_| ("192.168.1.60".to_string(), "entrance".to_string()))
        };
        if !src_ip.is_empty() {
            dev_ip = src_ip;
        }
        // CmdL == 0x01 is always SimpleCabinet (locker sensor) in Gym3 protocol
        if cmd_low == Some(0x01) {
            dev_role = "locker".to_string();
        }
        let locker_dev: Option<(i64, String)> = conn
            .query_row(
                "SELECT id, ip FROM devices WHERE role = 'locker' AND is_enabled = 1 LIMIT 1",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .ok();

        // If scan is on locker sensor, check temporary drop-in finger slot first
        if dev_role == "locker" && auth_type == "finger" {
            let guest_locker: Option<(i64, String)> = conn
                .query_row(
                    "SELECT locker_number, guest_name FROM checkins WHERE checkin_date = ?1 AND status = 'inside' AND temp_finger_slot = ?2 AND locker_number IS NOT NULL LIMIT 1",
                    params![today_str(), card_or_finger_id],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .ok();
            if let Some((ln, gname)) = guest_locker {
                packets_to_send.push((
                    dev_ip,
                    build_request_commod_packet(device_id as u16, ln as u16, card_or_finger_id as u32, 0),
                ));
                return Ok(ScanOutcome {
                    action: "open_locker".to_string(),
                    alert_reason: None,
                    member_id: None,
                    card_number: card_or_finger_id,
                    auth_type,
                    locker_number: Some(ln),
                    open_profile: false,
                    open_register: false,
                    message: format!("کمد {ln} برای مهمان ({gname}) باز شد"),
                });
            }
        }

        // Lookup member by card_number, fingerprints.card_ref, virtual_card_id, or fingerprints.slot_id
        // Note: on finger match, Gen1 sensor sends the cardId passed to SetFirstFinger (card_number or virtual_card_id)
        let member_id: Option<i64> = if auth_type == "finger" {
            conn.query_row(
                "SELECT member_id FROM cards WHERE card_number = ?1 AND is_active = 1 LIMIT 1",
                params![card_or_finger_id],
                |r| r.get(0),
            )
            .ok()
            .or_else(|| {
                conn.query_row(
                    "SELECT member_id FROM fingerprints WHERE card_ref = ?1 AND is_active = 1 LIMIT 1",
                    params![card_or_finger_id],
                    |r| r.get(0),
                )
                .ok()
            })
            .or_else(|| {
                conn.query_row(
                    "SELECT id FROM members WHERE virtual_card_id = ?1 LIMIT 1",
                    params![card_or_finger_id],
                    |r| r.get(0),
                )
                .ok()
            })
            .or_else(|| {
                conn.query_row(
                    "SELECT member_id FROM fingerprints WHERE slot_id = ?1 AND is_active = 1 LIMIT 1",
                    params![card_or_finger_id],
                    |r| r.get(0),
                )
                .ok()
            })
        } else {
            conn.query_row(
                "SELECT member_id FROM cards WHERE card_number = ?1 AND is_active = 1 LIMIT 1",
                params![card_or_finger_id],
                |r| r.get(0),
            )
            .ok()
        };

        let Some(mid) = member_id else {
            if dev_role == "locker" {
                packets_to_send.push((dev_ip, build_no_operation(device_id as u16, 11)));
                return Ok(ScanOutcome {
                    action: "no_locker".to_string(),
                    alert_reason: None,
                    member_id: None,
                    card_number: card_or_finger_id,
                    auth_type,
                    locker_number: None,
                    open_profile: false,
                    open_register: false,
                    message: format!("کمد فعالی برای کد {card_or_finger_id} ثبت نشده است"),
                });
            }
            packets_to_send.push((dev_ip, build_no_operation(device_id as u16, 10)));
            return Ok(ScanOutcome {
                action: "raw_card".to_string(),
                alert_reason: Some("کارت خام است — آماده ثبت‌نام عضو جدید".to_string()),
                member_id: None,
                card_number: card_or_finger_id,
                auth_type,
                locker_number: None,
                open_profile: false,
                open_register: true,
                message: format!("کارت ثبت‌نشده شماره {card_or_finger_id}"),
            });
        };

        let member = query_member_by_id(&conn, mid)?;
        let full_name = format!("{} {}", member.first_name, member.last_name).trim().to_string();

        // When "show_profile_on_scan" switch is ON and scan is on entrance sensor:
        // Send "NoReasonGotoOperator" (10 = رجوع به اپراتور) so sensor shows it immediately & does NOT timeout!
        if show_profile && dev_role != "locker" {
            packets_to_send.push((dev_ip, build_no_operation(device_id as u16, 10)));
            return Ok(ScanOutcome {
                action: "view_profile".to_string(),
                alert_reason: None,
                member_id: Some(mid),
                card_number: card_or_finger_id,
                auth_type,
                locker_number: None,
                open_profile: true,
                open_register: false,
                message: format!("پروفایل {full_name} باز شد"),
            });
        }

        // If scan is on locker sensor, open their currently assigned locker!
        // Check lockers table first, then fallback to active 'inside' checkin so a member who entered
        // and received a locker NEVER falsely gets "کمدی در دسترس نیست" (code 11).
        if dev_role == "locker" {
            let assigned: Option<i64> = conn
                .query_row(
                    "SELECT number FROM lockers WHERE current_member_id = ?1 AND status = 'occupied' LIMIT 1",
                    params![mid],
                    |r| r.get(0),
                )
                .ok()
                .or_else(|| {
                    let from_checkin: Option<i64> = conn
                        .query_row(
                            "SELECT locker_number FROM checkins
                             WHERE member_id = ?1 AND checkin_date >= ?2 AND status = 'inside' AND locker_number IS NOT NULL
                             ORDER BY id DESC LIMIT 1",
                            params![mid, &state.session_date],
                            |r| r.get(0),
                        )
                        .ok();
                    if let Some(ln) = from_checkin {
                        // Self-heal lockers table if it drifted out of sync
                        let _ = conn.execute(
                            "UPDATE lockers SET status = 'occupied', current_member_id = ?1, current_guest_name = '' WHERE number = ?2 AND status = 'free'",
                            params![mid, ln],
                        );
                    }
                    from_checkin
                });
            if let Some(ln) = assigned {
                hub.log_line(&format!(
                    "LOCKER-SCAN OK: member={mid} ({full_name}) card={card_or_finger_id} -> locker={ln}"
                ));
                packets_to_send.push((
                    dev_ip,
                    build_request_commod_packet(device_id as u16, ln as u16, card_or_finger_id as u32, 0),
                ));
                return Ok(ScanOutcome {
                    action: "open_locker".to_string(),
                    alert_reason: None,
                    member_id: Some(mid),
                    card_number: card_or_finger_id,
                    auth_type,
                    locker_number: Some(ln),
                    open_profile: false,
                    open_register: false,
                    message: format!("کمد {ln} برای {full_name} باز شد"),
                });
            }
            hub.log_line(&format!(
                "LOCKER-SCAN MISS: member={mid} ({full_name}) card={card_or_finger_id} has no occupied locker or inside checkin"
            ));
            packets_to_send.push((dev_ip, build_no_operation(device_id as u16, 11)));
            return Ok(ScanOutcome {
                action: "no_locker".to_string(),
                alert_reason: None,
                member_id: Some(mid),
                card_number: card_or_finger_id,
                auth_type,
                locker_number: None,
                open_profile: false,
                open_register: false,
                message: format!("{full_name} کمد فعالی ندارد"),
            });
        }

        if member.is_blocked {
            packets_to_send.push((dev_ip, build_no_operation(device_id as u16, 33)));
            return Ok(ScanOutcome {
                action: "blocked".to_string(),
                alert_reason: Some("این عضو مسدود شده است!".to_string()),
                member_id: Some(mid),
                card_number: card_or_finger_id,
                auth_type,
                locker_number: None,
                open_profile: true,
                open_register: false,
                message: format!("{full_name} مسدود است"),
            });
        }

        let today = today_str();
        let now_t = now_time_str();

        // Check if currently inside (since app session start, survives past midnight) -> checkout & free locker!
        let open_checkin: Option<(i64, Option<i64>)> = conn
            .query_row(
                "SELECT id, locker_number FROM checkins WHERE member_id = ?1 AND checkin_date >= ?2 AND status = 'inside' ORDER BY id DESC LIMIT 1",
                params![mid, &state.session_date],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .ok();

        let res = if let Some((cid, locker_num)) = open_checkin {
            let _ = conn.execute(
                "UPDATE checkins SET exit_time = ?1, status = 'exited' WHERE id = ?2",
                params![now_t, cid],
            );
            if let Some(ln) = locker_num {
                release_locker_if_unused(&conn, &state.session_date, ln);
            }
            let exit_pkt = build_exit_packet(
                device_id as u16,
                card_or_finger_id as u32,
                locker_num.unwrap_or(0) as u16,
                &full_name,
            );
            packets_to_send.push((dev_ip, exit_pkt));

            let unpaid_buffet: i64 = conn
                .query_row(
                    "SELECT COALESCE(SUM(debt_amount), 0) FROM buffet_orders WHERE member_id = ?1 AND debt_amount > 0",
                    params![mid],
                    |r| r.get(0),
                )
                .unwrap_or(0);
            let buffet_alert = if unpaid_buffet > 0 {
                Some(format!(
                    "هشدار بوفه: «{full_name}» مبلغ {unpaid_buffet} تومان بدهی پرداخت‌نشده بوفه دارد!"
                ))
            } else {
                None
            };

            ScanOutcome {
                action: "exit".to_string(),
                alert_reason: buffet_alert,
                member_id: Some(mid),
                card_number: card_or_finger_id,
                auth_type,
                locker_number: locker_num,
                open_profile: show_profile || unpaid_buffet > 0,
                open_register: false,
                message: if unpaid_buffet > 0 {
                    format!("خروج {full_name} — بدهی بوفه پرداخت نشده!")
                } else {
                    format!("خروج {full_name} ثبت شد")
                },
            }
        } else {
            // Auto-promote a reserved subscription if current active is exhausted or expired
            let active_valid: i64 = conn
                .query_row(
                    "SELECT COUNT(*) FROM subscriptions WHERE member_id = ?1 AND COALESCE(status,'active') = 'active' AND sub_type != 'program_only' AND remaining_sessions > 0 AND end_date >= ?2",
                    params![mid, today],
                    |r| r.get(0),
                )
                .unwrap_or(0);
            if active_valid == 0 {
                if let Ok((res_id, res_plan_id)) = conn.query_row(
                    "SELECT id, plan_id FROM subscriptions WHERE member_id = ?1 AND status = 'reserved' ORDER BY id ASC LIMIT 1",
                    params![mid],
                    |r| Ok((r.get::<_, i64>(0)?, r.get::<_, Option<i64>>(1)?)),
                ) {
                    let days: i64 = res_plan_id
                        .and_then(|pid| conn.query_row("SELECT duration_days FROM plans WHERE id = ?1", params![pid], |r| r.get(0)).ok())
                        .unwrap_or(30);
                    let end = (chrono::Local::now().date_naive() + chrono::Duration::days(days)).format("%Y-%m-%d").to_string();
                    let _ = conn.execute("UPDATE subscriptions SET status = 'completed', is_active = 0 WHERE member_id = ?1 AND status = 'active'", params![mid]);
                    let _ = conn.execute("UPDATE subscriptions SET status = 'active', is_active = 1, start_date = ?1, end_date = ?2 WHERE id = ?3", params![today, end, res_id]);
                }
            }

            // Validate active subscription (including Thursday schedule & cross-sans allowed IDs)
            let sub: Option<(i64, i64, String, i64, String, String, String, String, String, String, String)> = conn
                .query_row(
                    "SELECT s.id, s.sans_id, s.end_date, s.remaining_sessions, sn.title,
                            sn.start_time, sn.end_time, COALESCE(sn.thu_start_time,''), COALESCE(sn.thu_end_time,''),
                            sn.cross_entry_mode, COALESCE(sn.allowed_other_sans_ids,'[]')
                     FROM subscriptions s JOIN sans sn ON sn.id = s.sans_id
                     WHERE s.member_id = ?1 AND COALESCE(s.status,'active') = 'active' AND s.sub_type != 'program_only'
                     ORDER BY s.id DESC LIMIT 1",
                    params![mid],
                    |r| {
                        Ok((
                            r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?,
                            r.get(5)?, r.get(6)?, r.get(7)?, r.get(8)?, r.get(9)?, r.get(10)?,
                        ))
                    },
                )
                .ok();

            let Some((sub_id, sans_id, end_date, rem_sessions, sans_title, s_start, s_end, thu_s, thu_e, cross_mode, other_ids_json)) = sub else {
                packets_to_send.push((dev_ip, build_no_operation(device_id as u16, 6)));
                return Ok(ScanOutcome {
                    action: "denied".to_string(),
                    alert_reason: Some("هیچ اشتراک فعالی برای این عضو ثبت نشده است".to_string()),
                    member_id: Some(mid),
                    card_number: card_or_finger_id,
                    auth_type,
                    locker_number: None,
                    open_profile: true,
                    open_register: false,
                    message: format!("{full_name} اشتراک فعال ندارد"),
                });
            };

            if end_date < today {
                packets_to_send.push((dev_ip, build_no_operation(device_id as u16, 5)));
                return Ok(ScanOutcome {
                    action: "denied".to_string(),
                    alert_reason: Some(format!("تاریخ اعتبار اشتراک ({end_date}) تمام شده است")),
                    member_id: Some(mid),
                    card_number: card_or_finger_id,
                    auth_type,
                    locker_number: None,
                    open_profile: true,
                    open_register: false,
                    message: format!("اعتبار {full_name} تمام شده"),
                });
            }

            if rem_sessions <= 0 {
                packets_to_send.push((dev_ip, build_no_operation(device_id as u16, 6)));
                return Ok(ScanOutcome {
                    action: "denied".to_string(),
                    alert_reason: Some("تعداد جلسات اشتراک تمام شده است".to_string()),
                    member_id: Some(mid),
                    card_number: card_or_finger_id,
                    auth_type,
                    locker_number: None,
                    open_profile: true,
                    open_register: false,
                    message: format!("جلسات {full_name} تمام شده"),
                });
            }

            let is_thu = chrono::Local::now().weekday() == chrono::Weekday::Thu;
            let eff_start = if is_thu && !thu_s.is_empty() { thu_s.as_str() } else { s_start.as_str() };
            let eff_end = if is_thu && !thu_e.is_empty() { thu_e.as_str() } else { s_end.as_str() };
            let hhmm = now_hhmm();

            let mut time_ok = cross_mode == "all" || time_in_range(&hhmm, eff_start, eff_end);
            if !time_ok && cross_mode == "custom" {
                let extra_ids: Vec<i64> = serde_json::from_str(&other_ids_json).unwrap_or_default();
                for oid in extra_ids {
                    if let Ok((os, oe, ots, ote)) = conn.query_row(
                        "SELECT start_time, end_time, COALESCE(thu_start_time,''), COALESCE(thu_end_time,'') FROM sans WHERE id = ?1",
                        params![oid],
                        |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?, r.get::<_, String>(3)?)),
                    ) {
                        let es = if is_thu && !ots.is_empty() { ots.as_str() } else { os.as_str() };
                        let ee = if is_thu && !ote.is_empty() { ote.as_str() } else { oe.as_str() };
                        if time_in_range(&hhmm, es, ee) {
                            time_ok = true;
                            break;
                        }
                    }
                }
            }

            if !time_ok {
                packets_to_send.push((dev_ip, build_no_operation(device_id as u16, 8)));
                return Ok(ScanOutcome {
                    action: "denied".to_string(),
                    alert_reason: Some(format!("خارج از ساعت سانس «{sans_title}» ({eff_start} تا {eff_end})")),
                    member_id: Some(mid),
                    card_number: card_or_finger_id,
                    auth_type,
                    locker_number: None,
                    open_profile: true,
                    open_register: false,
                    message: format!("{full_name} خارج از ساعت سانس است"),
                });
            }

            let new_rem = (rem_sessions - 1).max(0);
            let _ = conn.execute(
                "UPDATE subscriptions SET remaining_sessions = ?1 WHERE id = ?2",
                params![new_rem, sub_id],
            );

            let locker_num = allocate_locker(&conn, &state.session_date, locker_algo, Some(mid), "");
            let _ = conn.execute(
                "INSERT INTO checkins (member_id, subscription_id, sans_id, locker_number, device_id, auth_type, card_number, checkin_date, enter_time, sessions_left_after, status)
                 VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,'inside')",
                params![mid, sub_id, sans_id, locker_num, device_id, auth_type, card_or_finger_id, today, now_t, new_rem],
            );

            let remain_days: u16 = chrono::NaiveDate::parse_from_str(&end_date, "%Y-%m-%d")
                .map(|ed| (ed - chrono::Local::now().date_naive()).num_days().max(0) as u16)
                .unwrap_or(0);

            let enter_pkt = build_enter_packet(
                device_id as u16,
                card_or_finger_id as u32,
                locker_num.unwrap_or(0) as u16,
                new_rem as u16,
                remain_days,
                25,
                &full_name,
            );
            packets_to_send.push((dev_ip, enter_pkt));

            ScanOutcome {
                action: "enter".to_string(),
                alert_reason: None,
                member_id: Some(mid),
                card_number: card_or_finger_id,
                auth_type,
                locker_number: locker_num,
                open_profile: show_profile,
                open_register: false,
                message: format!(
                    "ورود {full_name} — {} — {} جلسه باقی‌مانده",
                    locker_num.map(|n| format!("کمد {n}")).unwrap_or_else(|| "بدون کمد".to_string()),
                    new_rem
                ),
            }
        };
        Ok(res)
    })()?;

    for (ip, pkt) in packets_to_send {
        let is_locker_reply = pkt.len() >= 6
            && ((pkt[4] == 0x05 && pkt[5] == 0x04)
                || (pkt[4] == 0x07 && pkt[5] == 0x05 && pkt.get(8) == Some(&11)));
        if is_locker_reply {
            let _ = hub.send_locker_command(&ip, pkt).await;
        } else {
            let _ = hub.send_to_ip(&ip, pkt).await;
        }
    }

    Ok(outcome)
}

#[tauri::command]
pub fn list_today_checkins(
    state: State<'_, DbState>,
    date: Option<String>,
) -> Result<Vec<CheckinRow>, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let (sql, param_date) = if let Some(d) = date {
        (
            "SELECT c.id, c.member_id, COALESCE(m.first_name || ' ' || m.last_name, c.guest_name),
                    c.guest_name, c.subscription_id,
                    CASE WHEN c.auth_type = 'manual_no_sans' THEN 'بدون سانس' ELSE COALESCE(sn.title, 'سانس آزاد') END,
                    c.locker_number, c.auth_type, c.card_number, c.checkin_date,
                    c.enter_time, c.exit_time, c.sessions_left_after, c.status
             FROM checkins c
             LEFT JOIN members m ON m.id = c.member_id
             LEFT JOIN sans sn ON sn.id = c.sans_id
             WHERE c.checkin_date = ?1 ORDER BY c.id DESC",
            d,
        )
    } else {
        (
            "SELECT c.id, c.member_id, COALESCE(m.first_name || ' ' || m.last_name, c.guest_name),
                    c.guest_name, c.subscription_id,
                    CASE WHEN c.auth_type = 'manual_no_sans' THEN 'بدون سانس' ELSE COALESCE(sn.title, 'سانس آزاد') END,
                    c.locker_number, c.auth_type, c.card_number, c.checkin_date,
                    c.enter_time, c.exit_time, c.sessions_left_after, c.status
             FROM checkins c
             LEFT JOIN members m ON m.id = c.member_id
             LEFT JOIN sans sn ON sn.id = c.sans_id
             WHERE c.checkin_date >= ?1 ORDER BY c.id DESC",
            state.session_date.clone(),
        )
    };
    let mut stmt = conn.prepare(sql).map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![param_date], |r| {
            Ok(CheckinRow {
                id: r.get(0)?,
                member_id: r.get(1)?,
                member_name: r.get(2)?,
                guest_name: r.get(3)?,
                subscription_id: r.get(4)?,
                sans_title: r.get(5)?,
                locker_number: r.get(6)?,
                auth_type: r.get(7)?,
                card_number: r.get(8)?,
                checkin_date: r.get(9)?,
                enter_time: r.get(10)?,
                exit_time: r.get(11)?,
                sessions_left_after: r.get(12)?,
                status: r.get(13)?,
            })
        })
        .map_err(|e| e.to_string())?;
    Ok(rows.flatten().collect())
}

#[tauri::command]
pub async fn manual_checkout(
    state: State<'_, DbState>,
    hub: State<'_, SensorHub>,
    checkin_id: i64,
) -> Result<(), String> {
    let cleanup = {
        let conn = state.conn.lock().map_err(|e| e.to_string())?;
        let (locker_num, temp_slot): (Option<i64>, Option<i64>) = conn
            .query_row(
                "SELECT locker_number, temp_finger_slot FROM checkins WHERE id = ?1",
                params![checkin_id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap_or((None, None));
        conn.execute(
            "UPDATE checkins SET exit_time = ?1, status = 'exited' WHERE id = ?2",
            params![now_time_str(), checkin_id],
        )
        .map_err(|e| e.to_string())?;
        if let Some(ln) = locker_num {
            release_locker_if_unused(&conn, &state.session_date, ln);
        }
        if let Some(slot) = temp_slot {
            let mut stmt = conn
                .prepare("SELECT id, ip FROM devices WHERE is_enabled = 1")
                .ok();
            let devs: Vec<(i64, String)> = stmt
                .as_mut()
                .and_then(|s| s.query_map([], |r| Ok((r.get(0)?, r.get(1)?))).ok())
                .map(|rows| rows.flatten().collect())
                .unwrap_or_default();
            Some((slot, devs))
        } else {
            None
        }
    };

    // Auto-delete temporary drop-in guest fingerprint from sensors on checkout
    if let Some((slot, devs)) = cleanup {
        let card_ref = (950_000 + slot) as u32;
        for (did, dip) in devs {
            let pkt = build_delete_finger(did as u16, card_ref, slot as u16);
            let _ = hub.send_to_ip(&dip, pkt).await;
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn start_drop_in_finger_enroll(
    state: State<'_, DbState>,
    hub: State<'_, SensorHub>,
) -> Result<i64, String> {
    let (slot, dev_id, dev_ip) = {
        let conn = state.conn.lock().map_err(|e| e.to_string())?;
        let today = today_str();
        let mut chosen = 950i64;
        for candidate in 950..=999 {
            let in_use: i64 = conn
                .query_row(
                    "SELECT COUNT(*) FROM checkins WHERE checkin_date = ?1 AND status = 'inside' AND temp_finger_slot = ?2",
                    params![today, candidate],
                    |r| r.get(0),
                )
                .unwrap_or(0);
            if in_use == 0 {
                chosen = candidate;
                break;
            }
        }
        let (did, dip): (i64, String) = conn
            .query_row(
                "SELECT id, ip FROM devices WHERE role = 'entrance' AND is_enabled = 1 LIMIT 1",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap_or((9, "192.168.1.60".to_string()));
        (chosen, did, dip)
    };

    let card_ref = (950_000 + slot) as u32;
    hub.set_pending_enroll(Some(PendingFingerEnroll {
        member_id: None,
        card_ref: card_ref as i64,
        finger_index: 1,
        device_id: dev_id as u16,
        device_ip: dev_ip.clone(),
    }))
    .await;
    let pkt = build_set_first_finger(dev_id as u16, card_ref);
    if let Err(e) = hub.send_to_ip(&dev_ip, pkt).await {
        hub.set_pending_enroll(None).await;
        return Err(e);
    }
    Ok(slot)
}

#[tauri::command]
pub async fn create_drop_in(
    state: State<'_, DbState>,
    hub: State<'_, SensorHub>,
    input: DropInInput,
) -> Result<Option<i64>, String> {
    let (locker_num, locker_dev) = {
        let conn = state.conn.lock().map_err(|e| e.to_string())?;
        let guest = if input.guest_name.trim().is_empty() {
            "مهمان سانس آزاد".to_string()
        } else {
            input.guest_name.trim().to_string()
        };
        let paid_total = input.paid_pos + input.paid_cash + input.paid_card_to_card;

        let locker_num = if input.assign_locker {
            if let Some(m) = input.manual_locker_number {
                let in_use: i64 = conn
                    .query_row(
                        "SELECT COUNT(*) FROM checkins WHERE status = 'inside' AND checkin_date >= ?1 AND locker_number = ?2",
                        params![&state.session_date, m],
                        |r| r.get(0),
                    )
                    .unwrap_or(0);
                if in_use > 0 {
                    return Err(format!("کمد شماره {m} در حال حاضر در اختیار شخص دیگری است"));
                }
                let updated = conn
                    .execute(
                        "UPDATE lockers SET status = 'occupied', current_member_id = NULL, current_guest_name = ?1, assigned_at = datetime('now','localtime') WHERE number = ?2 AND status = 'free'",
                        params![guest, m],
                    )
                    .unwrap_or(0);
                if updated == 0 {
                    return Err(format!("کمد شماره {m} آزاد نیست"));
                }
                Some(m)
            } else {
                allocate_locker(&conn, &state.session_date, "circular", None, &guest)
            }
        } else {
            None
        };

        conn.execute(
            "INSERT INTO checkins (guest_name, locker_number, auth_type, checkin_date, enter_time, status, temp_finger_slot)
             VALUES (?1, ?2, 'drop_in', ?3, ?4, 'inside', ?5)",
            params![guest, locker_num, today_str(), now_time_str(), input.temp_finger_slot],
        )
        .map_err(|e| e.to_string())?;

        if !input.dev_mode {
            conn.execute(
                "INSERT INTO transactions (member_name, tx_type, tx_date, tx_time, sans_title, plan_title, total_amount, paid_pos, paid_cash, paid_card_to_card, card_to_card_account, paid_total, note)
                 VALUES (?1, 'drop_in', ?2, ?3, 'سانس آزاد', 'تک‌جلسه‌ای', ?4, ?5, ?6, ?7, ?8, ?4, ?9)",
                params![
                    guest,
                    today_str(),
                    now_time_str(),
                    paid_total,
                    input.paid_pos,
                    input.paid_cash,
                    input.paid_card_to_card,
                    input.card_to_card_account,
                    input.note
                ],
            )
            .map_err(|e| e.to_string())?;
        }

        let locker_dev: Option<(i64, String)> = conn
            .query_row(
                "SELECT id, ip FROM devices WHERE role = 'locker' AND is_enabled = 1 LIMIT 1",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .ok();
        (locker_num, locker_dev)
    };

    if let (Some(ln), Some((lid, lip))) = (locker_num, locker_dev) {
        let _ = hub
            .send_locker_command(
                &lip,
                build_request_commod_packet(lid as u16, ln as u16, 100_000_000, 0),
            )
            .await;
    }

    Ok(locker_num)
}

#[tauri::command]
pub fn end_sans_checkout_all(state: State<'_, DbState>, sans_id: Option<i64>) -> Result<i64, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let now_t = now_time_str();

    let count = if let Some(sid) = sans_id {
        let mut stmt = conn
            .prepare("SELECT id, locker_number FROM checkins WHERE checkin_date >= ?1 AND status = 'inside' AND sans_id = ?2")
            .map_err(|e| e.to_string())?;
        let rows: Vec<(i64, Option<i64>)> = stmt
            .query_map(params![&state.session_date, sid], |r| Ok((r.get(0)?, r.get(1)?)))
            .map_err(|e| e.to_string())?
            .flatten()
            .collect();
        for (cid, lnum) in &rows {
            let _ = conn.execute("UPDATE checkins SET exit_time = ?1, status = 'exited' WHERE id = ?2", params![now_t, cid]);
            if let Some(ln) = lnum {
                release_locker_if_unused(&conn, &state.session_date, *ln);
            }
        }
        rows.len() as i64
    } else {
        let mut stmt = conn
            .prepare("SELECT id, locker_number FROM checkins WHERE checkin_date >= ?1 AND status = 'inside'")
            .map_err(|e| e.to_string())?;
        let rows: Vec<(i64, Option<i64>)> = stmt
            .query_map(params![&state.session_date], |r| Ok((r.get(0)?, r.get(1)?)))
            .map_err(|e| e.to_string())?
            .flatten()
            .collect();
        for (cid, lnum) in &rows {
            let _ = conn.execute("UPDATE checkins SET exit_time = ?1, status = 'exited' WHERE id = ?2", params![now_t, cid]);
            if let Some(ln) = lnum {
                release_locker_if_unused(&conn, &state.session_date, *ln);
            }
        }
        rows.len() as i64
    };
    Ok(count)
}

#[tauri::command]
pub async fn manual_checkin(
    state: State<'_, DbState>,
    hub: State<'_, SensorHub>,
    member_id: i64,
) -> Result<String, String> {
    let (msg, locker_pkt) = {
        let conn = state.conn.lock().map_err(|e| e.to_string())?;
        let member = query_member_by_id(&conn, member_id)?;
        let full_name = format!("{} {}", member.first_name, member.last_name).trim().to_string();
        if member.is_blocked {
            return Err("این عضو مسدود شده است".to_string());
        }
        let today = today_str();
        let now_t = now_time_str();
        let already: i64 = conn
            .query_row("SELECT COUNT(*) FROM checkins WHERE member_id = ?1 AND checkin_date >= ?2 AND status = 'inside'", params![member_id, &state.session_date], |r| r.get(0))
            .unwrap_or(0);
        if already > 0 {
            return Err("این عضو هم‌اکنون داخل باشگاه است".to_string());
        }

        let sub: Option<(i64, i64, String, i64)> = conn
            .query_row(
                "SELECT id, sans_id, end_date, remaining_sessions FROM subscriptions WHERE member_id = ?1 AND COALESCE(status,'active') = 'active' AND sub_type != 'program_only' ORDER BY id DESC LIMIT 1",
                params![member_id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
            )
            .ok();

        let behavior_str: String = conn
            .query_row("SELECT value FROM settings WHERE key = 'behavior'", [], |r| r.get(0))
            .unwrap_or_else(|_| "{}".to_string());
        let behavior: Value = serde_json::from_str(&behavior_str).unwrap_or_default();
        let locker_algo = behavior["locker_algorithm"].as_str().unwrap_or("circular");

        let locker_num = allocate_locker(&conn, &state.session_date, locker_algo, Some(member_id), "");
        let valid_sub = sub.filter(|s| s.2 >= today && s.3 > 0);
        let m = if let Some(s) = valid_sub {
            let new_rem = (s.3 - 1).max(0);
            let _ = conn.execute(
                "UPDATE subscriptions SET remaining_sessions = ?1 WHERE id = ?2",
                params![new_rem, s.0],
            );
            conn.execute(
                "INSERT INTO checkins (member_id, subscription_id, sans_id, locker_number, auth_type, checkin_date, enter_time, sessions_left_after, status)
                 VALUES (?1,?2,?3,?4,'manual',?5,?6,?7,'inside')",
                params![member_id, s.0, s.1, locker_num, today, now_t, new_rem],
            )
            .map_err(|e| e.to_string())?;
            format!(
                "ورود دستی {full_name} ثبت شد — {}",
                locker_num.map(|n| format!("کمد {n}")).unwrap_or_else(|| "بدون کمد".to_string())
            )
        } else {
            // Operator clicked manual enter even without active time/sessions -> record as "بدون سانس"
            conn.execute(
                "INSERT INTO checkins (member_id, subscription_id, sans_id, locker_number, auth_type, checkin_date, enter_time, sessions_left_after, status)
                 VALUES (?1,NULL,NULL,?2,'manual_no_sans',?3,?4,NULL,'inside')",
                params![member_id, locker_num, today, now_t],
            )
            .map_err(|e| e.to_string())?;
            format!(
                "ورود بدون سانس {full_name} ثبت شد — {}",
                locker_num.map(|n| format!("کمد {n}")).unwrap_or_else(|| "بدون کمد".to_string())
            )
        };

        let locker_dev: Option<(i64, String)> = conn
            .query_row("SELECT id, ip FROM devices WHERE role = 'locker' AND is_enabled = 1 LIMIT 1", [], |r| Ok((r.get(0)?, r.get(1)?)))
            .ok();
        let pkt = if let (Some(ln), Some((lid, lip))) = (locker_num, locker_dev) {
            Some((
                lip,
                build_request_commod_packet(lid as u16, ln as u16, 100_000_000, 0),
            ))
        } else {
            None
        };
        (m, pkt)
    };

    if let Some((ip, pkt)) = locker_pkt {
        let _ = hub.send_locker_command(&ip, pkt).await;
    }
    Ok(msg)
}

#[tauri::command]
pub async fn switch_member_locker(
    state: State<'_, DbState>,
    hub: State<'_, SensorHub>,
    member_id: i64,
    new_locker_number: i64,
) -> Result<String, String> {
    let (msg, locker_pkt) = {
        let conn = state.conn.lock().map_err(|e| e.to_string())?;
        let member = query_member_by_id(&conn, member_id)?;
        let full_name = format!("{} {}", member.first_name, member.last_name).trim().to_string();

        let (checkin_id, old_locker): (i64, Option<i64>) = conn
            .query_row(
                "SELECT id, locker_number FROM checkins
                 WHERE member_id = ?1 AND checkin_date >= ?2 AND status = 'inside'
                 ORDER BY id DESC LIMIT 1",
                params![member_id, &state.session_date],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .map_err(|_| "این عضو هم‌اکنون داخل باشگاه نیست".to_string())?;

        if old_locker == Some(new_locker_number) {
            return Err(format!("کمد {new_locker_number} همین الان در اختیار این عضو است"));
        }

        let in_use: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM checkins
                 WHERE status = 'inside' AND checkin_date >= ?1 AND locker_number = ?2 AND id != ?3",
                params![&state.session_date, new_locker_number, checkin_id],
                |r| r.get(0),
            )
            .unwrap_or(0);
        if in_use > 0 {
            return Err(format!("کمد شماره {new_locker_number} در اختیار شخص دیگری است"));
        }

        let updated = conn
            .execute(
                "UPDATE lockers
                 SET status = 'occupied', current_member_id = ?1, current_guest_name = '', assigned_at = datetime('now','localtime')
                 WHERE number = ?2 AND status = 'free'",
                params![member_id, new_locker_number],
            )
            .unwrap_or(0);
        if updated == 0 {
            return Err(format!("کمد شماره {new_locker_number} آزاد نیست"));
        }

        conn.execute(
            "UPDATE checkins SET locker_number = ?1 WHERE id = ?2",
            params![new_locker_number, checkin_id],
        )
        .map_err(|e| e.to_string())?;

        if let Some(old_ln) = old_locker {
            release_locker_if_unused(&conn, &state.session_date, old_ln);
        }

        let desc = format!(
            "تعویض کمد {full_name} از {} به کمد {new_locker_number}",
            old_locker.map(|n| format!("کمد {n}")).unwrap_or_else(|| "بدون کمد".to_string())
        );
        add_audit_log(&conn, "manual_locker", Some(member_id), &full_name, &desc, "اپراتور");

        let locker_dev: Option<(i64, String)> = conn
            .query_row("SELECT id, ip FROM devices WHERE role = 'locker' AND is_enabled = 1 LIMIT 1", [], |r| Ok((r.get(0)?, r.get(1)?)))
            .ok();
        let pkt = locker_dev.map(|(lid, lip)| {
            (
                lip,
                build_request_commod_packet(lid as u16, new_locker_number as u16, 100_000_000, 0),
            )
        });
        (format!("کمد {full_name} به شماره {new_locker_number} تغییر یافت"), pkt)
    };

    if let Some((ip, pkt)) = locker_pkt {
        let _ = hub.send_locker_command(&ip, pkt).await;
    }
    Ok(msg)
}
