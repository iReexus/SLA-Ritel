import { GalatApi } from "./api";

/**
 * Tekan tombol sprinter yang belum dikonfirmasi server. Disimpan di HP (localStorage)
 * supaya tidak hilang saat sinyal putus, layar dikunci, atau tab ditutup, lalu dikirim
 * ulang otomatis sampai server menerimanya.
 */
export interface TekanTertunda {
  sj: string;
  aksi: "tiba" | "kembali";
  /** Jam WIB saat tombol ditekan (HH:MM:SS). */
  jam: string;
  /** Nama sprinter yang menekan; hanya dikirim dengan sesi nama yang sama. */
  nama: string;
  /** Waktu tekan (epoch ms). */
  ditekan: number;
  /** Posisi HP saat tombol ditekan; dinilai server terhadap titik toko/gudang. Tidak ada pada tekan lama. */
  lokasi?: { lat: number; lng: number; akurasi: number };
}

const KUNCI = "sprinter-antrean";
/** Tekan yang tertahan lebih dari ini dibuang (misalnya HP baru dibuka besoknya). */
export const UMUR_ANTREAN = 12 * 3600 * 1000;

export function bacaAntrean(): TekanTertunda[] {
  try {
    const isi = JSON.parse(localStorage.getItem(KUNCI) ?? "[]") as unknown;
    if (!Array.isArray(isi)) return [];
    return isi.filter(
      (x): x is TekanTertunda =>
        !!x && typeof x.sj === "string" && (x.aksi === "tiba" || x.aksi === "kembali") && typeof x.jam === "string" && typeof x.nama === "string" && typeof x.ditekan === "number"
    );
  } catch {
    return [];
  }
}

export function simpanAntrean(daftar: TekanTertunda[]) {
  try {
    if (daftar.length) localStorage.setItem(KUNCI, JSON.stringify(daftar));
    else localStorage.removeItem(KUNCI);
  } catch {
    // penyimpanan penuh / mode privat: antrean tetap jalan di memori
  }
}

/** Galat yang layak dicoba ulang: tidak ada sinyal, waktu habis, server sibuk / error. */
export function bisaDiulang(e: unknown): boolean {
  if (!(e instanceof GalatApi)) return true;
  return e.status === 0 || e.status === 408 || e.status === 429 || e.status >= 500;
}
