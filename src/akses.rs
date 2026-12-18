use std::sync::Arc;

use axum::{
    Json,
    extract::State,
    http::{HeaderMap, HeaderValue, header},
    response::{IntoResponse, Response},
};
use serde::Deserialize;
use serde_json::json;

use crate::{
    auth::{COOKIE_DASHBOARD, COOKIE_SPRINTER, Sesi, UMUR_DASHBOARD, UMUR_SPRINTER, baca_cookie, baca_token, buat_token, cocok_pin, cookie, hash_pin},
    error::{AppError, Hasil, ok},
    gudang::{Gudang, TAB_SPRINTER},
    sheets::rentang,
    waktu::stempel,
};

pub type St = State<Arc<Gudang>>;

pub const KUNCI_DASBOR: &str = "dasbor";
pub const PIN_ADMIN: &str = "pin:admin";
pub const PIN_VIEWER: &str = "pin:viewer";

fn sesi_dari(g: &Gudang, headers: &HeaderMap, nama_cookie: &str) -> Option<Sesi> {
    let isi = headers.get(header::COOKIE)?.to_str().ok()?;
    baca_token(&g.cfg.session_secret, baca_cookie(isi, nama_cookie)?)
}

pub fn wajib_dasbor(g: &Gudang, headers: &HeaderMap) -> Hasil<Sesi> {
    sesi_dari(g, headers, COOKIE_DASHBOARD)
        .filter(|s| s.peran == "admin" || s.peran == "viewer")
        .ok_or_else(|| AppError::belum_login("Silakan masuk dulu"))
}

pub fn wajib_admin(g: &Gudang, headers: &HeaderMap) -> Hasil<Sesi> {
    let sesi = wajib_dasbor(g, headers)?;
    if sesi.peran != "admin" {
        return Err(AppError::dilarang("Hanya admin yang boleh melakukan ini"));
    }
    Ok(sesi)
}

pub fn sesi_sprinter(g: &Gudang, headers: &HeaderMap) -> Hasil<String> {
    sesi_dari(g, headers, COOKIE_SPRINTER).filter(|s| s.peran == "sprinter").map(|s| s.nama).ok_or_else(|| AppError::belum_login("Sesi habis. Silakan masuk lagi."))
}

pub async fn wajib_sprinter(g: &Gudang, headers: &HeaderMap) -> Hasil<String> {
    let nama = sesi_sprinter(g, headers)?;
    g.sprinter_aktif(&nama).await?;
    Ok(nama)
}

fn dengan_cookie(isi: Json<serde_json::Value>, nilai: String) -> Response {
    let mut res = isi.into_response();
    if let Ok(h) = HeaderValue::from_str(&nilai) {
        res.headers_mut().append(header::SET_COOKIE, h);
    }
    res
}

fn pin_angka(pin: &str, min: usize, max: usize) -> bool {
    (min..=max).contains(&pin.len()) && pin.bytes().all(|b| b.is_ascii_digit())
}

#[derive(Deserialize)]
pub struct MasukDasbor {
    pin: String,
}

pub async fn saya(State(g): St, headers: HeaderMap) -> Hasil<Json<serde_json::Value>> {
    let sesi = wajib_dasbor(&g, &headers)?;
    ok(json!({ "peran": sesi.peran, "nama": sesi.nama }))
}

pub async fn masuk(State(g): St, Json(isi): Json<MasukDasbor>) -> Hasil<Response> {
    let pin = isi.pin.trim();
    if !pin_angka(pin, 4, 12) {
        return Err(AppError::salah("PIN harus 4-12 digit angka"));
    }
    let peta = g.cek_kunci(KUNCI_DASBOR).await?;
    let pepper = &g.cfg.pin_pepper;
    let admin_cocok = match peta.get(PIN_ADMIN) {
        Some((_, tersimpan)) if !tersimpan.is_empty() => cocok_pin(pepper, "admin", pin, tersimpan),
        _ => cocok_pin(pepper, "admin", pin, &g.cfg.admin_pin_awal),
    };
    let viewer_cocok = !admin_cocok && peta.get(PIN_VIEWER).is_some_and(|(_, t)| !t.is_empty() && cocok_pin(pepper, "viewer", pin, t));
    let peran = match (admin_cocok, viewer_cocok) {
        (true, _) => "admin",
        (_, true) => "viewer",
        _ => return Err(g.gagal_masuk(&peta, KUNCI_DASBOR, 10, 10).await),
    };
    g.bersihkan_gagal(&peta, KUNCI_DASBOR).await?;
    let nama = peran.to_uppercase();
    g.catat(&nama, "LOGIN_DASHBOARD", "", "", "Masuk dashboard").await;
    let token = buat_token(&g.cfg.session_secret, peran, &nama, UMUR_DASHBOARD);
    Ok(dengan_cookie(ok(json!({ "peran": peran, "nama": nama }))?, cookie(COOKIE_DASHBOARD, &token, UMUR_DASHBOARD, g.cfg.aman)))
}

