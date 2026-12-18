import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { PilihPeriode } from "../components/Periode";
import { Muncul, Tombol } from "../components/ui";
import { api, GalatApi } from "../lib/api";
import { periodeBawaan, saringan, type InfoBulan, type Periode } from "../lib/data";
import { useSegarOtomatis } from "../lib/segar";
import { fmtAngka, labelTanggal } from "../lib/sla";

interface Tugas {
  sj: string;
  tanggal: string;
  keluar: string;
  orders: string[];
  jumlah: number;
  status: "waiting" | "arrived";
  tiba: string;
}

interface DataTugas {
  nama: string;
  tugas: Tugas[];
}

interface RiwayatSj {
  sj: string;
  tanggal: string;
  keluar: string;
  jumlah: number;
  tiba: string;
  kembali: string;
}

interface DataRiwayat {
  nama: string;
  riwayat: RiwayatSj[];
}

type Layar = "tugas" | "riwayat";

/** Perubahan yang sudah ditampilkan di HP sebelum/tanpa menunggu data server terbaru. */
interface Timpa {
  aksi: "tiba" | "kembali";
  jam: string;
  sampai: number;
}

/** Berapa lama perubahan lokal tetap ditampilkan bila data server belum menyusul. */
const UMUR_TIMPA = 30000;

function terapkanTimpa(d: DataTugas, timpa: Map<string, Timpa>): DataTugas {
  const kini = Date.now();
  for (const [sj, t] of timpa) {
    const server = d.tugas.find((x) => x.sj === sj);
    const tersusul = t.aksi === "kembali" ? !server : server?.status === "arrived";
    if (t.sampai < kini || tersusul) timpa.delete(sj);
  }
  if (!timpa.size) return d;
  const tugas = d.tugas
    .filter((x) => timpa.get(x.sj)?.aksi !== "kembali")
    .map((x) => {
      const t = timpa.get(x.sj);
      return t?.aksi === "tiba" ? { ...x, status: "arrived" as const, tiba: t.jam } : x;
    });
  return { ...d, tugas };
}

const TAB: { nilai: Layar; label: string }[] = [
  { nilai: "tugas", label: "Tugas" },
  { nilai: "riwayat", label: "Riwayat" }
];

function jamLokal(geserMenit = 0): string {
  const d = new Date(Date.now() - geserMenit * 60000);
  return d.toLocaleTimeString("en-GB", { hour12: false, timeZone: "Asia/Jakarta" });
}

const jamPendek = (jam: string) => (jam ? jam.slice(0, 5) : "-");

