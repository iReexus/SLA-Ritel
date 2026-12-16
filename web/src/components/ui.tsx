import { useCallback, useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { munculkan } from "../lib/gerak";

const dasarKontrol =
  "min-h-11 w-full rounded-[10px] border border-garis-tebal bg-white px-3 py-2 text-base text-teks focus-visible:border-teks";

export function Muncul({ children, className = "", jeda = 0 }: { children: ReactNode; className?: string; jeda?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (ref.current) munculkan(ref.current, jeda);
  }, [jeda]);
  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}

export function Kartu({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`mb-4 rounded-xl border border-garis bg-white p-4 sm:p-5 ${className}`}>{children}</section>;
}

export function Langkah({ no, judul, petunjuk, kanan }: { no?: number; judul: string; petunjuk?: string; kanan?: ReactNode }) {
  return (
    <div className="mb-3.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
      {no !== undefined && <span className="grid size-7 flex-none place-items-center rounded-full bg-teks text-sm font-bold text-white">{no}</span>}
      <h2 className="text-lg font-semibold leading-snug">{judul}</h2>
      {kanan}
      {petunjuk && <p className={`basis-full text-sm text-redup ${no !== undefined ? "pl-[38px]" : ""}`}>{petunjuk}</p>}
    </div>
  );
}

export function Label({ teks, children, className = "" }: { teks: string; children: ReactNode; className?: string }) {
  return (
    <label className={`flex flex-col gap-1.5 text-sm font-semibold text-redup ${className}`}>
      {teks}
      {children}
    </label>
  );
}

export function Isian(props: ComponentProps<"input">) {
  return <input {...props} className={`${dasarKontrol} ${props.className ?? ""}`} />;
}

export function Pilih(props: ComponentProps<"select">) {
  return <select {...props} className={`${dasarKontrol} ${props.className ?? ""}`} />;
}

export function IsianScan(props: ComponentProps<"input">) {
  return (
    <input
      {...props}
      className={`min-h-14 w-full rounded-[10px] border-2 border-teks bg-white px-3.5 py-2 font-mono text-[22px] ${props.className ?? ""}`}
    />
  );
}

type VarianTombol = "utama" | "biasa" | "senyap";

const kelasTombol: Record<VarianTombol, string> = {
  utama: "border-teks bg-teks text-white hover:border-merek-gelap hover:bg-merek-gelap",
  biasa: "border-garis-tebal bg-white text-teks hover:bg-neutral-100",
  senyap: "border-transparent bg-transparent text-redup hover:bg-neutral-100"
};

export function Tombol({ varian = "biasa", besar = false, className = "", ...sisa }: ComponentProps<"button"> & { varian?: VarianTombol; besar?: boolean }) {
  return (
    <button
      {...sisa}
      className={`inline-flex cursor-pointer items-center justify-center rounded-[10px] border font-semibold transition-colors duration-150 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-60 ${
        besar ? "min-h-14 px-7 text-lg" : "min-h-11 px-[18px]"
      } ${kelasTombol[varian]} ${className}`}
    />
  );
}

export function TombolTautan({ className = "", ...sisa }: ComponentProps<"button">) {
  return <button {...sisa} className={`min-h-11 cursor-pointer font-semibold text-merek-teks underline ${className}`} />;
}

export function Pesan({ jenis, children }: { jenis: "ok" | "err" | "info"; children: ReactNode }) {
  const kelas = {
    ok: "border-[#a7d7b5] bg-ok-muda text-ok-teks",
    err: "border-[#f1b8b4] bg-bahaya-muda text-bahaya-teks",
    info: "border-[#efd2a8] bg-waspada-muda text-waspada"
  }[jenis];
  return (
    <p role={jenis === "err" ? "alert" : "status"} className={`mb-4 rounded-[10px] border px-4 py-3 font-medium ${kelas}`}>
      {children}
    </p>
  );
}

export function Lencana({ jenis, children }: { jenis: "aman" | "rusak" | "proses" | "info"; children: ReactNode }) {
  const kelas = {
    aman: "bg-ok-muda text-ok-teks",
    rusak: "bg-bahaya-muda text-bahaya-teks",
    proses: "bg-waspada-muda text-waspada",
    info: "bg-ok-muda text-ok-teks"
  }[jenis];
  return <span className={`inline-block whitespace-nowrap rounded-full px-3 py-0.5 text-[13px] font-bold ${kelas}`}>{children}</span>;
}

