import { useMemo, useRef, useState, type ReactNode } from "react";
import { labelPeriode, type InfoBulan, type Mode, type Periode } from "../lib/data";
import { isoTanggal, labelBulan, mingguIso } from "../lib/sla";

const MODE: { nilai: Mode; label: string }[] = [
  { nilai: "tahun", label: "Tahunan" },
  { nilai: "bulan", label: "Bulanan" },
  { nilai: "minggu", label: "Mingguan" },
  { nilai: "hari", label: "Harian" },
  { nilai: "pilih", label: "Pilih Sendiri" }
];

const kontrol = "min-h-11 rounded-[10px] border border-garis-tebal bg-white px-3 py-2 text-base focus-visible:border-teks";

export function Segmen<T extends string>({ nilai, opsi, onUbah, label }: { nilai: T; opsi: { nilai: T; label: string }[]; onUbah: (n: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex flex-wrap gap-1 rounded-xl bg-neutral-200/70 p-1">
      {opsi.map((o) => (
        <button
          key={o.nilai}
          type="button"
          role="radio"
          aria-checked={o.nilai === nilai}
          onClick={() => onUbah(o.nilai)}
          className={`min-h-9 cursor-pointer rounded-lg px-3 text-sm font-semibold transition-colors duration-150 ${
            o.nilai === nilai ? "bg-teks text-white" : "text-redup hover:bg-white hover:text-teks"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Kalender({ terpilih, onUbah }: { terpilih: string[]; onUbah: (t: string[]) => void }) {
  const [lihat, setLihat] = useState(() => {
    const awal = terpilih[0] ? new Date(`${terpilih[0]}T00:00:00`) : new Date();
    return new Date(awal.getFullYear(), awal.getMonth(), 1);
  });
  const terakhir = useRef<string | null>(null);
  const set = useMemo(() => new Set(terpilih), [terpilih]);
  const geser = (n: number) => setLihat((l) => new Date(l.getFullYear(), l.getMonth() + n, 1));
  const kosong = (lihat.getDay() + 6) % 7;
  const jumlahHari = new Date(lihat.getFullYear(), lihat.getMonth() + 1, 0).getDate();
  const hari = Array.from({ length: jumlahHari }, (_, i) => isoTanggal(new Date(lihat.getFullYear(), lihat.getMonth(), i + 1)));

  const klik = (iso: string, shift: boolean) => {
    const baru = new Set(set);
    if (shift && terakhir.current) {
      const [a, b] = [terakhir.current, iso].sort();
      for (let d = new Date(`${a}T00:00:00`); isoTanggal(d) <= b; d.setDate(d.getDate() + 1)) baru.add(isoTanggal(d));
    } else if (baru.has(iso)) baru.delete(iso);
    else baru.add(iso);
    terakhir.current = iso;
    onUbah([...baru].sort());
  };

  return (
    <div className="w-full rounded-xl border border-garis bg-white p-3 sm:p-4">
      <div className="mb-2 flex items-center justify-between">
        <button type="button" onClick={() => geser(-1)} className="grid size-9 cursor-pointer place-items-center rounded-lg hover:bg-neutral-100" aria-label="Bulan sebelumnya">
          <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>
        </button>
        <strong className="text-sm">{labelBulan(isoTanggal(lihat).slice(0, 7))}</strong>
        <button type="button" onClick={() => geser(1)} className="grid size-9 cursor-pointer place-items-center rounded-lg hover:bg-neutral-100" aria-label="Bulan berikutnya">
          <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-xs text-redup sm:gap-2">
        {["Sn", "Sl", "Rb", "Km", "Jm", "Sb", "Mg"].map((h) => <span key={h}>{h}</span>)}
        {Array.from({ length: kosong }, (_, i) => <span key={`k${i}`} />)}
        {hari.map((iso) => (
          <button
            key={iso}
            type="button"
            aria-pressed={set.has(iso)}
            onClick={(e) => klik(iso, e.shiftKey)}
            className={`h-[38px] w-full max-w-10 cursor-pointer justify-self-center rounded-lg text-sm font-medium transition-colors duration-150 sm:size-11 sm:max-w-none sm:rounded-[10px] ${set.has(iso) ? "bg-merek-gelap text-white" : "text-teks hover:bg-neutral-100"}`}
          >
            {Number(iso.slice(8))}
          </button>
        ))}
      </div>
      <div className="mt-2 flex items-center justify-between text-xs text-redup">
        <span>Shift + klik untuk rentang</span>
        {terpilih.length > 0 && (
          <button type="button" className="cursor-pointer font-semibold text-merek-teks underline" onClick={() => onUbah([])}>
            Kosongkan
          </button>
        )}
      </div>
    </div>
  );
}

export function PilihPeriode({ periode, onUbah, daftar, mode = MODE.map((m) => m.nilai), aksi, awalan }: { periode: Periode; onUbah: (p: Periode) => void; daftar: InfoBulan[] | null; mode?: Mode[]; aksi?: ReactNode; awalan?: ReactNode }) {
  const tahun = useMemo(() => [...new Set((daftar ?? []).map((d) => d.bulan.slice(0, 4)))], [daftar]);
  const ubah = (sebagian: Partial<Periode>) => onUbah({ ...periode, ...sebagian });
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {awalan}
        <Segmen label="Jenis periode" nilai={periode.mode} opsi={MODE.filter((m) => mode.includes(m.nilai))} onUbah={(m) => ubah({ mode: m, minggu: periode.minggu || mingguIso(periode.hari) })} />
        {periode.mode === "tahun" && (
          <select aria-label="Tahun" className={kontrol} value={periode.tahun} onChange={(e) => ubah({ tahun: e.target.value })}>
            {tahun.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        )}
        {periode.mode === "bulan" && (
          <select aria-label="Bulan" className={kontrol} value={periode.bulan} onChange={(e) => ubah({ bulan: e.target.value })}>
            {(daftar ?? []).map((d) => (
              <option key={d.bulan} value={d.bulan}>
                {labelBulan(d.bulan)} ({d.jumlah.toLocaleString("id-ID")} order)
              </option>
            ))}
          </select>
        )}
        {periode.mode === "minggu" && <input aria-label="Minggu" type="week" className={kontrol} value={periode.minggu} onChange={(e) => ubah({ minggu: e.target.value })} />}
        {periode.mode === "hari" && <input aria-label="Tanggal" type="date" className={kontrol} value={periode.hari} onChange={(e) => e.target.value && ubah({ hari: e.target.value })} />}
        <span className="whitespace-nowrap text-sm font-medium text-redup">{labelPeriode(periode)}</span>
        {aksi}
      </div>
      {periode.mode === "pilih" && <Kalender terpilih={periode.pilih} onUbah={(pilih) => ubah({ pilih })} />}
    </div>
  );
}
