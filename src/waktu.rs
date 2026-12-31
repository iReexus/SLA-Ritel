use chrono::{DateTime, Datelike, FixedOffset, NaiveDate, Timelike, Utc};

pub const HARI: [&str; 7] = ["MINGGU", "SENIN", "SELASA", "RABU", "KAMIS", "JUMAT", "SABTU"];

pub fn epoch() -> i64 {
    Utc::now().timestamp()
}

pub fn sekarang() -> DateTime<FixedOffset> {
    Utc::now().with_timezone(&FixedOffset::east_opt(7 * 3600).expect("offset WIB"))
}

pub fn hari_ini() -> NaiveDate {
    sekarang().date_naive()
}

pub fn jam_sekarang() -> String {
    let t = sekarang();
    format!("{:02}:{:02}:{:02}", t.hour(), t.minute(), t.second())
}

pub fn stempel() -> String {
    sekarang().format("%d/%m/%Y %H:%M:%S").to_string()
}

pub fn iso_utc() -> String {
    Utc::now().format("%Y-%m-%dT%H:%M:%S%.3fZ").to_string()
}

pub fn serial_sekarang() -> f64 {
    let t = sekarang();
    let tanggal = serial_tanggal(t.date_naive()) as f64;
    tanggal + (t.num_seconds_from_midnight() as f64) / 86400.0
}

pub fn baca_ymd(teks: &str) -> Option<NaiveDate> {
    let teks = teks.trim();
    if teks.len() != 10 {
        return None;
    }
    NaiveDate::parse_from_str(teks, "%Y-%m-%d").ok()
}

pub fn ymd(tanggal: NaiveDate) -> String {
    tanggal.format("%Y-%m-%d").to_string()
}

pub fn nama_hari(tanggal: NaiveDate) -> &'static str {
    HARI[tanggal.weekday().num_days_from_sunday() as usize]
}

pub fn serial_tanggal(tanggal: NaiveDate) -> i64 {
    let dasar = NaiveDate::from_ymd_opt(1899, 12, 30).expect("tanggal dasar");
    (tanggal - dasar).num_days()
}

pub fn normal_jam(teks: &str) -> Option<String> {
    let bagian: Vec<&str> = teks.trim().split(':').collect();
    if !(2..=3).contains(&bagian.len()) || bagian.iter().any(|b| b.is_empty() || b.len() > 2 || !b.bytes().all(|c| c.is_ascii_digit())) {
        return None;
    }
    if bagian[1].len() != 2 || bagian.get(2).is_some_and(|d| d.len() != 2) {
        return None;
    }
    let j: u32 = bagian[0].parse().ok()?;
    let m: u32 = bagian[1].parse().ok()?;
    let d: u32 = bagian.get(2).map_or(Some(0), |d| d.parse().ok())?;
    (j <= 23 && m <= 59 && d <= 59).then(|| format!("{j:02}:{m:02}:{d:02}"))
}

/// Jam tekan dari HP sprinter (bisa terkirim terlambat karena sinyal), dipakai hanya bila
/// masuk akal: tidak sebelum `batas_bawah` (jam keluar / sampai toko) dan tidak lewat jam
/// server lebih dari 1 menit. Selain itu pakai jam server `sekarang`.
pub fn jam_tekan(kiriman: Option<&str>, batas_bawah: &str, sekarang: &str) -> String {
    let detik = |jam: &str| normal_jam(jam).map(|j| (pecahan_hari(&j) * 86400.0).round() as i64);
    match (kiriman.and_then(normal_jam), detik(sekarang)) {
        (Some(jam), Some(kini)) => {
            let d = detik(&jam).unwrap_or(i64::MAX);
            let bawah = detik(batas_bawah).unwrap_or(0);
            if d >= bawah && d <= kini + 60 { jam } else { sekarang.to_string() }
        }
        _ => sekarang.to_string(),
    }
}

pub fn epoch_wib(tanggal: &str, jam: &str) -> Option<f64> {
    let hari = serial_tanggal(baca_ymd(tanggal)?) - 25569;
    Some((hari as f64 + pecahan_hari(&normal_jam(jam)?)) * 86400.0 - 7.0 * 3600.0)
}

pub fn pecahan_hari(jam: &str) -> f64 {
    let p: Vec<f64> = jam.split(':').map(|x| x.parse().unwrap_or(0.0)).collect();
    (p[0] * 3600.0 + p[1] * 60.0 + p.get(2).copied().unwrap_or(0.0)) / 86400.0
}

#[cfg(test)]
mod uji {
    use super::*;

    #[test]
    fn jam_tekan_dibatasi() {
        assert_eq!(jam_tekan(Some("16:44:10"), "16:38:09", "16:52:39"), "16:44:10");
        assert_eq!(jam_tekan(Some("16:30"), "16:38:09", "16:52:39"), "16:52:39");
        assert_eq!(jam_tekan(Some("16:53:30"), "16:38:09", "16:52:39"), "16:53:30");
        assert_eq!(jam_tekan(Some("16:55:00"), "16:38:09", "16:52:39"), "16:52:39");
        assert_eq!(jam_tekan(Some("jam"), "16:38:09", "16:52:39"), "16:52:39");
        assert_eq!(jam_tekan(None, "16:38:09", "16:52:39"), "16:52:39");
        assert_eq!(jam_tekan(Some("16:40:00"), "", "16:52:39"), "16:40:00");
    }

    #[test]
    fn jam_dinormalkan() {
        assert_eq!(normal_jam("8:05").as_deref(), Some("08:05:00"));
        assert_eq!(normal_jam("13:25:51").as_deref(), Some("13:25:51"));
        assert_eq!(normal_jam("24:00"), None);
        assert_eq!(normal_jam("8:5"), None);
        assert_eq!(normal_jam("ab:cd"), None);
    }

    #[test]
    fn serial_cocok_dengan_sheets() {
        let t = NaiveDate::from_ymd_opt(2026, 8, 1).unwrap();
        assert_eq!(serial_tanggal(t), 46235);
        assert_eq!(nama_hari(t), "SABTU");
        assert!((pecahan_hari("12:00:00") - 0.5).abs() < 1e-9);
    }
}
