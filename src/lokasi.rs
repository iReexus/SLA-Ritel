//! Batas lokasi tombol sprinter: Sampai Toko hanya berlaku di dekat toko, Sampai Gudang
//! hanya di dekat gudang. HP mengirim koordinat saat tombol ditekan (bukan saat terkirim),
//! jadi tekan yang tertahan di antrean HP tetap dinilai dari tempat tombol ditekan.
//!
//! Catatan: koordinat berasal dari HP, jadi aplikasi GPS palsu tetap bisa mengelabui.
//! Koordinat dicatat di Log_Input supaya admin bisa memeriksa belakangan.

use std::env;

use serde::Deserialize;
use serde_json::{Value, json};

/// Titik toko dan gudang bawaan (dari pemilik, 23 Des 2026). Bisa diganti lewat env
/// `LOKASI_TOKO` / `LOKASI_GUDANG` berisi "lat,lng".
pub const TOKO_BAWAAN: Titik = Titik { lat: -6.200535981117941, lng: 106.61508412926736 };
pub const GUDANG_BAWAAN: Titik = Titik { lat: -6.201152719828335, lng: 106.61717231920744 };
/// Toko dan gudang hanya ~240 m berjarak, jadi radius harus jauh di bawah setengahnya
/// supaya area keduanya tidak tumpang tindih. Env `RADIUS_LOKASI_M`.
pub const RADIUS_BAWAAN_M: f64 = 100.0;
/// Bacaan GPS yang lebih kasar dari ini ditolak (biasanya lokasi dari menara seluler,
/// bukan GPS). Env `AKURASI_MAKS_M`.
pub const AKURASI_MAKS_BAWAAN_M: f64 = 150.0;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Titik {
    pub lat: f64,
    pub lng: f64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Tujuan {
    Toko,
    Gudang,
}

impl Tujuan {
    fn nama(self) -> &'static str {
        match self {
            Tujuan::Toko => "toko",
            Tujuan::Gudang => "gudang",
        }
    }
}

/// Posisi HP saat tombol ditekan, dikirim bersama tekan.
#[derive(Clone, Copy, Debug, Deserialize, PartialEq)]
pub struct PosisiTekan {
    pub lat: f64,
    pub lng: f64,
    /// Akurasi dalam meter (radius 68% dari Geolocation API).
    pub akurasi: f64,
}

#[derive(Clone, Debug, PartialEq)]
pub struct AturanLokasi {
    pub toko: Titik,
    pub gudang: Titik,
    pub radius_m: f64,
    pub akurasi_maks_m: f64,
}

/// Jarak dua titik di permukaan bumi (haversine), dalam meter.
pub fn jarak_m(a: Titik, b: Titik) -> f64 {
    const R: f64 = 6_371_008.8;
    let (f1, f2) = (a.lat.to_radians(), b.lat.to_radians());
    let df = (b.lat - a.lat).to_radians();
    let dl = (b.lng - a.lng).to_radians();
    let h = (df / 2.0).sin().powi(2) + f1.cos() * f2.cos() * (dl / 2.0).sin().powi(2);
    2.0 * R * h.sqrt().asin()
}

fn urai_titik(teks: &str) -> Option<Titik> {
    let (lat, lng) = teks.split_once(',')?;
    let titik = Titik { lat: lat.trim().parse().ok()?, lng: lng.trim().parse().ok()? };
    titik_sah(titik).then_some(titik)
}

fn titik_sah(t: Titik) -> bool {
    t.lat.is_finite() && t.lng.is_finite() && (-90.0..=90.0).contains(&t.lat) && (-180.0..=180.0).contains(&t.lng)
}

fn env_isi(kunci: &str) -> Option<String> {
    env::var(kunci).ok().map(|v| v.trim().to_string()).filter(|v| !v.is_empty())
}

fn meter_env(kunci: &str, bawaan: f64) -> Result<f64, String> {
    match env_isi(kunci) {
        None => Ok(bawaan),
        Some(v) => v.parse::<f64>().ok().filter(|m| m.is_finite() && *m > 0.0).ok_or_else(|| format!("{kunci} harus angka meter lebih dari 0")),
    }
}

impl AturanLokasi {
    pub fn bawaan() -> Self {
        Self { toko: TOKO_BAWAAN, gudang: GUDANG_BAWAAN, radius_m: RADIUS_BAWAAN_M, akurasi_maks_m: AKURASI_MAKS_BAWAAN_M }
    }

    /// `None` bila cek lokasi dimatikan dengan `CEK_LOKASI=0`.
    pub fn dari_env() -> Result<Option<Self>, String> {
        if env_isi("CEK_LOKASI").is_some_and(|v| v == "0") {
            return Ok(None);
        }
        let titik = |kunci: &str, bawaan: Titik| match env_isi(kunci) {
            None => Ok(bawaan),
            Some(v) => urai_titik(&v).ok_or_else(|| format!("{kunci} harus berisi \"lat,lng\", misalnya -6.2005,106.6150")),
        };
        Ok(Some(Self {
            toko: titik("LOKASI_TOKO", TOKO_BAWAAN)?,
            gudang: titik("LOKASI_GUDANG", GUDANG_BAWAAN)?,
            radius_m: meter_env("RADIUS_LOKASI_M", RADIUS_BAWAAN_M)?,
            akurasi_maks_m: meter_env("AKURASI_MAKS_M", AKURASI_MAKS_BAWAAN_M)?,
        }))
    }

