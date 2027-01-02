import type { ReactNode } from "react";
import { useSimpan } from "../lib/data";
import { Muncul, Pemuat } from "./ui";

export function useAmbang() {
  const [batas, setBatas] = useSimpan("sla:batas", 13);
  const [target, setTarget] = useSimpan("sla:target", 95);
  return { batas, setBatas, target, setTarget };
}

export function IsianAmbang({ batas, setBatas, target, setTarget }: ReturnType<typeof useAmbang>) {
  const angka = (v: string, min: number, maks: number, cadangan: number) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= min && n <= maks ? n : cadangan;
  };
  return (
    <div className="flex flex-wrap items-end gap-3">
      <label className="flex flex-col gap-1 text-xs font-semibold text-redup">
        Batas SLA (menit)
        <input type="number" min={1} max={180} value={batas} onChange={(e) => setBatas(angka(e.target.value, 1, 180, batas))} className="min-h-10 w-28 rounded-[10px] border border-garis-tebal px-3 text-base text-teks" />
      </label>
      <label className="flex flex-col gap-1 text-xs font-semibold text-redup">
        Target tepat waktu (%)
        <input type="number" min={1} max={100} value={target} onChange={(e) => setTarget(angka(e.target.value, 1, 100, target))} className="min-h-10 w-28 rounded-[10px] border border-garis-tebal px-3 text-base text-teks" />
      </label>
    </div>
  );
}

export function Panel({ judul, keterangan, kanan, children, className = "" }: { judul?: string; keterangan?: string; kanan?: ReactNode; children: ReactNode; className?: string }) {
  const berkepala = Boolean(judul || keterangan || kanan);
  return (
    <Muncul className={`rounded-xl border border-garis bg-white p-4 sm:p-5 ${className}`}>
      {berkepala && (
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            {judul && <h2 className="text-base font-semibold">{judul}</h2>}
            {keterangan && <p className="text-sm text-redup">{keterangan}</p>}
          </div>
          {kanan}
        </div>
      )}
      {children}
    </Muncul>
  );
}

export function Kpi({ label, nilai, catatan, nada = "netral" }: { label: string; nilai: ReactNode; catatan?: ReactNode; nada?: "netral" | "baik" | "buruk" | "merek" }) {
  const warna = { netral: "text-teks", baik: "text-ok-teks", buruk: "text-merek-teks", merek: "text-merek-teks" }[nada];
  return (
    <div className="rounded-xl border border-garis bg-white px-4 py-3.5">
      <p className="text-xs font-semibold uppercase tracking-wide text-redup">{label}</p>
      <p className={`mt-1 font-mono text-[26px] font-semibold leading-tight ${warna}`}>{nilai}</p>
      {catatan && <p className="mt-0.5 text-xs text-redup">{catatan}</p>}
    </div>
  );
}

export function Status({ memuat, galat, kosong, basi }: { memuat: boolean; galat: string; kosong: boolean; basi?: string }) {
  if (galat) return <p role="alert" className="rounded-[10px] border border-[#f1b8b4] bg-bahaya-muda px-4 py-3 font-medium text-bahaya-teks">{galat}</p>;
  if (memuat) return <Pemuat teks="Mengambil data dari Google Sheets..." />;
  if (basi) return <p role="status" className="rounded-[10px] border border-[#efd2a8] bg-waspada-muda px-4 py-3 text-sm font-medium text-waspada">Pembaruan terakhir gagal, menampilkan data sebelumnya. Dicoba lagi otomatis. ({basi})</p>;
  if (kosong) return <p className="rounded-xl border border-dashed border-garis-tebal bg-white px-4 py-8 text-center text-redup">Belum ada data untuk periode ini.</p>;
  return null;
}
