use std::{
    collections::HashMap,
    sync::{
        Arc,
        atomic::{AtomicBool, AtomicU64, Ordering},
    },
    time::{Duration, Instant},
};

use serde::Serialize;
use serde_json::{Value, json};
use tokio::sync::Mutex;

use crate::{
    config::Config,
    error::{AppError, Hasil},
    ginee::Pengambilan,
    sheets::{InfoTab, Sheets, rentang},
    waktu::{epoch, stempel},
};

pub const TAB_SLA: &str = "data sla";
pub const TAB_SKU: &str = "Data_SKU";
pub const TAB_SPRINTER: &str = "Master_Sprinter";
pub const TAB_PICKER: &str = "Master_Picker";
pub const TAB_SJ: &str = "Log_SuratJalan";
pub const TAB_LOG: &str = "Log_Input";
pub const TAB_SISTEM: &str = "_Sistem";

pub const SELESAI: &str = "Selesai";
pub const SAMPAI_TOKO: &str = "Sampai Toko";
pub const SEBAGIAN: &str = "Sebagian";
pub const MENUNGGU: &str = "Menunggu Sampai";

type Tabel = Arc<Vec<Vec<String>>>;
type Simpanan = Mutex<Option<(Instant, Tabel)>>;
pub type PetaSistem = HashMap<String, (usize, String)>;

/// Umur cache papan (surat jalan + sprinter + _Sistem). Banyak HP sprinter dan
/// halaman Input Order polling tiap beberapa detik; cache ini membuat semua
/// polling di satu instance cukup 1 request baca ke Google Sheets per 4 detik.
const UMUR_PAPAN: Duration = Duration::from_secs(4);
const UMUR_CADANGAN: Duration = Duration::from_secs(600);

/// Potret tab kecil yang sering dibaca bersama, diambil dengan satu batchGet.
pub struct Papan {
    pub surat: Vec<SuratJalan>,
    pub sprinter: Vec<Sprinter>,
    pub sistem: PetaSistem,
}

pub struct Gudang {
    pub cfg: Config,
    pub sheets: Sheets,
    pub kunci_tulis: Mutex<()>,
    pub pengambilan: Mutex<Option<(Instant, Vec<Pengambilan>)>>,
    sla: Simpanan,
    sku: Simpanan,
    /// (waktu baca, generasi saat baca dimulai, papan).
    papan: Mutex<Option<(Instant, u64, Arc<Papan>)>>,
    /// Naik setiap kali ada penulisan. Cache hanya berlaku bila generasinya sama,
    /// jadi hasil baca yang dimulai sebelum penulisan tidak dipakai lagi.
    generasi_papan: AtomicU64,
    sistem_siap: AtomicBool,
}

#[derive(Serialize, Clone)]
pub struct SuratJalan {
    #[serde(skip)]
    pub baris: usize,
    pub sj: String,
    pub tanggal: String,
    pub keluar: String,
    pub sprinter: String,
    pub orders: Vec<String>,
    pub jumlah: usize,
    pub status: String,
    pub tiba: String,
    pub kembali: String,
    pub dibuat: String,
}

#[derive(Serialize, Clone)]
pub struct Sprinter {
    #[serde(skip)]
    pub baris: usize,
    pub nama: String,
    #[serde(skip)]
    pub pin: String,
    pub aktif: bool,
    pub hp: String,
    pub login: String,
}

pub fn sel(baris: &[String], i: usize) -> &str {
    baris.get(i).map(|s| s.trim()).unwrap_or("")
}

pub fn normal_order(teks: &str) -> String {
    teks.chars().filter(|c| !c.is_whitespace()).collect()
}

pub fn order_valid(order: &str) -> bool {
    order.len() >= 3 && order.bytes().all(|b| b.is_ascii_digit())
}

fn status_log(status: &str, tiba: &str, kembali: &str) -> String {
    match status {
        SELESAI | SAMPAI_TOKO | SEBAGIAN | MENUNGGU => status.to_string(),
        _ if !kembali.is_empty() => SELESAI.into(),
        _ if !tiba.is_empty() => SAMPAI_TOKO.into(),
        _ => MENUNGGU.into(),
    }
}

impl Gudang {
    pub fn baru(cfg: Config) -> Result<Self, String> {
        let sheets = Sheets::baru(&cfg.service_account_json, &cfg.sheet_id)?;
        Ok(Self {
            cfg,
            sheets,
            kunci_tulis: Mutex::new(()),
            pengambilan: Mutex::new(None),
            sla: Mutex::new(None),
            sku: Mutex::new(None),
            papan: Mutex::new(None),
            generasi_papan: AtomicU64::new(0),
            sistem_siap: AtomicBool::new(false),
        })
    }

