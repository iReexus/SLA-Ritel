use std::{
    collections::HashMap,
    sync::LazyLock,
    time::{Duration, Instant},
};

use aes_gcm::{
    Aes256Gcm, KeyInit, Nonce,
    aead::{Aead, Payload},
};
use axum::{Json, extract::State, http::HeaderMap};
use base64::{
    Engine,
    engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD},
};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use tokio::task::JoinSet;

use crate::{
    akses::{St, wajib_admin, wajib_dasbor},
    error::{AppError, Hasil, ok},
    gudang::{Gudang, SuratJalan, normal_order},
    waktu::{epoch, epoch_wib},
};

const BASE: &str = "https://bizapi.ginee.com";
pub const KUNCI_TOKEN: &str = "ginee:token";
const SEGEL_AAD: &[u8] = b"sla-ritel:ginee-token";
const METODE_AMBIL: [&str; 2] = ["Ambil di toko", "Ambil Sendiri di Toko Offline Karawaci Tangerang"];
const UMUR_PENGAMBILAN: Duration = Duration::from_secs(10);
const TAMPIL_SETELAH_SELESAI: f64 = 15.0 * 60.0;

static HTTP: LazyLock<reqwest::Client> = LazyLock::new(|| reqwest::Client::builder().timeout(Duration::from_secs(20)).build().expect("klien http Ginee"));

#[derive(Clone, Serialize)]
pub struct Item {
    pub sku: String,
    pub nama: String,
    pub qty: f64,
    pub rak: String,
}

#[derive(Clone, Serialize)]
pub struct Pengambilan {
    id: String,
    order: String,
    konsumen: String,
    metode: String,
    masuk: f64,
    waktu: [Option<f64>; 4],
    sj: String,
    sprinter: String,
    item: Vec<Item>,
}

pub struct InfoGinee {
    pub konsumen: String,
    pub masuk: Option<f64>,
    pub selesai: Option<f64>,
    pub tanggal: Option<i64>,
    pub item: Vec<Item>,
}

fn kunci_segel(rahasia: &[u8]) -> Aes256Gcm {
    let mut h = Sha256::new();
    h.update(b"ginee-token:");
    h.update(rahasia);
    Aes256Gcm::new_from_slice(&h.finalize()).expect("kunci 32 byte")
}

pub fn segel(rahasia: &[u8], token: &str) -> String {
    let nonce: [u8; 12] = rand::random();
    let sandi = kunci_segel(rahasia)
        .encrypt(&Nonce::from(nonce), Payload { msg: token.as_bytes(), aad: SEGEL_AAD })
        .expect("enkripsi AES-GCM");
    STANDARD.encode([nonce.as_slice(), &sandi].concat())
}

pub fn buka(rahasia: &[u8], segel: &str) -> Option<String> {
    let mentah = STANDARD.decode(segel.trim()).ok()?;
    if mentah.len() < 13 {
        return None;
    }
    let (nonce, sandi) = mentah.split_at(12);
    let nonce: [u8; 12] = nonce.try_into().ok()?;
    let polos = kunci_segel(rahasia).decrypt(&Nonce::from(nonce), Payload { msg: sandi, aad: SEGEL_AAD }).ok()?;
    String::from_utf8(polos).ok()
}

fn kedaluwarsa(token: &str) -> Option<i64> {
    let isi = URL_SAFE_NO_PAD.decode(token.split('.').nth(1)?.trim_end_matches('=')).ok()?;
    serde_json::from_slice::<Value>(&isi).ok()?["exp"].as_i64()
}

pub fn token_dari(g: &Gudang, sistem: &HashMap<String, (usize, String)>) -> Option<String> {
    sistem.get(KUNCI_TOKEN).and_then(|(_, v)| buka(&g.cfg.session_secret, v))
}

async fn minta(token: &str, path: &str, badan: Value) -> Result<Value, String> {
    let res = HTTP
        .post(format!("{BASE}{path}"))
        .header("accept-language", "id")
        .bearer_auth(token)
        .header(reqwest::header::COOKIE, format!("_iam_token={token}"))
        .json(&badan)
        .send()
        .await
        .map_err(|_| "Ginee tidak bisa dihubungi".to_string())?;
    let status = res.status();
    let isi: Value = res.json().await.map_err(|_| format!("Respons Ginee tidak terbaca (HTTP {status})"))?;
    if isi["code"] != "SUCCESS" {
        return Err(format!("Ginee menolak: {}", isi["message"].as_str().unwrap_or("token kedaluwarsa atau tidak valid")));
    }
    Ok(isi["data"].clone())
}

