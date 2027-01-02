pub mod akses;
pub mod auth;
pub mod config;
pub mod dasbor;
pub mod error;
pub mod ginee;
pub mod gudang;
pub mod lokasi;
pub mod order;
pub mod sheets;
pub mod waktu;

use std::sync::Arc;

use axum::{
    Router,
    http::{HeaderValue, header},
    routing::{get, post},
};

use crate::{config::Config, error::AppError, gudang::Gudang};

pub fn router() -> Result<Router, String> {
    let gudang = Arc::new(Gudang::baru(Config::muat()?)?);
    Ok(Router::new()
        .route("/api/saya", get(akses::saya))
        .route("/api/masuk", post(akses::masuk))
        .route("/api/keluar", post(akses::keluar))
        .route("/api/admin/pin", post(akses::ganti_pin_admin))
        .route("/api/admin/pin-viewer", post(akses::ganti_pin_viewer))
        .route("/api/sla/bulan", get(dasbor::daftar_bulan))
        .route("/api/sla", get(dasbor::data_bulan))
        .route("/api/sku/{no}", get(dasbor::sku_order))
        .route("/api/admin/ginee", get(ginee::status).post(ginee::simpan))
        .route("/api/admin/picker", get(order::daftar_picker).post(order::ubah_picker))
        .route("/api/admin/pengambilan", get(ginee::pengambilan))
        .route("/api/pengambilan", get(ginee::pengambilan_toko))
        .route("/api/admin/ringkas", get(order::ringkas))
        .route("/api/admin/order", post(order::kirim_order))
        .route("/api/admin/order/ginee", post(order::ginee_order))
        .route("/api/admin/order/konsumen", post(order::konsumen_order))
        .route("/api/admin/sj/{sj}", get(order::detail_sj))
        .route("/api/admin/sj-edit", post(order::edit_order))
        .route("/api/admin/sprinter/aktif", post(order::set_aktif))
        .route("/api/admin/sprinter/reset", post(order::reset_pin))
        .route("/api/admin/sprinter/tambah", post(order::tambah_sprinter))
        .route("/api/admin/sprinter/hapus", post(order::hapus_sprinter))
        .route("/api/admin/sprinter/ubah", post(order::ubah_sprinter))
        .route("/api/sprinter/nama", get(akses::nama_sprinter))
        .route("/api/sprinter/masuk", post(akses::masuk_sprinter))
        .route("/api/sprinter/keluar", post(akses::keluar_sprinter))
        .route("/api/sprinter/tugas", get(order::tugas))
        .route("/api/sprinter/riwayat", get(order::riwayat))
        .route("/api/sprinter/sampai", post(order::sampai_toko))
        .route("/api/sprinter/kembali", post(order::sampai_gudang))
        .route("/api/sprinter/ginee", post(order::ginee_sprinter))
        .fallback(|| async { AppError::tidak_ada("Endpoint tidak ada") })
        .layer(axum::middleware::map_response(|mut res: axum::response::Response| async move {
            res.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
            res.headers_mut().insert(header::X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff"));
            res
        }))
        .with_state(gudang))
}
