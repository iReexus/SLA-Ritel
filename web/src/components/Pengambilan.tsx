import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import { amatiPengambilan } from "../lib/notif";
import { useSegarOtomatis } from "../lib/segar";
import type { ItemSku } from "../lib/tipe";
import { Panel } from "./Bagian";

interface Pesanan {
  id: string;
  order: string;
  konsumen: string;
  metode: string;
  masuk: number;
  selesai: number | null;
  item: (Omit<ItemSku, "qty"> & { qty: number })[];
}

const BATAS_DETIK = 13 * 60;
const HAMPIR_DETIK = 5 * 60;
const JEDA = 15000;

const offline = (p: Pesanan) => /offline/i.test(p.metode);

const jamMasuk = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" });

function durasi(detik: number): string {
  const menit = Math.floor(detik / 60);
  if (menit >= 60) return `${Math.floor(menit / 60)} jam ${menit % 60} mnt`;
  return `${String(menit).padStart(2, "0")}:${String(Math.floor(detik % 60)).padStart(2, "0")}`;
}

function Sisa({ pesanan, kini }: { pesanan: Pesanan; kini: number }) {
  const sisa = pesanan.masuk + BATAS_DETIK - (pesanan.selesai ?? kini);
  const lewat = sisa < 0;
  const warna = lewat ? "bg-bahaya-muda text-bahaya-teks" : pesanan.selesai === null && sisa <= HAMPIR_DETIK ? "bg-waspada-muda text-waspada" : "bg-ok-muda text-ok-teks";
  const teks = pesanan.selesai !== null ? `Diproses ${durasi(pesanan.selesai - pesanan.masuk)}` : lewat ? `Lewat ${durasi(-sisa)}` : `Sisa ${durasi(sisa)}`;
  return <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 font-mono text-sm font-bold ${warna}`}>{teks}</span>;
}

function Kategori({ judul, pesanan, kini }: { judul: string; pesanan: Pesanan[]; kini: number }) {
  const diproses = pesanan.filter((p) => p.selesai === null).length;
  return (
    <section>
      <h3 className="mb-2 flex flex-wrap items-baseline gap-x-2 text-sm font-semibold">
        {judul}
        <span className="font-normal text-redup">{diproses} diproses, {pesanan.length - diproses} siap diambil</span>
      </h3>
      {pesanan.length === 0 ? (
        <p className="text-sm text-redup">Tidak ada pesanan yang menunggu.</p>
      ) : (
        <ul className="flex max-h-[300px] flex-col gap-2 overflow-auto" data-lenis-prevent>
          {pesanan.map((p) => (
            <li key={p.id} className="rounded-[10px] border border-garis px-3 py-2.5 text-sm">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <b className="font-mono">{p.order}</b>
                <span className="min-w-0 truncate">{p.konsumen || "-"}</span>
                <span className="ml-auto"><Sisa pesanan={p} kini={kini} /></span>
              </div>
              <p className="mt-0.5 text-xs text-redup">Masuk {jamMasuk.format(p.masuk * 1000)} · {p.selesai === null ? "Sedang diproses" : "Siap diambil"}</p>
              <ul className="mt-2 flex flex-col gap-1 border-t border-garis pt-2">
                {p.item.map((i, n) => (
                  <li key={n} className="flex items-baseline gap-2 text-xs">
                    <b className="w-8 flex-none font-mono">{i.qty}x</b>
                    <span className="min-w-0 flex-1 break-words">{i.nama} <span className="font-mono text-redup">{i.sku}</span></span>
                    <span className="flex-none font-mono font-semibold">{i.rak || "-"}</span>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </section>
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

  const urut = useMemo(() => [...(data?.pesanan ?? [])].sort((a, b) => Number(a.selesai !== null) - Number(b.selesai !== null) || a.masuk - b.masuk), [data]);
  const kini = detik + (data?.selisih ?? 0);

  return (
    <Panel judul="Menunggu pengambilan" keterangan="Pesanan dari Ginee. Batas proses 13 menit sejak pesanan masuk.">
      {galat && <p role="alert" className="mb-2 text-sm font-medium text-bahaya-teks">{galat}</p>}
      {!data && !galat && <p className="text-sm text-redup">Mengambil data dari Ginee...</p>}
      {data && (
        <div className="grid grid-cols-1 gap-x-4 gap-y-5 lg:grid-cols-2">
          <Kategori judul="Ambil sendiri" pesanan={urut.filter((p) => !offline(p))} kini={kini} />
          <Kategori judul="Offline" pesanan={urut.filter(offline)} kini={kini} />
        </div>
      )}
    </Panel>
  );
}
