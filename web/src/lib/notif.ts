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
// v2: tab lama (versi tanpa ucapan) tidak lagi "mengambil" giliran bunyi dari tab baru.
const AWALAN_SUDAH = "sla-ritel:notif2:";
/** Jeda cek saat notifikasi aktif. Chrome bisa memperlambat tab yang tersembunyi sampai sekitar 1 menit. */
const JEDA_PANTAU = 15000;

type Jenis = "toko" | "gudang" | "pesanan";

interface PesananMasuk {
  id: string;
  order: string;
  konsumen: string;
  metode: string;
  waktu: (number | null)[];
}

interface Ringkas {
  menunggu: SuratJalan[];
  riwayat: SuratJalan[];
}

let aktif = bacaAktif();
const pendengar = new Set<() => void>();
const kabari = () => pendengar.forEach((f) => f());

function bacaAktif(): boolean {
  try {
    return localStorage.getItem(KUNCI_AKTIF) === "1";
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

/** Izin notifikasi Windows/Chrome: granted, denied, default, atau tidak-didukung. */
export const izinNotif = (): NotificationPermission | "tidak-didukung" => (notifDidukung() ? Notification.permission : "tidak-didukung");

/* ---------- Kotak notifikasi di halaman (cadangan bila notifikasi Windows tidak muncul) ---------- */

export interface Kejadian {
  id: number;
  judul: string;
  isi: string;
  jenis: Jenis;
}

let kotak: Kejadian[] = [];
let idKejadian = 0;
const pendengarKotak = new Set<() => void>();

export function useKotakNotif(): Kejadian[] {
  return useSyncExternalStore(
    (f) => {
      pendengarKotak.add(f);
      return () => pendengarKotak.delete(f);
    },
    () => kotak
  );
}

export function tutupKotak(id?: number) {
  kotak = id === undefined ? [] : kotak.filter((k) => k.id !== id);
  pendengarKotak.forEach((f) => f());
}

const LAMA_KOTAK = 10000;

function jadwalTutup(id: number) {
  setTimeout(() => {
    if (document.hidden) document.addEventListener("visibilitychange", () => jadwalTutup(id), { once: true });
    else tutupKotak(id);
  }, LAMA_KOTAK);
}

function tambahKotak(judul: string, isi: string, jenis: Jenis) {
  kotak = [{ id: ++idKejadian, judul, isi, jenis }, ...kotak].slice(0, 6);
  pendengarKotak.forEach((f) => f());
  jadwalTutup(idKejadian);
  kedipJudul(judul);
}

/* Judul tab berkedip selama tab di belakang, supaya terlihat di taskbar. */
let judulAsli = "";
let kedip: ReturnType<typeof setInterval> | null = null;
function kedipJudul(teks: string) {
  if (typeof document === "undefined" || !document.hidden) return;
  if (!kedip) judulAsli = document.title;
  else clearInterval(kedip);
  let ganti = false;
  kedip = setInterval(() => {
    ganti = !ganti;
    document.title = ganti ? `🔔 ${teks}` : judulAsli;
  }, 1000);
}
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && kedip) {
      clearInterval(kedip);
      kedip = null;
      document.title = judulAsli;
    }
  });
}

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

const NAMA_TEREKAM = ["rafly", "pebry", "agung", "johari", "amar", "aditia", "akhdan", "ardhi", "rizki", "deni", "muhsin", "ilham"];
const rekaman = new Map<string, Promise<AudioBuffer>>();
let antreSampai = 0;

function muatRekaman(ctx: AudioContext, nama: string): Promise<AudioBuffer> {
  const ada = rekaman.get(nama);
  if (ada) return ada;
  const baru = fetch(`/suara/${nama}.mp3`).then(async (r) => {
    if (!r.ok) throw new Error(`${nama}: status ${r.status}`);
    return ctx.decodeAudioData(await r.arrayBuffer());
  });
  rekaman.set(nama, baru);
  baru.catch(() => rekaman.delete(nama));
  return baru;
}

async function putarRekaman(nama: string[], jeda: number, cadangan: () => void) {
  const ctx = konteksAudio();
  if (!ctx) return;
  try {
    const potongan = await Promise.all(nama.map((n) => muatRekaman(ctx, n)));
    let t = Math.max(ctx.currentTime + jeda, antreSampai);
    for (const buffer of potongan) {
      const sumber = ctx.createBufferSource();
      sumber.buffer = buffer;
      sumber.connect(ctx.destination);
      sumber.start(t);
      t += buffer.duration;
    }
    antreSampai = t + 0.3;
  } catch (e) {
    console.warn("[notif] rekaman gagal:", e);
    cadangan();
  }
}

