export interface Rekaman {
  tanggal: string;
  hari: string;
  order: string;
  konsumen: string;
  qty: number;
  tipe: string;
  jamMasuk: string;
  jamSelesai: string;
  jamKeluar: string;
  sprinter: string;
  jamSampai: string;
  picker: string;
  proses: number | null;
  tunggu: number | null;
  antar: number | null;
  total: number | null;
  jam: number | null;
  jamGudang: string;
  kembali: number | null;
  sj: string;
  valid: boolean;
  alasan: string;
}

const KOLOM: [keyof Rekaman | "jamKe", string, number][] = [
  ["tanggal", "tanggal", 0],
  ["hari", "hari", 1],
  ["order", "no pesanan", 2],
  ["konsumen", "konsumen", 3],
  ["qty", "qty", 4],
  ["tipe", "tipe order", 5],
  ["jamMasuk", "jam masuk wms", 6],
  ["jamSelesai", "jam selesai", 7],
  ["jamKeluar", "jam keluar", 8],
  ["sprinter", "sprinter", 9],
  ["jamSampai", "jam sampai toko", 10],
  ["picker", "picker", 11],
  ["proses", "proses", 12],
  ["tunggu", "tunggu", 13],
  ["antar", "antar", 14],
  ["total", "total", 15],
  ["jamKe", "jam masuk (jam", 16],
  ["jamGudang", "jam sampai gudang", 18],
  ["kembali", "waktu toko", 19],
  ["sj", "no surat jalan", 20]
];

/** Pemisah nama saat satu order dikerjakan beberapa picker (sama dengan backend). */
export const PEMISAH_PICKER = ", ";

/** Pecah isi kolom picker jadi daftar nama. Data lama berisi satu nama tetap jadi satu nama. */
export function pecahPicker(teks: string): string[] {
  const hasil: string[] = [];
  for (const n of teks.split(",")) {
    const nama = n.trim().replace(/\s+/g, " ").toUpperCase();
    if (nama && nama !== "-" && !hasil.includes(nama)) hasil.push(nama);
  }
  return hasil;
}

export function petaKolom(header: string[]): Record<string, number> {
  const kecil = header.map((h) => h.trim().toLowerCase());
  const peta: Record<string, number> = {};
  for (const [kunci, awalan, cadangan] of KOLOM) {
    const i = kecil.findIndex((h) => h.startsWith(awalan));
    peta[kunci] = i >= 0 ? i : cadangan;
  }
  return peta;
}

export function angka(teks: string | undefined): number | null {
  const t = (teks ?? "").trim();
  if (!t || t === "-") return null;
  if (t.includes(":")) {
    const p = t.replace("-", "").split(":").map(Number);
    if (p.some(Number.isNaN)) return null;
    return (t.startsWith("-") ? -1 : 1) * (p.length === 3 ? p[0] * 60 + p[1] + p[2] / 60 : p[0] + p[1] / 60);
  }
  const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
  return Number.isFinite(n) ? n : null;
}

export function tanggalIso(teks: string): string {
  const t = teks.trim().split(" ")[0] ?? "";
  let m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(t);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  return "";
}

