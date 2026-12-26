use std::collections::{HashMap, HashSet};

use axum::{
    Json,
    extract::{Path, State},
    http::HeaderMap,
};
use chrono::NaiveDate;
use serde::Deserialize;
use serde_json::{Value, json};

use crate::{
    akses::{St, sesi_sprinter, wajib_admin},
    auth::{hash_pin, pin_acak},
    dasbor::indeks_sku,
    error::{AppError, Hasil, ok},
    ginee::{InfoGinee, cari_aman, cari_nama, token_dari},
    lokasi::{AturanLokasi, PosisiTekan, Tujuan},
    gudang::{
        Gudang, MENUNGGU, SAMPAI_TOKO, SEBAGIAN, SELESAI, SuratJalan, TAB_PICKER, TAB_SISTEM, TAB_SJ, TAB_SKU, TAB_SLA, TAB_SPRINTER, aktif_di, normal_order, order_valid,
        peta_baris_order, salin_format, sel,
    },
    sheets::rentang,
    waktu::{baca_ymd, hari_ini, iso_utc, jam_sekarang, jam_tekan, nama_hari, normal_jam, pecahan_hari, serial_tanggal, ymd},
};

const MAKS_ORDER: usize = 100;
const KUNCI_SEQ: &str = "seq:sj";

fn urutan_sj(sj: &str) -> Option<u64> {
    let ekor = sj.strip_prefix("SJ-RTL-")?;
    let (tanggal, nomor) = ekor.split_once('-')?;
    (tanggal.len() == 6 && tanggal.bytes().all(|b| b.is_ascii_digit())).then_some(())?;
    nomor.parse().ok()
}

pub fn nomor_sj(tanggal: NaiveDate, urutan: u64) -> String {
    format!("SJ-RTL-{}-{urutan:03}", tanggal.format("%y%m%d"))
}

fn urutan_berikut(log: &[SuratJalan], sistem: &HashMap<String, (usize, String)>) -> u64 {
    let dari_log = log.iter().filter_map(|s| urutan_sj(&s.sj)).max().unwrap_or(0);
    let dari_sistem: u64 = sistem.get(KUNCI_SEQ).and_then(|(_, v)| v.parse().ok()).unwrap_or(0);
    dari_log.max(dari_sistem) + 1
}

fn tulisan_ginee(baris: usize, ada: Option<&Vec<String>>, info: &InfoGinee) -> Vec<(String, Vec<Vec<Value>>)> {
    let isian = [
        ('D', 3, (!info.konsumen.is_empty()).then(|| json!(info.konsumen))),
        ('G', 6, info.masuk.map(|v| json!(v))),
        ('H', 7, info.selesai.map(|v| json!(v))),
    ];
    isian
        .into_iter()
        .filter(|(_, i, _)| ada.is_none_or(|b| sel(b, *i).is_empty()))
        .filter_map(|(kolom, _, nilai)| Some((rentang(TAB_SLA, &format!("{kolom}{baris}")), vec![vec![nilai?]])))
        .collect()
}

async fn order_di_sku(g: &Gudang) -> Hasil<(Vec<String>, HashSet<String>)> {
    let (r_header, r_order) = (rentang(TAB_SKU, "A1:Z1"), rentang(TAB_SKU, "A2:A"));
    let (header, kolom_a) = tokio::try_join!(g.sheets.get(&r_header), g.sheets.get(&r_order))?;
    let header = header.into_iter().next().unwrap_or_default();
    let kolom = match indeks_sku(&header)[0] {
        Some(0) => kolom_a,
        Some(k) if k < 26 => {
            let huruf = (b'A' + k as u8) as char;
            g.sheets.get(&rentang(TAB_SKU, &format!("{huruf}2:{huruf}"))).await?
        }
        _ => Vec::new(),
    };
    let ada = kolom.iter().map(|b| normal_order(sel(b, 0))).filter(|o| !o.is_empty()).collect();
    Ok((header, ada))
}

fn baris_sku_ginee(header: &[String], ada: &HashSet<String>, info: &HashMap<String, InfoGinee>) -> Vec<Vec<Value>> {
    let indeks = indeks_sku(header);
    let lebar = header.len().max(6);
    info.iter()
        .filter(|(order, _)| !ada.contains(*order))
        .flat_map(|(order, i)| {
            i.item.iter().map(move |it| {
                let mut isi = vec![json!(""); lebar];
                let nilai = [nilai_order(order), json!(it.sku), json!(it.nama), json!(it.qty), json!(it.rak), i.tanggal.map_or(json!(""), |t| json!(t))];
                for (kolom, v) in indeks.iter().zip(nilai) {
                    if let Some(k) = kolom {
                        isi[*k] = v;
                    }
                }
                isi
            })
        })
        .collect()
}

async fn lengkapi_ginee(g: &Gudang, orders: &[String], peta: &HashMap<String, usize>) -> Hasil<HashMap<String, InfoGinee>> {
    let nomor: Vec<usize> = orders.iter().filter_map(|o| peta.get(o).copied()).collect();
    let (Some(&awal), Some(&akhir)) = (nomor.iter().min(), nomor.iter().max()) else { return Ok(HashMap::new()) };
    let (isi, (header_sku, ada_sku), sistem) = tokio::try_join!(
        async { Ok::<_, AppError>(g.sheets.get(&rentang(TAB_SLA, &format!("A{awal}:H{akhir}"))).await?) },
        order_di_sku(g),
        g.sistem()
    )?;
    let kosong = Vec::new();
    let baris: HashMap<&String, (usize, &Vec<String>)> = orders.iter().filter_map(|o| peta.get(o).map(|&n| (o, (n, isi.get(n - awal).unwrap_or(&kosong))))).collect();
    let perlu: Vec<String> = orders
        .iter()
        .filter(|o| baris.get(o).is_some_and(|(_, b)| [3, 6, 7].iter().any(|&i| sel(b, i).is_empty())) || !ada_sku.contains(*o))
        .cloned()
        .collect();
    if perlu.is_empty() {
        return Ok(HashMap::new());
    }
    let (info, galat) = cari_aman(g, &sistem, &perlu).await;
    if let Some(e) = galat {
        return Err(AppError::internal(e));
    }
    let tulisan: Vec<_> = info.iter().filter_map(|(o, i)| baris.get(o).map(|(n, b)| tulisan_ginee(*n, Some(b), i))).flatten().collect();
    let sku_baru = baris_sku_ginee(&header_sku, &ada_sku, &info);
    g.sheets.tulis_banyak(tulisan).await?;
    if !sku_baru.is_empty() {
        g.sheets.tambah(&rentang(TAB_SKU, "A:Z"), sku_baru).await?;
    }
    g.buang_sla().await;
    g.buang_sku().await;
    Ok(info)
}

#[derive(Deserialize)]
pub struct OrderGinee {
    orders: Vec<String>,
}

pub async fn ginee_order(State(g): St, headers: HeaderMap, Json(isi): Json<OrderGinee>) -> Hasil<Json<Value>> {
    wajib_admin(&g, &headers)?;
    let orders: Vec<String> = isi.orders.iter().map(|o| normal_order(o)).filter(|o| order_valid(o)).take(MAKS_ORDER).collect();
    let peta = g.baris_order().await?;
    let info = lengkapi_ginee(&g, &orders, &peta).await?;
    let item: Vec<Value> = orders
        .iter()
        .map(|o| {
            let inf = info.get(o);
            json!({ "order": o, "konsumen": inf.map_or("", |i| i.konsumen.as_str()), "qty": inf.map_or(String::new(), |i| i.item.iter().map(|t| t.qty).sum::<f64>().to_string()) })
        })
        .collect();
    let kurang: Vec<&String> = orders.iter().filter(|o| info.get(*o).is_none_or(|i| i.masuk.is_none() || i.selesai.is_none() || i.konsumen.is_empty())).collect();
    ok(json!({ "item": item, "kurang": kurang }))
}

