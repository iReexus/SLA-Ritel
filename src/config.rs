use std::{env, fs};

use base64::{Engine, engine::general_purpose::STANDARD};

use crate::lokasi::AturanLokasi;

pub struct Config {
    pub service_account_json: String,
    pub sheet_id: String,
    pub session_secret: Vec<u8>,
    pub pin_pepper: Vec<u8>,
    pub admin_pin_awal: String,
    pub aman: bool,
    pub pin_hash: bool,
    /// Batas lokasi tombol sprinter; `None` bila dimatikan (`CEK_LOKASI=0`).
    pub lokasi: Option<AturanLokasi>,
}

fn muat_env_lokal() {
    let Ok(isi) = fs::read_to_string(".env") else { return };
    for baris in isi.lines() {
        let Some((kunci, nilai)) = baris.split_once('=') else { continue };
        let kunci = kunci.trim();
        if kunci.is_empty() || kunci.starts_with('#') || env::var_os(kunci).is_some() {
            continue;
        }
        unsafe { env::set_var(kunci, nilai.trim()) };
    }
}

fn wajib(kunci: &str) -> Result<String, String> {
    env::var(kunci).ok().map(|v| v.trim().to_string()).filter(|v| !v.is_empty()).ok_or_else(|| format!("Environment variable belum diisi: {kunci}"))
}

fn rahasia(kunci: &str) -> Result<Vec<u8>, String> {
    let nilai = wajib(kunci)?;
    if nilai.len() < 32 {
        return Err(format!("{kunci} minimal 32 karakter"));
    }
    Ok(nilai.into_bytes())
}

impl Config {
    pub fn muat() -> Result<Self, String> {
        muat_env_lokal();
        let mentah = wajib("GOOGLE_SERVICE_ACCOUNT_JSON")?.trim().to_string();
        let service_account_json = if mentah.starts_with('{') {
            mentah
        } else {
            let padat: String = mentah.chars().filter(|c| !c.is_whitespace() && *c != '"' && *c != '\'').collect();
            String::from_utf8(STANDARD.decode(&padat).map_err(|_| "GOOGLE_SERVICE_ACCOUNT_JSON bukan JSON atau base64 yang valid")?)
                .map_err(|_| "GOOGLE_SERVICE_ACCOUNT_JSON bukan UTF-8")?
        };
        let admin_pin_awal = wajib("ADMIN_PIN_AWAL")?;
        if !admin_pin_awal.chars().all(|c| c.is_ascii_digit()) || !(6..=12).contains(&admin_pin_awal.len()) {
            return Err("ADMIN_PIN_AWAL harus 6-12 digit angka".into());
        }
        Ok(Self {
            service_account_json,
            sheet_id: wajib("SHEET_ID")?,
            session_secret: rahasia("SESSION_SECRET")?,
            pin_pepper: rahasia("PIN_PEPPER")?,
            admin_pin_awal,
            aman: env::var("VERCEL").is_ok() || env::var("COOKIE_SECURE").is_ok_and(|v| v == "1"),
            pin_hash: env::var("PIN_HASH").is_ok_and(|v| v == "1"),
            lokasi: AturanLokasi::dari_env()?,
        })
    }
}