export function ubahBaris(baris: string[], peta: Record<string, number>): Rekaman {
  const s = (k: string) => (baris[peta[k]] ?? "").trim();
  const jamMasuk = s("jamMasuk");
  const jamKe = angka(s("jamKe"));
  const jamDariMasuk = /^(\d{1,2}):/.exec(jamMasuk);
  const r: Rekaman = {
    tanggal: tanggalIso(s("tanggal")),
    hari: s("hari").toUpperCase(),
    order: s("order"),
    konsumen: s("konsumen"),
    qty: angka(s("qty")) ?? 0,
    tipe: s("tipe") || "Tanpa tipe",
    jamMasuk,
    jamSelesai: s("jamSelesai"),
    jamKeluar: s("jamKeluar"),
    sprinter: s("sprinter").toUpperCase(),
    jamSampai: s("jamSampai"),
    picker: pecahPicker(s("picker")).join(PEMISAH_PICKER) || "-",
    proses: angka(s("proses")),
    tunggu: angka(s("tunggu")),
    antar: angka(s("antar")),
    total: angka(s("total")),
    jam: jamKe !== null ? Math.floor(jamKe) : jamDariMasuk ? Number(jamDariMasuk[1]) : null,
    jamGudang: s("jamGudang"),
    kembali: angka(s("kembali")),
    sj: s("sj"),
    valid: false,
    alasan: ""
  };
  if (!r.tanggal || !r.order) r.alasan = "Tanggal / Pesanan kosong";
  else if (!r.jamKeluar.includes(":")) r.alasan = "Jam Keluar invalid";
  else if (!r.jamSampai.includes(":")) r.alasan = "Jam Sampai invalid";
  else if (r.total === null) r.alasan = "Total durasi kosong/invalid";
  else if (r.proses === null || r.tunggu === null || r.antar === null) r.alasan = "Durasi tahap belum lengkap";
  else if (r.sprinter === "GUDANG" || r.sprinter === "BESOK") r.alasan = "Non-SLA";
  r.valid = !r.alasan;
  return r;
}

export function labelSprinter(nama: string): string {
  if (nama === "GUDANG") return "Diambil di gudang";
  if (nama === "BESOK") return "Dikirim besok";
  return nama || "-";
}

export function rata(nilai: number[]): number | null {
  return nilai.length ? nilai.reduce((a, b) => a + b, 0) / nilai.length : null;
}

export function median(nilai: number[]): number | null {
  if (!nilai.length) return null;
  const u = [...nilai].sort((a, b) => a - b);
  const t = Math.floor(u.length / 2);
  return u.length % 2 ? u[t] : (u[t - 1] + u[t]) / 2;
}

export function p80(nilai: number[]): number | null {
  if (!nilai.length) return null;
  const u = [...nilai].sort((a, b) => a - b);
  return u[Math.max(0, Math.ceil(u.length * 0.8) - 1)];
}

export function angkaDari(daftar: Rekaman[], kunci: "proses" | "tunggu" | "antar" | "total" | "kembali"): number[] {
  return daftar.map((r) => r[kunci]).filter((n): n is number => n !== null);
}

export interface Ringkas {
  total: number;
  tepat: number;
  lewat: number;
  persen: number;
  rata: number | null;
  median: number | null;
  p80: number | null;
  qty: number;
}

export function ringkas(daftar: Rekaman[], batas: number): Ringkas {
  const valid = daftar.filter((r) => r.valid);
  const total = angkaDari(valid, "total");
  const tepat = total.filter((t) => t <= batas).length;
  return {
    total: valid.length,
    tepat,
    lewat: valid.length - tepat,
    persen: valid.length ? (tepat / valid.length) * 100 : 0,
    rata: rata(total),
    median: median(total),
    p80: p80(total),
    qty: valid.reduce((a, r) => a + r.qty, 0)
  };
}

function bulatPersen(persen: number): number {
  return Number(persen.toFixed(1));
}

export function lulus(persen: number, target: number): boolean {
  return bulatPersen(persen) >= target;
}

export function kelompok<T>(daftar: T[], kunci: (x: T) => string): Map<string, T[]> {
  const peta = new Map<string, T[]>();
  for (const x of daftar) {
    const k = kunci(x);
    const isi = peta.get(k);
    if (isi) isi.push(x);
    else peta.set(k, [x]);
  }
  return peta;
}

export const WARNA_STATUS = ["#12a312", "#e09a22", "#d33a2c"];

export function tingkatStatus(persen: number, target: number): number {
  const nilai = bulatPersen(persen);
  if (nilai >= target) return 0;
  if (nilai >= target - 10) return 1;
  return 2;
}

export function warnaStatus(persen: number, target: number): string {
  return WARNA_STATUS[tingkatStatus(persen, target)];
}

export function rentangJam(daftar: Rekaman[]): number[] {
  const jam = daftar.map((r) => r.jam).filter((j): j is number => j !== null && j >= 0 && j <= 23);
  const awal = Math.min(8, ...jam);
  const akhir = Math.max(17, ...jam);
  return Array.from({ length: akhir - awal + 1 }, (_, i) => awal + i);
}

