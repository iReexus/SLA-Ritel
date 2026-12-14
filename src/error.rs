use axum::{
    Json,
    http::StatusCode,
    response::{IntoResponse, Response},
};
use serde_json::json;

#[derive(Debug)]
pub struct AppError {
    pub status: StatusCode,
    pub pesan: String,
}

impl AppError {
    pub fn baru(status: StatusCode, pesan: impl Into<String>) -> Self {
        Self { status, pesan: pesan.into() }
    }

    pub fn salah(pesan: impl Into<String>) -> Self {
        Self::baru(StatusCode::BAD_REQUEST, pesan)
    }

    pub fn dilarang(pesan: impl Into<String>) -> Self {
        Self::baru(StatusCode::FORBIDDEN, pesan)
    }

    pub fn tidak_ada(pesan: impl Into<String>) -> Self {
        Self::baru(StatusCode::NOT_FOUND, pesan)
    }

    pub fn terkunci(pesan: impl Into<String>) -> Self {
        Self::baru(StatusCode::TOO_MANY_REQUESTS, pesan)
    }

    pub fn belum_login(pesan: impl Into<String>) -> Self {
        Self::baru(StatusCode::UNAUTHORIZED, pesan)
    }

    pub fn internal(error: impl std::fmt::Display) -> Self {
        tracing::error!("{error}");
        Self::baru(StatusCode::INTERNAL_SERVER_ERROR, "Terjadi kesalahan di server")
    }
}

impl From<String> for AppError {
    fn from(pesan: String) -> Self {
        Self::internal(pesan)
    }
}

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        (self.status, Json(json!({ "success": false, "data": null, "error": self.pesan }))).into_response()
    }
}

pub type Hasil<T> = Result<T, AppError>;

pub fn ok<T: serde::Serialize>(data: T) -> Hasil<Json<serde_json::Value>> {
    Ok(Json(json!({ "success": true, "data": data, "error": null })))
}