/// Nama konsumen dari Ginee untuk nopes yang sedang diketik di Input Order,
/// sebelum surat jalan disimpan. Hanya membaca; tidak menulis ke sheet.
pub async fn konsumen_order(State(g): St, headers: HeaderMap, Json(isi): Json<OrderGinee>) -> Hasil<Json<Value>> {
    wajib_admin(&g, &headers)?;
    let orders: Vec<String> = isi.orders.iter().map(|o| normal_order(o)).filter(|o| order_valid(o)).take(MAKS_ORDER).collect();
    if orders.is_empty() {
        return ok(json!({ "nama": {} }));
    }
    let sistem = g.sistem().await?;
    let token = token_dari(&g, &sistem).ok_or_else(|| AppError::salah("Token Ginee belum diisi di Pengaturan"))?;
    let nama = tokio::time::timeout(std::time::Duration::from_secs(6), cari_nama(&token, &orders))
        .await
        .unwrap_or_else(|_| Err("Ginee tidak merespons dalam 6 detik".to_string()))
        .map_err(AppError::internal)?;
    ok(json!({ "nama": nama }))
}

fn nilai_order(order: &str) -> Value {
    match order.parse::<u64>() {
        Ok(n) if order.len() <= 15 && !order.starts_with('0') => json!(n),
        _ => json!(order),
    }
}

/// Susun kembali baris dari beberapa kolom yang dibaca terpisah (batchGet).
/// `posisi[i]` = indeks kolom tujuan untuk `kolom[i]`; sel lain kosong.
fn gabung_kolom(kolom: &[Vec<Vec<String>>], posisi: &[usize]) -> Vec<Vec<String>> {
    let tinggi = kolom.iter().map(Vec::len).max().unwrap_or(0);
    let lebar = posisi.iter().max().map_or(0, |m| m + 1);
    (0..tinggi)
        .map(|i| {
            let mut baris = vec![String::new(); lebar];
            for (k, &p) in kolom.iter().zip(posisi) {
                if let Some(nilai) = k.get(i).and_then(|b| b.first()) {
                    baris[p] = nilai.clone();
                }
            }
            baris
        })
        .collect()
}

pub async fn ringkas(State(g): St, headers: HeaderMap) -> Hasil<Json<Value>> {
    wajib_admin(&g, &headers)?;
    let papan = g.papan().await?;
    let (log, sprinter) = (&papan.surat, &papan.sprinter);
    let urutan = urutan_berikut(log, &papan.sistem);
    let menunggu: Vec<&SuratJalan> = log.iter().filter(|s| s.status == MENUNGGU || s.status == SEBAGIAN).take(50).collect();
    let riwayat: Vec<&SuratJalan> = log.iter().take(150).collect();
    let daftar: Vec<Value> = sprinter
        .iter()
        .map(|s| json!({ "nama": s.nama, "aktif": s.aktif, "hp": s.hp, "login": s.login, "pinBawaan": s.pin == "1234" }))
        .collect();
    ok(json!({
        "menunggu": menunggu,
        "riwayat": riwayat,
        "sprinter": daftar,
        "sjBerikut": nomor_sj(hari_ini(), urutan),
        "urutan": urutan,
        "sekarang": jam_sekarang(),
        "hariIni": ymd(hari_ini()),
    }))
}

/// Pemisah nama di kolom picker saat satu order dikerjakan beberapa picker.
/// Nama picker di Master_Picker tidak boleh berisi koma, jadi aman dipakai.
const PEMISAH_PICKER: &str = ", ";
const MAKS_PICKER: usize = 10;

/// Rapikan isi picker: pecah di koma, rapikan spasi, huruf besar, buang ganda,
/// lalu gabung lagi dengan ", ". Satu nama tetap tersimpan apa adanya.
fn gabung_picker(isi: &str) -> String {
    let mut nama: Vec<String> = Vec::new();
    for n in isi.split(',').map(|n| n.split_whitespace().collect::<Vec<_>>().join(" ").to_uppercase()) {
        if !n.is_empty() && !nama.contains(&n) {
            nama.push(n);
        }
    }
    nama.join(PEMISAH_PICKER)
}

fn picker_valid(gabungan: &str) -> bool {
    let nama: Vec<&str> = gabungan.split(PEMISAH_PICKER).collect();
    !gabungan.is_empty() && nama.len() <= MAKS_PICKER && nama.iter().all(|n| n.chars().count() <= 60)
}

#[derive(Deserialize)]
pub struct KirimOrder {
    tanggal: String,
    sprinter: String,
    orders: Vec<String>,
    #[serde(default)]
    picker: Vec<String>,
}

