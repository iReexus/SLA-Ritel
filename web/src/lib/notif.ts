import { useEffect, useSyncExternalStore } from "react";
import { api } from "./api";
import type { SuratJalan } from "./tipe";

/**
 * Notifikasi Chrome (dengan suara) saat surat jalan sampai toko atau sampai gudang.
 * Perubahan dibaca dari /api/admin/ringkas: jam tiba kosong -> terisi = Sampai Toko,
 * jam kembali kosong -> terisi = Sampai Gudang. Data pertama hanya dicatat (tidak
 * memunculkan notifikasi), jadi riwayat lama tidak ikut berbunyi.
 */

const KUNCI_AKTIF = "sla-ritel:notif-sampai";
const AWALAN_SUDAH = "sla-ritel:notif:";
/** Jeda cek saat notifikasi aktif. Chrome bisa memperlambat tab yang tersembunyi sampai sekitar 1 menit. */
const JEDA_PANTAU = 15000;

type Jenis = "toko" | "gudang";

interface Ringkas {
  menunggu: SuratJalan[];
  riwayat: SuratJalan[];
}

let aktif = bacaAktif();
const pendengar = new Set<() => void>();
const kabari = () => pendengar.forEach((f) => f());

function bacaAktif(): boolean {
  try {
    return localStorage.getItem(KUNCI_AKTIF) === "1" && typeof Notification !== "undefined" && Notification.permission === "granted";
  } catch {
    return false;
  }
}

export function useNotifAktif(): boolean {
  return useSyncExternalStore(
    (f) => {
      pendengar.add(f);
      return () => pendengar.delete(f);
    },
    () => aktif
  );
}

export const notifDidukung = () => typeof window !== "undefined" && "Notification" in window;

/* ---------- Suara ---------- */

let audio: AudioContext | null = null;

function konteksAudio(): AudioContext | null {
  try {
    audio ??= new AudioContext();
    if (audio.state === "suspended") void audio.resume();
    return audio;
  } catch {
    return null;
  }
}

// Chrome hanya mengizinkan suara setelah ada klik/ketik di halaman. Setelah muat ulang,
// klik pertama di mana saja menyalakan kembali suara.
if (typeof window !== "undefined") {
  const buka = () => {
    if (aktif) konteksAudio();
  };
  window.addEventListener("pointerdown", buka, { capture: true });
  window.addEventListener("keydown", buka, { capture: true });
}

/** Toko: dua nada naik. Gudang: tiga nada naik (lebih panjang). */
export function bunyikan(jenis: Jenis) {
  const ctx = konteksAudio();
  if (!ctx) return;
  const nada = jenis === "toko" ? [784, 1047] : [659, 784, 1047];
  const mulai = ctx.currentTime + 0.02;
  nada.forEach((f, i) => {
    const t = mulai + i * 0.18;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = f;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.35, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.55);
  });
}

/* ---------- Nyala / mati ---------- */

export type HasilNyala = "aktif" | "ditolak" | "tidak-didukung";

/** Dipanggil dari klik tombol (Chrome butuh klik untuk minta izin dan memutar suara). */
export async function nyalakanNotif(): Promise<HasilNyala> {
  if (!notifDidukung()) return "tidak-didukung";
  konteksAudio();
  const izin = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
  if (izin !== "granted") return "ditolak";
  aktif = true;
  try {
    localStorage.setItem(KUNCI_AKTIF, "1");
  } catch {
    // abaikan
  }
  kabari();
  tampilkan("Notifikasi aktif", "Chrome akan berbunyi saat surat jalan sampai toko atau sampai gudang.", "sla-ritel-tes", "toko");
  return "aktif";
}

export function matikanNotif() {
  aktif = false;
  try {
    localStorage.setItem(KUNCI_AKTIF, "0");
  } catch {
    // abaikan
  }
  kabari();
}

function tampilkan(judul: string, isi: string, tag: string, jenis: Jenis) {
  bunyikan(jenis);
  try {
    const n = new Notification(judul, { body: isi, tag, icon: "/logo.png", badge: "/favicon.png" });
    n.onclick = () => {
      window.focus();
      n.close();
    };
  } catch {
    // Beberapa browser (mis. Chrome Android) tidak bisa new Notification dari halaman.
  }
}

/* ---------- Deteksi perubahan ---------- */

const terakhir = new Map<string, { tiba: boolean; kembali: boolean }>();
let sudahDicatat = false;
let terakhirDiumpan = 0;

/** Satu tab saja yang membunyikan notifikasi untuk SJ + status yang sama. */
function klaim(sj: string, jenis: Jenis): boolean {
  try {
    const kunci = `${AWALAN_SUDAH}${sj}:${jenis}`;
    if (localStorage.getItem(kunci)) return false;
    localStorage.setItem(kunci, String(Date.now()));
    return true;
  } catch {
    return true;
  }
}

function bersihkanKlaim() {
  try {
    const batas = Date.now() - 2 * 24 * 3600 * 1000;
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k?.startsWith(AWALAN_SUDAH) && Number(localStorage.getItem(k)) < batas) localStorage.removeItem(k);
    }
  } catch {
    // abaikan
  }
}

/** Panggil setiap kali data ringkas baru didapat (halaman Input Order juga memanggil ini). */
export function amatiRingkas(d: Ringkas) {
  terakhirDiumpan = Date.now();
  const semua = new Map<string, SuratJalan>();
  for (const s of [...d.riwayat, ...d.menunggu]) semua.set(s.sj, s);
  const kejadian: { s: SuratJalan; jenis: Jenis }[] = [];
  for (const [sj, s] of semua) {
    const kini = { tiba: !!s.tiba?.trim(), kembali: !!s.kembali?.trim() };
    const lama = terakhir.get(sj);
    if (sudahDicatat && lama) {
      if (!lama.kembali && kini.kembali) kejadian.push({ s, jenis: "gudang" });
      else if (!lama.tiba && kini.tiba) kejadian.push({ s, jenis: "toko" });
    }
    terakhir.set(sj, kini);
  }
  if (!sudahDicatat) bersihkanKlaim();
  sudahDicatat = true;
  if (!aktif || !notifDidukung() || Notification.permission !== "granted") return;
  for (const { s, jenis } of kejadian) {
    if (!klaim(s.sj, jenis)) continue;
    const judul = jenis === "toko" ? `Sampai Toko: ${s.sj}` : `Sampai Gudang: ${s.sj}`;
    const jam = jenis === "toko" ? s.tiba : s.kembali;
    const isi = `${s.sprinter} · ${jam} · ${s.jumlah} order`;
    tampilkan(judul, isi, `sla-ritel-${s.sj}-${jenis}`, jenis);
  }
}

/**
 * Selama notifikasi aktif, cek ringkas tiap 15 detik di semua halaman admin, juga saat
 * tab tidak terlihat (supaya notifikasi tetap muncul ketika kerja di tab lain).
 * Dilewati bila halaman Input Order baru saja memuat data yang sama.
 */
export function usePantauSampai(boleh: boolean) {
  const nyala = useNotifAktif();
  useEffect(() => {
    if (!boleh || !nyala) return;
    let jalan = false;
    const tarik = async () => {
      if (jalan || Date.now() - terakhirDiumpan < JEDA_PANTAU / 2) return;
      jalan = true;
      try {
        amatiRingkas(await api.ambil<Ringkas>("/api/admin/ringkas"));
      } catch {
        // coba lagi di putaran berikutnya
      } finally {
        jalan = false;
      }
    };
    void tarik();
    const t = setInterval(() => void tarik(), JEDA_PANTAU);
    return () => clearInterval(t);
  }, [boleh, nyala]);
}
