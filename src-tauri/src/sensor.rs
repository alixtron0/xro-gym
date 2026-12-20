use crate::db::DbState;
use crate::protocol::{
    build_no_operation, build_send_time, build_upload_finger, extract_next_frame,
    parse_finger_enroll_packet, parse_packet,
};
use chrono::Local;
use rusqlite::params;
use serde::Serialize;
use socket2::{SockRef, TcpKeepalive};
use std::collections::HashMap;
use std::fs::OpenOptions;
use std::io::Write;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;
use tokio::sync::{mpsc, oneshot, RwLock};

#[derive(Debug, Clone, Serialize)]
pub struct SensorStatusEvent {
    pub ip: String,
    pub connected: bool,
}

#[derive(Debug, Clone)]
pub struct PendingFingerEnroll {
    pub member_id: Option<i64>,
    pub card_ref: i64,
    pub finger_index: i64,
    pub device_id: u16,
    pub device_ip: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct FingerEnrolledEvent {
    pub member_id: Option<i64>,
    pub slot_id: i64,
    pub finger_index: i64,
    pub success: bool,
    pub message: String,
}

struct ClientEntry {
    conn_id: u64,
    tx: mpsc::UnboundedSender<Vec<u8>>,
    cancel: Option<oneshot::Sender<()>>,
}

#[derive(Clone)]
pub struct SensorHub {
    clients: Arc<RwLock<HashMap<String, ClientEntry>>>,
    next_conn_id: Arc<AtomicU64>,
    pending_acks: Arc<RwLock<HashMap<(String, u8, u8), oneshot::Sender<u8>>>>,
    pub pending_enroll: Arc<RwLock<Option<PendingFingerEnroll>>>,
    log_path: Arc<Option<PathBuf>>,
}

fn format_hex_preview(data: &[u8]) -> String {
    let limit = data.len().min(64);
    let mut s = data[..limit]
        .iter()
        .map(|b| format!("{b:02X}"))
        .collect::<Vec<_>>()
        .join(" ");
    if data.len() > limit {
        s.push_str(&format!(" ... ({}B total)", data.len()));
    }
    s
}

impl SensorHub {
    pub fn with_log_path(log_path: Option<PathBuf>) -> Self {
        Self {
            clients: Arc::new(RwLock::new(HashMap::new())),
            next_conn_id: Arc::new(AtomicU64::new(1)),
            pending_acks: Arc::new(RwLock::new(HashMap::new())),
            pending_enroll: Arc::new(RwLock::new(None)),
            log_path: Arc::new(log_path),
        }
    }

    pub fn log_line(&self, msg: &str) {
        let ts = Local::now().format("%Y-%m-%d %H:%M:%S%.3f");
        let line = format!("[{ts}] {msg}");
        println!("{line}");
        if let Some(ref path) = *self.log_path {
            if let Ok(meta) = std::fs::metadata(path) {
                if meta.len() > 512 * 1024 {
                    let _ = std::fs::write(path, "");
                }
            }
            if let Ok(mut f) = OpenOptions::new().create(true).append(true).open(path) {
                let _ = writeln!(f, "{line}");
            }
        }
    }

    pub async fn send_to_ip(&self, ip: &str, payload: Vec<u8>) -> Result<(), String> {
        let hex = format_hex_preview(&payload);
        let len = payload.len();
        let res = {
            let map = self.clients.read().await;
            if let Some(entry) = map.get(ip) {
                entry
                    .tx
                    .send(payload)
                    .map_err(|e| format!("Send error: {e}"))
            } else {
                Err(format!("Sensor {ip} is not connected"))
            }
        };
        match &res {
            Ok(()) => self.log_line(&format!("TX {ip} ({len}B): {hex}")),
            Err(e) => self.log_line(&format!("TX-ERR {ip} ({len}B): {e} | {hex}")),
        }
        res
    }