pub async fn kirim_order(State(g): St, headers: HeaderMap, Json(isi): Json<KirimOrder>) -> Hasil<Json<Value>> {
    wajib_admin(&g, &headers)?;
    let tanggal = baca_ymd(&isi.tanggal).ok_or_else(|| AppError::salah("Tanggal tidak valid"))?;
    let sprinter = isi.sprinter.trim().to_uppercase();
    if isi.picker.len() != isi.orders.len() {
        return Err(AppError::salah("Picker wajib diisi untuk setiap order"));
    }
    let (orders, picker): (Vec<String>, Vec<String>) = isi
        .orders
        .iter()
        .zip(&isi.picker)
        .map(|(o, p)| (normal_order(o), gabung_picker(p)))
        .filter(|(o, _)| !o.is_empty())
        .unzip();
    if picker.iter().any(|p| !picker_valid(p)) {
        return Err(AppError::salah(format!("Picker wajib diisi untuk setiap order (maks {MAKS_PICKER} nama, tiap nama maks 60 karakter)")));
    }
    if orders.is_empty() {
        return Err(AppError::salah("Belum ada nomor pesanan"));
    }
    if orders.len() > MAKS_ORDER {
        return Err(AppError::salah(format!("Maksimal {MAKS_ORDER} order per surat jalan")));
    }
    let salah: Vec<&String> = orders.iter().filter(|o| !order_valid(o)).collect();
    if !salah.is_empty() {
        return Err(AppError::salah(format!("Nomor pesanan tidak valid: {}", salah.iter().map(|s| s.as_str()).collect::<Vec<_>>().join(", "))));
    }

    let _kunci = g.kunci_tulis.lock().await;
    // Satu batchGet untuk Log_SuratJalan, Master_Sprinter, _Sistem dan kolom A, C
    // "data sla" (bukan A:J penuh), berjalan paralel dengan info tab. Kolom J (sprinter)
    // hanya dibaca untuk baris yang ganda, supaya simpan tidak membaca 1 kolom penuh lagi.
    let kolom_sla = [rentang(TAB_SLA, "A1:A"), rentang(TAB_SLA, "C1:C")];
    let ((papan, kolom), info) = tokio::try_join!(g.papan_segar(&kolom_sla), async { g.sheets.info_tab().await.map_err(AppError::from) })?;
    let (daftar_sprinter, log, sistem) = (&papan.sprinter, &papan.surat, &papan.sistem);
    let tabel = gabung_kolom(&kolom, &[0, 2]);
    if !daftar_sprinter.iter().any(|s| s.nama == sprinter && s.aktif) {
        return Err(AppError::salah("Sprinter tidak terdaftar atau tidak aktif"));
    }

    let sj_order: HashMap<&str, &SuratJalan> = log.iter().flat_map(|s| s.orders.iter().map(move |o| (o.as_str(), s))).collect();
    // Nomor baris sheet (mulai 1) per order.
    let di_sheet: HashMap<String, (usize, &Vec<String>)> =
        tabel.iter().enumerate().skip(1).map(|(i, b)| (normal_order(sel(b, 2)), (i + 1, b))).filter(|(o, _)| !o.is_empty()).collect();
    let mut terlihat = HashSet::new();
    let mut dobel = Vec::new();
    let mut tanpa_log = Vec::new();
    for o in &orders {
        if !terlihat.insert(o.as_str()) {
            dobel.push(json!({ "order": o, "alasan": "Ganda di input ini" }));
        } else if let Some(&(baris, b)) = di_sheet.get(o) {
            match sj_order.get(o.as_str()) {
                Some(s) => dobel.push(json!({ "order": o, "alasan": "Sudah tercatat", "sj": s.sj, "tanggal": s.tanggal, "sprinter": s.sprinter })),
                None => {
                    tanpa_log.push((dobel.len(), baris));
                    dobel.push(json!({ "order": o, "alasan": "Sudah ada di data sla", "tanggal": sel(b, 0), "sprinter": "" }));
                }
            }
        }
    }
    if !tanpa_log.is_empty() {
        // Sprinter hanya dibaca kalau memang ada order ganda yang tidak tercatat di log.
        let rentang_j: Vec<String> = tanpa_log.iter().map(|(_, baris)| rentang(TAB_SLA, &format!("J{baris}"))).collect();
        if let Ok(isi) = g.sheets.get_banyak(&rentang_j).await {
            for ((posisi, _), nilai) in tanpa_log.iter().zip(isi) {
                dobel[*posisi]["sprinter"] = json!(nilai.first().map(|b| sel(b, 0)).unwrap_or(""));
            }
        }
    }
    if !dobel.is_empty() {
        return ok(json!({ "duplikat": dobel }));
    }

    let urutan = urutan_berikut(log, sistem);
    let sj = nomor_sj(tanggal, urutan);
    let keluar = jam_sekarang();
    let hari = nama_hari(tanggal);
    let serial = serial_tanggal(tanggal);
    let pecahan = pecahan_hari(&keluar);
    let dibuat = iso_utc();

    let terakhir = tabel.iter().rposition(|b| !sel(b, 0).is_empty() || !sel(b, 2).is_empty()).map_or(1, |i| i + 1);
    let mulai = terakhir + 1;
    let akhir = terakhir + orders.len();
    let baris_sj_baru = log.iter().map(|s| s.baris).max().unwrap_or(1) + 1;
    let (sheet_id, _) = tokio::try_join!(g.pastikan_baris(&info, TAB_SLA, akhir), g.pastikan_baris(&info, TAB_SJ, baris_sj_baru))?;
    let mut tulisan = vec![
        (rentang(TAB_SLA, &format!("A{mulai}:C{akhir}")), orders.iter().map(|o| vec![json!(serial), json!(hari), nilai_order(o)]).collect()),
        (rentang(TAB_SLA, &format!("I{mulai}:J{akhir}")), orders.iter().map(|_| vec![json!(pecahan), json!(sprinter)]).collect()),
        (rentang(TAB_SLA, &format!("L{mulai}:L{akhir}")), picker.iter().map(|p| vec![json!(p)]).collect()),
        (rentang(TAB_SLA, &format!("U{mulai}:U{akhir}")), orders.iter().map(|_| vec![json!(sj)]).collect()),
    ];
    let seq_baru = match sistem.get(KUNCI_SEQ) {
        Some((baris, _)) => {
            tulisan.push((rentang(TAB_SISTEM, &format!("B{baris}")), vec![vec![json!(urutan.to_string())]]));
            None
        }
        None => Some(vec![vec![json!(KUNCI_SEQ), json!(urutan.to_string())]]),
    };
    let daftar_order = orders.join(",");
    tulisan.push((
        rentang(TAB_SJ, &format!("A{baris_sj_baru}:J{baris_sj_baru}")),
        vec![vec![json!(sj), json!(ymd(tanggal)), json!(keluar), json!(sprinter), json!(daftar_order), json!(orders.len()), json!(MENUNGGU), json!(""), json!(""), json!(dibuat)]],
    ));
    let rentang_sistem = rentang(TAB_SISTEM, "A:B");
    let detail_log = format!("Batch {} order · keluar {keluar}", orders.len());
    let (simpan_hasil, format_hasil, seq_hasil, ()) = tokio::join!(
        g.sheets.tulis_banyak(tulisan),
        async {
            if terakhir >= 2 { g.sheets.struktur(vec![salin_format(sheet_id, terakhir, mulai, akhir, 21)]).await } else { Ok(()) }
        },
        async {
            match seq_baru {
                Some(baris) => g.sheets.tambah(&rentang_sistem, baris).await,
                None => Ok(()),
            }
        },
        g.catat("ADMIN", "INPUT_ORDER", &sj, &daftar_order, &detail_log),
    );
    g.buang_papan();
    simpan_hasil?;
    g.buang_sla().await;
    g.buang_sku().await;
    if let Err(e) = format_hasil {
        tracing::warn!("gagal menyalin format: {e}");
    }
    seq_hasil?;

    let surat = SuratJalan {
        baris: 0,
        sj: sj.clone(),
        tanggal: ymd(tanggal),
        keluar: keluar.clone(),
        sprinter,
        orders: orders.clone(),
        jumlah: orders.len(),
        status: MENUNGGU.into(),
        tiba: String::new(),
        kembali: String::new(),
        dibuat,
    };
    let item: Vec<Value> = orders.iter().map(|o| json!({ "order": o, "konsumen": "", "qty": "" })).collect();
    ok(json!({ "sj": sj, "keluar": keluar, "jumlah": orders.len(), "surat": surat, "item": item }))
}

pub async fn daftar_picker(State(g): St, headers: HeaderMap) -> Hasil<Json<Value>> {
    wajib_admin(&g, &headers)?;
    ok(json!(nama_picker(&g).await?))
}

async fn nama_picker(g: &Gudang) -> Hasil<Vec<String>> {
    if g.sheets.info_tab().await?.contains_key(TAB_PICKER) {
        let baris = g.sheets.get(&rentang(TAB_PICKER, "A2:A")).await?;
        return Ok(baris.iter().map(|b| sel(b, 0).to_uppercase()).filter(|n| !n.is_empty()).collect());
    }
    let tabel = g.sla().await?;
    let mut hitung: HashMap<String, usize> = HashMap::new();
    for b in tabel.iter().skip(1).rev().take(3000) {
        let nama = sel(b, 11).to_uppercase();
        if !nama.is_empty() && nama != "-" {
            *hitung.entry(nama).or_default() += 1;
        }
    }
    let mut nama: Vec<(String, usize)> = hitung.into_iter().collect();
    nama.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
    let nama: Vec<String> = nama.into_iter().map(|(n, _)| n).collect();
    g.sheets
        .struktur(vec![json!({ "addSheet": { "properties": { "title": TAB_PICKER, "gridProperties": { "rowCount": 500, "columnCount": 1 } } } })])
        .await?;
    let mut isi = vec![vec![json!("Nama Picker")]];
    isi.extend(nama.iter().map(|n| vec![json!(n)]));
    g.sheets.tulis_banyak(vec![(rentang(TAB_PICKER, &format!("A1:A{}", isi.len())), isi)]).await?;
    Ok(nama)
}

fn nama_bersih(nama: &str) -> Option<String> {
    let nama = nama.split_whitespace().collect::<Vec<_>>().join(" ").to_uppercase();
    let boleh = nama.chars().all(|c| c.is_alphanumeric() || matches!(c, ' ' | '.' | '\'' | '-'));
    (boleh && nama.chars().next().is_some_and(char::is_alphanumeric) && nama.chars().count() <= 30).then_some(nama)
}

#[derive(Deserialize)]
pub struct UbahPicker {
    nama: String,
    #[serde(default)]
    hapus: bool,
    baru: Option<String>,
}

pub async fn ubah_picker(State(g): St, headers: HeaderMap, Json(isi): Json<UbahPicker>) -> Hasil<Json<Value>> {
    wajib_admin(&g, &headers)?;
    let nama = nama_bersih(&isi.nama).ok_or_else(|| AppError::salah("Nama hanya huruf, angka, spasi, titik, maksimal 30 karakter"))?;
    let _kunci = g.kunci_tulis.lock().await;
    let mut daftar = nama_picker(&g).await?;
    let lama = daftar.len();
    let ganti = match isi.baru.as_deref() {
        Some(b) => Some(nama_bersih(b).ok_or_else(|| AppError::salah("Nama baru hanya huruf, angka, spasi, titik, maksimal 30 karakter"))?),
        None => None,
    };
    if let Some(baru) = &ganti {
        if baru != &nama && daftar.contains(baru) {
            return Err(AppError::salah("Nama picker sudah ada"));
        }
        let posisi = daftar.iter().position(|n| n == &nama).ok_or_else(|| AppError::tidak_ada("Picker tidak ditemukan"))?;
        daftar[posisi] = baru.clone();
    } else if isi.hapus {
        daftar.retain(|n| n != &nama);
        if daftar.len() == lama {
            return Err(AppError::tidak_ada("Picker tidak ditemukan"));
        }
    } else {
        if daftar.contains(&nama) {
            return Err(AppError::salah("Nama picker sudah ada"));
        }
        daftar.push(nama.clone());
    }
    let mut kolom: Vec<Vec<Value>> = daftar.iter().map(|n| vec![json!(n)]).collect();
    kolom.extend(std::iter::repeat_with(|| vec![json!("")]).take(lama.saturating_sub(daftar.len()).max(1)));
    g.sheets.tulis_banyak(vec![(rentang(TAB_PICKER, &format!("A2:A{}", kolom.len() + 1)), kolom)]).await?;
    match &ganti {
        Some(baru) => g.catat("ADMIN", "UBAH_PICKER", "", "", &format!("{nama} -> {baru}")).await,
        None => g.catat("ADMIN", if isi.hapus { "HAPUS_PICKER" } else { "TAMBAH_PICKER" }, "", "", &nama).await,
    }
    ok(json!(daftar))
}

