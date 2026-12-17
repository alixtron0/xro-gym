use chrono::{Datelike, Local, Timelike};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ParsedScanPacket {
    pub device_id: i64,
    pub card_or_finger_id: i64,
    pub auth_type: String,
    pub raw_cmd_high: u8,
    pub raw_cmd_low: u8,
}

pub fn xor_checksum(data: &[u8]) -> u8 {
    data.iter().fold(0u8, |acc, &b| acc ^ b)
}

pub fn parse_packet(buf: &[u8]) -> Option<ParsedScanPacket> {
    if buf.len() < 13 || buf[0] != 0xAB || buf[1] != 0xBA {
        return None;
    }
    let pkt_len = u16::from_be_bytes([buf[2], buf[3]]) as usize;
    if pkt_len < 13 || buf.len() < pkt_len {
        return None;
    }
    let expected_xor = xor_checksum(&buf[..pkt_len - 1]);
    if buf[pkt_len - 1] != expected_xor {
        return None;
    }

    let cmd_h = buf[4];
    let cmd_l = buf[5];
    let device_id = u16::from_be_bytes([buf[6], buf[7]]) as i64;
    let id_val = u32::from_be_bytes([buf[8], buf[9], buf[10], buf[11]]) as i64;
    let auth_byte = buf[12];
    let auth_type = match auth_byte {
        1 => "card",
        2 => "finger",
        3 => "face",
        _ => "card",
    }
    .to_string();

    Some(ParsedScanPacket {
        device_id,
        card_or_finger_id: id_val,
        auth_type,
        raw_cmd_high: cmd_h,
        raw_cmd_low: cmd_l,
    })
}

pub fn encode_persian_lcd_16(text: &str) -> [u8; 16] {
    let mut out = [0xF3u8; 16];
    let mut mapped: Vec<u8> = Vec::with_capacity(16);
    for ch in text.chars() {
        let b = match ch {
            ' ' => 0xF3,
            'ا' | 'آ' | 'أ' | 'إ' => 0x80,
            'ب' => 0x90,
            'پ' => 0x92,
            'ت' => 0x95,
            'ث' => 0x98,
            'ج' => 0x9C,
            'چ' => 0x9F,
            'ح' => 0xA2,
            'خ' => 0xA5,
            'د' => 0xA8,
            'ذ' => 0xA9,
            'ر' => 0xAA,
            'ز' => 0xAB,
            'ژ' => 0xAC,
            'س' => 0xAD,
            'ش' => 0xB0,
            'ص' => 0xB3,
            'ض' => 0xB6,
            'ط' => 0xB9,
            'ظ' => 0xBA,
            'ع' => 0xBB,
            'غ' => 0xBF,
            'ف' => 0xC3,
            'ق' => 0xC7,
            'ک' | 'ك' => 0xCB,
            'گ' => 0xCF,
            'ل' => 0xD3,
            'م' => 0xD7,
            'ن' => 0xDB,
            'و' => 0xDF,
            'ه' => 0xE0,
            'ی' | 'ي' => 0xE4,
            '0'..='9' => ch as u8,
            'A'..='Z' | 'a'..='z' => ch as u8,
            _ => 0xF3,
        };
        mapped.push(b);
        if mapped.len() >= 15 {
            break;
        }
    }
    for (i, b) in mapped.into_iter().enumerate() {
        if i + 1 < 16 {
            out[i + 1] = b;
        }
    }
    out
}

pub fn build_enter_packet(
    device_id: u16,
    card_number: u32,
    locker_number: u16,
    remain_sessions: u16,
    remain_days: u16,
    msg_code: u8,
    member_name: &str,
) -> Vec<u8> {
    let mut pkt = vec![0u8; 57];
    pkt[0] = 0xAB;
    pkt[1] = 0xBA;
    pkt[2..4].copy_from_slice(&57u16.to_be_bytes());
    pkt[4] = 0x05;
    pkt[5] = 0x01;
    pkt[6..8].copy_from_slice(&device_id.to_be_bytes());
    pkt[8..12].copy_from_slice(&card_number.to_be_bytes());
    pkt[12..14].copy_from_slice(&locker_number.to_be_bytes());
    pkt[14] = 0x00;
    pkt[15] = 0x32;

    let now = Local::now();
    let y = now.year();
    pkt[16] = (y / 1000) as u8;
    pkt[17] = ((y / 100) % 10) as u8;
    pkt[18] = ((y / 10) % 10) as u8;
    pkt[19] = (y % 10) as u8;
    pkt[20] = (now.month() / 10) as u8;
    pkt[21] = (now.month() % 10) as u8;
    pkt[22] = (now.day() / 10) as u8;
    pkt[23] = (now.day() % 10) as u8;
    pkt[24] = now.hour() as u8;
    pkt[25] = now.minute() as u8;

    pkt[26] = 1;
    pkt[27..29].copy_from_slice(&remain_days.to_be_bytes());
    pkt[29..31].copy_from_slice(&remain_sessions.to_be_bytes());
    pkt[39] = msg_code;

    let lcd = encode_persian_lcd_16(member_name);
    pkt[40..56].copy_from_slice(&lcd);
    pkt[56] = xor_checksum(&pkt[..56]);
    pkt
}