    async fn dari_simpanan(&self, simpanan: &Simpanan, umur: Duration, a1: &str) -> Hasil<Tabel> {
        let mut isi = simpanan.lock().await;
        if let Some((waktu, tabel)) = isi.as_ref()
            && waktu.elapsed() < umur
        {
            return Ok(tabel.clone());
        }
        let tabel = match self.sheets.get(a1).await {
            Ok(t) => Arc::new(t),
            Err(e) => {
                if let Some((waktu, tabel)) = isi.as_ref()
                    && waktu.elapsed() < UMUR_CADANGAN
                {
                    tracing::warn!("gagal membaca {a1}, memakai data sebelumnya: {e}");
                    return Ok(tabel.clone());
                }
                return Err(e.into());
            }
        };
        *isi = Some((Instant::now(), tabel.clone()));
        Ok(tabel)
    }

    pub async fn sla(&self) -> Hasil<Tabel> {
        self.dari_simpanan(&self.sla, Duration::from_secs(60), &rentang(TAB_SLA, "A1:U")).await
    }

    pub async fn sku(&self) -> Hasil<Tabel> {
        self.dari_simpanan(&self.sku, Duration::from_secs(300), &rentang(TAB_SKU, "A1:Z")).await
    }

    pub async fn buang_sla(&self) {
        *self.sla.lock().await = None;
    }

    pub async fn buang_sku(&self) {
        *self.sku.lock().await = None;
    }

    pub async fn surat_jalan(&self) -> Hasil<Vec<SuratJalan>> {
        Ok(urai_sj(&self.sheets.get(&rentang(TAB_SJ, "A2:J")).await?))
    }

    pub async fn sprinter(&self) -> Hasil<Vec<Sprinter>> {
        Ok(urai_sprinter(&self.sheets.get(&rentang(TAB_SPRINTER, "A2:E")).await?))
    }

    /// Papan dari cache (maks 4 detik). Untuk bacaan saja: polling, daftar tugas, ringkasan.
    pub async fn papan(&self) -> Hasil<Arc<Papan>> {
        let mut isi = self.papan.lock().await;
        let generasi = self.generasi_papan.load(Ordering::Acquire);
        if let Some((waktu, gen_simpan, papan)) = isi.as_ref()
            && *gen_simpan == generasi
            && waktu.elapsed() < UMUR_PAPAN
        {
            return Ok(papan.clone());
        }
        let (papan, _) = self.baca_papan(&[]).await?;
        *isi = Some((Instant::now(), generasi, papan.clone()));
        Ok(papan)
    }

    /// Papan segar langsung dari sheet, ditambah rentang lain dalam request yang sama.
    /// Dipakai sebelum menulis. Hasilnya juga mengisi cache.
    pub async fn papan_segar(&self, tambahan: &[String]) -> Hasil<(Arc<Papan>, Vec<Vec<Vec<String>>>)> {
        let generasi = self.generasi_papan.load(Ordering::Acquire);
        let (papan, ekstra) = self.baca_papan(tambahan).await?;
        // Jangan menunggu polling yang sedang membaca; cukup lewati pengisian cache.
        if let Ok(mut isi) = self.papan.try_lock() {
            *isi = Some((Instant::now(), generasi, papan.clone()));
        }
        Ok((papan, ekstra))
    }

    async fn baca_papan(&self, tambahan: &[String]) -> Hasil<(Arc<Papan>, Vec<Vec<Vec<String>>>)> {
        self.siapkan_sistem().await?;
        let mut daftar = vec![rentang(TAB_SJ, "A2:J"), rentang(TAB_SPRINTER, "A2:E"), rentang(TAB_SISTEM, "A2:B")];
        daftar.extend_from_slice(tambahan);
        let mut hasil = self.sheets.get_banyak(&daftar).await?.into_iter();
        let mut ambil = || hasil.next().unwrap_or_default();
        let papan = Papan { surat: urai_sj(&ambil()), sprinter: urai_sprinter(&ambil()), sistem: urai_sistem(&ambil()) };
        Ok((Arc::new(papan), hasil.collect()))
    }