export function rekamanSprinter(sprinter: string): string | undefined {
  return sprinter.toLowerCase().split(/[^a-z]+/).find((kata) => NAMA_TEREKAM.includes(kata));
}

/** Toko: dua nada naik. Gudang: tiga nada naik (lebih panjang). */
export function bunyikan(jenis: Exclude<Jenis, "pesanan">) {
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

/* ---------- Suara ucapan ("Agung sampai toko") ---------- */

let suaraId: SpeechSynthesisVoice | null | undefined;

/** Suara Indonesia: utamakan yang terpasang di komputer (tidak butuh internet), lalu suara Google. */
function pilihSuara(): SpeechSynthesisVoice | null {
  if (suaraId !== undefined) return suaraId;
  const semua = speechSynthesis.getVoices();
  if (!semua.length) return null;
  const id = semua.filter((v) => v.lang.toLowerCase().replace("_", "-").startsWith("id"));
  suaraId = id.find((v) => v.localService) ?? id.find((v) => /google/i.test(v.name)) ?? id[0] ?? null;
  return suaraId;
}

if (typeof window !== "undefined" && "speechSynthesis" in window) {
  speechSynthesis.addEventListener?.("voiceschanged", () => {
    suaraId = undefined;
    pilihSuara();
  });
  pilihSuara();
}

/** Ada suara Bahasa Indonesia di browser ini? (tanpa itu, ucapan memakai suara bawaan browser) */
export const adaSuaraIndonesia = () => typeof window !== "undefined" && "speechSynthesis" in window && !!pilihSuara();

/** Nama dari sheet huruf besar semua; diubah jadi "Agung" supaya tidak dieja per huruf. */
const namaRapi = (n: string) => n.toLowerCase().replace(/(^|\s)\S/g, (h) => h.toUpperCase());

/** Chrome hanya mau bersuara kalau halaman ini sudah pernah diklik/diketik sejak dimuat. */
export function sudahDiklik(): boolean {
  const ua = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
  return ua ? ua.hasBeenActive : true;
}

let mulaiBicara = 0;

function bicara(teks: string, suara: SpeechSynthesisVoice | null, ulang: boolean) {
  const u = new SpeechSynthesisUtterance(teks);
  u.lang = suara?.lang ?? "id-ID";
  if (suara) u.voice = suara;
  u.rate = 0.95;
  u.volume = 1;
  u.onstart = () => {
    mulaiBicara = Date.now();
  };
  u.onend = () => {
    mulaiBicara = 0;
  };
  u.onerror = (e) => {
    mulaiBicara = 0;
    console.warn("[notif] ucapan gagal:", e.error, suara?.name);
    // Suara online (Google) bisa gagal diam-diam; ulangi sekali dengan suara lain di komputer.
    if (ulang && e.error !== "interrupted" && e.error !== "canceled" && e.error !== "not-allowed") {
      const lokal = speechSynthesis.getVoices().find((v) => v.localService && v !== suara && v.lang.toLowerCase().startsWith("id")) ?? null;
      bicara(teks, lokal, false);
    }
  };
  speechSynthesis.speak(u);
}

function ucapkan(teks: string) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  try {
    // Chrome kadang "macet" (masih dianggap berbicara/dijeda tanpa suara): bersihkan dulu.
    if (speechSynthesis.paused) speechSynthesis.resume();
    if (speechSynthesis.speaking && (!mulaiBicara || Date.now() - mulaiBicara > 10000)) speechSynthesis.cancel();
    setTimeout(() => bicara(teks, pilihSuara(), true), 600);
  } catch (e) {
    console.warn("[notif] ucapan gagal:", e);
  }
}

/* ---------- Nyala / mati ---------- */

export type HasilNyala = "aktif" | "ditolak" | "tidak-didukung";

/**
 * Dipanggil dari klik tombol (Chrome butuh klik untuk minta izin dan memutar suara).
 * Tanpa izin pun tetap nyala: kotak di halaman + suara + judul tab berkedip.
 */
