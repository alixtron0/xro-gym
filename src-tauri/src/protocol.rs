use chrono::{Datelike, Local, Timelike};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ParsedScanPacket {
    pub device_id: i64,
    pub card_or_finger_id: i64,
    pub auth_type: String,
    pub raw_cmd_high: u8,
    pub raw_cmd_low: u8,
    #[serde(default)]
    pub source_ip: String,
}

#[derive(Debug, Clone)]
pub struct ParsedFingerEnrollPacket {
    pub device_id: u16,
    pub finger_index: u8,
    pub slot_id: i64,
    pub template: Vec<u8>,
}

pub fn xor_checksum(data: &[u8]) -> u8 {
    data.iter().fold(0u8, |acc, &b| acc ^ b)
}

pub fn extract_next_frame(acc: &mut Vec<u8>) -> Option<Vec<u8>> {
    loop {
        let start = acc.windows(2).position(|w| w == [0xAB, 0xBA]);
        match start {
            None => {
                if acc.last() == Some(&0xAB) {
                    acc.drain(..acc.len() - 1);
                } else {
                    acc.clear();
                }
                return None;
            }
            Some(pos) if pos > 0 => {
                acc.drain(..pos);
            }
            _ => {}
        }
        if acc.len() < 4 {
            return None;
        }
        let pkt_len = u16::from_be_bytes([acc[2], acc[3]]) as usize;
        if pkt_len < 9 || pkt_len > 2048 {
            acc.drain(..1);
            continue;
        }
        if acc.len() < pkt_len {
            return None;
        }
        return Some(acc.drain(..pkt_len).collect());
    }
}

pub fn parse_finger_enroll_packet(buf: &[u8]) -> Option<ParsedFingerEnrollPacket> {
    if buf.len() < 524 || buf[0] != 0xAB || buf[1] != 0xBA {
        return None;
    }
    if buf[4] != 0x03 {
        return None;
    }
    let device_id = u16::from_be_bytes([buf[6], buf[7]]);
    let finger_index = if buf[5] == 0x02 { 2 } else { 1 };
    let slot_id = ((buf[23] as i64) << 8) | (buf[24] as i64);
    let template = buf[25..523].to_vec();
    Some(ParsedFingerEnrollPacket {
        device_id,
        finger_index,
        slot_id,
        template,
    })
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
        source_ip: String::new(),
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
    let (jy, jm, jd) = gregorian_to_jalali(now.year(), now.month() as i32, now.day() as i32);
    pkt[16] = ((jy / 1000) % 10) as u8;
    pkt[17] = ((jy / 100) % 10) as u8;
    pkt[18] = ((jy / 10) % 10) as u8;
    pkt[19] = (jy % 10) as u8;
    pkt[20] = ((jm / 10) % 10) as u8;
    pkt[21] = (jm % 10) as u8;
    pkt[22] = ((jd / 10) % 10) as u8;
    pkt[23] = (jd % 10) as u8;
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

#[allow(dead_code)]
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

// Exact 26-byte RequestCommod packet (CmdH=0x05, CmdL=0x04) used by Gym3 to open lockers
// on SimpleCabinet (DeviceType=6): card_id=member card on scan, or 100_000_000 for remote open.
pub fn build_request_commod_packet(
    device_id: u16,
    locker_number: u16,
    card_id: u32,
    msg_code: u8,
) -> Vec<u8> {
    let mut pkt = vec![0u8; 26];
    pkt[0] = 0xAB;
    pkt[1] = 0xBA;
    pkt[2..4].copy_from_slice(&26u16.to_be_bytes());
    pkt[4] = 0x05;
    pkt[5] = 0x04;
    pkt[6..8].copy_from_slice(&device_id.to_be_bytes());
    pkt[8..12].copy_from_slice(&card_id.to_be_bytes());
    pkt[12..14].copy_from_slice(&locker_number.to_be_bytes());
    pkt[14] = 0x17;
    pkt[15] = 0x37;
    pkt[24] = msg_code;
    pkt[25] = xor_checksum(&pkt[..25]);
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

pub fn build_set_second_finger(device_id: u16, card_id: u32) -> Vec<u8> {
    let mut pkt = vec![0u8; 13];
    pkt[0] = 0xAB;
    pkt[1] = 0xBA;
    pkt[2..4].copy_from_slice(&13u16.to_be_bytes());
    pkt[4] = 0x0A;
    pkt[5] = 0x02;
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

pub fn gregorian_to_jalali(gy: i32, gm: i32, gd: i32) -> (i32, i32, i32) {
    let g_d_m = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
    let gy2 = if gm > 2 { gy + 1 } else { gy };
    let mut days = 355666
        + (365 * gy)
        + ((gy2 + 3) / 4)
        - ((gy2 + 99) / 100)
        + ((gy2 + 399) / 400)
        + gd
        + g_d_m[(gm - 1) as usize];
    let mut jy = -1595 + (33 * (days / 12053));
    days %= 12053;
    jy += 4 * (days / 1461);
    days %= 1461;
    if days > 365 {
        jy += (days - 1) / 365;
        days = (days - 1) % 365;
    }
    let (jm, jd) = if days < 186 {
        (1 + (days / 31), 1 + (days % 31))
    } else {
        (7 + ((days - 186) / 30), 1 + ((days - 186) % 30))
    };
    (jy, jm, jd)
}

pub fn build_send_time(device_id: u16) -> Vec<u8> {
    let now = Local::now();
    let (jy, jm, jd) = gregorian_to_jalali(now.year(), now.month() as i32, now.day() as i32);
    // Persian week: Saturday=1, Sunday=2, ..., Friday=7
    let dow: u8 = match now.weekday() {
        chrono::Weekday::Sat => 1,
        chrono::Weekday::Sun => 2,
        chrono::Weekday::Mon => 3,
        chrono::Weekday::Tue => 4,
        chrono::Weekday::Wed => 5,
        chrono::Weekday::Thu => 6,
        chrono::Weekday::Fri => 7,
    };
    let mut pkt = vec![0u8; 21];
    pkt[0] = 0xAB;
    pkt[1] = 0xBA;
    pkt[2..4].copy_from_slice(&21u16.to_be_bytes());
    pkt[4] = 0x06;
    pkt[5] = 0x01;
    pkt[6..8].copy_from_slice(&device_id.to_be_bytes());
    pkt[8] = ((jy / 1000) % 10) as u8;
    pkt[9] = ((jy / 100) % 10) as u8;
    pkt[10] = ((jy / 10) % 10) as u8;
    pkt[11] = (jy % 10) as u8;
    pkt[12] = ((jm / 10) % 10) as u8;
    pkt[13] = (jm % 10) as u8;
    pkt[14] = ((jd / 10) % 10) as u8;
    pkt[15] = (jd % 10) as u8;
    pkt[16] = dow;
    pkt[17] = now.hour() as u8;
    pkt[18] = now.minute() as u8;
    pkt[19] = now.second() as u8;
    pkt[20] = xor_checksum(&pkt[..20]);
    pkt
}