    /// Buang cache papan setelah menulis ke Log_SuratJalan, Master_Sprinter atau _Sistem.
    pub fn buang_papan(&self) {
        self.generasi_papan.fetch_add(1, Ordering::AcqRel);
    }

    pub async fn sprinter_aktif(&self, nama: &str) -> Hasil<Sprinter> {
        aktif_di(&self.papan().await?.sprinter, nama)
    }

    pub async fn baris_order(&self) -> Hasil<HashMap<String, usize>> {
        Ok(peta_baris_order(&self.sheets.get(&rentang(TAB_SLA, "C1:C")).await?))
    }

    pub async fn catat(&self, aktor: &str, aksi: &str, sj: &str, orders: &str, detail: &str) {
        let baris = vec![vec![json!(stempel()), json!(aktor), json!(aksi), json!(sj), json!(orders), json!(detail)]];
        if let Err(e) = self.sheets.tambah(&rentang(TAB_LOG, "A:F"), baris).await {
            tracing::warn!("gagal menulis Log_Input: {e}");
        }
    }

    async fn siapkan_sistem(&self) -> Hasil<()> {
        if self.sistem_siap.load(Ordering::Relaxed) {
            return Ok(());
        }
        if !self.sheets.info_tab().await?.contains_key(TAB_SISTEM) {
            self.sheets
                .struktur(vec![json!({ "addSheet": { "properties": { "title": TAB_SISTEM, "hidden": true, "gridProperties": { "rowCount": 200, "columnCount": 2 } } } })])
                .await?;
            self.sheets.tulis_banyak(vec![(rentang(TAB_SISTEM, "A1:B1"), vec![vec![json!("Kunci"), json!("Nilai")]])]).await?;
        }
        self.sistem_siap.store(true, Ordering::Relaxed);
        Ok(())
    }

    pub async fn sistem(&self) -> Hasil<HashMap<String, (usize, String)>> {
        self.siapkan_sistem().await?;
        Ok(urai_sistem(&self.sheets.get(&rentang(TAB_SISTEM, "A2:B")).await?))
    }

    pub async fn simpan_sistem(&self, pasangan: &[(String, String)]) -> Hasil<()> {
        let peta = self.sistem().await?;
        let mut ubah = Vec::new();
        let mut baru = Vec::new();
        for (kunci, nilai) in pasangan {
            match peta.get(kunci) {
                Some((baris, _)) => ubah.push((rentang(TAB_SISTEM, &format!("B{baris}")), vec![vec![json!(nilai)]])),
                None => baru.push(vec![json!(kunci), json!(nilai)]),
            }
        }
        self.sheets.tulis_banyak(ubah).await?;
        if !baru.is_empty() {
            self.sheets.tambah(&rentang(TAB_SISTEM, "A:B"), baru).await?;
        }
        self.buang_papan();
        Ok(())
    }

    pub async fn cek_kunci(&self, kunci: &str) -> Hasil<HashMap<String, (usize, String)>> {
        let peta = self.sistem().await?;
        let sampai: i64 = peta.get(&format!("kunci:{kunci}")).and_then(|(_, v)| v.parse().ok()).unwrap_or(0);
        let sisa = sampai - epoch();
        if sisa > 0 {
            return Err(AppError::terkunci(format!("Terlalu banyak percobaan salah. Coba lagi dalam {} menit.", (sisa + 59) / 60)));
        }
        Ok(peta)
    }

    pub async fn gagal_masuk(&self, peta: &HashMap<String, (usize, String)>, kunci: &str, batas: u32, menit: i64) -> AppError {
        let jumlah: u32 = peta.get(&format!("gagal:{kunci}")).and_then(|(_, v)| v.parse().ok()).unwrap_or(0) + 1;
        let (simpan, galat) = if jumlah >= batas {
            (
                vec![(format!("gagal:{kunci}"), "0".to_string()), (format!("kunci:{kunci}"), (epoch() + menit * 60).to_string())],
                AppError::terkunci(format!("PIN salah {batas} kali. Akun dikunci {menit} menit.")),
            )
        } else {
            (vec![(format!("gagal:{kunci}"), jumlah.to_string())], AppError::belum_login(format!("PIN salah. Sisa {} percobaan.", batas - jumlah)))
        };
        if let Err(e) = self.simpan_sistem(&simpan).await {
            return e;
        }
        galat
    }