pub fn build_exit_packet(
    device_id: u16,
    card_number: u32,
    locker_number: u16,
    member_name: &str,
) -> Vec<u8> {
    let mut pkt = vec![0u8; 33];
    pkt[0] = 0xAB;
    pkt[1] = 0xBA;
    pkt[2..4].copy_from_slice(&33u16.to_be_bytes());
    pkt[4] = 0x05;
    pkt[5] = 0x02;
    pkt[6..8].copy_from_slice(&device_id.to_be_bytes());
    pkt[8..12].copy_from_slice(&card_number.to_be_bytes());
    pkt[12..14].copy_from_slice(&locker_number.to_be_bytes());
    pkt[14] = 0x00;
    pkt[15] = 0x01;
    let lcd = encode_persian_lcd_16(member_name);
    pkt[16..32].copy_from_slice(&lcd);
    pkt[32] = xor_checksum(&pkt[..32]);
    pkt
}

pub fn build_set_commod_packet(device_id: u16, locker_number: u16) -> Vec<u8> {
    let mut pkt = vec![0u8; 11];
    pkt[0] = 0xAB;
    pkt[1] = 0xBA;
    pkt[2..4].copy_from_slice(&11u16.to_be_bytes());
    pkt[4] = 0x06;
    pkt[5] = 0x05;
    pkt[6..8].copy_from_slice(&device_id.to_be_bytes());
    pkt[8..10].copy_from_slice(&locker_number.to_be_bytes());
    pkt[10] = xor_checksum(&pkt[..10]);
    pkt
}

pub fn build_set_first_finger(device_id: u16, card_id: u32) -> Vec<u8> {
    let mut pkt = vec![0u8; 13];
    pkt[0] = 0xAB;
    pkt[1] = 0xBA;
    pkt[2..4].copy_from_slice(&13u16.to_be_bytes());
    pkt[4] = 0x0A;
    pkt[5] = 0x01;
    pkt[6..8].copy_from_slice(&device_id.to_be_bytes());
    pkt[8..12].copy_from_slice(&card_id.to_be_bytes());
    pkt[12] = xor_checksum(&pkt[..12]);
    pkt
}

pub fn build_delete_finger(device_id: u16, card_id: u32, finger_id: u16) -> Vec<u8> {
    let mut pkt = vec![0u8; 15];
    pkt[0] = 0xAB;
    pkt[1] = 0xBA;
    pkt[2..4].copy_from_slice(&15u16.to_be_bytes());
    pkt[4] = 0x0A;
    pkt[5] = 0x04;
    pkt[6..8].copy_from_slice(&device_id.to_be_bytes());
    pkt[8..12].copy_from_slice(&card_id.to_be_bytes());
    pkt[12..14].copy_from_slice(&finger_id.to_be_bytes());
    pkt[14] = xor_checksum(&pkt[..14]);
    pkt
}

pub fn build_upload_finger(device_id: u16, card_id: u32, finger_id: u16, template: &[u8]) -> Vec<u8> {
    let mut pkt = vec![0u8; 513];
    pkt[0] = 0xAB;
    pkt[1] = 0xBA;
    pkt[2..4].copy_from_slice(&513u16.to_be_bytes());
    pkt[4] = 0x0A;
    pkt[5] = 0x05;
    pkt[6..8].copy_from_slice(&device_id.to_be_bytes());
    pkt[8..12].copy_from_slice(&card_id.to_be_bytes());
    pkt[12..14].copy_from_slice(&finger_id.to_be_bytes());
    let copy_len = template.len().min(498);
    pkt[14..14 + copy_len].copy_from_slice(&template[..copy_len]);
    pkt[512] = xor_checksum(&pkt[..512]);
    pkt
}

pub fn build_no_operation(device_id: u16, msg_code: u8) -> Vec<u8> {
    let mut pkt = vec![0u8; 10];
    pkt[0] = 0xAB;
    pkt[1] = 0xBA;
    pkt[2..4].copy_from_slice(&10u16.to_be_bytes());
    pkt[4] = 0x07;
    pkt[5] = 0x05;
    pkt[6..8].copy_from_slice(&device_id.to_be_bytes());
    pkt[8] = msg_code;
    pkt[9] = xor_checksum(&pkt[..9]);
    pkt
}
