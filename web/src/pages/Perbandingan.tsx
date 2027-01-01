import { useMemo } from "react";
import { IsianAmbang, Panel, Status, useAmbang } from "../components/Bagian";
import { GrafikBanding } from "../components/Grafik";
import { PilihPeriode } from "../components/Periode";
import { labelPeriode, useDataPeriode } from "../lib/data";
import { perJam, perTipe } from "../lib/hitung";
import { angkaDari, fmtAngka, fmtMenit, fmtPersen, rata, ringkas, type Rekaman } from "../lib/sla";

const MODE_BANDING = ["bulan", "minggu", "hari", "pilih"] as const;

function Selisih({ a, b, lebihBaik, satuan }: { a: number | null; b: number | null; lebihBaik: "naik" | "turun" | "netral"; satuan: "persen" | "menit" | "angka" }) {
  if (a === null || b === null) return <span className="text-redup">-</span>;
  const d = b - a;
  if (Math.abs(d) < 0.05) return <span className="text-redup">sama</span>;
  const baik = lebihBaik === "netral" ? null : (d > 0) === (lebihBaik === "naik");
  const teks = satuan === "persen" ? `${d > 0 ? "+" : ""}${d.toFixed(1).replace(".", ",")} poin` : satuan === "menit" ? `${d > 0 ? "+" : ""}${d.toFixed(1).replace(".", ",")} mnt` : `${d > 0 ? "+" : ""}${fmtAngka(Math.round(d))}`;
  return <span className={`font-semibold ${baik === null ? "" : baik ? "text-ok-teks" : "text-merek-teks"}`}>{teks}</span>;
}

function tahapRata(data: Rekaman[]) {
  const v = data.filter((r) => r.valid);
  return { proses: rata(angkaDari(v, "proses")), tunggu: rata(angkaDari(v, "tunggu")), antar: rata(angkaDari(v, "antar")) };
}