fn rentang_waktu() -> [String; 2] {
    let akhir = Utc::now() + chrono::Duration::days(1);
    let awal = akhir - chrono::Duration::days(31);
    [awal.format("%Y-%m-%d 00:00:00").to_string(), akhir.format("%Y-%m-%d 23:59:59").to_string()]
}

pub fn pecahan_wib(detik: f64) -> f64 {
    ((detik.floor() as i64 + 7 * 3600).rem_euclid(86400)) as f64 / 86400.0
}

pub fn serial_wib(detik: f64) -> i64 {
    (detik.floor() as i64 + 7 * 3600).div_euclid(86400) + 25569
}

fn angka(v: &Value) -> Option<f64> {
    v.as_f64().or_else(|| v.as_str()?.parse().ok()).filter(|n| *n > 0.0)
}

fn teks(v: &Value) -> String {
    v.as_str().unwrap_or("").trim().to_string()
}

fn item_dari(r: &Value) -> Vec<Item> {
    r["detailList"]
        .as_array()
        .into_iter()
        .flatten()
        .map(|d| Item {
            sku: teks(&d["itemSku"]),
            nama: teks(&d["itemName"]),
            qty: angka(&d["requestNum"]).unwrap_or(0.0),
            rak: d["inventoryDTOList"].as_array().map(|a| a.iter().map(|i| teks(&i["shelfName"])).filter(|s| !s.is_empty()).collect::<Vec<_>>().join(", ")).unwrap_or_default(),
        })
        .filter(|i| !i.sku.is_empty())
        .collect()
}

fn susun_pengambilan(rekaman: &[Value], surat: &[SuratJalan], kini: f64) -> Vec<Pengambilan> {
    let sj_order: HashMap<&str, &SuratJalan> = surat.iter().rev().flat_map(|s| s.orders.iter().map(move |o| (o.as_str(), s))).collect();
    rekaman
        .iter()
        .filter(|r| r["outboundBillStatus"] != "cancel_ship")
        .filter(|r| teks(&r["logisticName"]) != METODE_AMBIL[1] || !["wait_ship", "completed_ship"].iter().any(|s| r["outboundBillStatus"] == *s))
        .filter_map(|r| {
            let masuk = angka(&r["createTime"])?.floor();
            let order = normal_order(&teks(&r["channelOrderNo"]));
            let s = sj_order.get(order.as_str());
            let jam_sj = |jam: fn(&SuratJalan) -> &str| s.and_then(|s| epoch_wib(&s.tanggal, jam(s)));
            let keluar = jam_sj(|s| &s.keluar).or_else(|| angka(&r["outboundTime"]));
            let sampai = jam_sj(|s| &s.tiba);
            let akhir = if s.is_some() { sampai } else { keluar };
            let basi = r["outboundBillStatus"] == "completed_ship" && serial_wib(masuk) != serial_wib(kini);
            if basi || akhir.is_some_and(|t| kini - t > TAMPIL_SETELAH_SELESAI) {
                return None;
            }
            Some(Pengambilan {
                id: teks(&r["outboundBillNo"]),
                konsumen: teks(&r["recipient"]),
                metode: teks(&r["logisticName"]),
                masuk,
                waktu: [Some(masuk), angka(&r["startPickingTime"]), keluar, sampai],
                sj: s.map(|s| s.sj.clone()).unwrap_or_default(),
                sprinter: s.map(|s| s.sprinter.clone()).unwrap_or_default(),
                item: item_dari(r),
                order,
            })
        })
        .collect()
}