    fn titik(&self, tujuan: Tujuan) -> Titik {
        match tujuan {
            Tujuan::Toko => self.toko,
            Tujuan::Gudang => self.gudang,
        }
    }

    /// Dikirim ke HP sprinter supaya tombol bisa dinilai sebelum ditekan.
    pub fn json(&self) -> Value {
        let titik = |t: Titik| json!({ "lat": t.lat, "lng": t.lng });
        json!({ "toko": titik(self.toko), "gudang": titik(self.gudang), "radius": self.radius_m, "akurasiMaks": self.akurasi_maks_m })
    }

    /// `Ok(keterangan untuk Log_Input)` bila tekan boleh, `Err(pesan untuk sprinter)` bila ditolak.
    ///
    /// Tekan tanpa koordinat tetap diterima (HP yang belum dimuat ulang sejak fitur ini,
    /// atau tekan lama yang masih di antrean HP), tetapi dicatat "tanpa lokasi".
    pub fn periksa(&self, tujuan: Tujuan, posisi: Option<PosisiTekan>) -> Result<String, String> {
        let Some(p) = posisi else {
            return Ok("tanpa lokasi".into());
        };
        let titik_hp = Titik { lat: p.lat, lng: p.lng };
        if !titik_sah(titik_hp) || !p.akurasi.is_finite() || p.akurasi < 0.0 {
            return Err("Lokasi HP tidak valid. Muat ulang halaman lalu coba lagi.".into());
        }
        let nama = tujuan.nama();
        let jarak = jarak_m(titik_hp, self.titik(tujuan));
        if p.akurasi > self.akurasi_maks_m {
            return Err(format!(
                "Lokasi HP kurang akurat (±{:.0} m) saat tombol ditekan. Nyalakan GPS / mode akurasi tinggi lalu coba lagi.",
                p.akurasi
            ));
        }
        if jarak > self.radius_m {
            return Err(format!(
                "Saat tombol ditekan, HP sekitar {:.0} m dari {nama}. Tombol hanya berlaku dalam {:.0} m dari {nama}.",
                jarak, self.radius_m
            ));
        }
        Ok(format!("lokasi {:.6},{:.6} ±{:.0} m, {:.0} m dari {nama}", p.lat, p.lng, p.akurasi, jarak))
    }
}

#[cfg(test)]
mod uji {
    use super::*;

    fn posisi(t: Titik, akurasi: f64) -> Option<PosisiTekan> {
        Some(PosisiTekan { lat: t.lat, lng: t.lng, akurasi })
    }

    #[test]
    fn jarak_toko_gudang() {
        let j = jarak_m(TOKO_BAWAAN, GUDANG_BAWAAN);
        assert!((235.0..245.0).contains(&j), "jarak {j}");
        assert!(RADIUS_BAWAAN_M * 2.0 < j, "area toko dan gudang tumpang tindih");
        assert_eq!(jarak_m(TOKO_BAWAAN, TOKO_BAWAAN), 0.0);
    }

    #[test]
    fn periksa_tujuan() {
        let a = AturanLokasi::bawaan();
        assert!(a.periksa(Tujuan::Toko, posisi(TOKO_BAWAAN, 20.0)).unwrap().contains("0 m dari toko"));
        assert!(a.periksa(Tujuan::Gudang, posisi(GUDANG_BAWAAN, 20.0)).is_ok());
        // Di gudang tidak bisa Sampai Toko, dan sebaliknya.
        assert!(a.periksa(Tujuan::Toko, posisi(GUDANG_BAWAAN, 20.0)).unwrap_err().contains("dari toko"));
        assert!(a.periksa(Tujuan::Gudang, posisi(TOKO_BAWAAN, 20.0)).is_err());
        // ~55 m ke utara toko: masih di dalam radius.
        let dekat = Titik { lat: TOKO_BAWAAN.lat + 0.0005, lng: TOKO_BAWAAN.lng };
        assert!(a.periksa(Tujuan::Toko, posisi(dekat, 30.0)).is_ok());
        // ~133 m: di luar radius.
        let jauh = Titik { lat: TOKO_BAWAAN.lat + 0.0012, lng: TOKO_BAWAAN.lng };
        assert!(a.periksa(Tujuan::Toko, posisi(jauh, 30.0)).is_err());
    }

    #[test]
    fn periksa_akurasi_dan_tanpa_lokasi() {
        let a = AturanLokasi::bawaan();
        assert!(a.periksa(Tujuan::Toko, posisi(TOKO_BAWAAN, 500.0)).unwrap_err().contains("kurang akurat"));
        assert_eq!(a.periksa(Tujuan::Toko, None).unwrap(), "tanpa lokasi");
        assert!(a.periksa(Tujuan::Toko, Some(PosisiTekan { lat: f64::NAN, lng: 0.0, akurasi: 5.0 })).is_err());
        assert!(a.periksa(Tujuan::Toko, Some(PosisiTekan { lat: 120.0, lng: 0.0, akurasi: 5.0 })).is_err());
    }

    #[test]
    fn urai_titik_env() {
        assert_eq!(urai_titik(" -6.2 , 106.6 "), Some(Titik { lat: -6.2, lng: 106.6 }));
        assert_eq!(urai_titik("-6.2"), None);
        assert_eq!(urai_titik("abc,1"), None);
        assert_eq!(urai_titik("95,1"), None);
    }
}