pub async fn detail_sj(State(g): St, headers: HeaderMap, Path(sj): Path<String>) -> Hasil<Json<Value>> {
    wajib_admin(&g, &headers)?;
    let (papan, tabel) = tokio::try_join!(g.papan(), g.sla())?;
    let surat = papan.surat.iter().find(|s| s.sj == sj.trim()).cloned().ok_or_else(|| AppError::tidak_ada("Surat jalan tidak ditemukan"))?;
    let peta: HashMap<String, &Vec<String>> = tabel.iter().skip(1).map(|b| (normal_order(sel(b, 2)), b)).collect();
    let item: Vec<Value> = surat
        .orders
        .iter()
        .map(|o| {
            let b = peta.get(o);
            json!({ "order": o, "konsumen": b.map(|b| sel(b, 3)).unwrap_or(""), "qty": b.map(|b| sel(b, 4)).unwrap_or(""), "picker": b.map(|b| sel(b, 11)).unwrap_or("") })
        })
        .collect();
    ok(json!({ "surat": surat, "item": item }))
}

#[derive(Deserialize)]
pub struct EditOrder {
    sj: String,
    orders: Vec<String>,
    /// Picker untuk order yang ditambah. Kosong (klien lama) = salin dari order pertama.
    #[serde(default)]
    picker: Option<String>,
    /// Picker per nomor pesanan yang ditambah. Diutamakan di atas `picker`.
    #[serde(default, rename = "pickerOrder")]
    picker_order: HashMap<String, String>,
    /// Sprinter baru untuk surat jalan ini. Kosong = tetap.
    #[serde(default)]
    sprinter: Option<String>,
    #[serde(default)]
    tiba: Option<String>,
    #[serde(default)]
    kembali: Option<String>,
}

struct JamSj {
    tiba: String,
    kembali: String,
    status: String,
    berubah: bool,
}

fn jam_edit(keluar: &str, tiba_lama: &str, kembali_lama: &str, status_lama: &str, tiba_masuk: Option<&str>, kembali_masuk: Option<&str>) -> Result<JamSj, String> {
    let tiba_lama = normal_jam(tiba_lama).unwrap_or_else(|| tiba_lama.trim().to_string());
    let kembali_lama = normal_jam(kembali_lama).unwrap_or_else(|| kembali_lama.trim().to_string());
    let pilih = |baru: Option<&str>, lama: String| match baru.map(str::trim).filter(|j| !j.is_empty()) {
        Some(j) => normal_jam(j).ok_or_else(|| "Format jam harus HH:MM atau HH:MM:SS".to_string()),
        None => Ok(lama),
    };
    let tiba = pilih(tiba_masuk, tiba_lama.clone())?;
    let kembali = pilih(kembali_masuk, kembali_lama.clone())?;
    let berubah = tiba != tiba_lama || kembali != kembali_lama;
    if !berubah {
        return Ok(JamSj { tiba, kembali, status: status_lama.to_string(), berubah });
    }
    if !kembali.is_empty() && tiba.is_empty() {
        return Err("Isi jam sampai toko dulu sebelum jam sampai gudang".to_string());
    }
    if let Some(keluar) = normal_jam(keluar)
        && !tiba.is_empty()
        && tiba < keluar
    {
        return Err("Jam sampai toko tidak boleh lebih awal dari jam keluar".to_string());
    }
    if !tiba.is_empty() && !kembali.is_empty() && kembali < tiba {
        return Err("Jam sampai gudang tidak boleh lebih awal dari jam sampai toko".to_string());
    }
    let status = if !kembali.is_empty() { SELESAI } else if !tiba.is_empty() { SAMPAI_TOKO } else { status_lama };
    Ok(JamSj { tiba, kembali, status: status.to_string(), berubah })
}

/// Jam keluar baru saat nopes ditambah lewat Edit: barang baru keluar bersama
/// nopes tambahan, jadi jam keluar SJ ikut jam simpan. `None` = jam keluar tetap,
/// yaitu bila tidak ada nopes baru, sprinter sudah sampai toko (nopes tambahan
/// hanya koreksi), SJ bukan hari ini, atau jam toko yang diisi lebih awal dari
/// jam simpan (jam keluar tidak boleh melewati jam sampai).
fn keluar_tambahan(ada_tambahan: bool, sj_hari_ini: bool, keluar_lama: &str, tiba_lama: &str, tiba_baru: &str, sekarang: &str) -> Option<String> {
    let boleh = ada_tambahan
        && sj_hari_ini
        && tiba_lama.trim().is_empty()
        && (tiba_baru.is_empty() || tiba_baru >= sekarang)
        && normal_jam(keluar_lama).is_none_or(|lama| lama.as_str() < sekarang);
    boleh.then(|| sekarang.to_string())
}

/// Picker yang ditulis untuk order baru hasil edit. Order lama tidak disentuh.
fn picker_tambahan(pilihan: Option<&str>, salinan: impl FnOnce() -> String) -> Result<String, String> {
    match pilihan {
        Some(p) => {
            let p = gabung_picker(p);
            if picker_valid(&p) {
                Ok(p)
            } else {
                Err(format!("Pilih picker untuk order yang ditambah (maks {MAKS_PICKER} nama, tiap nama maks 60 karakter)"))
            }
        }
        None => Ok(salinan()),
    }
}

fn selisih_edit(lama: &[String], baru: &[String]) -> Result<(Vec<String>, Vec<String>), String> {
    if baru.is_empty() {
        return Err("Minimal 1 nomor pesanan".into());
    }
    if baru.len() > MAKS_ORDER {
        return Err(format!("Maksimal {MAKS_ORDER} order per surat jalan"));
    }
    if let Some(o) = baru.iter().find(|o| !order_valid(o)) {
        return Err(format!("Nomor pesanan tidak valid: {o}"));
    }
    let mut terlihat = HashSet::new();
    if let Some(o) = baru.iter().find(|o| !terlihat.insert(o.as_str())) {
        return Err(format!("Nomor pesanan ganda: {o}"));
    }
    let hapus = lama.iter().filter(|o| !baru.contains(o)).cloned().collect();
    let tambah = baru.iter().filter(|o| !lama.contains(o)).cloned().collect();
    Ok((hapus, tambah))
}