pub async fn keluar(State(g): St) -> Hasil<Response> {
    Ok(dengan_cookie(ok(true)?, cookie(COOKIE_DASHBOARD, "", 0, g.cfg.aman)))
}

#[derive(Deserialize)]
pub struct GantiPin {
    lama: Option<String>,
    baru: String,
}

pub async fn ganti_pin_admin(State(g): St, headers: HeaderMap, Json(isi): Json<GantiPin>) -> Hasil<Json<serde_json::Value>> {
    wajib_admin(&g, &headers)?;
    let lama = isi.lama.unwrap_or_default();
    let baru = isi.baru.trim();
    if !pin_angka(baru, 6, 12) {
        return Err(AppError::salah("PIN admin baru harus 6-12 digit angka"));
    }
    let peta = g.cek_kunci(KUNCI_DASBOR).await?;
    let pepper = &g.cfg.pin_pepper;
    let tersimpan = peta.get(PIN_ADMIN).map(|(_, v)| v.clone()).filter(|v| !v.is_empty()).unwrap_or_else(|| g.cfg.admin_pin_awal.clone());
    if !cocok_pin(pepper, "admin", lama.trim(), &tersimpan) {
        return Err(g.gagal_masuk(&peta, KUNCI_DASBOR, 10, 10).await);
    }
    if lama.trim() == baru {
        return Err(AppError::salah("PIN baru harus berbeda dari PIN lama"));
    }
    g.simpan_sistem(&[(PIN_ADMIN.into(), hash_pin(pepper, "admin", baru))]).await?;
    g.catat("ADMIN", "GANTI_PIN_ADMIN", "", "", "PIN admin diganti").await;
    ok(true)
}

pub async fn ganti_pin_viewer(State(g): St, headers: HeaderMap, Json(isi): Json<GantiPin>) -> Hasil<Json<serde_json::Value>> {
    wajib_admin(&g, &headers)?;
    let baru = isi.baru.trim();
    if !pin_angka(baru, 6, 12) {
        return Err(AppError::salah("PIN viewer harus 6-12 digit angka"));
    }
    g.simpan_sistem(&[(PIN_VIEWER.into(), hash_pin(&g.cfg.pin_pepper, "viewer", baru))]).await?;
    g.catat("ADMIN", "GANTI_PIN_VIEWER", "", "", "PIN viewer diganti").await;
    ok(true)
}

pub async fn nama_sprinter(State(g): St) -> Hasil<Json<serde_json::Value>> {
    let nama: Vec<String> = g.papan().await?.sprinter.iter().filter(|s| s.aktif).map(|s| s.nama.clone()).collect();
    ok(nama)
}

#[derive(Deserialize)]
pub struct MasukSprinter {
    nama: String,
    pin: String,
}

pub async fn masuk_sprinter(State(g): St, Json(isi): Json<MasukSprinter>) -> Hasil<Response> {
    let nama = isi.nama.trim().to_uppercase();
    let pin = isi.pin.trim();
    if !pin_angka(pin, 4, 4) {
        return Err(AppError::salah("PIN harus 4 digit angka"));
    }
    let sprinter = g.sprinter().await?.into_iter().find(|s| s.nama == nama).ok_or_else(|| AppError::salah("Nama sprinter tidak terdaftar"))?;
    if !sprinter.aktif {
        return Err(AppError::dilarang("Akun sprinter tidak aktif. Hubungi admin."));
    }
    let kunci = format!("sp:{nama}");
    let peta = g.cek_kunci(&kunci).await?;
    if !cocok_pin(&g.cfg.pin_pepper, &nama, pin, &sprinter.pin) {
        return Err(g.gagal_masuk(&peta, &kunci, 5, 15).await);
    }
    g.bersihkan_gagal(&peta, &kunci).await?;
    let mut tulis = vec![(rentang(TAB_SPRINTER, &format!("E{}", sprinter.baris)), vec![vec![json!(stempel())]])];
    if g.cfg.pin_hash && !sprinter.pin.starts_with("h1:") {
        tulis.push((rentang(TAB_SPRINTER, &format!("B{}", sprinter.baris)), vec![vec![json!(hash_pin(&g.cfg.pin_pepper, &nama, pin))]]));
    }
    g.sheets.tulis_banyak(tulis).await?;
    g.buang_papan();
    g.catat(&nama, "LOGIN_SPRINTER", "", "", "Login dari HP").await;
    let token = buat_token(&g.cfg.session_secret, "sprinter", &nama, UMUR_SPRINTER);
    Ok(dengan_cookie(ok(json!({ "nama": nama }))?, cookie(COOKIE_SPRINTER, &token, UMUR_SPRINTER, g.cfg.aman)))
}

pub async fn keluar_sprinter(State(g): St) -> Hasil<Response> {
    Ok(dengan_cookie(ok(true)?, cookie(COOKIE_SPRINTER, "", 0, g.cfg.aman)))
}
