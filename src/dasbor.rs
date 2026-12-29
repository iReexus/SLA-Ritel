use std::collections::BTreeMap;

use axum::{
    Json,
    extract::{Path, Query, State},
    http::HeaderMap,
};
use serde::Deserialize;
use serde_json::{Value, json};

use crate::{
    akses::{St, wajib_dasbor},
    error::{AppError, Hasil, ok},
    gudang::{normal_order, sel},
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
    fn kolom_data_sku_dipetakan() {
        let h = s(&["Nomor Pesanan Platform", "SKU Produk", "Nama Produk", "Jumlah", "Rak", "Waktu Pemesanan"]);
        assert_eq!(indeks_sku(&h), [Some(0), Some(1), Some(2), Some(3), Some(4), Some(5)]);
    }
}