    /// Sends a command to the locker (SimpleCabinet) sensor with Gym3's UART settle pacing,
    /// automatic reconnect retry if the socket is momentarily resetting, and NACK (11/12/13) retry.
    pub async fn send_locker_command(&self, ip: &str, payload: Vec<u8>) -> Result<(), String> {
        let cmd_h = payload.get(4).copied().unwrap_or(0);
        let cmd_l = payload.get(5).copied().unwrap_or(0);

        // Match Gym3's Command.WriteToTcpChannel pacing so MCU UART is ready to receive cleanly
        tokio::time::sleep(Duration::from_millis(450)).await;

        for attempt in 1..=2 {
            let mut ack_rx = if cmd_h == 0x05 && cmd_l == 0x04 {
                let (tx, rx) = oneshot::channel::<u8>();
                let mut acks = self.pending_acks.write().await;
                acks.insert((ip.to_string(), cmd_h, cmd_l), tx);
                Some(rx)
            } else {
                None
            };

            // If sensor is mid-reconnect, wait briefly and retry send
            let mut send_res = Err(format!("Sensor {ip} is not connected"));
            for retry in 0..4 {
                send_res = self.send_to_ip(ip, payload.clone()).await;
                if send_res.is_ok() {
                    break;
                }
                if retry < 3 {
                    tokio::time::sleep(Duration::from_millis(350)).await;
                }
            }
            if let Err(e) = send_res {
                if cmd_h == 0x05 && cmd_l == 0x04 {
                    self.pending_acks
                        .write()
                        .await
                        .remove(&(ip.to_string(), cmd_h, cmd_l));
                }
                return Err(e);
            }

            let Some(rx) = ack_rx.take() else {
                return Ok(());
            };

            match tokio::time::timeout(Duration::from_millis(1200), rx).await {
                Ok(Ok(10)) => {
                    self.log_line(&format!(
                        "ACK-OK {ip} ({cmd_h:02X} {cmd_l:02X}) attempt={attempt}"
                    ));
                    return Ok(());
                }
                Ok(Ok(code)) if matches!(code, 11 | 12 | 13) => {
                    self.log_line(&format!(
                        "ACK-NACK {ip} ({cmd_h:02X} {cmd_l:02X}) code={code} attempt={attempt}"
                    ));
                    if attempt < 2 {
                        tokio::time::sleep(Duration::from_millis(450)).await;
                        continue;
                    }
                    return Ok(());
                }
                Ok(Ok(other)) => {
                    self.log_line(&format!(
                        "ACK-OTHER {ip} ({cmd_h:02X} {cmd_l:02X}) code={other} attempt={attempt}"
                    ));
                    return Ok(());
                }
                Ok(Err(_)) | Err(_) => {
                    self.pending_acks
                        .write()
                        .await
                        .remove(&(ip.to_string(), cmd_h, cmd_l));
                    self.log_line(&format!(
                        "ACK-TIMEOUT {ip} ({cmd_h:02X} {cmd_l:02X}) attempt={attempt}"
                    ));
                    return Ok(());
                }
            }
        }
        Ok(())
    }

    pub async fn connected_ips(&self) -> Vec<String> {
        self.clients.read().await.keys().cloned().collect()
    }

    pub async fn set_pending_enroll(&self, pending: Option<PendingFingerEnroll>) {
        let mut lock = self.pending_enroll.write().await;
        *lock = pending;
    }

    pub async fn take_pending_enroll(&self) -> Option<PendingFingerEnroll> {
        let mut lock = self.pending_enroll.write().await;
        lock.take()
    }
}

async fn handle_finger_enroll_frame(
    app: &AppHandle,
    hub: &SensorHub,
    source_ip: &str,
    frame: &[u8],
) {
    let Some(fp) = parse_finger_enroll_packet(frame) else {
        return;
    };
    hub.log_line(&format!(
        "Fingerprint enrolled from {source_ip}: dev={} slot={} idx={} bytes={}",
        fp.device_id,
        fp.slot_id,
        fp.finger_index,
        fp.template.len()
    ));

    // Match Gym3's 500ms pacing before ACK so sensor UART finishes cleanly without "unknown format"
    tokio::time::sleep(Duration::from_millis(500)).await;
    let ack = build_no_operation(fp.device_id, 0);
    let _ = hub.send_to_ip(source_ip, ack).await;

    let pending = hub.take_pending_enroll().await;
    let Some(pend) = pending else {
        return;
    };

    let mut other_devices: Vec<(i64, String)> = Vec::new();
    let mut fp_row_id: Option<i64> = None;

    if let Some(state) = app.try_state::<DbState>() {
        if let Ok(conn) = state.conn.lock() {
            if let Some(mid) = pend.member_id {
                let _ = conn.execute(
                    "DELETE FROM fingerprints WHERE slot_id = ?1",
                    params![fp.slot_id],
                );
                if conn
                    .execute(
                        "INSERT INTO fingerprints (member_id, slot_id, card_ref, template, finger_index, synced_entrance, synced_locker, is_active)
                         VALUES (?1, ?2, ?3, ?4, ?5, 1, 0, 1)",
                        params![mid, fp.slot_id, pend.card_ref, fp.template, pend.finger_index],
                    )
                    .is_ok()
                {
                    fp_row_id = Some(conn.last_insert_rowid());
                }
            }

            if let Ok(mut stmt) = conn.prepare("SELECT id, ip FROM devices WHERE is_enabled = 1") {
                if let Ok(rows) =
                    stmt.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)))
                {
                    for (did, dip) in rows.flatten() {
                        if dip != source_ip {
                            other_devices.push((did, dip));
                        }
                    }
                }
            }
        }
    }

    let mut synced_other = false;
    for (did, dip) in other_devices {
        let upload_pkt = build_upload_finger(
            did as u16,
            pend.card_ref as u32,
            fp.slot_id as u16,
            &fp.template,
        );
        if hub.send_to_ip(&dip, upload_pkt).await.is_ok() {
            synced_other = true;
        }
    }

    if synced_other {
        if let (Some(rid), Some(state)) = (fp_row_id, app.try_state::<DbState>()) {
            if let Ok(conn) = state.conn.lock() {
                let _ = conn.execute(
                    "UPDATE fingerprints SET synced_locker = 1 WHERE id = ?1",
                    params![rid],
                );
            }
        }
    }

    let _ = app.emit(
        "finger-enrolled",
        FingerEnrolledEvent {
            member_id: pend.member_id,
            slot_id: fp.slot_id,
            finger_index: pend.finger_index,
            success: true,
            message: format!("اثر انگشت با موفقیت ثبت شد (اسلات {})", fp.slot_id),
        },
    );
}

