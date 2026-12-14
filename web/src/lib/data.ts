import { useEffect, useMemo, useState } from "react";
import { api } from "./api";
import { isoTanggal, labelBulan, labelTanggal, petaKolom, tanggalMinggu, ubahBaris, type Rekaman } from "./sla";

export type Mode = "tahun" | "bulan" | "minggu" | "hari" | "pilih";

export interface Periode {
  mode: Mode;
  tahun: string;
  bulan: string;
  minggu: string;
  hari: string;
  pilih: string[];
}

export interface InfoBulan {
  bulan: string;
  jumlah: number;
}

const EVENT_SEGAR = "sla-segar";
let janjiBulan: Promise<InfoBulan[]> | null = null;
const janjiData = new Map<string, Promise<Rekaman[]>>();

const UMUR_DATA = 60000;
let terakhirSegar = Date.now();

export function segarkanData() {
  terakhirSegar = Date.now();
  janjiBulan = null;
  janjiData.clear();
  window.dispatchEvent(new Event(EVENT_SEGAR));
}

function segarkanBilaBasi() {
  if (!document.hidden && Date.now() - terakhirSegar > UMUR_DATA) segarkanData();
}

document.addEventListener("visibilitychange", segarkanBilaBasi);
setInterval(segarkanBilaBasi, UMUR_DATA);

function ambilBulan(): Promise<InfoBulan[]> {
  janjiBulan ??= api.ambil<InfoBulan[]>("/api/sla/bulan").catch((e: unknown) => {
    janjiBulan = null;
    throw e;
  });
  return janjiBulan;
}

function ambilData(bulan: string): Promise<Rekaman[]> {
  let janji = janjiData.get(bulan);
  if (!janji) {
    janji = api
      .ambil<{ header: string[]; baris: string[][] }>(`/api/sla?bulan=${encodeURIComponent(bulan)}`)
      .then(({ header, baris }) => {
        const peta = petaKolom(header);
        return baris.map((b) => ubahBaris(b, peta));
      })
      .catch((e: unknown) => {
        janjiData.delete(bulan);
        throw e;
      });
    janjiData.set(bulan, janji);
  }
  return janji;
}

function useVersi() {
  const [versi, setVersi] = useState(0);
  useEffect(() => {
    const naik = () => setVersi((v) => v + 1);
    window.addEventListener(EVENT_SEGAR, naik);
    return () => window.removeEventListener(EVENT_SEGAR, naik);
  }, []);
  return versi;
}

export function useDaftarBulan() {
  const versi = useVersi();
  const [daftar, setDaftar] = useState<InfoBulan[] | null>(null);
  const [galat, setGalat] = useState("");
  useEffect(() => {
    let hidup = true;
    ambilBulan()
      .then((d) => hidup && (setDaftar(d), setGalat("")))
      .catch((e: unknown) => hidup && setGalat(e instanceof Error ? e.message : "Gagal memuat daftar bulan"));
    return () => {
      hidup = false;
    };
  }, [versi]);
  return { daftar, galat };
}

export function bulanPeriode(p: Periode, tersedia: string[]): string[] {
  const dariTanggal = (t: string[]) => [...new Set(t.map((x) => x.slice(0, 7)))];
  const hasil =
    p.mode === "tahun" ? tersedia.filter((b) => b.startsWith(`${p.tahun}-`)) :
    p.mode === "bulan" ? [p.bulan] :
    p.mode === "minggu" ? dariTanggal(tanggalMinggu(p.minggu)) :
    p.mode === "hari" ? dariTanggal([p.hari]) :
    dariTanggal(p.pilih);
  return hasil.filter((b) => tersedia.includes(b)).sort();
}

export function saringan(p: Periode): (iso: string) => boolean {
  if (p.mode === "tahun") return (t) => t.startsWith(`${p.tahun}-`);
  if (p.mode === "bulan") return (t) => t.startsWith(`${p.bulan}-`);
  if (p.mode === "minggu") {
    const set = new Set(tanggalMinggu(p.minggu));
    return (t) => set.has(t);
  }
  if (p.mode === "hari") return (t) => t === p.hari;
  const set = new Set(p.pilih);
  return (t) => set.has(t);
}

export function labelPeriode(p: Periode): string {
  if (p.mode === "tahun") return `Tahun ${p.tahun}`;
  if (p.mode === "bulan") return labelBulan(p.bulan);
  if (p.mode === "minggu") {
    const t = tanggalMinggu(p.minggu);
    return t.length ? `Minggu ${p.minggu.slice(-2)} (${labelTanggal(t[0])} - ${labelTanggal(t[6])})` : p.minggu;
  }
  if (p.mode === "hari") return labelTanggal(p.hari, true);
  return `${p.pilih.length} tanggal dipilih`;
}

export function periodeBawaan(bulanTerbaru?: string): Periode {
  const hariIni = isoTanggal(new Date());
  const bulan = bulanTerbaru ?? hariIni.slice(0, 7);
  return { mode: "bulan", tahun: bulan.slice(0, 4), bulan, minggu: "", hari: hariIni, pilih: [] };
}

export function usePeriode(kunci: string) {
  const { daftar } = useDaftarBulan();
  const [periode, setPeriode] = useState<Periode | null>(() => {
    const simpan = sessionStorage.getItem(`periode:${kunci}`);
    return simpan ? (JSON.parse(simpan) as Periode) : null;
  });
  useEffect(() => {
    if (!periode && daftar) setPeriode(periodeBawaan(daftar[0]?.bulan));
  }, [daftar, periode]);
  useEffect(() => {
    if (periode) sessionStorage.setItem(`periode:${kunci}`, JSON.stringify(periode));
  }, [kunci, periode]);
  return { periode, setPeriode, daftar };
}

export function useRekaman(bulan: string[]) {
  const versi = useVersi();
  const kunci = bulan.join(",");
  const [hasil, setHasil] = useState<{ kunci: string; data: Rekaman[] } | null>(null);
  const [galat, setGalat] = useState("");
  useEffect(() => {
    let hidup = true;
    setGalat("");
    Promise.all(kunci ? kunci.split(",").map(ambilData) : [])
      .then((bagian) => hidup && setHasil({ kunci, data: bagian.flat().filter((r) => r.valid) }))
      .catch((e: unknown) => hidup && setGalat(e instanceof Error ? e.message : "Gagal memuat data"));
    return () => {
      hidup = false;
    };
  }, [kunci, versi]);
  const memuat = !galat && hasil?.kunci !== kunci;
  return { rekaman: hasil?.data ?? [], memuat, galat };
}

export function useDataPeriode(kunci: string) {
  const { periode, setPeriode, daftar } = usePeriode(kunci);
  const tersedia = useMemo(() => (daftar ?? []).map((d) => d.bulan), [daftar]);
  const bulan = useMemo(() => (periode ? bulanPeriode(periode, tersedia) : []), [periode, tersedia]);
  const { rekaman, memuat, galat } = useRekaman(bulan);
  const data = useMemo(() => {
    if (!periode) return [];
    const cocok = saringan(periode);
    return rekaman.filter((r) => cocok(r.tanggal));
  }, [rekaman, periode]);
  return { periode, setPeriode, daftar, data, rekaman, memuat: memuat || !periode, galat };
}

export function useSimpan<T>(kunci: string, awal: T) {
  const [nilai, setNilai] = useState<T>(() => {
    const s = localStorage.getItem(kunci);
    return s ? (JSON.parse(s) as T) : awal;
  });
  useEffect(() => {
    localStorage.setItem(kunci, JSON.stringify(nilai));
  }, [kunci, nilai]);
  return [nilai, setNilai] as const;
}