pub async fn edit_order(State(g): St, headers: HeaderMap, Json(isi): Json<EditOrder>) -> Hasil<Json<Value>> {
    wajib_admin(&g, &headers)?;
    let baru: Vec<String> = isi.orders.iter().map(|o| normal_order(o)).filter(|o| !o.is_empty()).collect();
    let _kunci = g.kunci_tulis.lock().await;
    let (log, daftar_sprinter, tabel, info) = tokio::try_join!(
        g.surat_jalan(),
        g.sprinter(),
        async { Ok::<_, AppError>(g.sheets.get(&rentang(TAB_SLA, "A1:L")).await?) },
        async { g.sheets.info_tab().await.map_err(AppError::from) },
    )?;
    let s = log.iter().find(|s| s.sj == isi.sj.trim()).ok_or_else(|| AppError::tidak_ada("Surat jalan tidak ditemukan"))?;
    let (hapus, tambah) = selisih_edit(&s.orders, &baru).map_err(AppError::salah)?;
    let sprinter = match isi.sprinter.as_deref().map(str::trim).filter(|n| !n.is_empty()) {
        Some(n) => nama_bersih(n).ok_or_else(|| AppError::salah("Nama sprinter hanya huruf, angka, spasi, titik, maksimal 30 karakter"))?,
        None => s.sprinter.clone(),
    };
    let ganti_sprinter = sprinter != s.sprinter;
    if ganti_sprinter && !daftar_sprinter.iter().any(|x| x.nama == sprinter && x.aktif) {
        return Err(AppError::salah("Sprinter tidak ditemukan atau tidak aktif"));
    }
    let jam = jam_edit(&s.keluar, &s.tiba, &s.kembali, &s.status, isi.tiba.as_deref(), isi.kembali.as_deref()).map_err(AppError::salah)?;
    let ganti_jam = jam.berubah;
    if hapus.is_empty() && tambah.is_empty() && !ganti_sprinter && !ganti_jam {
        return ok(json!({ "ditambah": 0, "dihapus": 0 }));
    }
    let peta: HashMap<String, usize> = tabel.iter().enumerate().skip(1).map(|(i, b)| (normal_order(sel(b, 2)), i + 1)).filter(|(o, _)| !o.is_empty()).collect();
    if let Some(o) = tambah.iter().find(|o| peta.contains_key(*o)) {
        return Err(AppError::salah(format!("Nomor pesanan {o} sudah tercatat di data")));
    }
    let tanggal = baca_ymd(&s.tanggal).ok_or_else(|| AppError::internal(format!("tanggal {} tidak valid", s.sj)))?;
    let keluar_baru = keluar_tambahan(!tambah.is_empty(), tanggal == hari_ini(), &s.keluar, &s.tiba, &jam.tiba, &jam_sekarang());
    let keluar = keluar_baru.as_deref().unwrap_or(&s.keluar);
    let per_order: HashMap<String, &str> = isi.picker_order.iter().map(|(o, p)| (normal_order(o), p.as_str())).collect();
    let salinan = || s.orders.iter().filter_map(|o| peta.get(o)).map(|&n| sel(&tabel[n - 1], 11).trim()).find(|p| !p.is_empty()).unwrap_or("-").to_string();
    let picker: Vec<String> = tambah
        .iter()
        .map(|o| picker_tambahan(per_order.get(o).copied().or(isi.picker.as_deref()), salinan).map_err(|e| AppError::salah(format!("{e} ({o})"))))
        .collect::<Result<_, _>>()?;
    let mut baris_hapus: Vec<usize> = hapus.iter().filter_map(|o| peta.get(o).copied()).collect();
    baris_hapus.sort_unstable_by(|a, b| b.cmp(a));

    let terakhir = tabel.iter().rposition(|b| !sel(b, 0).is_empty() || !sel(b, 2).is_empty()).map_or(1, |i| i + 1);
    let (mulai, akhir) = (terakhir + 1, terakhir + tambah.len());
    let sheet_id = g.pastikan_baris(&info, TAB_SLA, akhir).await?;
    let mut tulis = Vec::new();
    if !tambah.is_empty() {
        let n = tambah.len();
        let kolom = |isi: Value| vec![vec![isi]; n];
        tulis.push((rentang(TAB_SLA, &format!("A{mulai}:C{akhir}")), tambah.iter().map(|o| vec![json!(serial_tanggal(tanggal)), json!(nama_hari(tanggal)), nilai_order(o)]).collect()));
        tulis.push((rentang(TAB_SLA, &format!("I{mulai}:J{akhir}")), vec![vec![json!(pecahan_hari(keluar)), json!(sprinter)]; n]));
        tulis.push((rentang(TAB_SLA, &format!("L{mulai}:L{akhir}")), picker.iter().map(|p| vec![json!(p)]).collect()));
        tulis.push((rentang(TAB_SLA, &format!("U{mulai}:U{akhir}")), kolom(json!(s.sj))));
        if !jam.tiba.is_empty() {
            tulis.push((rentang(TAB_SLA, &format!("K{mulai}:K{akhir}")), kolom(json!(pecahan_hari(&jam.tiba)))));
        }
        if !jam.kembali.is_empty() {
            tulis.push((rentang(TAB_SLA, &format!("S{mulai}:S{akhir}")), kolom(json!(pecahan_hari(&jam.kembali)))));
        }
    }
    if keluar_baru.is_some() {
        tulis.extend(kolom_order(&peta, &baru, 'I', pecahan_hari(keluar)));
        tulis.push((rentang(TAB_SJ, &format!("C{}", s.baris)), vec![vec![json!(keluar)]]));
    }
    if ganti_sprinter {
        for o in &baru {
            if let Some(&b) = peta.get(o) {
                tulis.push((rentang(TAB_SLA, &format!("J{b}")), vec![vec![json!(sprinter)]]));
            }
        }
        tulis.push((rentang(TAB_SJ, &format!("D{}", s.baris)), vec![vec![json!(sprinter)]]));
    }
    if ganti_jam {
        for o in &baru {
            if let Some(&b) = peta.get(o) {
                if !jam.tiba.is_empty() {
                    tulis.push((rentang(TAB_SLA, &format!("K{b}")), vec![vec![json!(pecahan_hari(&jam.tiba))]]));
                }
                if !jam.kembali.is_empty() {
                    tulis.push((rentang(TAB_SLA, &format!("S{b}")), vec![vec![json!(pecahan_hari(&jam.kembali))]]));
                }
            }
        }
        tulis.push((rentang(TAB_SJ, &format!("G{}:I{}", s.baris, s.baris)), vec![vec![json!(jam.status), json!(jam.tiba), json!(jam.kembali)]]));
    }
    let daftar = baru.join(",");
    tulis.push((rentang(TAB_SJ, &format!("E{0}:F{0}", s.baris)), vec![vec![json!(daftar), json!(baru.len())]]));
    g.sheets.tulis_banyak(tulis).await?;
    g.buang_papan();

    let mut struktur = Vec::new();
    if !tambah.is_empty() && terakhir >= 2 {
        struktur.push(salin_format(sheet_id, terakhir, mulai, akhir, 21));
    }
    struktur.extend(baris_hapus.iter().map(|&b| json!({ "deleteDimension": { "range": { "sheetId": sheet_id, "dimension": "ROWS", "startIndex": b - 1, "endIndex": b } } })));
    if !struktur.is_empty() {
        g.sheets.struktur(struktur).await?;
    }
    g.buang_sla().await;
    let mut detail = format!("tambah: {} · hapus: {}", if tambah.is_empty() { "-".into() } else { tambah.join(",") }, if hapus.is_empty() { "-".into() } else { hapus.join(",") });
    if keluar_baru.is_some() {
        detail.push_str(&format!(" · keluar: {} -> {keluar}", if s.keluar.is_empty() { "-" } else { &s.keluar }));
    }
    if !tambah.is_empty() || !hapus.is_empty() {
        g.catat("ADMIN", "EDIT_ORDER", &s.sj, &daftar, &detail).await;
    }
    if ganti_sprinter {
        g.catat("ADMIN", "EDIT_SPRINTER_SJ", &s.sj, &daftar, &format!("{} -> {}", s.sprinter, sprinter)).await;
    }
    if ganti_jam {
        let tampil = |jam: &str| if jam.is_empty() { "-".to_string() } else { jam.to_string() };
        g.catat("ADMIN", "EDIT_JAM_SJ", &s.sj, &daftar, &format!("toko: {} -> {} · gudang: {} -> {}", tampil(&s.tiba), tampil(&jam.tiba), tampil(&s.kembali), tampil(&jam.kembali))).await;
    }
    // Data Ginee (konsumen, jam picker, SKU) untuk order hasil edit diambil halaman
    // Input Order lewat /api/admin/order/ginee sesudah simpan, apa pun status SJ-nya.
    ok(json!({ "ditambah": tambah.len(), "dihapus": hapus.len() }))
}

#[derive(Deserialize)]
pub struct UbahSprinter {
    nama: String,
    aktif: Option<bool>,
}

