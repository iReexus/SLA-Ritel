import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Batas lokasi tombol sprinter. Aturannya dikirim server lewat /api/sprinter/tugas
 * (null bila cek lokasi dimatikan). Server memeriksa ulang koordinat yang dikirim.
 */
export interface Titik {
  lat: number;
  lng: number;
}

export interface AturanLokasi {
  toko: Titik;
  gudang: Titik;
  /** Radius area tiap titik, meter. */
  radius: number;
  /** Bacaan yang lebih kasar dari ini dianggap belum akurat, meter. */
  akurasiMaks: number;
}

export interface PosisiHp {
  lat: number;
  lng: number;
  /** Akurasi dalam meter. */
  akurasi: number;
  /** Epoch ms bacaan diambil. */
  waktu: number;
}

export type Tujuan = "toko" | "gudang";

export type KeadaanLokasi =
  | { jenis: "mati" }
  | { jenis: "tidak-didukung" }
  | { jenis: "mencari" }
  | { jenis: "ditolak" }
  | { jenis: "galat"; pesan: string }
  | { jenis: "ada"; posisi: PosisiHp };

export interface NilaiTitik {
  /** true: boleh ditekan, false: tombol dikunci, null: belum pasti (dicek lagi saat ditekan). */
  boleh: boolean | null;
  teks: string;
  nada: "ok" | "waspada" | "bahaya";
}

/** Bacaan yang lebih tua dari ini diambil ulang saat tombol ditekan. */
const UMUR_BACAAN = 15000;

export const PESAN_DITOLAK = "Izin lokasi ditolak. Di Chrome ketuk ikon di kiri alamat, pilih Izin > Lokasi > Izinkan, lalu muat ulang halaman.";
const PESAN_TIDAK_ADA = "Lokasi HP belum didapat. Pastikan Lokasi/GPS HP menyala, lalu coba lagi.";

/** Jarak dua titik (haversine), meter. Sama dengan perhitungan server. */
export function jarakMeter(a: Titik, b: Titik): number {
  const R = 6371008.8;
  const rad = (x: number) => (x * Math.PI) / 180;
  const df = rad(b.lat - a.lat);
  const dl = rad(b.lng - a.lng);
  const h = Math.sin(df / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dl / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const bulat = (m: number) => `${Math.round(m)} m`;

/** Nilai posisi HP terhadap titik tujuan, dengan aturan yang sama seperti server. */
export function nilaiTitik(keadaan: KeadaanLokasi, aturan: AturanLokasi | null | undefined, tujuan: Tujuan): NilaiTitik {
  if (!aturan || keadaan.jenis === "mati") return { boleh: true, teks: "", nada: "ok" };
  switch (keadaan.jenis) {
    case "tidak-didukung":
      return { boleh: false, teks: "HP / browser ini tidak bisa memberi lokasi. Buka di Chrome terbaru.", nada: "bahaya" };
    case "ditolak":
      return { boleh: false, teks: PESAN_DITOLAK, nada: "bahaya" };
    case "mencari":
      return { boleh: null, teks: "Mencari lokasi HP...", nada: "waspada" };
    case "galat":
      return { boleh: null, teks: keadaan.pesan, nada: "waspada" };
  }
  const p = keadaan.posisi;
  const jarak = jarakMeter(p, aturan[tujuan]);
  if (p.akurasi > aturan.akurasiMaks) {
    return { boleh: null, teks: `Lokasi belum akurat (±${bulat(p.akurasi)}). Tunggu sebentar atau pindah ke tempat lebih terbuka.`, nada: "waspada" };
  }
  if (jarak > aturan.radius) {
    return { boleh: false, teks: `Sekitar ${bulat(jarak)} dari ${tujuan}. Tombol aktif dalam ${bulat(aturan.radius)} dari ${tujuan}.`, nada: "waspada" };
  }
  return { boleh: true, teks: `Di area ${tujuan} (${bulat(jarak)} dari titik).`, nada: "ok" };
}

function dariGeo(p: GeolocationPosition): PosisiHp {
  return { lat: p.coords.latitude, lng: p.coords.longitude, akurasi: p.coords.accuracy, waktu: p.timestamp || Date.now() };
}

function keadaanGalat(e: GeolocationPositionError): KeadaanLokasi {
  if (e.code === e.PERMISSION_DENIED) return { jenis: "ditolak" };
  return { jenis: "galat", pesan: PESAN_TIDAK_ADA };
}

export class GalatLokasi extends Error {}

/**
 * Pantau lokasi HP selama `aktif` dan halaman terlihat (berhenti saat layar dikunci / tab
 * disembunyikan, supaya baterai tidak terkuras). `ambilSegar` dipakai saat tombol ditekan.
 */
export function useLokasi(aktif: boolean) {
  const didukung = typeof navigator !== "undefined" && "geolocation" in navigator;
  const [keadaan, setKeadaan] = useState<KeadaanLokasi>(() => (!aktif ? { jenis: "mati" } : didukung ? { jenis: "mencari" } : { jenis: "tidak-didukung" }));
  const terakhir = useRef<PosisiHp | null>(null);

  const terima = useCallback((p: PosisiHp) => {
    terakhir.current = p;
    setKeadaan({ jenis: "ada", posisi: p });
  }, []);

  useEffect(() => {
    if (!aktif) {
      setKeadaan({ jenis: "mati" });
      return;
    }
    if (!didukung) {
      setKeadaan({ jenis: "tidak-didukung" });
      return;
    }
    let id: number | null = null;
    const henti = () => {
      if (id !== null) navigator.geolocation.clearWatch(id);
      id = null;
    };
    const mulai = () => {
      if (id !== null || document.visibilityState !== "visible") return;
      setKeadaan((k) => (k.jenis === "ada" ? k : { jenis: "mencari" }));
      id = navigator.geolocation.watchPosition(
        (p) => terima(dariGeo(p)),
        (e) => {
          // Waktu habis sesaat tidak menghapus bacaan terakhir yang masih ada.
          if (e.code === e.TIMEOUT && terakhir.current) return;
          setKeadaan(keadaanGalat(e));
        },
        { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 }
      );
    };
    const ubahTampil = () => (document.visibilityState === "visible" ? mulai() : henti());
    mulai();
    document.addEventListener("visibilitychange", ubahTampil);
    return () => {
      document.removeEventListener("visibilitychange", ubahTampil);
      henti();
    };
  }, [aktif, didukung, terima]);

  /** Posisi untuk tombol yang baru ditekan: bacaan terakhir bila masih segar, kalau tidak ambil baru. */
  const ambilSegar = useCallback((): Promise<PosisiHp> => {
    const p = terakhir.current;
    if (p && Date.now() - p.waktu < UMUR_BACAAN) return Promise.resolve(p);
    if (!didukung) return Promise.reject(new GalatLokasi("HP / browser ini tidak bisa memberi lokasi."));
    return new Promise((ok, gagal) => {
      navigator.geolocation.getCurrentPosition(
        (g) => {
          const baru = dariGeo(g);
          terima(baru);
          ok(baru);
        },
        (e) => {
          const k = keadaanGalat(e);
          setKeadaan((lama) => (k.jenis === "galat" && lama.jenis === "ada" ? lama : k));
          gagal(new GalatLokasi(k.jenis === "ditolak" ? PESAN_DITOLAK : PESAN_TIDAK_ADA));
        },
        { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
      );
    });
  }, [didukung, terima]);

  return { keadaan, ambilSegar };
}