export function Statistik({ label, nilai, kecil, warna = "" }: { label: string; nilai: ReactNode; kecil?: string; warna?: string }) {
  return (
    <div className="rounded-xl border border-garis bg-white px-4 py-3.5">
      <span className="text-sm text-redup">{label}</span>
      <strong className={`block text-[28px] leading-tight ${warna}`}>{nilai}</strong>
      {kecil && <small className="block text-[13px] text-redup">{kecil}</small>}
    </div>
  );
}

export function PilihanDua<T extends string>({
  nilai,
  opsi,
  onUbah,
  nama,
  besar = false
}: {
  nilai: T;
  opsi: { nilai: T; label: string; warna?: "ok" | "bahaya" }[];
  onUbah: (nilai: T) => void;
  nama: string;
  besar?: boolean;
}) {
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup">
      {opsi.map((o) => {
        const aktif = o.nilai === nilai;
        const warna = !aktif ? "border-garis-tebal bg-white" : o.warna === "ok" ? "border-ok bg-ok text-white" : o.warna === "bahaya" ? "border-bahaya bg-bahaya text-white" : "border-teks bg-teks text-white";
        return (
          <label
            key={o.nilai}
            className={`relative flex flex-1 cursor-pointer items-center justify-center whitespace-nowrap rounded-[10px] border-2 font-semibold transition-colors duration-150 has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-teks ${
              besar ? "min-h-14 px-7 text-lg" : "min-h-11 px-4"
            } ${warna}`}
          >
            <input type="radio" name={nama} value={o.nilai} checked={aktif} onChange={() => onUbah(o.nilai)} className="pointer-events-none absolute opacity-0" />
            {o.label}
          </label>
        );
      })}
    </div>
  );
}

export function Pemuat({ teks = "Memuat data..." }: { teks?: string }) {
  return (
    <div role="status" aria-live="polite" className="flex items-center gap-3 rounded-xl border border-garis bg-white px-4 py-5 text-redup">
      <svg className="size-6 animate-spin text-merek" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="3" className="opacity-25" />
        <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      </svg>
      <span>{teks}</span>
    </div>
  );
}

interface Tanya {
  judul: string;
  pesan: string;
  setuju: string;
  jawab: (ya: boolean) => void;
}

export function useKonfirmasi() {
  const [tanya, setTanya] = useState<Tanya | null>(null);
  const tanyakan = useCallback(
    (judul: string, pesan: string, setuju = "Ya, lanjutkan") => new Promise<boolean>((jawab) => setTanya({ judul, pesan, setuju, jawab })),
    []
  );
  const tutup = (ya: boolean) => {
    tanya?.jawab(ya);
    setTanya(null);
  };
  const dialog = tanya && <DialogKonfirmasi tanya={tanya} onJawab={tutup} />;
  return [tanyakan, dialog] as const;
}

function DialogKonfirmasi({ tanya, onJawab }: { tanya: Tanya; onJawab: (ya: boolean) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const ya = useRef(false);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const pilih = (nilai: boolean) => {
    ya.current = nilai;
    ref.current?.close();
  };
  return (
    <dialog
      ref={ref}
      onClose={() => onJawab(ya.current)}
      onClick={(e) => e.target === ref.current && pilih(false)}
      aria-labelledby="judul-konfirmasi"
      className="m-auto w-[min(420px,calc(100vw-2rem))] rounded-2xl border border-garis bg-white p-0 text-teks shadow-xl backdrop:bg-black/50"
    >
      <div className="p-5">
        <h2 id="judul-konfirmasi" className="text-lg font-semibold">{tanya.judul}</h2>
        <p className="mt-1.5 text-sm text-redup">{tanya.pesan}</p>
      </div>
      <div className="flex justify-end gap-2 border-t border-garis px-5 py-3">
        <Tombol type="button" onClick={() => pilih(false)} autoFocus>Batal</Tombol>
        <Tombol type="button" varian="utama" onClick={() => pilih(true)}>{tanya.setuju}</Tombol>
      </div>
    </dialog>
  );
}