export async function nyalakanNotif(): Promise<HasilNyala> {
  konteksAudio();
  let hasil: HasilNyala = "tidak-didukung";
  if (notifDidukung()) {
    let izin = Notification.permission;
    if (izin === "default") {
      try {
        izin = await Notification.requestPermission();
      } catch {
        // Chrome lama memakai callback; anggap belum diizinkan.
      }
    }
    hasil = izin === "granted" ? "aktif" : "ditolak";
  }
  aktif = true;
  try {
    localStorage.setItem(KUNCI_AKTIF, "1");
  } catch {
    // abaikan
  }
  kabari();
  tesNotif();
  return hasil;
}

/** Contoh notifikasi untuk mengecek suara, notifikasi Windows, dan kotak di halaman. */
export function tesNotif() {
  tampilkan("Tes notifikasi", "Contoh: SJ-RTL-000000-000 · SPRINTER · 12:00 · 3 order", "sla-ritel-tes", "toko", "Tes. Sprinter sampai toko", ["sampai-toko"]);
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

function tampilkan(judul: string, isi: string, tag: string, jenis: Jenis, ucapan: string, suara?: string[]) {
  if (jenis !== "pesanan") bunyikan(jenis);
  if (suara) void putarRekaman(suara, jenis === "pesanan" ? 0 : 0.6, () => ucapkan(ucapan));
  else ucapkan(ucapan);
  tambahKotak(judul, isi, jenis);
  if (izinNotif() !== "granted") return;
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
      if (k?.startsWith("sla-ritel:notif:") || (k?.startsWith(AWALAN_SUDAH) && Number(localStorage.getItem(k)) < batas)) localStorage.removeItem(k);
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
  if (!aktif) return;
  for (const { s, jenis } of kejadian) {
    if (!klaim(s.sj, jenis)) continue;
    const judul = jenis === "toko" ? `Sampai Toko: ${s.sj}` : `Sampai Gudang: ${s.sj}`;
    const jam = jenis === "toko" ? s.tiba : s.kembali;
    const isi = `${s.sprinter} · ${jam} · ${s.jumlah} order`;
    const ucapan = `${namaRapi(s.sprinter || "Sprinter")} sampai ${jenis === "toko" ? "toko" : "gudang"}`;
    const nama = rekamanSprinter(s.sprinter);
    tampilkan(judul, isi, `sla-ritel-${s.sj}-${jenis}`, jenis, ucapan, nama ? [nama, `sampai-${jenis}`] : undefined);
  }
}

export const pesananOffline = (p: { metode: string }) => /offline/i.test(p.metode);

function kabariPesanan(pesanan: PesananMasuk[], ucapan: string, suara: string) {
  if (!pesanan.length) return;
  const satu = pesanan.length === 1 ? pesanan[0] : null;
  const judul = satu ? `Pesanan masuk: ${satu.order}` : `${pesanan.length} pesanan masuk`;
  const isi = satu ? `${satu.konsumen || "-"} · ${satu.metode}` : pesanan.map((p) => p.order).join(", ");
  tampilkan(judul, isi, `sla-ritel-pesanan-${pesanan[0].id}`, "pesanan", ucapan, [suara]);
}

const pesananTercatat = new Set<string>();
let pesananSiap = false;
let pesananDiumpan = 0;

export function amatiPengambilan(pesanan: PesananMasuk[]) {
  pesananDiumpan = Date.now();
  const baru = pesanan.filter((p) => !p.waktu[2] && !p.waktu[3] && !pesananTercatat.has(p.id));
  baru.forEach((p) => pesananTercatat.add(p.id));
  const pertama = !pesananSiap;
  pesananSiap = true;
  if (pertama || !aktif) return;
  const bunyi = baru.filter((p) => klaim(p.id, "pesanan"));
  kabariPesanan(bunyi.filter((p) => !pesananOffline(p)), "Ada pesanan masuk", "pesanan-masuk");
  kabariPesanan(bunyi.filter(pesananOffline), "Ada pesanan offline masuk", "pesanan-offline");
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
    const tarikPesanan = async () => {
      if (Date.now() - pesananDiumpan < JEDA_PANTAU / 2) return;
      try {
        amatiPengambilan((await api.ambil<{ pesanan: PesananMasuk[] }>("/api/admin/pengambilan")).pesanan);
      } catch (e) {
        console.warn("[notif] cek pesanan gagal:", e);
      }
    };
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
    const cek = () => {
      void tarik();
      void tarikPesanan();
    };
    cek();
    const t = setInterval(cek, JEDA_PANTAU);
    return () => clearInterval(t);
  }, [boleh, nyala]);
}
