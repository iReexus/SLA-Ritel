use std::{collections::HashMap, time::Duration};

use jsonwebtoken::{Algorithm, EncodingKey, Header, encode};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tokio::sync::Mutex;

use crate::waktu::epoch;

const SCOPE: &str = "https://www.googleapis.com/auth/spreadsheets";
const BASE: &str = "https://sheets.googleapis.com/v4/spreadsheets";

const BATAS_BACA: Duration = Duration::from_secs(20);

#[derive(Deserialize)]
struct Akun {
    client_email: String,
    private_key: String,
    token_uri: String,
}

#[derive(Serialize)]
struct Klaim<'a> {
    iss: &'a str,
    scope: &'a str,
    aud: &'a str,
    iat: i64,
    exp: i64,
}

#[derive(Deserialize)]
struct TokenBalasan {
    access_token: Option<String>,
    expires_in: Option<i64>,
    error: Option<String>,
}

#[derive(Clone, Copy)]
pub struct InfoTab {
    pub id: i64,
    pub baris: i64,
}

pub struct Sheets {
    http: reqwest::Client,
    akun: Akun,
    kunci: EncodingKey,
    spreadsheet_id: String,
    token: Mutex<Option<(String, i64)>>,
}

fn sel_ke_teks(nilai: &Value) -> String {
    match nilai {
        Value::String(s) => s.clone(),
        Value::Number(n) => n.to_string(),
        Value::Bool(b) => b.to_string(),
        _ => String::new(),
    }
}

fn ke_tabel(nilai: &Value) -> Vec<Vec<String>> {
    nilai
        .as_array()
        .map(|baris| baris.iter().map(|b| b.as_array().map(|sel| sel.iter().map(sel_ke_teks).collect()).unwrap_or_default()).collect())
        .unwrap_or_default()
}