async fn daftar_pengambilan(g: &Gudang) -> Hasil<Vec<Pengambilan>> {
    let mut simpan = g.pengambilan.lock().await;
    if let Some((waktu, daftar)) = simpan.as_ref()
        && waktu.elapsed() < UMUR_PENGAMBILAN
    {
        return Ok(daftar.clone());
    }
    let papan = g.papan().await?;
    let token = token_dari(g, &papan.sistem).ok_or_else(|| AppError::salah("Token Ginee belum diisi di Pengaturan"))?;
    let badan = json!({
        "warehouseIdList": [], "logisticNameList": METODE_AMBIL, "plateformTypeList": [], "shopIdList": [], "pickingUserIdList": [], "categoryIdList": [],
        "screenTime": "order_time", "screenTimeValues": rentang_waktu(), "current": 1, "size": 200, "sort": "desc", "sortTime": "order_time",
        "outboundBillType": "1", "userTimeZone": "UTC0",
    });
    let data = minta(&token, "/ginee-wms/outOutboundBill/list", badan).await.map_err(AppError::internal)?;
    let rekaman = data["records"].as_array().or_else(|| data["content"].as_array()).ok_or_else(|| AppError::internal("Daftar order Ginee tidak terbaca"))?;
    let daftar = susun_pengambilan(rekaman, &papan.surat, epoch() as f64);
    *simpan = Some((Instant::now(), daftar.clone()));
    Ok(daftar)
}

pub async fn pengambilan(State(g): St, headers: HeaderMap) -> Hasil<Json<Value>> {
    wajib_admin(&g, &headers)?;
    let daftar = daftar_pengambilan(&g).await?;
    ok(json!({ "pesanan": daftar, "sekarang": epoch() }))
}

pub async fn pengambilan_toko(State(g): St, headers: HeaderMap) -> Hasil<Json<Value>> {
    wajib_dasbor(&g, &headers)?;
    let daftar: Vec<Pengambilan> = daftar_pengambilan(&g).await?.into_iter().filter(|p| p.metode == METODE_AMBIL[0]).collect();
    ok(json!({ "pesanan": daftar, "sekarang": epoch() }))
}

async fn riwayat(token: String, wms: String) -> (String, Vec<Value>) {
    let data = minta(&token, "/ginee-wms/orderBill/queryOrderOperateLog", json!({ "wmsOrderNo": wms, "current": 1, "size": 50 })).await;
    (wms, data.ok().and_then(|d| d["records"].as_array().cloned()).unwrap_or_default())
}

/// Satu permintaan daftar outbound Ginee, dikelompokkan per nomor pesanan
/// (outbound yang dibatalkan dibuang).
async fn daftar_keluar(token: &str, orders: &[String]) -> Result<HashMap<String, Vec<Value>>, String> {
    let badan = json!({
        "warehouseIdList": [], "logisticNameList": [], "plateformTypeList": [], "shopIdList": [], "pickingUserIdList": [], "categoryIdList": [],
        "screenTime": "order_time", "screenTimeValues": rentang_waktu(), "bizType": "channel_order_no", "bizNoList": orders.join("\n"),
        "isSingleQry": orders.len() == 1, "current": 1, "size": (orders.len() * 2).clamp(20, 200), "sort": "asc", "sortTime": "order_time",
        "outboundBillType": "1", "userTimeZone": "UTC0",
    });
    let data = minta(token, "/ginee-wms/outOutboundBill/list", badan).await?;
    let rekaman: Vec<Value> = data["records"].as_array().or_else(|| data["content"].as_array()).cloned().unwrap_or_default();
    let mut per_order: HashMap<String, Vec<Value>> = HashMap::new();
    for r in rekaman.into_iter().filter(|r| r["outboundBillStatus"] != "cancel_ship") {
        let order = normal_order(&teks(&r["channelOrderNo"]));
        if orders.contains(&order) {
            per_order.entry(order).or_default().push(r);
        }
    }
    Ok(per_order)
}

/// Nama penerima saja: cukup satu permintaan ke Ginee, tanpa riwayat per order.
pub async fn cari_nama(token: &str, orders: &[String]) -> Result<HashMap<String, String>, String> {
    if orders.is_empty() {
        return Ok(HashMap::new());
    }
    Ok(daftar_keluar(token, orders)
        .await?
        .into_iter()
        .map(|(order, daftar)| (order, teks(&daftar[0]["recipient"])))
        .filter(|(_, nama)| !nama.is_empty())
        .collect())
}

