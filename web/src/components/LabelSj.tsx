import { QRCodeSVG } from "qrcode.react";
import { createPortal } from "react-dom";
import { labelTanggal } from "../lib/sla";
import type { SuratJalan } from "../lib/tipe";

export interface DetailSj {
  surat: SuratJalan;
  item: { order: string; konsumen: string; qty: string; picker?: string }[];
}

export type Ukuran = "150" | "120";

const MAKS_BARIS: Record<Ukuran, number> = { "150": 11, "120": 6 };

export function bagiHalaman<T>(daftar: T[], maks: number): T[][] {
  if (!daftar.length) return [[]];
  const jumlah = Math.ceil(daftar.length / maks);
  const per = Math.ceil(daftar.length / jumlah);
  return Array.from({ length: jumlah }, (_, i) => daftar.slice(i * per, (i + 1) * per));
}

function Lembar({ detail, ukuran, rangkap, halaman, isi, mulai }: { detail: DetailSj; ukuran: Ukuran; rangkap: number; halaman: [number, number]; isi: DetailSj["item"]; mulai: number }) {
  const { surat } = detail;
  return (
    <div style={{ width: "100mm", height: `${ukuran}mm` }} className="lembar-sj box-border flex flex-col overflow-hidden bg-white p-[4mm] text-[9pt] leading-tight text-black">
      <div className="flex items-center gap-[3mm] border-b-2 border-black pb-[2mm]">
        <img src="/logo.png" alt="" style={{ width: "12mm", height: "12mm" }} />
        <div className="mr-auto">
          <p className="text-[11pt] font-bold tracking-wide">HONDA CENGKARENG</p>
          <p className="text-[8pt]">Surat Jalan Ritel</p>
        </div>
        <div className="text-right text-[7.5pt]">
          <p className="font-semibold">Rangkap {rangkap}/2</p>
          {halaman[1] > 1 && <p>Hal {halaman[0]}/{halaman[1]}</p>}
        </div>
      </div>
      <div className="mt-[2mm] flex items-start justify-between gap-[4mm]">
        <div className="text-[8.5pt]">
          <p className="mb-[1mm] font-mono text-[12pt] font-bold">{surat.sj}</p>
          <p>Tanggal: <b>{labelTanggal(surat.tanggal)}</b></p>
          <p>Jam keluar: <b>{surat.keluar}</b></p>
          <p>Sprinter: <b>{surat.sprinter}</b></p>
          <p>Jumlah: <b>{surat.jumlah} order</b></p>
        </div>
        <div className="flex-none text-center">
          <QRCodeSVG value={surat.orders.join(",")} level="M" title={`QR nomor pesanan ${surat.orders.join(", ")}`} style={{ width: "20mm", height: "20mm" }} />
          <p className="mt-[0.5mm] text-[9pt] font-bold">{surat.orders.length === 1 ? surat.orders[0] : `${surat.orders.length} pesanan`}</p>
        </div>
      </div>
      <table className="mt-[2mm] w-full border-collapse text-[8.5pt]">
        <thead>
          <tr className="border-y border-black text-left"><th className="w-[7mm] py-[0.8mm]">No</th><th className="py-[0.8mm]">No Pesanan</th><th className="py-[0.8mm]">Konsumen</th></tr>
        </thead>
        <tbody>
          {isi.map((it, i) => (
            <tr key={it.order} className="border-b border-neutral-400">
              <td className="py-[0.8mm]">{mulai + i + 1}</td>
              <td className="py-[0.8mm] font-mono">{it.order}</td>
              <td className="max-w-[40mm] truncate py-[0.8mm]">{it.konsumen || "-"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-auto">
        <p className="mb-[3mm] text-[8.5pt]">Jam Sampai Toko: ____________________</p>
        <div className="grid grid-cols-2 gap-[4mm] text-center text-[8pt]">
          <div><p>Sprinter</p><div className="mt-[10mm] border-t border-black pt-[0.5mm]">{surat.sprinter}</div></div>
          <div><p>Penerima</p><div className="mt-[10mm] border-t border-black pt-[0.5mm]">Nama &amp; TTD</div></div>
        </div>
      </div>
    </div>
  );
}

export function LembarSj({ detail, ukuran }: { detail: DetailSj; ukuran: Ukuran }) {
  const halaman = bagiHalaman(detail.item, MAKS_BARIS[ukuran]);
  const awal = halaman.map((_, i) => halaman.slice(0, i).reduce((n, h) => n + h.length, 0));
  return (
    <>
      {[1, 2].flatMap((rangkap) =>
        halaman.map((isi, i) => <Lembar key={`${rangkap}-${i}`} detail={detail} ukuran={ukuran} rangkap={rangkap} halaman={[i + 1, halaman.length]} isi={isi} mulai={awal[i]} />)
      )}
    </>
  );
}

export function AreaCetak({ detail, ukuran }: { detail: DetailSj | null; ukuran: Ukuran }) {
  if (!detail) return null;
  return createPortal(
    <div id="area-cetak" className="hidden print:block">
      <style>{`@page { size: 100mm ${ukuran}mm; margin: 0; }`}</style>
      <LembarSj detail={detail} ukuran={ukuran} />
    </div>,
    document.body
  );
}