pub async fn set_aktif(State(g): St, headers: HeaderMap, Json(isi): Json<UbahSprinter>) -> Hasil<Json<Value>> {
    wajib_admin(&g, &headers)?;
    let aktif = isi.aktif.ok_or_else(|| AppError::salah("Status aktif wajib diisi"))?;
    let nama = isi.nama.trim().to_uppercase();
    let s = g.sprinter().await?.into_iter().find(|s| s.nama == nama).ok_or_else(|| AppError::tidak_ada("Sprinter tidak ditemukan"))?;
    g.sheets.tulis_banyak(vec![(rentang(TAB_SPRINTER, &format!("C{}", s.baris)), vec![vec![json!(if aktif { "Ya" } else { "Tidak" })]])]).await?;
    g.buang_papan();
    g.catat("ADMIN", "SET_AKTIF_SPRINTER", "", "", &format!("{nama} -> {}", if aktif { "Ya" } else { "Tidak" })).await;
    ok(true)
}

pub async fn reset_pin(State(g): St, headers: HeaderMap, Json(isi): Json<UbahSprinter>) -> Hasil<Json<Value>> {
    wajib_admin(&g, &headers)?;
    let nama = isi.nama.trim().to_uppercase();
    let s = g.sprinter().await?.into_iter().find(|s| s.nama == nama).ok_or_else(|| AppError::tidak_ada("Sprinter tidak ditemukan"))?;
    let pin = pin_acak();
    let simpan = if g.cfg.pin_hash { hash_pin(&g.cfg.pin_pepper, &nama, &pin) } else { pin.clone() };
    g.sheets.tulis_banyak(vec![(rentang(TAB_SPRINTER, &format!("B{}", s.baris)), vec![vec![json!(simpan)]])]).await?;
    g.buang_papan();
    g.simpan_sistem(&[(format!("gagal:sp:{nama}"), "0".into()), (format!("kunci:sp:{nama}"), "0".into())]).await?;
    g.catat("ADMIN", "RESET_PIN_SPRINTER", "", "", &nama).await;
    ok(json!({ "nama": nama, "pin": pin }))
}

pub async fn tambah_sprinter(State(g): St, headers: HeaderMap, Json(isi): Json<UbahSprinter>) -> Hasil<Json<Value>> {
    wajib_admin(&g, &headers)?;
    let nama = nama_bersih(&isi.nama).ok_or_else(|| AppError::salah("Nama hanya huruf, angka, spasi, titik, maksimal 30 karakter"))?;
    let _kunci = g.kunci_tulis.lock().await;
    if g.sprinter().await?.iter().any(|s| s.nama == nama) {
        return Err(AppError::salah("Nama sprinter sudah ada"));
    }
    let pin = pin_acak();
    let simpan = if g.cfg.pin_hash { hash_pin(&g.cfg.pin_pepper, &nama, &pin) } else { pin.clone() };
    g.sheets.tambah(&rentang(TAB_SPRINTER, "A:C"), vec![vec![json!(nama), json!(simpan), json!("Ya")]]).await?;
    g.buang_papan();
    g.catat("ADMIN", "TAMBAH_SPRINTER", "", "", &nama).await;
    ok(json!({ "nama": nama, "pin": pin }))
}

#[derive(Deserialize)]
pub struct EditSprinter {
    nama: String,
    baru: String,
    #[serde(default)]
    hp: String,
}

fn hp_bersih(hp: &str) -> Option<String> {
    let hp = hp.trim();
    (hp.chars().count() <= 20 && hp.chars().all(|c| c.is_ascii_digit() || matches!(c, '+' | ' ' | '-'))).then(|| hp.to_string())
}

pub async fn ubah_sprinter(State(g): St, headers: HeaderMap, Json(isi): Json<EditSprinter>) -> Hasil<Json<Value>> {
    wajib_admin(&g, &headers)?;
    let nama = isi.nama.trim().to_uppercase();
    let baru = nama_bersih(&isi.baru).ok_or_else(|| AppError::salah("Nama hanya huruf, angka, spasi, titik, maksimal 30 karakter"))?;
    let hp = hp_bersih(&isi.hp).ok_or_else(|| AppError::salah("No HP hanya angka, maksimal 20 karakter"))?;
    let _kunci = g.kunci_tulis.lock().await;
    let (daftar, log) = tokio::try_join!(g.sprinter(), g.surat_jalan())?;
    if baru != nama && daftar.iter().any(|s| s.nama == baru) {
        return Err(AppError::salah("Nama sprinter sudah ada"));
    }
    let s = daftar.into_iter().find(|s| s.nama == nama).ok_or_else(|| AppError::tidak_ada("Sprinter tidak ditemukan"))?;
    let mut tulis = vec![(rentang(TAB_SPRINTER, &format!("D{}", s.baris)), vec![vec![json!(hp)]])];
    let mut pin = None;
    if baru != nama {
        if log.iter().any(|j| j.sprinter == nama && j.status != SELESAI) {
            return Err(AppError::salah("Sprinter masih membawa surat jalan yang belum selesai, nama belum bisa diganti"));
        }
        let acak = pin_acak();
        let simpan = if g.cfg.pin_hash { hash_pin(&g.cfg.pin_pepper, &baru, &acak) } else { acak.clone() };
        tulis.push((rentang(TAB_SPRINTER, &format!("A{0}:B{0}", s.baris)), vec![vec![json!(baru), json!(simpan)]]));
        pin = Some(acak);
    }
    g.sheets.tulis_banyak(tulis).await?;
    g.buang_papan();
    g.catat("ADMIN", "UBAH_SPRINTER", "", "", &format!("{nama} -> {baru}, hp {hp}")).await;
    ok(json!({ "nama": baru, "pin": pin }))
}

pub async fn hapus_sprinter(State(g): St, headers: HeaderMap, Json(isi): Json<UbahSprinter>) -> Hasil<Json<Value>> {
    wajib_admin(&g, &headers)?;
    let nama = isi.nama.trim().to_uppercase();
    let _kunci = g.kunci_tulis.lock().await;
    let (daftar, log) = tokio::try_join!(g.sprinter(), g.surat_jalan())?;
    let s = daftar.into_iter().find(|s| s.nama == nama).ok_or_else(|| AppError::tidak_ada("Sprinter tidak ditemukan"))?;
    if log.iter().any(|j| j.sprinter == nama && j.status != SELESAI) {
        return Err(AppError::salah("Sprinter masih membawa surat jalan yang belum selesai"));
    }
    g.sheets.tulis_banyak(vec![(rentang(TAB_SPRINTER, &format!("A{0}:E{0}", s.baris)), vec![vec![json!(""); 5]])]).await?;
    g.buang_papan();
    g.catat("ADMIN", "HAPUS_SPRINTER", "", "", &nama).await;
    ok(true)
}

pub async fn tugas(State(g): St, headers: HeaderMap) -> Hasil<Json<Value>> {
    let nama = sesi_sprinter(&g, &headers)?;
    let papan = g.papan().await?;
    aktif_di(&papan.sprinter, &nama)?;
    let mut tugas: Vec<Value> = papan.surat.iter().filter(|s| s.sprinter == nama && s.status != SELESAI).map(json_tugas).collect();
    tugas.reverse();
    let lokasi = g.cfg.lokasi.as_ref().map(AturanLokasi::json);
    ok(json!({ "nama": nama, "tugas": tugas, "sekarang": jam_sekarang(), "lokasi": lokasi }))
}

fn json_tugas(s: &SuratJalan) -> Value {
    json!({
        "sj": s.sj, "tanggal": s.tanggal, "keluar": s.keluar, "orders": s.orders, "jumlah": s.jumlah,
        "status": if s.status == SAMPAI_TOKO { "arrived" } else { "waiting" }, "tiba": s.tiba, "dibuat": s.dibuat,
    })
}