pub async fn cari(token: &str, orders: &[String]) -> Result<HashMap<String, InfoGinee>, String> {
    if orders.is_empty() {
        return Ok(HashMap::new());
    }
    let per_order = daftar_keluar(token, orders).await?;

    let mut tugas = JoinSet::new();
    for daftar in per_order.values() {
        let wms = teks(&daftar[0]["wmsOrderNo"]);
        if !wms.is_empty() {
            tugas.spawn(riwayat(token.to_string(), wms));
        }
    }
    let mut log: HashMap<String, Vec<Value>> = HashMap::new();
    while let Some(hasil) = tugas.join_next().await {
        if let Ok((wms, rekaman)) = hasil {
            log.insert(wms, rekaman);
        }
    }

    Ok(per_order
        .into_iter()
        .map(|(order, daftar)| {
            let r = &daftar[0];
            let riwayat = log.get(&teks(&r["wmsOrderNo"])).map(Vec::as_slice).unwrap_or_default();
            let cari_log = |awalan: &str| riwayat.iter().filter(|h| teks(&h["operationLog"]).starts_with(awalan)).min_by(|a, b| angka(&a["operatingTime"]).partial_cmp(&angka(&b["operatingTime"])).unwrap_or(std::cmp::Ordering::Equal));
            let masuk = angka(&r["createTime"]).or_else(|| cari_log("Buat Pesanan").and_then(|h| angka(&h["operatingTime"])));
            let selesai = riwayat.iter().find(|h| teks(&h["operationLog"]).contains("Pengepakan selesai")).and_then(|h| angka(&h["operatingTime"])).or_else(|| angka(&r["packageTime"]));
            let item = daftar.iter().flat_map(item_dari).collect();
            let info = InfoGinee {
                konsumen: teks(&r["recipient"]),
                masuk: masuk.map(pecahan_wib),
                selesai: selesai.map(pecahan_wib),
                tanggal: angka(&r["orderTime"]).map(serial_wib),
                item,
            };
            (order, info)
        })
        .collect())
}

pub async fn cari_aman(g: &Gudang, sistem: &HashMap<String, (usize, String)>, orders: &[String]) -> (HashMap<String, InfoGinee>, Option<String>) {
    let Some(token) = token_dari(g, sistem) else {
        return (HashMap::new(), Some("Token Ginee belum diisi di Pengaturan".into()));
    };
    let hasil = tokio::time::timeout(std::time::Duration::from_secs(6), cari(&token, orders))
        .await
        .unwrap_or_else(|_| Err("Ginee tidak merespons dalam 6 detik".to_string()));
    match hasil {
        Ok(info) => (info, None),
        Err(e) => {
            tracing::warn!("lookup Ginee gagal: {e}");
            (HashMap::new(), Some(e))
        }
    }
}

fn status_token(token: Option<&str>) -> Value {
    let exp = token.and_then(kedaluwarsa);
    json!({
        "ada": token.is_some(),
        "kedaluwarsa": exp.and_then(|e| DateTime::from_timestamp(e, 0)).map(|t| t.to_rfc3339()),
        "berlaku": exp.is_some_and(|e| e > epoch()),
    })
}

pub async fn status(State(g): St, headers: HeaderMap) -> Hasil<Json<Value>> {
    wajib_admin(&g, &headers)?;
    let sistem = g.sistem().await?;
    ok(status_token(token_dari(&g, &sistem).as_deref()))
}

#[derive(Deserialize)]
pub struct SimpanToken {
    token: String,
}

pub async fn simpan(State(g): St, headers: HeaderMap, Json(isi): Json<SimpanToken>) -> Hasil<Json<Value>> {
    wajib_admin(&g, &headers)?;
    let token = isi.token.trim().trim_start_matches("Bearer ").trim();
    if token.len() > 4096 || !token.bytes().all(|b| b.is_ascii_graphic()) {
        return Err(AppError::salah("Token tidak valid"));
    }
    match kedaluwarsa(token) {
        Some(exp) if exp > epoch() => {}
        Some(_) => return Err(AppError::salah("Token sudah kedaluwarsa, ambil yang baru dari Ginee")),
        None => return Err(AppError::salah("Format token tidak dikenal. Salin nilai cookie _iam_token dari ginee.com")),
    }
    minta(token, "/ginee-wms/orderBill/logisticName", json!({})).await.map_err(AppError::salah)?;
    g.simpan_sistem(&[(KUNCI_TOKEN.into(), segel(&g.cfg.session_secret, token))]).await?;
    g.catat("ADMIN", "GANTI_TOKEN_GINEE", "", "", "Token Ginee diperbarui").await;
    ok(status_token(Some(token)))
}

