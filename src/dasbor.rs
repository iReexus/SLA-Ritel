use std::{
    collections::{BTreeMap, HashSet},
    io::Cursor,
};

use axum::{
    Json,
    extract::{Multipart, Path, Query, State},
    http::HeaderMap,
};
use calamine::{Data, DataType, Reader, open_workbook_auto_from_rs};
use serde::Deserialize;
use serde_json::{Value, json};

use crate::{
    akses::{St, wajib_admin, wajib_dasbor},
    error::{AppError, Hasil, ok},
    gudang::{TAB_SKU, normal_order, sel},
    sheets::rentang,
};

pub fn kunci_bulan(tanggal: &str) -> Option<String> {
    let t = tanggal.trim();
    let t = t.split_whitespace().next()?;
    let bagian: Vec<&str> = t.split(['/', '-']).collect();
    if bagian.len() != 3 {
        return None;
    }
    let (tahun, bulan) = if bagian[0].len() == 4 { (bagian[0], bagian[1]) } else { (bagian[2], bagian[1]) };
    let tahun: u32 = tahun.parse().ok()?;
    let bulan: u32 = bulan.parse().ok()?;
    ((2000..=2100).contains(&tahun) && (1..=12).contains(&bulan)).then(|| format!("{tahun:04}-{bulan:02}"))
}

fn lengkap(baris: &[String]) -> bool {
    let terisi = |i: usize| {
        let t = sel(baris, i).trim();
        !t.is_empty() && t != "-"
    };
    let sprinter = sel(baris, 9).trim().to_uppercase();
    !sel(baris, 2).trim().is_empty()
        && sel(baris, 8).contains(':')
        && sel(baris, 10).contains(':')
        && (12..=15).all(terisi)
        && sprinter != "GUDANG"
        && sprinter != "BESOK"
}

pub async fn daftar_bulan(State(g): St, headers: HeaderMap) -> Hasil<Json<Value>> {
    wajib_dasbor(&g, &headers)?;
    let tabel = g.sla().await?;
    let mut hitung: BTreeMap<String, usize> = BTreeMap::new();
    for baris in tabel.iter().skip(1) {
        if !lengkap(baris) {
            continue;
        }
        if let Some(k) = kunci_bulan(sel(baris, 0)) {
            *hitung.entry(k).or_default() += 1;
        }
    }
    let daftar: Vec<Value> = hitung.into_iter().rev().map(|(bulan, jumlah)| json!({ "bulan": bulan, "jumlah": jumlah })).collect();
    ok(daftar)
}

#[derive(Deserialize)]
pub struct QueryBulan {
    bulan: String,
}

pub async fn data_bulan(State(g): St, headers: HeaderMap, Query(q): Query<QueryBulan>) -> Hasil<Json<Value>> {
    wajib_dasbor(&g, &headers)?;
    let bulan = kunci_bulan(&format!("{}-01", q.bulan.trim())).ok_or_else(|| AppError::salah("Format bulan harus YYYY-MM"))?;
    let tabel = g.sla().await?;
    let header = tabel.first().cloned().unwrap_or_default();
    let baris: Vec<&Vec<String>> = tabel.iter().skip(1).filter(|b| kunci_bulan(sel(b, 0)).as_deref() == Some(bulan.as_str())).collect();
    ok(json!({ "bulan": bulan, "header": header, "baris": baris }))
}

pub fn indeks_sku(header: &[String]) -> [Option<usize>; 6] {
    let jenis: [(usize, &[&str]); 6] = [
        (5, &["tanggal", "waktu"]),
        (0, &["pesanan", "order"]),
        (1, &["sku", "kode"]),
        (2, &["nama", "barang", "produk"]),
        (3, &["jumlah", "qty", "kuantitas"]),
        (4, &["rak", "lokasi", "bin"]),
    ];
    let mut hasil = [None; 6];
    for (i, h) in header.iter().enumerate() {
        let h = h.to_lowercase();
        if let Some((slot, _)) = jenis.iter().find(|(_, kata)| kata.iter().any(|k| h.contains(k)))
            && hasil[*slot].is_none()
        {
            hasil[*slot] = Some(i);
        }
    }
    hasil
}