pub async fn riwayat(State(g): St, headers: HeaderMap) -> Hasil<Json<Value>> {
    let nama = sesi_sprinter(&g, &headers)?;
    let papan = g.papan().await?;
    aktif_di(&papan.sprinter, &nama)?;
    let riwayat: Vec<Value> = papan
        .surat
        .iter()
        .filter(|s| s.sprinter == nama && s.status == SELESAI)
        .map(|s| {
            json!({
                "sj": s.sj, "tanggal": s.tanggal, "keluar": s.keluar, "jumlah": s.jumlah,
                "tiba": s.tiba, "kembali": s.kembali,
            })
        })
        .collect();
    ok(json!({ "nama": nama, "riwayat": riwayat }))
}

#[derive(Deserialize)]
pub struct AksiSj {
    sj: String,
    jam: Option<String>,
    /// Klien baru melengkapi data Ginee lewat /api/sprinter/ginee sesudah simpan,
    /// jadi Sampai Gudang tidak perlu menunggu Ginee. Klien lama tidak mengirim ini.
    #[serde(default, rename = "gineeTerpisah")]
    ginee_terpisah: bool,
    /// Posisi HP saat tombol ditekan (klien sejak cek lokasi). Klien lama tidak mengirim ini.
    #[serde(default)]
    lokasi: Option<PosisiTekan>,
}

/// Nilai lokasi tekan terhadap titik tujuan. `Ok(keterangan untuk log)` atau galat untuk sprinter.
fn cek_lokasi(g: &Gudang, tujuan: Tujuan, posisi: Option<PosisiTekan>) -> Hasil<String> {
    match &g.cfg.lokasi {
        None => Ok(String::new()),
        Some(aturan) => aturan.periksa(tujuan, posisi).map(|k| format!(" · {k}")).map_err(AppError::salah),
    }
}

/// Baca segar surat jalan milik sprinter ini + kolom C "data sla" dalam satu request.
async fn sj_dan_baris(g: &Gudang, nama: &str, sj: &str) -> Hasil<(SuratJalan, HashMap<String, usize>)> {
    let (papan, kolom) = g.papan_segar(&[rentang(TAB_SLA, "C1:C")]).await?;
    aktif_di(&papan.sprinter, nama)?;
    let s = papan
        .surat
        .iter()
        .find(|s| s.sj == sj.trim() && s.sprinter == nama)
        .cloned()
        .ok_or_else(|| AppError::tidak_ada("Surat jalan tidak ditemukan untuk akun ini"))?;
    Ok((s, peta_baris_order(kolom.first().map_or(&[][..], |k| k.as_slice()))))
}

fn kolom_order(peta: &HashMap<String, usize>, orders: &[String], kolom: char, pecahan: f64) -> Vec<(String, Vec<Vec<Value>>)> {
    orders.iter().filter_map(|o| peta.get(o)).map(|baris| (rentang(TAB_SLA, &format!("{kolom}{baris}")), vec![vec![json!(pecahan)]])).collect()
}

pub async fn sampai_toko(State(g): St, headers: HeaderMap, Json(isi): Json<AksiSj>) -> Hasil<Json<Value>> {
    let nama = sesi_sprinter(&g, &headers)?;
    let _kunci = g.kunci_tulis.lock().await;
    let (s, peta) = sj_dan_baris(&g, &nama, &isi.sj).await?;
    if !s.tiba.is_empty() || s.status == SAMPAI_TOKO || s.status == SELESAI {
        return ok(json!({ "sudah": true, "jam": s.tiba }));
    }
    let ket_lokasi = cek_lokasi(&g, Tujuan::Toko, isi.lokasi)?;
    // Klien baru mengirim jam saat tombol ditekan, supaya tekan yang baru terkirim
    // setelah sinyal kembali tetap tercatat di jam aslinya.
    let jam = jam_tekan(isi.jam.as_deref(), &s.keluar, &jam_sekarang());
    let mut tulis = kolom_order(&peta, &s.orders, 'K', pecahan_hari(&jam));
    let ditulis = tulis.len();
    tulis.push((rentang(TAB_SJ, &format!("G{0}:H{0}", s.baris)), vec![vec![json!(SAMPAI_TOKO), json!(jam)]]));
    let (detail, daftar) = (format!("{ditulis} order · jam {jam}{ket_lokasi}"), s.orders.join(","));
    let (hasil, ()) = tokio::join!(g.sheets.tulis_banyak(tulis), g.catat(&nama, "SAMPAI_TOKO", &s.sj, &daftar, &detail));
    g.buang_papan();
    hasil?;
    g.buang_sla().await;
    ok(json!({ "sudah": false, "jam": jam }))
}

pub async fn sampai_gudang(State(g): St, headers: HeaderMap, Json(isi): Json<AksiSj>) -> Hasil<Json<Value>> {
    let nama = sesi_sprinter(&g, &headers)?;
    isi.jam.as_deref().and_then(normal_jam).ok_or_else(|| AppError::salah("Format jam harus HH:MM atau HH:MM:SS"))?;
    let (s, peta, jam) = {
        let _kunci = g.kunci_tulis.lock().await;
        let (s, peta) = sj_dan_baris(&g, &nama, &isi.sj).await?;
        if s.status == SELESAI {
            return ok(json!({ "sudah": true, "jam": s.kembali }));
        }
        if s.tiba.is_empty() {
            return Err(AppError::salah("Tandai Sampai Toko dulu sebelum Sampai Gudang"));
        }
        let ket_lokasi = cek_lokasi(&g, Tujuan::Gudang, isi.lokasi)?;
        let jam = jam_tekan(isi.jam.as_deref(), &s.tiba, &jam_sekarang());
        let mut tulis = kolom_order(&peta, &s.orders, 'S', pecahan_hari(&jam));
        let ditulis = tulis.len();
        tulis.push((rentang(TAB_SJ, &format!("G{0}", s.baris)), vec![vec![json!(SELESAI)]]));
        tulis.push((rentang(TAB_SJ, &format!("I{0}", s.baris)), vec![vec![json!(jam)]]));
        let (detail, daftar) = (format!("{ditulis} order · jam {jam}{ket_lokasi}"), s.orders.join(","));
        let (hasil, ()) = tokio::join!(g.sheets.tulis_banyak(tulis), g.catat(&nama, "SAMPAI_GUDANG", &s.sj, &daftar, &detail));
        g.buang_papan();
        hasil?;
        g.buang_sla().await;
        (s, peta, jam)
    };
    // Klien lama: tetap lengkapi Ginee di sini seperti sebelumnya (di luar kunci tulis).
    if !isi.ginee_terpisah
        && let Err(e) = lengkapi_ginee(&g, &s.orders, &peta).await
    {
        tracing::warn!("gagal melengkapi data Ginee untuk {}: {}", s.sj, e.pesan);
    }
    ok(json!({ "sudah": false, "jam": jam }))
}

/// Dipanggil HP sprinter di latar belakang sesudah Sampai Gudang tersimpan.
pub async fn ginee_sprinter(State(g): St, headers: HeaderMap, Json(isi): Json<AksiSj>) -> Hasil<Json<Value>> {
    let nama = sesi_sprinter(&g, &headers)?;
    let (s, peta) = sj_dan_baris(&g, &nama, &isi.sj).await?;
    if s.status != SELESAI {
        return Err(AppError::salah("Surat jalan belum Sampai Gudang"));
    }
    let info = lengkapi_ginee(&g, &s.orders, &peta).await?;
    ok(json!({ "dilengkapi": info.len() }))
}

#[cfg(test)]
mod uji {
    use super::*;

    #[test]
    fn gabung_kolom_sejajar() {
        let t = |v: &[&[&str]]| v.iter().map(|b| b.iter().map(|x| x.to_string()).collect::<Vec<_>>()).collect::<Vec<_>>();
        let a = t(&[&["Tanggal"], &["46000"], &[], &["46001"]]);
        let c = t(&[&["Order"], &["111"], &["222"]]);
        let j = t(&[&["Sprinter"], &[""], &["BUDI"], &[], &["ANA"]]);
        let hasil = gabung_kolom(&[a, c, j], &[0, 2, 9]);
        assert_eq!(hasil.len(), 5);
        assert_eq!(hasil[0].len(), 10);
        assert_eq!((sel(&hasil[1], 0), sel(&hasil[1], 2), sel(&hasil[1], 9)), ("46000", "111", ""));
        assert_eq!((sel(&hasil[2], 0), sel(&hasil[2], 2), sel(&hasil[2], 9)), ("", "222", "BUDI"));
        assert_eq!((sel(&hasil[3], 0), sel(&hasil[3], 2)), ("46001", ""));
        assert_eq!(hasil.iter().rposition(|b| !sel(b, 0).is_empty() || !sel(b, 2).is_empty()), Some(3));
        assert!(gabung_kolom(&[], &[]).is_empty());
    }