    pub async fn bersihkan_gagal(&self, peta: &HashMap<String, (usize, String)>, kunci: &str) -> Hasil<()> {
        let k = format!("gagal:{kunci}");
        if peta.get(&k).is_some_and(|(_, v)| v != "0") {
            self.simpan_sistem(&[(k, "0".into()), (format!("kunci:{kunci}"), "0".into())]).await?;
        }
        Ok(())
    }

    pub async fn pastikan_baris(&self, info: &HashMap<String, InfoTab>, tab: &str, sampai: usize) -> Hasil<i64> {
        let tab_info = info.get(tab).copied().ok_or_else(|| AppError::internal(format!("tab {tab} tidak ditemukan")))?;
        let kurang = sampai as i64 - tab_info.baris;
        if kurang > 0 {
            self.sheets.struktur(vec![json!({ "appendDimension": { "sheetId": tab_info.id, "dimension": "ROWS", "length": kurang } })]).await?;
        }
        Ok(tab_info.id)
    }
}

/// Baris Log_SuratJalan (mulai A2) jadi daftar surat jalan, terbaru dulu.
pub fn urai_sj(baris: &[Vec<String>]) -> Vec<SuratJalan> {
    let mut daftar: Vec<SuratJalan> = baris
        .iter()
        .enumerate()
        .filter(|(_, b)| !sel(b, 0).is_empty())
        .map(|(i, b)| {
            let orders: Vec<String> = sel(b, 4).split([',', ';', ' ', '\n']).map(normal_order).filter(|o| !o.is_empty()).collect();
            SuratJalan {
                baris: i + 2,
                sj: sel(b, 0).into(),
                tanggal: sel(b, 1).into(),
                keluar: sel(b, 2).into(),
                sprinter: sel(b, 3).to_uppercase(),
                jumlah: sel(b, 5).parse().unwrap_or(orders.len()),
                orders,
                status: status_log(sel(b, 6), sel(b, 7), sel(b, 8)),
                tiba: sel(b, 7).into(),
                kembali: sel(b, 8).into(),
                dibuat: sel(b, 9).into(),
            }
        })
        .collect();
    daftar.sort_by(|a, b| b.dibuat.cmp(&a.dibuat).then_with(|| b.sj.cmp(&a.sj)));
    daftar
}

/// Baris Master_Sprinter (mulai A2).
pub fn urai_sprinter(baris: &[Vec<String>]) -> Vec<Sprinter> {
    baris
        .iter()
        .enumerate()
        .filter(|(_, b)| !sel(b, 0).is_empty())
        .map(|(i, b)| Sprinter {
            baris: i + 2,
            nama: sel(b, 0).to_uppercase(),
            pin: sel(b, 1).into(),
            aktif: !sel(b, 2).eq_ignore_ascii_case("tidak"),
            hp: sel(b, 3).into(),
            login: sel(b, 4).into(),
        })
        .collect()
}

/// Baris _Sistem (mulai A2): kunci -> (nomor baris, nilai).
pub fn urai_sistem(baris: &[Vec<String>]) -> PetaSistem {
    baris
        .iter()
        .enumerate()
        .filter(|(_, b)| !sel(b, 0).is_empty())
        .map(|(i, b)| (sel(b, 0).to_string(), (i + 2, sel(b, 1).to_string())))
        .collect()
}

/// Kolom C "data sla" (mulai C1, baris 1 = header): nomor order -> nomor baris.
pub fn peta_baris_order(kolom: &[Vec<String>]) -> HashMap<String, usize> {
    kolom
        .iter()
        .enumerate()
        .skip(1)
        .filter_map(|(i, b)| {
            let o = normal_order(sel(b, 0));
            (!o.is_empty()).then_some((o, i + 1))
        })
        .collect()
}

pub fn aktif_di(daftar: &[Sprinter], nama: &str) -> Hasil<Sprinter> {
    daftar.iter().find(|s| s.nama == nama && s.aktif).cloned().ok_or_else(|| AppError::belum_login("Akun sprinter tidak aktif. Hubungi admin."))
}

pub fn salin_format(sheet_id: i64, sumber: usize, mulai: usize, akhir: usize, kolom: usize) -> Value {
    json!({ "copyPaste": {
        "source": { "sheetId": sheet_id, "startRowIndex": sumber - 1, "endRowIndex": sumber, "startColumnIndex": 0, "endColumnIndex": kolom },
        "destination": { "sheetId": sheet_id, "startRowIndex": mulai - 1, "endRowIndex": akhir, "startColumnIndex": 0, "endColumnIndex": kolom },
        "pasteType": "PASTE_FORMAT"
    } })
}