fn kode_url(teks: &str) -> String {
    teks.bytes()
        .map(|b| if b.is_ascii_alphanumeric() || b"-_.~".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") })
        .collect()
}

pub fn rentang(tab: &str, a1: &str) -> String {
    format!("'{}'!{a1}", tab.replace('\'', "''"))
}

impl Sheets {
    pub fn baru(json_akun: &str, spreadsheet_id: &str) -> Result<Self, String> {
        let akun: Akun = serde_json::from_str(json_akun).map_err(|e| format!("service account tidak valid: {e}"))?;
        let kunci = EncodingKey::from_rsa_pem(akun.private_key.as_bytes()).map_err(|e| format!("private key tidak valid: {e}"))?;
        let http = reqwest::Client::builder().timeout(Duration::from_secs(60)).build().map_err(|e| e.to_string())?;
        Ok(Self { http, akun, kunci, spreadsheet_id: spreadsheet_id.to_string(), token: Mutex::new(None) })
    }

    async fn ambil_token(&self) -> Result<String, String> {
        let mut simpan = self.token.lock().await;
        let sekarang = epoch();
        if let Some((token, kedaluwarsa)) = simpan.as_ref()
            && kedaluwarsa - 60 > sekarang
        {
            return Ok(token.clone());
        }
        let klaim = Klaim { iss: &self.akun.client_email, scope: SCOPE, aud: &self.akun.token_uri, iat: sekarang, exp: sekarang + 3600 };
        let assertion = encode(&Header::new(Algorithm::RS256), &klaim, &self.kunci).map_err(|e| e.to_string())?;
        let balasan: TokenBalasan = self
            .http
            .post(&self.akun.token_uri)
            .form(&[("grant_type", "urn:ietf:params:oauth:grant-type:jwt-bearer"), ("assertion", assertion.as_str())])
            .send()
            .await
            .map_err(|e| e.to_string())?
            .json()
            .await
            .map_err(|e| e.to_string())?;
        let token = balasan.access_token.ok_or_else(|| format!("Gagal ambil token Google: {}", balasan.error.unwrap_or_default()))?;
        *simpan = Some((token.clone(), sekarang + balasan.expires_in.unwrap_or(3600)));
        Ok(token)
    }

    async fn panggil(&self, path: &str, method: reqwest::Method, body: Option<Value>) -> Result<Value, String> {
        let url = format!("{BASE}/{}{path}", self.spreadsheet_id);
        for percobaan in 1..=5u32 {
            let baca = method == reqwest::Method::GET;
            let token = self.ambil_token().await?;
            let mut permintaan = self.http.request(method.clone(), &url).bearer_auth(token);
            if baca {
                permintaan = permintaan.timeout(BATAS_BACA);
            }
            if let Some(b) = &body {
                permintaan = permintaan.json(b);
            }
            let balasan = match permintaan.send().await {
                Ok(b) => b,
                Err(e) if baca && percobaan < 2 => {
                    tracing::warn!("baca Sheets gagal, diulang: {}", e.without_url());
                    continue;
                }
                Err(e) => return Err(e.to_string()),
            };
            let status = balasan.status();
            if (status.as_u16() == 429 || status.is_server_error()) && percobaan < 5 {
                tokio::time::sleep(Duration::from_millis(500 * 2u64.pow(percobaan))).await;
                continue;
            }
            let json: Value = balasan.json().await.map_err(|e| e.to_string())?;
            if !status.is_success() {
                let pesan = json["error"]["message"].as_str().unwrap_or("error");
                return Err(format!("Sheets {}: {pesan}", status.as_u16()));
            }
            return Ok(json);
        }
        Err("Google Sheets tidak merespons".into())
    }

    pub async fn get(&self, a1: &str) -> Result<Vec<Vec<String>>, String> {
        let path = format!("/values/{}?valueRenderOption=FORMATTED_VALUE", kode_url(a1));
        let json = self.panggil(&path, reqwest::Method::GET, None).await?;
        Ok(ke_tabel(&json["values"]))
    }

    /// Baca beberapa rentang dalam satu request (values:batchGet).
    /// Hasil berurutan sesuai `daftar`; rentang kosong jadi tabel kosong.
    pub async fn get_banyak(&self, daftar: &[String]) -> Result<Vec<Vec<Vec<String>>>, String> {
        if daftar.is_empty() {
            return Ok(Vec::new());
        }
        let q: Vec<String> = daftar.iter().map(|r| format!("ranges={}", kode_url(r))).collect();
        let path = format!("/values:batchGet?{}&valueRenderOption=FORMATTED_VALUE", q.join("&"));
        let json = self.panggil(&path, reqwest::Method::GET, None).await?;
        let hasil = json["valueRanges"].as_array().cloned().unwrap_or_default();
        Ok((0..daftar.len()).map(|i| hasil.get(i).map(|v| ke_tabel(&v["values"])).unwrap_or_default()).collect())
    }

    pub async fn tulis_banyak(&self, data: Vec<(String, Vec<Vec<Value>>)>) -> Result<(), String> {
        if data.is_empty() {
            return Ok(());
        }
        let data: Vec<Value> = data.into_iter().map(|(range, values)| json!({ "range": range, "values": values })).collect();
        self.panggil("/values:batchUpdate", reqwest::Method::POST, Some(json!({ "valueInputOption": "RAW", "data": data }))).await.map(|_| ())
    }

    pub async fn tambah(&self, a1: &str, nilai: Vec<Vec<Value>>) -> Result<(), String> {
        let path = format!("/values/{}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS", kode_url(a1));
        self.panggil(&path, reqwest::Method::POST, Some(json!({ "values": nilai }))).await.map(|_| ())
    }

    pub async fn info_tab(&self) -> Result<HashMap<String, InfoTab>, String> {
        let json = self.panggil("?fields=sheets.properties(sheetId,title,gridProperties.rowCount)", reqwest::Method::GET, None).await?;
        Ok(json["sheets"]
            .as_array()
            .map(|daftar| {
                daftar
                    .iter()
                    .filter_map(|s| {
                        let p = &s["properties"];
                        Some((
                            p["title"].as_str()?.to_string(),
                            InfoTab { id: p["sheetId"].as_i64()?, baris: p["gridProperties"]["rowCount"].as_i64().unwrap_or(0) },
                        ))
                    })
                    .collect()
            })
            .unwrap_or_default())
    }

    pub async fn struktur(&self, requests: Vec<Value>) -> Result<(), String> {
        if requests.is_empty() {
            return Ok(());
        }
        self.panggil(":batchUpdate", reqwest::Method::POST, Some(json!({ "requests": requests }))).await.map(|_| ())
    }
}
