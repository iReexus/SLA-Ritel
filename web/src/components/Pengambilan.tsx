import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import { amatiPengambilan, pesananOffline } from "../lib/notif";
import { useSegarOtomatis } from "../lib/segar";
import type { ItemSku } from "../lib/tipe";
import { Panel } from "./Bagian";

interface Pesanan {
  id: string;
  order: string;
  konsumen: string;
  metode: string;
  masuk: number;
  waktu: (number | null)[];
  sj: string;
  sprinter: string;
  item: (Omit<ItemSku, "qty"> & { qty: number })[];
}

const BATAS_DETIK = 13 * 60;
const HAMPIR_DETIK = 5 * 60;
const JEDA = 15000;

const TAHAP = [
  { nama: "Masuk", ikon: <><rect x="8" y="2" width="8" height="4" rx="1" /><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2M12 11h4M12 16h4M8 11h.01M8 16h.01" /></> },
  { nama: "Diproses", ikon: <><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" /><path d="m3.3 7 8.7 5 8.7-5M12 22V12" /></> },
  { nama: "Dikirim", ikon: <><circle cx="5.5" cy="18.5" r="2.3" /><circle cx="18.5" cy="18.5" r="2.3" /><path d="M14 4h2.5l2 12.2M7.8 18.5H13c.5-3 2-5 4.5-6M2.5 16.5c0-2.5 1.5-4 4-4H11l2 6M2.5 4.5H9V10H2.5z" /></> },
  { nama: "Sampai toko", ikon: <><path d="M4 11v9a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-9M9 21v-6h6v6" /><path d="M4.5 3h15L22 8a3.3 3.3 0 0 1-6.6 0 3.4 3.4 0 0 1-6.8 0A3.3 3.3 0 0 1 2 8Z" /></> }
];
const SAMPAI = 3;

const jamMasuk = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" });
const jam = new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" });
const tahapKini = (p: Pesanan) => p.waktu.findLastIndex((w) => w !== null);

function durasi(detik: number): string {
  const menit = Math.floor(detik / 60);
  if (menit >= 60) return `${Math.floor(menit / 60)} jam ${menit % 60} mnt`;
  return `${String(menit).padStart(2, "0")}:${String(Math.floor(detik % 60)).padStart(2, "0")}`;
}

const Kini = createContext(0);

function Sisa({ pesanan, ringkas = false }: { pesanan: Pesanan; ringkas?: boolean }) {
  const kini = useContext(Kini);
  const pil = `whitespace-nowrap rounded-full font-mono font-bold ${ringkas ? "px-2 py-0.5 text-xs" : "px-2.5 py-0.5 text-sm"}`;
  const sampai = pesanan.waktu[SAMPAI];
  if (sampai) return <span className={`${pil} ${sampai - pesanan.masuk > BATAS_DETIK ? "bg-bahaya-muda text-bahaya-teks" : "bg-ok-muda text-ok-teks"}`}>Total {durasi(Math.max(0, sampai - pesanan.masuk))}</span>;
  if (pesananOffline(pesanan)) return <span className={`${pil} bg-neutral-100 text-redup`}>Sudah {durasi(Math.max(0, kini - pesanan.masuk))}</span>;
  const sisa = pesanan.masuk + BATAS_DETIK - kini;
  const lewat = sisa < 0;
  const warna = lewat ? "bg-bahaya-muda text-bahaya-teks" : sisa <= HAMPIR_DETIK ? "bg-waspada-muda text-waspada" : "bg-ok-muda text-ok-teks";
  const teks = lewat ? `Lewat ${durasi(-sisa)}` : `Sisa ${durasi(sisa)}`;
  return <span className={`${pil} ${warna}`}>{teks}</span>;
}

function Tahapan({ pesanan }: { pesanan: Pesanan }) {
  const kini = tahapKini(pesanan);
  return (
    <ol className="isolate mt-3 grid grid-cols-4">
      {TAHAP.map(({ nama, ikon }, i) => {
        const lewat = i <= kini;
        const waktu = pesanan.waktu[i];
        return (
          <li key={nama} aria-current={i === kini ? "step" : undefined} className="relative flex flex-col items-center px-0.5 text-center text-xs">
            {i > 0 && <span aria-hidden="true" className={`absolute right-1/2 top-[15px] h-0.5 w-full ${lewat ? "bg-ok" : "bg-garis"}`} />}
            <span className={`relative z-10 grid size-8 place-items-center rounded-full border-2 ${lewat ? "border-ok bg-ok text-white" : "border-garis-tebal bg-white text-neutral-400"} ${i === kini && kini < SAMPAI ? "ring-4 ring-ok-muda" : ""}`}>
              <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ikon}</svg>
            </span>
            <span className={`mt-1.5 leading-tight ${i === kini ? "font-bold text-ok-teks" : lewat ? "" : "text-redup"}`}>{nama}</span>
            <span className="font-mono text-redup">{waktu ? jam.format(waktu * 1000) : "-"}</span>
          </li>
        );
      })}
    </ol>
  );
}

function DaftarBarang({ item }: { item: Pesanan["item"] }) {
  return (
    <ul className="mt-2 flex flex-col gap-1 border-t border-garis pt-2">
      {item.map((i, n) => (
        <li key={n} className="flex items-baseline gap-2 text-xs">
          <b className="w-8 flex-none font-mono">{i.qty}x</b>
          <span className="min-w-0 flex-1 break-words">{i.nama} <span className="font-mono text-redup">{i.sku}</span></span>
          <span className="flex-none font-mono font-semibold">{i.rak || "-"}</span>
        </li>
      ))}
    </ul>
  );
}

function Kategori({ judul, pesanan }: { judul: string; pesanan: Pesanan[] }) {
  return (
    <section>
      <h3 className="mb-2 flex flex-wrap items-baseline gap-x-2 text-sm font-semibold">
        {judul}
        <span className="font-normal text-redup">{pesanan.length} pesanan</span>
      </h3>
      {pesanan.length === 0 ? (
        <p className="text-sm text-redup">Tidak ada pesanan yang menunggu.</p>
      ) : (
        <ul className="flex max-h-[440px] flex-col gap-2 overflow-auto" data-lenis-prevent>
          {pesanan.map((p) => (
            <li key={p.id} className="rounded-[10px] border border-garis px-3 py-2.5 text-sm">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <b className="font-mono">{p.order}</b>
                <span className="min-w-0 truncate">{p.konsumen || "-"}</span>
                <span className="ml-auto"><Sisa pesanan={p} /></span>
              </div>
              {pesananOffline(p) ? (
                <>
                  <p className="mt-0.5 text-xs text-redup">Masuk {jamMasuk.format(p.masuk * 1000)}</p>
                  <DaftarBarang item={p.item} />
                </>
              ) : (
                <>
                  {p.sj && <p className="mt-0.5 truncate text-xs text-redup">{p.sprinter} · {p.sj}</p>}
                  <Tahapan pesanan={p} />
                  <details className="group mt-2">
                    <summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded py-1 text-xs font-semibold text-redup hover:text-teks [&::-webkit-details-marker]:hidden">
                      {p.item.length} barang
                      <svg viewBox="0 0 24 24" className="size-3.5 transition-transform duration-150 group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
                    </summary>
                    <DaftarBarang item={p.item} />
                  </details>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function BarisMasuk({ pesanan }: { pesanan: Pesanan }) {
  const [buka, setBuka] = useState(false);
  const tahap = Math.max(0, tahapKini(pesanan));
  const jamTahap = pesanan.waktu[tahap];
  const info = [`${TAHAP[tahap].nama}${jamTahap ? ` ${jam.format(jamTahap * 1000)}` : ""}`, pesanan.sprinter, pesanan.sj].filter(Boolean).join(" · ");
  return (
    <li className="rounded-[10px] border border-garis px-3 py-2 text-sm">
      <button type="button" aria-expanded={buka} onClick={() => setBuka((b) => !b)} className="flex w-full cursor-pointer items-start gap-2 text-left">
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-baseline gap-x-2">
            <b className="font-mono">{pesanan.order}</b>
            <span className="truncate">{pesanan.konsumen || "-"}</span>
          </span>
          <span className="mt-0.5 block truncate text-xs text-redup">{info}</span>
        </span>
        <span className="ml-auto"><Sisa pesanan={pesanan} ringkas /></span>
        <svg viewBox="0 0 24 24" className={`mt-0.5 size-4 flex-none text-redup transition-transform duration-150 ${buka ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </button>
      {buka && (
        <div className="mt-2 border-t border-garis pt-2">
          <Tahapan pesanan={pesanan} />
          <DaftarBarang item={pesanan.item} />
        </div>
      )}
    </li>
  );
}

export function OrderMasukRingkas() {
  const [data, setData] = useState<{ pesanan: Pesanan[]; selisih: number } | null>(null);
  const [galat, setGalat] = useState("");
  const [detik, setDetik] = useState(() => Date.now() / 1000);

  const muat = useCallback(async () => {
    try {
      const d = await api.ambil<{ pesanan: Pesanan[]; sekarang: number }>("/api/pengambilan");
      setData({ pesanan: d.pesanan.filter((p) => !pesananOffline(p)), selisih: d.sekarang - Date.now() / 1000 });
      setGalat("");
    } catch (e) {
      setGalat(e instanceof Error ? e.message : "Gagal memuat");
    }
  }, []);
  useSegarOtomatis(muat, true, JEDA);

  useEffect(() => {
    const t = setInterval(() => setDetik(Date.now() / 1000), 1000);
    return () => clearInterval(t);
  }, []);

  const daftar = useMemo(() => [...(data?.pesanan ?? [])].sort((a, b) => tahapKini(a) - tahapKini(b) || a.masuk - b.masuk), [data]);
  const kini = detik + (data?.selisih ?? 0);

  return (
    <Panel>
      <div className="mb-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <h2 className="text-base font-semibold">Order Masuk</h2>
        {data && <span className="text-sm text-redup">{daftar.length} pesanan</span>}
        <p className="text-xs text-redup sm:ml-auto">Batas proses maks 13 menit sejak order masuk · klik baris untuk lihat tahapan dan barang</p>
      </div>
      {galat && <p role="alert" className="text-sm font-medium text-bahaya-teks">{galat}</p>}
      {!data && !galat && <p className="text-sm text-redup">Mengambil data dari Ginee...</p>}
      {data && !daftar.length && <p className="text-sm text-redup">Belum ada order masuk.</p>}
      {data && daftar.length > 0 && (
        <Kini.Provider value={kini}>
          <ul className="grid max-h-[240px] grid-cols-1 items-start gap-2 overflow-auto lg:grid-cols-2" data-lenis-prevent>
            {daftar.map((p) => <BarisMasuk key={p.id} pesanan={p} />)}
          </ul>
        </Kini.Provider>
      )}
    </Panel>
  );
}

export function MenungguPengambilan() {
  const [data, setData] = useState<{ pesanan: Pesanan[]; selisih: number } | null>(null);
  const [galat, setGalat] = useState("");
  const [detik, setDetik] = useState(() => Date.now() / 1000);

  const muat = useCallback(async () => {
    try {
      const d = await api.ambil<{ pesanan: Pesanan[]; sekarang: number }>("/api/admin/pengambilan");
      setData({ pesanan: d.pesanan, selisih: d.sekarang - Date.now() / 1000 });
      setGalat("");
      amatiPengambilan(d.pesanan);
    } catch (e) {
      setGalat(e instanceof Error ? e.message : "Gagal memuat");
    }
  }, []);
  useSegarOtomatis(muat, true, JEDA);

  useEffect(() => {
    const t = setInterval(() => setDetik(Date.now() / 1000), 1000);
    return () => clearInterval(t);
  }, []);

  const pesanan = data?.pesanan;
  const daftar = useMemo(() => {
    const urut = [...(pesanan ?? [])].sort((a, b) => tahapKini(a) - tahapKini(b) || a.masuk - b.masuk);
    return (
      <div className="grid grid-cols-1 gap-x-4 gap-y-5 lg:grid-cols-2">
        <Kategori judul="Ambil Di Toko" pesanan={urut.filter((p) => !pesananOffline(p))} />
        <Kategori judul="Ambil Sendiri" pesanan={urut.filter(pesananOffline)} />
      </div>
    );
  }, [pesanan]);
  const kini = detik + (data?.selisih ?? 0);

  return (
    <Panel judul="Menunggu pengambilan" keterangan="Proses dari Ginee, sampai toko dari spreadsheet. Ambil Di Toko dibatasi 13 menit sejak masuk sampai toko, Ambil Sendiri tanpa batas waktu.">
      {galat && <p role="alert" className="mb-2 text-sm font-medium text-bahaya-teks">{galat}</p>}
      {!data && !galat && <p className="text-sm text-redup">Mengambil data dari Ginee...</p>}
      {data && <Kini.Provider value={kini}>{daftar}</Kini.Provider>}
    </Panel>
  );
}