pub async fn sku_order(State(g): St, headers: HeaderMap, Path(no): Path<String>) -> Hasil<Json<Value>> {
    wajib_dasbor(&g, &headers)?;
    let no = normal_order(&no);
    let tabel = g.sku().await?;
    let header = tabel.first().cloned().unwrap_or_default();
    let [i_order, i_sku, i_nama, i_qty, i_rak, _] = indeks_sku(&header);
    let i_order = i_order.ok_or_else(|| AppError::internal("kolom pesanan di Data_SKU tidak ditemukan"))?;
    let ambil = |b: &Vec<String>, i: Option<usize>| i.map(|i| sel(b, i).to_string()).unwrap_or_default();
    let item: Vec<Value> = tabel
        .iter()
        .skip(1)
        .filter(|b| normal_order(sel(b, i_order)) == no)
        .map(|b| json!({ "sku": ambil(b, i_sku), "nama": ambil(b, i_nama), "qty": ambil(b, i_qty), "rak": ambil(b, i_rak) }))
        .collect();
    ok(item)
}

fn teks_sel(d: &Data) -> String {
    match d {
        Data::String(s) | Data::DateTimeIso(s) | Data::DurationIso(s) => s.trim().to_string(),
        Data::Int(i) => i.to_string(),
        Data::Float(f) if f.fract() == 0.0 && f.abs() < 1e15 => format!("{f:.0}"),
        Data::Float(f) => f.to_string(),
        Data::Bool(b) => b.to_string(),
        Data::DateTime(_) => d.as_datetime().map(|t| t.format("%Y/%m/%d %H:%M:%S").to_string()).unwrap_or_default(),
        _ => String::new(),
    }
}

pub struct BarisWms {
    pub order: String,
    pub sku: String,
    pub nama: String,
    pub qty: String,
    pub rak: String,
    pub tanggal: String,
}

pub fn baca_wms(baris: &[Vec<String>]) -> Result<Vec<BarisWms>, String> {
    let kunci = ["nomor pesanan platform", "sku produk", "waktu pemesanan"];
    let (i_header, header) = baris
        .iter()
        .take(15)
        .enumerate()
        .find(|(_, b)| b.iter().any(|s| kunci.contains(&s.trim().to_lowercase().as_str())))
        .ok_or("Header WMS tidak ditemukan (butuh kolom Nomor Pesanan Platform / SKU Produk / Waktu Pemesanan)")?;
    let header: Vec<String> = header.iter().map(|h| h.trim().to_lowercase()).collect();
    let kolom = |nama: &str| header.iter().position(|h| h == nama);
    let i_order = kolom("nomor pesanan platform").ok_or("Kolom Nomor Pesanan Platform tidak ada")?;
    let (i_sku, i_nama, i_qty, i_rak, i_waktu) = (kolom("sku produk"), kolom("nama produk"), kolom("jumlah"), kolom("rak"), kolom("waktu pemesanan"));
    let i_metode = header.iter().position(|h| h.contains("metode"));
    let ambil = |b: &Vec<String>, i: Option<usize>| i.map(|i| sel(b, i).to_string()).unwrap_or_default();
    let mut hasil = Vec::new();
    let (mut order_lalu, mut tanggal_lalu) = (String::new(), String::new());
    for b in baris.iter().skip(i_header + 1) {
        let order = normal_order(sel(b, i_order));
        if !order.is_empty() {
            order_lalu = order;
        }
        let tanggal = ambil(b, i_waktu).split_whitespace().next().unwrap_or("").to_string();
        if !tanggal.is_empty() {
            tanggal_lalu = tanggal;
        }
        let sku = ambil(b, i_sku);
        if order_lalu.is_empty() || sku.is_empty() {
            continue;
        }
        if let Some(i) = i_metode {
            let metode = sel(b, i).to_lowercase();
            if !metode.is_empty() && metode != "ambil di toko" {
                continue;
            }
        }
        hasil.push(BarisWms { order: order_lalu.clone(), sku, nama: ambil(b, i_nama), qty: ambil(b, i_qty), rak: ambil(b, i_rak), tanggal: tanggal_lalu.clone() });
    }
    Ok(hasil)
}