export const BIN_TELAT = [
  { label: "<= 15 mnt", atas: 15 },
  { label: "<= 20 mnt", atas: 20 },
  { label: "<= 25 mnt", atas: 25 },
  { label: "<= 30 mnt", atas: 30 },
  { label: "> 30 mnt", atas: Infinity }
];

export function binTelat(daftar: Rekaman[], batas: number) {
  const bin = BIN_TELAT.filter((b) => b.atas > batas);
  const lewat = daftar.filter((r) => r.valid && (r.total ?? 0) > batas);
  return bin.map((b, i) => {
    const bawah = i === 0 ? batas : bin[i - 1].atas;
    const isi = lewat.filter((r) => (r.total ?? 0) > bawah && (r.total ?? 0) <= b.atas);
    const label = b.atas === Infinity ? `> ${bawah} menit` : `> ${bawah} - ${b.atas} menit`;
    const tipe = new Map<string, number>();
    for (const r of isi) tipe.set(r.tipe, (tipe.get(r.tipe) ?? 0) + 1);
    return { label, bawah, atas: b.atas, jumlah: isi.length, persen: lewat.length ? (isi.length / lewat.length) * 100 : 0, tipe: [...tipe].sort((x, y) => y[1] - x[1]) };
  });
}

export const fmtMenit = (n: number | null | undefined) => (n === null || n === undefined ? "-" : `${n.toFixed(1).replace(".", ",")} mnt`);
export const fmtPersen = (n: number) => `${n.toFixed(1).replace(".", ",")}%`;
export const fmtAngka = (n: number) => n.toLocaleString("id-ID");

const NAMA_BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
const NAMA_HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

export function labelBulan(ym: string, pendek = false): string {
  const [y, m] = ym.split("-").map(Number);
  const nama = NAMA_BULAN[m - 1] ?? ym;
  return `${pendek ? nama.slice(0, 3) : nama} ${y}`;
}

export function labelTanggal(iso: string, panjang = false): string {
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  const dasar = `${d.getDate()} ${NAMA_BULAN[d.getMonth()].slice(0, 3)} ${d.getFullYear()}`;
  return panjang ? `${NAMA_HARI[d.getDay()]}, ${d.getDate()} ${NAMA_BULAN[d.getMonth()]} ${d.getFullYear()}` : dasar;
}

export function isoTanggal(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function mingguIso(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  const hari = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - hari + 3);
  const kamisPertama = new Date(d.getFullYear(), 0, 4);
  const minggu = 1 + Math.round(((d.getTime() - kamisPertama.getTime()) / 86400000 - 3 + ((kamisPertama.getDay() + 6) % 7)) / 7);
  return `${d.getFullYear()}-W${String(minggu).padStart(2, "0")}`;
}

export function tanggalMinggu(minggu: string): string[] {
  const m = /^(\d{4})-W(\d{2})$/.exec(minggu);
  if (!m) return [];
  const empat = new Date(Number(m[1]), 0, 4);
  const senin = new Date(empat);
  senin.setDate(empat.getDate() - ((empat.getDay() + 6) % 7) + (Number(m[2]) - 1) * 7);
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(senin);
    d.setDate(senin.getDate() + i);
    return isoTanggal(d);
  });
}

export function keCsv(header: string[], baris: (string | number)[][]): string {
  const sel = (v: string | number) => {
    const t = String(v);
    const aman = /^[=+@\t]/.test(t) ? `'${t}` : t;
    return /[",\n;]/.test(aman) ? `"${aman.replace(/"/g, '""')}"` : aman;
  };
  return "﻿" + [header, ...baris].map((b) => b.map(sel).join(",")).join("\n");
}

export function unduh(nama: string, isi: string | Blob, tipe = "text/csv;charset=utf-8") {
  const blob = typeof isi === "string" ? new Blob([isi], { type: tipe }) : isi;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nama;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