    #[test]
    fn nama_bersih_saring() {
        assert_eq!(nama_bersih("  budi   santoso "), Some("BUDI SANTOSO".into()));
        assert_eq!(nama_bersih("=HYPERLINK(1)"), None);
        assert_eq!(nama_bersih(""), None);
        assert_eq!(nama_bersih(&"A".repeat(31)), None);
        assert_eq!(hp_bersih(" 0812-3456 "), Some("0812-3456".into()));
        assert_eq!(hp_bersih("=1+1"), None);
    }

    #[test]
    fn edit_order_tambah_hapus() {
        let lama = vec!["111".to_string(), "222".to_string()];
        let (hapus, tambah) = selisih_edit(&lama, &["111".into(), "333".into(), "444".into()]).unwrap();
        assert_eq!((hapus, tambah), (vec!["222".to_string()], vec!["333".to_string(), "444".to_string()]));
        assert_eq!(selisih_edit(&lama, &["222".into()]).unwrap(), (vec!["111".to_string()], vec![]));
        assert!(selisih_edit(&lama, &[]).is_err());
        assert!(selisih_edit(&lama, &["111".into(), "111".into()]).is_err());
        assert!(selisih_edit(&lama, &["ab".into()]).is_err());
    }

    #[test]
    fn nomor_sj_dan_urutan() {
        let t = NaiveDate::from_ymd_opt(2026, 12, 10).unwrap();
        assert_eq!(nomor_sj(t, 1), "SJ-RTL-261210-001");
        assert_eq!(urutan_sj("SJ-RTL-261210-042"), Some(42));
        assert_eq!(urutan_sj("SJ-RTL-26121-042"), None);
    }

    #[test]
    fn jam_edit_sj() {
        let jam = jam_edit("13:18:23", "", "", MENUNGGU, Some("13:25"), None).unwrap();
        assert_eq!((jam.tiba.as_str(), jam.kembali.as_str(), jam.status.as_str(), jam.berubah), ("13:25:00", "", SAMPAI_TOKO, true));
        let jam = jam_edit("13:18:23", "13:25:00", "", SAMPAI_TOKO, None, Some("13:40:05")).unwrap();
        assert_eq!((jam.tiba.as_str(), jam.kembali.as_str(), jam.status.as_str(), jam.berubah), ("13:25:00", "13:40:05", SELESAI, true));
        let jam = jam_edit("13:18:23", "13:25:44", "13:25:46", SELESAI, None, None).unwrap();
        assert_eq!((jam.tiba.as_str(), jam.kembali.as_str(), jam.status.as_str(), jam.berubah), ("13:25:44", "13:25:46", SELESAI, false));
        let jam = jam_edit("13:18:23", "13:25:44", "13:25:46", SELESAI, Some("13:20"), Some("13:30")).unwrap();
        assert_eq!((jam.tiba.as_str(), jam.kembali.as_str(), jam.status.as_str(), jam.berubah), ("13:20:00", "13:30:00", SELESAI, true));
        let jam = jam_edit("13:18:23", "13:25:44", "", SAMPAI_TOKO, None, Some("")).unwrap();
        assert_eq!((jam.tiba.as_str(), jam.kembali.as_str(), jam.status.as_str(), jam.berubah), ("13:25:44", "", SAMPAI_TOKO, false));
        let jam = jam_edit("13:18:23", "", "", MENUNGGU, Some("13:25"), Some("13:40")).unwrap();
        assert_eq!((jam.tiba.as_str(), jam.kembali.as_str(), jam.status.as_str()), ("13:25:00", "13:40:00", SELESAI));
    }

    #[test]
    fn jam_edit_sj_validasi() {
        assert!(jam_edit("13:18:23", "", "", MENUNGGU, Some("25:00"), None).is_err());
        assert!(jam_edit("13:18:23", "", "", MENUNGGU, None, Some("13:30")).is_err());
        assert!(jam_edit("13:18:23", "", "", MENUNGGU, Some("13:10"), None).is_err());
        assert!(jam_edit("13:18:23", "13:25", "", SAMPAI_TOKO, Some("13:20"), Some("13:19")).is_err());
        assert!(jam_edit("13:18:23", "13:25", "13:30", SELESAI, Some("13:31"), None).is_err());
        let koreksi = jam_edit("13:18:23", "13:25:44", "13:25:46", SELESAI, Some("13:20"), None).unwrap();
        assert_eq!((koreksi.tiba.as_str(), koreksi.kembali.as_str(), koreksi.status.as_str(), koreksi.berubah), ("13:20:00", "13:25:46", SELESAI, true));
        let telat = jam_edit("13:18:23", "13:25:00", "", SAMPAI_TOKO, Some("14:00"), None).unwrap();
        assert_eq!((telat.tiba.as_str(), telat.status.as_str(), telat.berubah), ("14:00:00", SAMPAI_TOKO, true));
        let tetap = jam_edit("13:18:23", "bukan-jam", "", MENUNGGU, None, None).unwrap();
        assert_eq!((tetap.tiba.as_str(), tetap.berubah), ("bukan-jam", false));
    }

    #[test]
    fn keluar_ikut_nopes_tambahan() {
        let baru = |ada, hari_ini, tiba_lama, tiba_baru| keluar_tambahan(ada, hari_ini, "15:57:51", tiba_lama, tiba_baru, "16:00:28");
        assert_eq!(baru(true, true, "", ""), Some("16:00:28".to_string()));
        assert_eq!(baru(true, true, "", "16:05:00"), Some("16:00:28".to_string()));
        // Hanya hapus nopes, ganti sprinter, atau ganti jam.
        assert_eq!(baru(false, true, "", ""), None);
        // Sudah sampai toko, atau jam toko yang diisi lebih awal dari jam simpan.
        assert_eq!(baru(true, true, "15:59:00", "15:59:00"), None);
        assert_eq!(baru(true, true, "", "15:59:00"), None);
        // Surat jalan hari lain, atau jam keluar tersimpan sudah lebih akhir.
        assert_eq!(baru(true, false, "", ""), None);
        assert_eq!(keluar_tambahan(true, true, "16:10:00", "", "", "16:00:28"), None);
        assert_eq!(keluar_tambahan(true, true, "", "", "", "16:00:28"), Some("16:00:28".to_string()));
    }

    #[test]
    fn order_ke_nilai_sheet() {
        assert_eq!(nilai_order("260801123"), json!(260801123u64));
        assert_eq!(nilai_order("0123"), json!("0123"));
        assert_eq!(nilai_order("1234567890123456"), json!("1234567890123456"));
    }

    #[test]
    fn picker_banyak_nama() {
        assert_eq!(gabung_picker("  aditya ragil  saputra "), "ADITYA RAGIL SAPUTRA");
        assert_eq!(gabung_picker("Muhsin, juma ,MUHSIN,, "), "MUHSIN, JUMA");
        assert_eq!(gabung_picker(" , "), "");
        assert!(picker_valid("MUHSIN, JUMA"));
        assert!(!picker_valid(""));
        assert!(!picker_valid(&(0..11).map(|i| format!("P{i}")).collect::<Vec<_>>().join(", ")));
        assert!(!picker_valid(&"A".repeat(61)));
    }

    #[test]
    fn picker_order_tambahan_edit() {
        let salin = || "LAMA".to_string();
        assert_eq!(picker_tambahan(Some(" muhsin ,juma"), salin), Ok("MUHSIN, JUMA".to_string()));
        assert_eq!(picker_tambahan(None, salin), Ok("LAMA".to_string()));
        assert!(picker_tambahan(Some(" , "), salin).is_err());
        assert!(picker_tambahan(Some(&"A".repeat(61)), salin).is_err());
    }
}