export default function Perbandingan() {
  const a = useDataPeriode("banding-a");
  const b = useDataPeriode("banding-b");
  const ambang = useAmbang();
  const { batas } = ambang;

  const ka = useMemo(() => ringkas(a.data, batas), [a.data, batas]);
  const kb = useMemo(() => ringkas(b.data, batas), [b.data, batas]);
  const ta = useMemo(() => tahapRata(a.data), [a.data]);
  const tb = useMemo(() => tahapRata(b.data), [b.data]);
  const namaA = a.periode ? `A: ${labelPeriode(a.periode)}` : "A";
  const namaB = b.periode ? `B: ${labelPeriode(b.periode)}` : "B";

  const tipe = useMemo(() => {
    const pa = new Map(perTipe(a.data, batas).map((t) => [t.tipe, t]));
    const pb = new Map(perTipe(b.data, batas).map((t) => [t.tipe, t]));
    return [...new Set([...pa.keys(), ...pb.keys()])].map((t) => ({ tipe: t, a: pa.get(t), b: pb.get(t) }));
  }, [a.data, b.data, batas]);

  const jam = useMemo(() => {
    const ja = perJam(a.data, batas);
    const jb = perJam(b.data, batas);
    const semua = [...new Set([...ja, ...jb].map((j) => j.x))].sort();
    return semua.flatMap((x) => [
      { x, grup: "A", nilai: ja.find((j) => j.x === x)?.persen ?? 0 },
      { x, grup: "B", nilai: jb.find((j) => j.x === x)?.persen ?? 0 }
    ]);
  }, [a.data, b.data, batas]);

  const tahap = [
    { x: "Proses", grup: "A", nilai: ta.proses ?? 0 }, { x: "Proses", grup: "B", nilai: tb.proses ?? 0 },
    { x: "Tunggu sprinter", grup: "A", nilai: ta.tunggu ?? 0 }, { x: "Tunggu sprinter", grup: "B", nilai: tb.tunggu ?? 0 },
    { x: "Antar", grup: "A", nilai: ta.antar ?? 0 }, { x: "Antar", grup: "B", nilai: tb.antar ?? 0 }
  ];

  const baris: { label: string; a: number | null; b: number | null; fmt: (n: number | null) => string; arah: "naik" | "turun" | "netral"; satuan: "persen" | "menit" | "angka" }[] = [
    { label: "Total order", a: ka.total, b: kb.total, fmt: (n) => fmtAngka(n ?? 0), arah: "netral", satuan: "angka" },
    { label: "% tepat waktu", a: ka.persen, b: kb.persen, fmt: (n) => fmtPersen(n ?? 0), arah: "naik", satuan: "persen" },
    { label: "Lewat Tepat Waktu", a: ka.lewat, b: kb.lewat, fmt: (n) => fmtAngka(n ?? 0), arah: "turun", satuan: "angka" },
    { label: "Rata-rata total", a: ka.rata, b: kb.rata, fmt: fmtMenit, arah: "turun", satuan: "menit" },
    { label: "Median", a: ka.median, b: kb.median, fmt: fmtMenit, arah: "turun", satuan: "menit" },
    { label: "P80", a: ka.p80, b: kb.p80, fmt: fmtMenit, arah: "turun", satuan: "menit" },
    { label: "Rata-rata proses", a: ta.proses, b: tb.proses, fmt: fmtMenit, arah: "turun", satuan: "menit" },
    { label: "Rata-rata tunggu sprinter", a: ta.tunggu, b: tb.tunggu, fmt: fmtMenit, arah: "turun", satuan: "menit" },
    { label: "Rata-rata antar", a: ta.antar, b: tb.antar, fmt: fmtMenit, arah: "turun", satuan: "menit" }
  ];

  const siap = !a.memuat && !b.memuat && !a.galat && !b.galat;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel judul="Grup A">{a.periode && <PilihPeriode periode={a.periode} onUbah={a.setPeriode} daftar={a.daftar} mode={[...MODE_BANDING]} />}</Panel>
        <Panel judul="Grup B">{b.periode && <PilihPeriode periode={b.periode} onUbah={b.setPeriode} daftar={b.daftar} mode={[...MODE_BANDING]} />}</Panel>
      </div>
      <Panel judul="Ambang" ><IsianAmbang {...ambang} /></Panel>
      <Status memuat={a.memuat || b.memuat} galat={a.galat || b.galat} basi={a.basi || b.basi} kosong={false} />
      {siap && (
        <>
          <Panel judul="Ringkasan perbandingan" keterangan="Selisih dihitung B dikurangi A. Hijau berarti membaik.">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead className="text-left text-xs uppercase tracking-wide text-redup">
                  <tr><th className="py-2 pr-3">Metrik</th><th className="py-2 pr-3 text-right">{namaA}</th><th className="py-2 pr-3 text-right">{namaB}</th><th className="py-2 text-right">Selisih</th></tr>
                </thead>
                <tbody>
                  {baris.map((r) => (
                    <tr key={r.label} className="border-t border-garis">
                      <td className="py-2 pr-3 font-medium">{r.label}</td>
                      <td className="py-2 pr-3 text-right font-mono">{r.fmt(r.a)}</td>
                      <td className="py-2 pr-3 text-right font-mono">{r.fmt(r.b)}</td>
                      <td className="py-2 text-right"><Selisih a={r.a} b={r.b} lebihBaik={r.arah} satuan={r.satuan} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
          <Panel judul="Per tipe order">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead className="text-left text-xs uppercase tracking-wide text-redup">
                  <tr><th className="py-2 pr-3">Tipe</th><th className="py-2 pr-3 text-right">Order A</th><th className="py-2 pr-3 text-right">% A</th><th className="py-2 pr-3 text-right">Order B</th><th className="py-2 pr-3 text-right">% B</th><th className="py-2 text-right">Selisih</th></tr>
                </thead>
                <tbody>
                  {tipe.map((t) => (
                    <tr key={t.tipe} className="border-t border-garis">
                      <td className="py-2 pr-3 font-medium">{t.tipe}</td>
                      <td className="py-2 pr-3 text-right font-mono">{fmtAngka(t.a?.total ?? 0)}</td>
                      <td className="py-2 pr-3 text-right font-mono">{t.a ? fmtPersen(t.a.persen) : "-"}</td>
                      <td className="py-2 pr-3 text-right font-mono">{fmtAngka(t.b?.total ?? 0)}</td>
                      <td className="py-2 pr-3 text-right font-mono">{t.b ? fmtPersen(t.b.persen) : "-"}</td>
                      <td className="py-2 text-right"><Selisih a={t.a?.persen ?? null} b={t.b?.persen ?? null} lebihBaik="naik" satuan="persen" /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Panel judul="% tepat waktu per jam"><GrafikBanding data={jam} satuan="persen" /></Panel>
            <Panel judul="Rata-rata durasi tiap tahap"><GrafikBanding data={tahap} satuan="menit" /></Panel>
          </div>
        </>
      )}
    </div>
  );
}