function Ikon({ d, className = "size-5" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

const IKON = {
  segar: "M21 12a9 9 0 1 1-2.64-6.36M21 4v5h-5",
  keluar: "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9",
  toko: "M3 9l1.5-5h15L21 9M3 9v11h18V9M3 9h18M9 20v-6h6v6",
  gudang: "M3 21V8l9-5 9 5v13M7 21v-8h10v8M7 17h10",
  jam: "M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0",
  paket: "M21 8 12 3 3 8v8l9 5 9-5V8ZM3 8l9 5 9-5M12 13v8"
};

function Masuk({ onMasuk }: { onMasuk: () => void }) {
  const [nama, setNama] = useState("");
  const [daftar, setDaftar] = useState<string[]>([]);
  const [pin, setPin] = useState("");
  const [galat, setGalat] = useState("");
  const [kirim, setKirim] = useState(false);

  useEffect(() => {
    api.ambil<string[]>("/api/sprinter/nama").then(setDaftar).catch(() => setGalat("Gagal memuat daftar sprinter"));
  }, []);

  const masuk = async (e: FormEvent) => {
    e.preventDefault();
    setKirim(true);
    setGalat("");
    try {
      await api.kirimJson("/api/sprinter/masuk", { nama, pin });
      onMasuk();
    } catch (err) {
      setGalat(err instanceof Error ? err.message : "Gagal masuk");
      setPin("");
    } finally {
      setKirim(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col bg-teks">
      <header className="mx-auto w-full max-w-md px-6 pt-[max(2.5rem,env(safe-area-inset-top))] pb-10 text-white">
        <div className="grid size-14 place-items-center rounded-2xl bg-white">
          <img src="/logo.png" alt="Logo CRA" width={40} height={40} className="size-10" />
        </div>
        <p className="mt-6 text-xs font-semibold tracking-[0.18em] text-white/60 uppercase">Honda Cengkareng</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight">Sprinter Ritel</h1>
        <p className="mt-2 text-sm text-white/70">Masuk untuk melihat surat jalan yang sedang Anda antar.</p>
      </header>
      <main className="flex-1 rounded-t-[28px] bg-latar">
        <form onSubmit={masuk} className="mx-auto flex max-w-md flex-col gap-5 px-6 pt-8 pb-[max(2rem,env(safe-area-inset-bottom))]">
          <label className="flex flex-col gap-2 text-sm font-semibold text-redup">
            Nama sprinter
            <select required value={nama} onChange={(e) => setNama(e.target.value)} className="min-h-14 rounded-xl border border-garis-tebal bg-white px-4 text-lg font-semibold text-teks shadow-sm">
              <option value="">Pilih nama</option>
              {daftar.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-2 text-sm font-semibold text-redup">
            PIN 4 digit
            <input type="password" inputMode="numeric" autoComplete="current-password" required pattern="\d{4}" maxLength={4} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} className="min-h-16 rounded-xl border border-garis-tebal bg-white px-4 text-center font-mono text-3xl tracking-[0.6em] text-teks shadow-sm" />
          </label>
          {galat && <p role="alert" className="rounded-xl border border-[#f1b8b4] bg-bahaya-muda px-4 py-3 text-sm font-medium text-bahaya-teks">{galat}</p>}
          <Tombol varian="utama" besar type="submit" className="mt-2 rounded-xl" disabled={kirim || !nama || pin.length !== 4}>{kirim ? "Memeriksa..." : "Masuk"}</Tombol>
        </form>
      </main>
    </div>
  );
}

function Tahap({ judul, jam, aktif, selesai }: { judul: string; jam: string; aktif: boolean; selesai: boolean }) {
  return (
    <li className="flex flex-1 flex-col items-center gap-1.5 text-center">
      <span className={`grid size-7 place-items-center rounded-full border-2 text-xs font-bold ${selesai ? "border-ok bg-ok text-white" : aktif ? "border-merek bg-merek-muda text-merek-teks" : "border-garis-tebal bg-white text-redup"}`}>
        {selesai ? <Ikon d="M5 12l5 5L20 7" className="size-4" /> : ""}
      </span>
      <span className={`text-[11px] font-semibold leading-tight ${aktif || selesai ? "text-teks" : "text-redup"}`}>{judul}</span>
      <span className="font-mono text-[11px] text-redup">{jam || "--:--"}</span>
    </li>
  );
}

function KartuTugas({ t, sibuk, onSampai, onKembali }: { t: Tugas; sibuk: boolean; onSampai: () => void; onKembali: () => void }) {
  const tiba = t.status === "arrived";
  return (
    <article className="overflow-hidden rounded-2xl border border-garis bg-white shadow-sm">
      <div className={`h-1 ${tiba ? "bg-ok" : "bg-merek"}`} />
      <div className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold tracking-wide text-redup uppercase">Surat jalan</p>
            <p className="truncate font-mono text-lg font-bold">{t.sj}</p>
            <ul className="mt-1.5 flex flex-wrap gap-1.5" aria-label="Nomor pesanan">
              {t.orders.map((o) => <li key={o} className="rounded-md border border-garis bg-latar px-2 py-0.5 font-mono text-sm">{o}</li>)}
            </ul>
          </div>
          <span className={`flex-none rounded-full px-3 py-1 text-xs font-bold ${tiba ? "bg-ok-muda text-ok-teks" : "bg-merek-muda text-merek-teks"}`}>{tiba ? "Di toko" : "Di jalan"}</span>
        </div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-redup">
          <span className="inline-flex items-center gap-1.5"><Ikon d={IKON.jam} className="size-4" />{labelTanggal(t.tanggal)}</span>
          <span className="inline-flex items-center gap-1.5"><Ikon d={IKON.paket} className="size-4" />{t.jumlah} order</span>
        </div>
        <ol className="relative mt-4 flex rounded-xl bg-latar px-2 py-3" aria-label="Progres pengiriman">
          <Tahap judul="Keluar gudang" jam={t.keluar.slice(0, 5)} aktif={false} selesai />
          <Tahap judul="Sampai toko" jam={t.tiba.slice(0, 5)} aktif={!tiba} selesai={tiba} />
          <Tahap judul="Kembali gudang" jam="" aktif={tiba} selesai={false} />
        </ol>
        {tiba ? (
          <Tombol varian="utama" besar className="mt-3 w-full gap-2 rounded-xl" disabled={sibuk} onClick={onKembali}><Ikon d={IKON.gudang} />{sibuk ? "Menyimpan..." : "Sampai Gudang"}</Tombol>
        ) : (
          <Tombol varian="utama" besar className="mt-3 w-full gap-2 rounded-xl" disabled={sibuk} onClick={onSampai}><Ikon d={IKON.toko} />{sibuk ? "Menyimpan..." : "Sampai Toko"}</Tombol>
        )}
      </div>
    </article>
  );
}

function KartuRiwayat({ r }: { r: RiwayatSj }) {
  return (
    <article className="rounded-2xl border border-garis bg-white shadow-sm">
      <div className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate font-mono text-lg font-bold">{r.sj}</p>
            <p className="mt-0.5 text-sm text-redup">{r.jumlah} order</p>
          </div>
          <span className="flex-none rounded-full bg-ok-muda px-3 py-1 text-xs font-bold text-ok-teks">Selesai</span>
        </div>
        <div className="mt-3 grid grid-cols-3 divide-x divide-garis rounded-xl bg-latar py-2 text-center">
          <div><p className="text-[11px] text-redup">Keluar</p><p className="font-mono text-sm font-semibold">{jamPendek(r.keluar)}</p></div>
          <div><p className="text-[11px] text-redup">Sampai toko</p><p className="font-mono text-sm font-semibold">{jamPendek(r.tiba)}</p></div>
          <div><p className="text-[11px] text-redup">Kembali</p><p className="font-mono text-sm font-semibold">{jamPendek(r.kembali)}</p></div>
        </div>
      </div>
    </article>
  );
}

export default function Sprinter() {
  const [data, setData] = useState<DataTugas | null>(null);
  const [tamu, setTamu] = useState(false);
  const [galat, setGalat] = useState("");
  const [sibuk, setSibuk] = useState("");
  const [diperbarui, setDiperbarui] = useState("");
  const [layar, setLayar] = useState<Layar>("tugas");
  const [riwayat, setRiwayat] = useState<RiwayatSj[] | null>(null);
  const [galatRiwayat, setGalatRiwayat] = useState("");
  const [periode, setPeriode] = useState<Periode | null>(null);
  const [pesan, setPesan] = useState("");
  const timpa = useRef(new Map<string, Timpa>());
  // Naik setiap kali tombol ditekan; hasil polling yang dimulai sebelumnya dibuang.
  const versiUbah = useRef(0);

  const muat = useCallback(async () => {
    const versi = versiUbah.current;
    try {
      const d = await api.ambil<DataTugas>("/api/sprinter/tugas");
      if (versi !== versiUbah.current) return;
      setData(terapkanTimpa(d, timpa.current));
      setTamu(false);
      setGalat("");
      setDiperbarui(jamLokal().slice(0, 5));
    } catch (e: unknown) {
      if (e instanceof GalatApi && e.status === 401) setTamu(true);
      else setGalat(e instanceof Error ? e.message : "Gagal memuat");
    }
  }, []);

  useSegarOtomatis(muat, !tamu);

  const muatRiwayat = useCallback(() => {
    setGalatRiwayat("");
    return api
      .ambil<DataRiwayat>("/api/sprinter/riwayat")
      .then((d) => {
        setRiwayat(d.riwayat);
        setGalatRiwayat("");
        setDiperbarui(jamLokal().slice(0, 5));
      })
      .catch((e: unknown) => {
        if (e instanceof GalatApi && e.status === 401) setTamu(true);
        else setGalatRiwayat(e instanceof Error ? e.message : "Gagal memuat riwayat");
      });
  }, []);

  useEffect(() => {
    if (layar === "riwayat") void muatRiwayat();
  }, [layar, muatRiwayat]);

  const daftar = useMemo<InfoBulan[]>(() => {
    const peta = new Map<string, number>();
    for (const r of riwayat ?? []) {
      const bulan = r.tanggal.slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(bulan)) continue;
      peta.set(bulan, (peta.get(bulan) ?? 0) + r.jumlah);
    }
    return [...peta.entries()]
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([bulan, jumlah]) => ({ bulan, jumlah }));
  }, [riwayat]);

  useEffect(() => {
    if (!periode && daftar.length) setPeriode(periodeBawaan(daftar[0].bulan));
  }, [periode, daftar]);

  const cocok = useMemo(() => (periode ? saringan(periode) : () => false), [periode]);
  const tersaring = useMemo(() => (riwayat ?? []).filter((r) => cocok(r.tanggal)), [riwayat, cocok]);
  const totalSelesai = useMemo(() => tersaring.reduce((n, r) => n + r.jumlah, 0), [tersaring]);
  const grupTanggal = useMemo(() => {
    const peta = new Map<string, RiwayatSj[]>();
    for (const r of tersaring) {
      const isi = peta.get(r.tanggal);
      if (isi) isi.push(r);
      else peta.set(r.tanggal, [r]);
    }
    return [...peta.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [tersaring]);

  const ubahLokal = (sj: string, t: Timpa | null) => {
    versiUbah.current += 1;
    if (t) timpa.current.set(sj, t);
    else timpa.current.delete(sj);
    setData((d) => (d ? terapkanTimpa(d, timpa.current) : d));
  };

  const sampai = async (t: Tugas) => {
    setSibuk(t.sj);
    setGalat("");
    setPesan("");
    // Kartu langsung pindah ke "Di toko"; tombol Sampai Gudang menunggu server.
    ubahLokal(t.sj, { aksi: "tiba", jam: jamLokal(), sampai: Date.now() + UMUR_TIMPA });
    try {
      const r = await api.kirimJson<{ sudah: boolean; jam: string }>("/api/sprinter/sampai", { sj: t.sj });
      ubahLokal(t.sj, { aksi: "tiba", jam: r.jam || jamLokal(), sampai: Date.now() + UMUR_TIMPA });
      setPesan(`${t.sj} tersimpan sampai toko jam ${jamPendek(r.jam)}.`);
    } catch (e) {
      ubahLokal(t.sj, null);
      setGalat(e instanceof Error ? e.message : "Gagal menyimpan");
    } finally {
      setSibuk("");
    }
  };

  const sampaiGudang = async (t: Tugas) => {
    const jam = jamLokal();
    setSibuk(t.sj);
    setGalat("");
    setPesan(`Menyimpan ${t.sj} sampai gudang...`);
    // Kartu langsung hilang dari daftar tugas; kembali lagi bila simpan gagal.
    ubahLokal(t.sj, { aksi: "kembali", jam, sampai: Date.now() + UMUR_TIMPA });
    try {
      const r = await api.kirimJson<{ sudah: boolean; jam: string }>("/api/sprinter/kembali", { sj: t.sj, jam, gineeTerpisah: true });
      ubahLokal(t.sj, { aksi: "kembali", jam: r.jam || jam, sampai: Date.now() + UMUR_TIMPA });
      setPesan(`${t.sj} selesai, sampai gudang jam ${jamPendek(r.jam || jam)}.`);
      if (!r.sudah) api.kirimLatar("/api/sprinter/ginee", { sj: t.sj });
      if (riwayat) void muatRiwayat();
    } catch (e) {
      ubahLokal(t.sj, null);
      setPesan("");
      setGalat(e instanceof Error ? e.message : "Gagal menyimpan");
    } finally {
      setSibuk("");
    }
  };

  const keluar = async () => {
    await api.kirimJson("/api/sprinter/keluar", {}).catch(() => null);
    setData(null);
    setTamu(true);
    setLayar("tugas");
    setRiwayat(null);
    setPeriode(null);
  };

  const segarkan = () => {
    if (layar === "riwayat") void muatRiwayat();
    else void muat();
  };

  if (tamu) return <Masuk onMasuk={() => void muat()} />;

  const tugas = data?.tugas ?? [];
  const diJalan = tugas.filter((t) => t.status === "waiting").length;
  const diToko = tugas.length - diJalan;
  const totalOrder = tugas.reduce((n, t) => n + t.jumlah, 0);
  const inisial = (data?.nama ?? "S").split(/\s+/).map((k) => k[0]).join("").slice(0, 2);

  return (
    <div className="min-h-dvh bg-latar">
      <header className="bg-teks text-white">
        <div className="mx-auto max-w-md px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-16">
          <div className="flex items-center gap-3">
            <span className="grid size-11 flex-none place-items-center rounded-full bg-merek font-bold">{inisial}</span>
            <div className="mr-auto min-w-0 leading-tight">
              <p className="text-xs text-white/60">Sprinter Ritel</p>
              <p className="truncate text-lg font-bold">{data?.nama ?? "Memuat..."}</p>
            </div>
            <button type="button" onClick={segarkan} aria-label={layar === "riwayat" ? "Segarkan riwayat" : "Segarkan tugas"} className="grid size-11 cursor-pointer place-items-center rounded-full bg-white/10 hover:bg-white/20"><Ikon d={IKON.segar} /></button>
            <button type="button" onClick={keluar} aria-label="Keluar" className="grid size-11 cursor-pointer place-items-center rounded-full bg-white/10 hover:bg-white/20"><Ikon d={IKON.keluar} /></button>
          </div>
          <p className="mt-4 text-xs text-white/60">{diperbarui ? `Diperbarui ${diperbarui} WIB · otomatis tiap 10 detik` : "Memuat tugas..."}</p>
          <div role="tablist" aria-label="Halaman sprinter" className="mt-4 grid grid-cols-2 gap-1 rounded-xl bg-white/10 p-1">
            {TAB.map((t) => (
              <button key={t.nilai} type="button" role="tab" aria-selected={layar === t.nilai} onClick={() => setLayar(t.nilai)} className={`min-h-10 cursor-pointer rounded-lg text-sm font-semibold transition-colors duration-150 ${layar === t.nilai ? "bg-white text-teks shadow-sm" : "text-white/70 hover:bg-white/10 hover:text-white"}`}>{t.label}</button>
            ))}
          </div>
        </div>
      </header>
      <main className="mx-auto -mt-12 flex max-w-md flex-col gap-3 px-4 pb-[max(2rem,env(safe-area-inset-bottom))]">
        {layar === "riwayat" ? (
          <>
            {!riwayat && !galatRiwayat && (
              <section className="rounded-2xl border border-garis bg-white p-6 text-center text-redup shadow-sm">Memuat riwayat...</section>
            )}
            {galatRiwayat && (
              <section className="rounded-2xl border border-garis bg-white p-4 shadow-sm">
                <p role="alert" className="rounded-xl border border-[#f1b8b4] bg-bahaya-muda px-4 py-3 text-sm font-medium text-bahaya-teks">{galatRiwayat}</p>
              </section>
            )}
            {riwayat && daftar.length === 0 && (
              <div className="rounded-2xl border border-dashed border-garis-tebal bg-white px-6 py-12 text-center">
                <span className="mx-auto grid size-12 place-items-center rounded-full bg-latar text-redup"><Ikon d={IKON.paket} /></span>
                <p className="mt-3 text-lg font-semibold">Belum ada riwayat</p>
                <p className="text-sm text-redup">Pengiriman yang selesai akan muncul di sini.</p>
              </div>
            )}
            {periode && (
              <section className="rounded-2xl border border-garis bg-white p-4 shadow-sm" aria-label="Pilih periode riwayat">
                <PilihPeriode periode={periode} onUbah={setPeriode} daftar={daftar} />
              </section>
            )}
            {periode && (
              <section className="rounded-2xl border border-garis bg-white p-4 shadow-sm" aria-label="Ringkasan riwayat">
                <div className="flex items-end justify-between gap-3">
                  <div>
                    <p className="font-mono text-3xl font-bold">{fmtAngka(totalSelesai)}</p>
                    <p className="text-sm text-redup">order selesai</p>
                  </div>
                  <div className="text-right">
                    <p className="font-mono text-2xl font-bold">{tersaring.length}</p>
                    <p className="text-sm text-redup">surat jalan</p>
                  </div>
                </div>
              </section>
            )}
            {periode && tersaring.length === 0 && (
              <div className="rounded-2xl border border-dashed border-garis-tebal bg-white px-6 py-10 text-center">
                <p className="text-lg font-semibold">Tidak ada pengiriman</p>
                <p className="text-sm text-redup">Belum ada pengiriman selesai pada periode ini.</p>
              </div>
            )}
            {grupTanggal.map(([tanggal, isi], i) => (
              <section key={tanggal} className="flex flex-col gap-2">
                <p className="px-1 text-sm font-semibold text-redup">{labelTanggal(tanggal, true)}</p>
                {isi.map((r, j) => (
                  <Muncul key={r.sj} jeda={(i + j) * 0.04}>
                    <KartuRiwayat r={r} />
                  </Muncul>
                ))}
              </section>
            ))}
          </>
        ) : (
          <>
            <section className="grid grid-cols-3 divide-x divide-garis rounded-2xl border border-garis bg-white py-3 text-center shadow-sm" aria-label="Ringkasan tugas">
              <div><p className="font-mono text-2xl font-bold text-merek-teks">{diJalan}</p><p className="text-xs text-redup">Di jalan</p></div>
              <div><p className="font-mono text-2xl font-bold text-ok-teks">{diToko}</p><p className="text-xs text-redup">Di toko</p></div>
              <div><p className="font-mono text-2xl font-bold">{totalOrder}</p><p className="text-xs text-redup">Total order</p></div>
            </section>
            {galat && <p role="alert" className="rounded-xl border border-[#f1b8b4] bg-bahaya-muda px-4 py-3 text-sm font-medium text-bahaya-teks">{galat}</p>}
            {pesan && !galat && <p role="status" className="rounded-xl border border-[#a7d7b5] bg-ok-muda px-4 py-3 text-sm font-medium text-ok-teks">{pesan}</p>}
            {!data && !galat && <p className="py-8 text-center text-redup">Memuat tugas...</p>}
            {data && tugas.length === 0 && (
              <div className="rounded-2xl border border-dashed border-garis-tebal bg-white px-6 py-12 text-center">
                <span className="mx-auto grid size-12 place-items-center rounded-full bg-latar text-redup"><Ikon d={IKON.paket} /></span>
                <p className="mt-3 text-lg font-semibold">Tidak ada tugas aktif</p>
                <p className="text-sm text-redup">Surat jalan baru akan muncul di sini.</p>
              </div>
            )}
            {tugas.map((t, i) => (
              <Muncul key={t.sj} jeda={i * 0.05}>
                <KartuTugas t={t} sibuk={sibuk === t.sj} onSampai={() => sampai(t)} onKembali={() => sampaiGudang(t)} />
              </Muncul>
            ))}
          </>
        )}
      </main>
    </div>
  );
}