async fn handle_sync_hello_frame(hub: SensorHub, source_ip: String, device_id: u16) {
    hub.log_line(&format!(
        "Sensor boot/sync hello from {source_ip} (dev={device_id})"
    ));
    tokio::time::sleep(Duration::from_millis(400)).await;
    let _ = hub.send_to_ip(&source_ip, build_send_time(device_id)).await;
    tokio::time::sleep(Duration::from_millis(450)).await;
    let _ = hub
        .send_to_ip(&source_ip, build_no_operation(device_id, 23))
        .await;
    tokio::time::sleep(Duration::from_millis(450)).await;
    let _ = hub
        .send_to_ip(&source_ip, build_no_operation(device_id, 24))
        .await;
}

pub fn start_sensor_server(app: AppHandle, hub: SensorHub, port: u16) {
    tauri::async_runtime::spawn(async move {
        let addr = format!("0.0.0.0:{port}");
        let listener = match TcpListener::bind(&addr).await {
            Ok(l) => {
                hub.log_line(&format!("Sensor TCP server listening on {addr}"));
                l
            }
            Err(e) => {
                hub.log_line(&format!("Failed to bind sensor TCP server on {addr}: {e}"));
                return;
            }
        };

        loop {
            let Ok((socket, peer)) = listener.accept().await else {
                continue;
            };
            let peer_ip = peer.ip().to_string();
            let _ = socket.set_nodelay(true);
            let ka = TcpKeepalive::new()
                .with_time(Duration::from_secs(10))
                .with_interval(Duration::from_secs(3));
            let _ = SockRef::from(&socket).set_tcp_keepalive(&ka);

            let conn_id = hub.next_conn_id.fetch_add(1, Ordering::Relaxed);
            let (tx, mut rx) = mpsc::unbounded_channel::<Vec<u8>>();
            let (cancel_tx, mut cancel_rx) = oneshot::channel::<()>();

            let replaced_old = {
                let mut map = hub.clients.write().await;
                if let Some(mut old) = map.insert(
                    peer_ip.clone(),
                    ClientEntry {
                        conn_id,
                        tx,
                        cancel: Some(cancel_tx),
                    },
                ) {
                    if let Some(c) = old.cancel.take() {
                        let _ = c.send(());
                    }
                    Some(old.conn_id)
                } else {
                    None
                }
            };

            if let Some(old_id) = replaced_old {
                hub.log_line(&format!(
                    "CONN #{conn_id} {peer} (replaced stale conn #{old_id})"
                ));
            } else {
                hub.log_line(&format!("CONN #{conn_id} {peer}"));
            }

            let _ = app.emit(
                "sensor-status",
                SensorStatusEvent {
                    ip: peer_ip.clone(),
                    connected: true,
                },
            );

            let app_clone = app.clone();
            let hub_clone = hub.clone();
            let ip_clone = peer_ip.clone();

            tokio::spawn(async move {
                let (mut reader, mut writer) = socket.into_split();
                let (write_done_tx, mut write_done_rx) = oneshot::channel::<()>();
                let hub_w = hub_clone.clone();
                let ip_w = ip_clone.clone();

                let write_task = tokio::spawn(async move {
                    while let Some(data) = rx.recv().await {
                        if let Err(e) = writer.write_all(&data).await {
                            hub_w.log_line(&format!(
                                "WRITE-ERR #{conn_id} {ip_w}: {e}"
                            ));
                            break;
                        }
                        if let Err(e) = writer.flush().await {
                            hub_w.log_line(&format!(
                                "FLUSH-ERR #{conn_id} {ip_w}: {e}"
                            ));
                            break;
                        }
                    }
                    let _ = write_done_tx.send(());
                });

                let mut buf = vec![0u8; 2048];
                let mut acc: Vec<u8> = Vec::with_capacity(2048);
                let disconnect_reason: String = loop {
                    tokio::select! {
                        _ = &mut cancel_rx => {
                            break "replaced_by_new_connection".to_string();
                        }
                        _ = &mut write_done_rx => {
                            break "write_task_ended".to_string();
                        }
                        read_res = reader.read(&mut buf) => {
                            match read_res {
                                Ok(0) => break "eof".to_string(),
                                Err(e) => break format!("read_err: {e}"),
                                Ok(n) => {
                                    acc.extend_from_slice(&buf[..n]);
                                    while let Some(frame) = extract_next_frame(&mut acc) {
                                        hub_clone.log_line(&format!(
                                            "RX #{conn_id} {ip_clone} ({}B): {}",
                                            frame.len(),
                                            format_hex_preview(&frame)
                                        ));

                                        // Check if any command waiter is awaiting an ACK for this CmdH/CmdL
                                        if frame.len() >= 15 {
                                            let key = (ip_clone.clone(), frame[4], frame[5]);
                                            let waiter = {
                                                let mut acks = hub_clone.pending_acks.write().await;
                                                acks.remove(&key)
                                            };
                                            if let Some(tx_ack) = waiter {
                                                let _ = tx_ack.send(frame[14]);
                                                continue;
                                            }
                                        }

                                        if frame.len() >= 524 && frame[4] == 0x03 {
                                            let app_f = app_clone.clone();
                                            let hub_f = hub_clone.clone();
                                            let ip_f = ip_clone.clone();
                                            tokio::spawn(async move {
                                                handle_finger_enroll_frame(&app_f, &hub_f, &ip_f, &frame).await;
                                            });
                                        } else if frame[4] == 0x02 || frame[4] == 0x08 {
                                            if frame.len() >= 9 {
                                                let dev_id = u16::from_be_bytes([frame[6], frame[7]]);
                                                let hub_h = hub_clone.clone();
                                                let ip_h = ip_clone.clone();
                                                tokio::spawn(async move {
                                                    handle_sync_hello_frame(hub_h, ip_h, dev_id).await;
                                                });
                                            }
                                        } else if frame[4] == 0x07 {
                                            // Keepalive / NoOperation from sensor: ignore cleanly
                                        } else if let Some(mut parsed) = parse_packet(&frame) {
                                            // 01 00 = entrance scan, 01 01 = SimpleCabinet (locker) scan, 01 06 / 05 00 = alt scan
                                            let is_scan = (parsed.raw_cmd_high == 0x01
                                                && matches!(parsed.raw_cmd_low, 0x00 | 0x01 | 0x06))
                                                || (parsed.raw_cmd_high == 0x05 && parsed.raw_cmd_low == 0x00);
                                            if is_scan {
                                                parsed.source_ip = ip_clone.clone();
                                                let _ = app_clone.emit("sensor-scan", parsed);
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                };

                write_task.abort();
                let removed = {
                    let mut map = hub_clone.clients.write().await;
                    if map.get(&ip_clone).map(|c| c.conn_id) == Some(conn_id) {
                        map.remove(&ip_clone);
                        true
                    } else {
                        false
                    }
                };
                hub_clone.log_line(&format!(
                    "DISC #{conn_id} {ip_clone} reason={disconnect_reason} removed={removed}"
                ));
                if removed {
                    let _ = app_clone.emit(
                        "sensor-status",
                        SensorStatusEvent {
                            ip: ip_clone.clone(),
                            connected: false,
                        },
                    );
                }
            });
        }
    });
}