pub async fn unggah_wms(State(g): St, headers: HeaderMap, mut form: Multipart) -> Hasil<Json<Value>> {
    wajib_admin(&g, &headers)?;
    let mut berkas = None;
    while let Some(field) = form.next_field().await.map_err(|e| AppError::salah(format!("Unggahan rusak: {e}")))? {
        if field.name() == Some("file") {
            let nama = field.file_name().unwrap_or("").to_lowercase();
            if !nama.ends_with(".xlsx") && !nama.ends_with(".xls") {
                return Err(AppError::salah("File harus .xlsx atau .xls"));
            }
            berkas = Some(field.bytes().await.map_err(|e| AppError::salah(format!("Gagal membaca file: {e}")))?);
        }
    }
    let berkas = berkas.ok_or_else(|| AppError::salah("File belum dipilih"))?;
    let mut buku = open_workbook_auto_from_rs(Cursor::new(berkas.to_vec())).map_err(|e| AppError::salah(format!("File Excel tidak terbaca: {e}")))?;
    let lembar = buku.worksheet_range_at(0).ok_or_else(|| AppError::salah("File Excel kosong"))?.map_err(|e| AppError::salah(format!("Sheet tidak terbaca: {e}")))?;
    let baris: Vec<Vec<String>> = lembar.rows().map(|r| r.iter().map(teks_sel).collect()).collect();
    let item = baca_wms(&baris).map_err(AppError::salah)?;
    if item.is_empty() {
        return Err(AppError::salah("Tidak ada baris order Ambil di Toko di file ini"));
    }

    let _kunci = g.kunci_tulis.lock().await;
    g.buang_sku().await;
    let tabel = g.sku().await?;
    let header = tabel.first().cloned().unwrap_or_default();
    let indeks = indeks_sku(&header);
    let i_order = indeks[0].ok_or_else(|| AppError::internal("kolom pesanan di Data_SKU tidak ditemukan"))?;
    let sudah: HashSet<String> = tabel.iter().skip(1).map(|b| normal_order(sel(b, i_order))).collect();

    let lebar = header.len().max(6);
    let mut tambah = Vec::new();
    let mut baru = HashSet::new();
    let mut dobel = HashSet::new();
    for it in &item {
        if sudah.contains(&it.order) {
            dobel.insert(it.order.clone());
            continue;
        }
        baru.insert(it.order.clone());
        let mut isi = vec![Value::String(String::new()); lebar];
        for (urutan, (i, nilai)) in indeks.iter().zip([&it.order, &it.sku, &it.nama, &it.qty, &it.rak, &it.tanggal]).enumerate() {
            if let Some(i) = i {
                isi[*i] = match nilai.parse::<f64>() {
                    Ok(n) if urutan == 3 => json!(n),
                    _ => json!(nilai),
                };
            }
        }
        tambah.push(isi);
    }
    if !tambah.is_empty() {
        g.sheets.tambah(&rentang(TAB_SKU, "A:Z"), tambah).await?;
        g.buang_sku().await;
    }
    g.catat("ADMIN", "UPLOAD_WMS", "", "", &format!("{} order baru, {} sudah ada", baru.len(), dobel.len())).await;
    ok(json!({ "ditambahkan": baru.len(), "dobel": dobel.len(), "baris": item.len() }))
}

#[cfg(test)]
mod uji {
    use super::*;

    fn s(v: &[&str]) -> Vec<String> {
        v.iter().map(|x| x.to_string()).collect()
    }

    #[test]
    fn bulan_dari_berbagai_format() {
        assert_eq!(kunci_bulan("01/08/2026").as_deref(), Some("2026-08"));
        assert_eq!(kunci_bulan("2026-12-01").as_deref(), Some("2026-12"));
        assert_eq!(kunci_bulan("Tanggal"), None);
    }

    #[test]
    fn wms_isi_ke_bawah_dan_saring_metode() {
        let baris = vec![
            s(&["Laporan"]),
            s(&["Nomor Pesanan Platform", "SKU Produk", "Nama Produk", "Jumlah", "Rak", "Waktu Pemesanan", "Metode Pengiriman"]),
            s(&["123456", "A1", "Busi", "2", "R1", "2026/08/01 10:00:00", "Ambil di Toko"]),
            s(&["", "A2", "Oli", "1", "R2", "", ""]),
            s(&["999999", "B1", "Rem", "1", "R3", "2026/08/01 11:00:00", "Kurir"]),
        ];
        let hasil = baca_wms(&baris).unwrap();
        assert_eq!(hasil.len(), 2);
        assert_eq!(hasil[1].order, "123456");
        assert_eq!(hasil[1].tanggal, "2026/08/01");
    }

    #[test]
    fn kolom_data_sku_dipetakan() {
        let h = s(&["Nomor Pesanan Platform", "SKU Produk", "Nama Produk", "Jumlah", "Rak", "Waktu Pemesanan"]);
        assert_eq!(indeks_sku(&h), [Some(0), Some(1), Some(2), Some(3), Some(4), Some(5)]);
    }
}
