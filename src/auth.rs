use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use hmac::{Hmac, KeyInit, Mac};
use serde::{Deserialize, Serialize};
use sha2::Sha256;
use subtle::ConstantTimeEq;

use crate::waktu::epoch;

pub const COOKIE_DASHBOARD: &str = "sla_sesi";
pub const COOKIE_SPRINTER: &str = "sla_sprinter";
pub const UMUR_DASHBOARD: i64 = 12 * 3600;
pub const UMUR_SPRINTER: i64 = 90 * 24 * 3600;

#[derive(Serialize, Deserialize, Clone)]
pub struct Sesi {
    pub peran: String,
    pub nama: String,
    pub exp: i64,
}

fn hmac(kunci: &[u8], isi: &[u8]) -> Vec<u8> {
    let mut mac = Hmac::<Sha256>::new_from_slice(kunci).expect("kunci hmac");
    mac.update(isi);
    mac.finalize().into_bytes().to_vec()
}

pub fn hash_pin(pepper: &[u8], cakupan: &str, pin: &str) -> String {
    let hasil = hmac(pepper, format!("{cakupan}:{pin}").as_bytes());
    format!("h1:{}", hasil.iter().map(|b| format!("{b:02x}")).collect::<String>())
}

pub fn cocok_pin(pepper: &[u8], cakupan: &str, pin: &str, tersimpan: &str) -> bool {
    let tersimpan = tersimpan.trim();
    if tersimpan.starts_with("h1:") {
        return hash_pin(pepper, cakupan, pin).as_bytes().ct_eq(tersimpan.as_bytes()).into();
    }
    !tersimpan.is_empty() && pin.as_bytes().ct_eq(tersimpan.as_bytes()).into()
}

pub fn pin_acak() -> String {
    format!("{:04}", rand::random_range(0..10000u32))
}

pub fn buat_token(rahasia: &[u8], peran: &str, nama: &str, umur: i64) -> String {
    let sesi = Sesi { peran: peran.into(), nama: nama.into(), exp: epoch() + umur };
    let muatan = URL_SAFE_NO_PAD.encode(serde_json::to_vec(&sesi).unwrap_or_default());
    let tanda = URL_SAFE_NO_PAD.encode(hmac(rahasia, muatan.as_bytes()));
    format!("{muatan}.{tanda}")
}

pub fn baca_token(rahasia: &[u8], token: &str) -> Option<Sesi> {
    let (muatan, tanda) = token.split_once('.')?;
    let tanda = URL_SAFE_NO_PAD.decode(tanda).ok()?;
    let mut mac = Hmac::<Sha256>::new_from_slice(rahasia).ok()?;
    mac.update(muatan.as_bytes());
    mac.verify_slice(&tanda).ok()?;
    let sesi: Sesi = serde_json::from_slice(&URL_SAFE_NO_PAD.decode(muatan).ok()?).ok()?;
    (sesi.exp > epoch()).then_some(sesi)
}

pub fn baca_cookie<'a>(header: &'a str, nama: &str) -> Option<&'a str> {
    header.split(';').filter_map(|b| b.trim().split_once('=')).find(|(k, _)| *k == nama).map(|(_, v)| v)
}

pub fn cookie(nama: &str, nilai: &str, umur: i64, aman: bool) -> String {
    format!("{nama}={nilai}; Path=/; HttpOnly; SameSite=Strict; Max-Age={umur}{}", if aman { "; Secure" } else { "" })
}

#[cfg(test)]
mod uji {
    use super::*;

    #[test]
    fn token_ditolak_jika_diubah() {
        let r = b"rahasia-uji-yang-panjangnya-cukup-32";
        let t = buat_token(r, "admin", "ADMIN", 60);
        assert_eq!(baca_token(r, &t).map(|s| s.peran), Some("admin".into()));
        let palsu = t.replacen('.', "x.", 1);
        assert!(baca_token(r, &palsu).is_none());
        assert!(baca_token(b"rahasia-lain-yang-panjangnya-cukup-32", &t).is_none());
    }

    #[test]
    fn pin_hash_dan_polos() {
        let p = b"pepper";
        let h = hash_pin(p, "RAFLY", "1234");
        assert!(cocok_pin(p, "RAFLY", "1234", &h));
        assert!(!cocok_pin(p, "PEBRI", "1234", &h));
        assert!(cocok_pin(p, "RAFLY", "1234", "1234"));
        assert!(!cocok_pin(p, "RAFLY", "", ""));
    }
}