#[cfg(test)]
mod uji {
    use super::*;

    #[test]
    fn segel_bolak_balik() {
        let rahasia = b"rahasia-yang-cukup-panjang-untuk-uji-0123";
        let s = segel(rahasia, "abc.def.ghi");
        assert_eq!(buka(rahasia, &s).as_deref(), Some("abc.def.ghi"));
        assert_eq!(buka(b"rahasia-lain-yang-juga-cukup-panjang-0000", &s), None);
        assert_ne!(segel(rahasia, "abc.def.ghi"), s);
    }

    #[test]
    fn pengambilan_tampil_sampai_toko() {
        let kini = epoch_wib("2026-12-31", "10:30:00").unwrap();
        assert_eq!(pecahan_wib(kini), 10.5 / 24.0);
        let rekaman = |order: &str, status: &str, menit_lalu: f64, keluar: bool| {
            let masuk = kini - menit_lalu * 60.0;
            json!({ "outboundBillNo": order, "channelOrderNo": order, "recipient": "Budi", "outboundBillStatus": status, "createTime": masuk,
                "startPickingTime": masuk + 60.0, "outboundTime": if keluar { json!(masuk + 300.0) } else { Value::Null },
                "detailList": [{ "itemSku": "A1", "itemName": "Busi", "requestNum": 2.0, "inventoryDTOList": [{ "shelfName": "R1" }] }] })
        };
        let baris = |sj: &str, orders: &str, tiba: &str, dibuat: &str| [sj, "2026-12-31", "10:05:00", "BUDI", orders, "1", "", tiba, "", dibuat].map(String::from).to_vec();
        let surat = crate::gudang::urai_sj(&[
            baris("SJ-LAMA", "103", "", "1"),
            baris("SJ-BARU", "103", "10:20:00", "2"),
            baris("SJ-JALAN", "104", "", "3"),
            baris("SJ-USAI", "105", "10:10:00", "4"),
        ]);
        let hasil = susun_pengambilan(
            &[
                rekaman("101", "picking", 5.0, false),
                rekaman("102", "wait_ship", 9.0, false),
                rekaman("103", "completed_ship", 30.0, true),
                rekaman("104", "completed_ship", 40.0, true),
                rekaman("105", "completed_ship", 40.0, true),
                rekaman("106", "completed_ship", 10.0, true),
                rekaman("107", "completed_ship", 40.0, true),
                rekaman("108", "cancel_ship", 5.0, false),
                rekaman("104", "completed_ship", 1440.0, true),
                rekaman("109", "picking", 1440.0, false),
            ],
            &surat,
            kini,
        );
        assert_eq!(hasil.iter().map(|p| p.order.as_str()).collect::<Vec<_>>(), ["101", "102", "103", "104", "106", "109"]);
        assert_eq!((hasil[0].item[0].sku.as_str(), hasil[0].item[0].qty, hasil[0].item[0].rak.as_str()), ("A1", 2.0, "R1"));
        let menit = hasil[2].waktu.map(|w| w.map(|w| ((w - hasil[2].masuk) / 60.0).round() as i64));
        assert_eq!((hasil[2].sj.as_str(), hasil[2].sprinter.as_str(), menit), ("SJ-BARU", "BUDI", [Some(0), Some(1), Some(5), Some(20)]));

        let sendiri = |order: &str, status: &str| {
            let mut r = rekaman(order, status, 5.0, false);
            r["logisticName"] = json!(METODE_AMBIL[1]);
            r
        };
        let hasil = susun_pengambilan(&[sendiri("201", "picking"), sendiri("202", "wait_ship"), sendiri("203", "completed_ship")], &surat, kini);
        assert_eq!(hasil.iter().map(|p| p.order.as_str()).collect::<Vec<_>>(), ["201"]);
    }

    #[test]
    fn waktu_ginee_ke_sheet() {
        assert!((pecahan_wib(1796723107.679) - 60307.0 / 86400.0).abs() < 1e-9);
        assert_eq!(serial_wib(1796723107.679), 46364);
    }
}
