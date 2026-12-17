use crate::protocol::parse_packet;
use serde::Serialize;
use std::collections::HashMap;
use std::sync::Arc;
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;
use tokio::sync::{mpsc, RwLock};

#[derive(Debug, Clone, Serialize)]
pub struct SensorStatusEvent {
    pub ip: String,
    pub connected: bool,
}

#[derive(Clone)]
pub struct SensorHub {
    pub clients: Arc<RwLock<HashMap<String, mpsc::UnboundedSender<Vec<u8>>>>>,
}

impl SensorHub {
    pub fn new() -> Self {
        Self {
            clients: Arc::new(RwLock::new(HashMap::new())),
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
                loop {
                    match reader.read(&mut buf).await {
                        Ok(0) | Err(_) => break,
                        Ok(n) => {
                            if let Some(parsed) = parse_packet(&buf[..n]) {
                                if parsed.raw_cmd_high == 0x01 && parsed.raw_cmd_low == 0x00 {
                                    let _ = app_clone.emit("sensor-scan", parsed);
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
