use crate::db::DbState;
use crate::protocol::{
    build_no_operation, build_send_time, build_upload_finger, extract_next_frame,
    parse_finger_enroll_packet, parse_packet,
};
use rusqlite::params;
use serde::Serialize;
use std::collections::HashMap;
use std::sync::Arc;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;
use tokio::sync::{mpsc, RwLock};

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

#[derive(Clone)]
pub struct SensorHub {
    pub clients: Arc<RwLock<HashMap<String, mpsc::UnboundedSender<Vec<u8>>>>>,
    pub pending_enroll: Arc<RwLock<Option<PendingFingerEnroll>>>,
}

impl SensorHub {
    pub fn new() -> Self {
        Self {
            clients: Arc::new(RwLock::new(HashMap::new())),
            pending_enroll: Arc::new(RwLock::new(None)),
        }
    }

    pub async fn send_to_ip(&self, ip: &str, payload: Vec<u8>) -> Result<(), String> {
        let map = self.clients.read().await;
        if let Some(tx) = map.get(ip) {
            tx.send(payload).map_err(|e| format!("Send error: {e}"))
        } else {
            Err(format!("Sensor {ip} is not connected"))
        }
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
    println!(
        "Fingerprint enrolled from {source_ip}: dev={} slot={} idx={} bytes={}",
        fp.device_id,
        fp.slot_id,
        fp.finger_index,
        fp.template.len()
    );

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
                if let Ok(rows) = stmt.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?))) {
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

async fn handle_sync_hello_frame(hub: &SensorHub, source_ip: &str, frame: &[u8]) {
    if frame.len() < 9 {
        return;
    }
    let device_id = u16::from_be_bytes([frame[6], frame[7]]);
    println!("Sensor boot/sync hello from {source_ip} (dev={device_id})");
    tokio::time::sleep(Duration::from_millis(400)).await;
    let _ = hub.send_to_ip(source_ip, build_send_time(device_id)).await;
    tokio::time::sleep(Duration::from_millis(450)).await;
    let _ = hub
        .send_to_ip(source_ip, build_no_operation(device_id, 23))
        .await;
    tokio::time::sleep(Duration::from_millis(450)).await;
    let _ = hub
        .send_to_ip(source_ip, build_no_operation(device_id, 24))
        .await;
}

pub fn start_sensor_server(app: AppHandle, hub: SensorHub, port: u16) {
    tauri::async_runtime::spawn(async move {
        let addr = format!("0.0.0.0:{port}");
        let listener = match TcpListener::bind(&addr).await {
            Ok(l) => {
                println!("Sensor TCP server listening on {addr}");
                l
            }
            Err(e) => {
                eprintln!("Failed to bind sensor TCP server on {addr}: {e}");
                return;
            }
        };

        loop {
            let Ok((socket, peer)) = listener.accept().await else {
                continue;
            };
            let peer_ip = peer.ip().to_string();
            println!("Sensor connected: {peer}");

            let (tx, mut rx) = mpsc::unbounded_channel::<Vec<u8>>();
            {
                let mut map = hub.clients.write().await;
                map.insert(peer_ip.clone(), tx);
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

                let write_task = tokio::spawn(async move {
                    while let Some(data) = rx.recv().await {
                        if writer.write_all(&data).await.is_err() {
                            break;
                        }
                        let _ = writer.flush().await;
                    }
                });

                let mut buf = vec![0u8; 2048];
                let mut acc: Vec<u8> = Vec::with_capacity(2048);
                loop {
                    match reader.read(&mut buf).await {
                        Ok(0) | Err(_) => break,
                        Ok(n) => {
                            acc.extend_from_slice(&buf[..n]);
                            while let Some(frame) = extract_next_frame(&mut acc) {
                                if frame.len() >= 524 && frame[4] == 0x03 {
                                    handle_finger_enroll_frame(
                                        &app_clone,
                                        &hub_clone,
                                        &ip_clone,
                                        &frame,
                                    )
                                    .await;
                                } else if frame[4] == 0x02 || frame[4] == 0x08 {
                                    handle_sync_hello_frame(&hub_clone, &ip_clone, &frame).await;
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

                write_task.abort();
                {
                    let mut map = hub_clone.clients.write().await;
                    map.remove(&ip_clone);
                }
                let _ = app_clone.emit(
                    "sensor-status",
                    SensorStatusEvent {
                        ip: ip_clone.clone(),
                        connected: false,
                    },
                );
                println!("Sensor disconnected: {ip_clone}");
            });
        }
    });
}
