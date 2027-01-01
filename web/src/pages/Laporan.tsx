import { useMemo, useRef, useState } from "react";
import { IsianAmbang, Panel, Status, useAmbang } from "../components/Bagian";
import { PilihPeriode } from "../components/Periode";
import { Tombol } from "../components/ui";
import { labelPeriode, useDataPeriode } from "../lib/data";
import { perTipe } from "../lib/hitung";
import { fmtAngka, fmtMenit, fmtPersen, lulus, ringkas, unduh } from "../lib/sla";

export default function Laporan() {
  const { periode, setPeriode, daftar, data, memuat, galat, basi } = useDataPeriode("laporan");
  const ambang = useAmbang();
  const { batas, target } = ambang;
  const kartu = useRef<HTMLDivElement>(null);
  const [simpan, setSimpan] = useState(false);

  const k = useMemo(() => ringkas(data, batas), [data, batas]);
  const tipe = useMemo(() => perTipe(data, batas).sort((a, b) => a.tipe.localeCompare(b.tipe)), [data, batas]);
  const sekarang = new Date();
  const disimpan = `${String(sekarang.getDate()).padStart(2, "0")}/${String(sekarang.getMonth() + 1).padStart(2, "0")} ${String(sekarang.getHours()).padStart(2, "0")}:${String(sekarang.getMinutes()).padStart(2, "0")}`;
  const capai = lulus(k.persen, target);
  const dekat = !capai && k.persen >= target - 10;
  const nada = capai
    ? { latar: "#15803d", lencana: "Sangat Baik, SLA Terjaga" }
    : dekat
      ? { latar: "#a16207", lencana: "Cukup, Mendekati Target" }
      : { latar: "#c81e04", lencana: "Kritis, Banyak Keterlambatan" };

  const ekspor = async () => {
    if (!kartu.current || !periode) return;
    setSimpan(true);
    try {
      await document.fonts.ready;
      const { toBlob } = await import("html-to-image");
      const blob = await toBlob(kartu.current, { pixelRatio: 2, backgroundColor: "#ffffff", style: { margin: "0" } });
      if (blob) unduh(`Kartu_Laporan_${labelPeriode(periode).replace(/[^\w-]+/g, "_")}.png`, blob);
    } finally {
      setSimpan(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <Panel judul="Periode laporan" kanan={<IsianAmbang {...ambang} />}>
        {periode && (
          <PilihPeriode
            periode={periode}
            onUbah={setPeriode}
            daftar={daftar}
            aksi={
              !memuat && !galat && k.total > 0 && (
                <Tombol varian="utama" className="min-h-10 px-4 text-sm" onClick={ekspor} disabled={simpan}>
                  {simpan ? "Menyiapkan..." : "Download PNG"}
                </Tombol>
              )
            }
          />
        )}
      </Panel>
      <Status memuat={memuat} galat={galat} basi={basi} kosong={!k.total} />
      {!memuat && !galat && k.total > 0 && periode && (
        <>
          <div className="overflow-x-auto">
            <div ref={kartu} className="mx-auto w-[720px] overflow-hidden rounded-2xl border border-garis bg-white">
              <div style={{ background: nada.latar }} className="flex items-start gap-4 px-7 py-5 text-white">
                <div className="grid size-14 shrink-0 place-items-center rounded-xl bg-white">
                  <img src="/logo.png" alt="" width={44} height={44} className="size-11" />
                </div>
                <div className="flex-1">
                  <div className="flex justify-between gap-4 text-xs font-semibold uppercase tracking-[0.18em] opacity-90">
                    <span className="whitespace-nowrap">Laporan Proses Ritel</span>
                    <span className="whitespace-nowrap">Honda Cengkareng</span>
                  </div>
                  <p className="mt-1 whitespace-nowrap text-2xl font-bold">{labelPeriode(periode)}</p>
                  <span className="mt-2 inline-block whitespace-nowrap rounded-full bg-white/25 px-3 py-1 text-sm font-bold">{nada.lencana}</span>
                  <p className="mt-2 text-sm">Dari total <b>{fmtAngka(k.total)} order</b>, sebanyak {fmtAngka(k.lewat)} order melewati batas waktu SLA.</p>
                </div>
              </div>
              <div className="flex flex-col gap-4 px-7 py-5">
                <section>
                  <p className="mb-2 text-sm font-semibold">Kinerja Utama</p>
                  <div className="grid grid-cols-3 rounded-xl border border-garis py-3">
                    {[
                      { l: "Total Order", v: fmtAngka(k.total), w: "", n: "" },
                      { l: "Tepat Waktu", v: fmtAngka(k.tepat), w: "text-ok-teks", n: `maks ${batas} menit` },
                      { l: "Lewat Tepat Waktu", v: fmtAngka(k.lewat), w: "text-merek-teks", n: `> ${batas} menit` }
                    ].map((x, i) => (
                      <div key={x.l} className={`px-5 ${i ? "border-l border-garis" : ""}`}>
                        <p className="text-xs text-redup">{x.l}</p>
                        <p className={`font-mono text-2xl font-semibold ${x.w}`}>{x.v}</p>
                        {x.n && <p className="mt-0.5 text-xs text-redup">{x.n}</p>}
                      </div>
                    ))}
                  </div>
                </section>
                <section>
                  <p className="mb-2 text-sm font-semibold">Evaluasi Waktu & Target</p>
                  <div className="grid grid-cols-3 rounded-xl border border-garis py-3">
                    <div className="px-5">
                      <p className="text-xs text-redup">Rata-rata Waktu Total</p>
                      <p className="font-mono text-2xl font-semibold">{fmtMenit(k.rata)}</p>
                    </div>
                    <div className="border-l border-garis px-5">
                      <p className="text-xs text-redup">Target Tepat Waktu</p>
                      <p className="font-mono text-2xl font-semibold">≥ {target}%</p>
                    </div>
                    <div className="border-l border-garis px-5">
                      <p className="text-xs text-redup">Pencapaian</p>
                      <p className={`font-mono text-2xl font-semibold ${capai ? "text-ok-teks" : "text-merek-teks"}`}>{fmtPersen(k.persen)}</p>
                      <p className={`text-xs font-semibold ${capai ? "text-ok-teks" : "text-merek-teks"}`}>{capai ? "Target Tercapai" : "Belum Terpenuhi"}</p>
                    </div>
                  </div>
                </section>
                <section>
                  <p className="mb-2 text-sm font-semibold">Ringkasan per Tipe Order</p>
                  <div className="overflow-hidden rounded-xl border border-garis">
                    <table className="w-full text-sm">
                      <thead className="whitespace-nowrap text-xs text-redup">
                        <tr className="border-b border-garis"><th className="px-3 py-2 text-left">Tipe Order</th><th className="px-3 py-2 text-center">Total Order</th><th className="px-3 py-2 text-center">Total Produk (Qty)</th><th className="px-3 py-2 text-center">Tepat Waktu</th><th className="px-3 py-2 text-center">Lewat Tepat Waktu</th></tr>
                      </thead>
                      <tbody>
                        {tipe.map((t) => (
                          <tr key={t.tipe} className="border-b border-neutral-100">
                            <td className="px-3 py-2 font-semibold">{t.tipe}</td>
                            <td className="px-3 py-2 text-center font-mono">{fmtAngka(t.total)}</td>
                            <td className="px-3 py-2 text-center font-mono">{fmtAngka(t.qty)}</td>
                            <td className="px-3 py-2 text-center font-mono font-semibold text-ok-teks">{fmtAngka(t.tepat)}</td>
                            <td className="px-3 py-2 text-center font-mono font-semibold text-merek-teks">{fmtAngka(t.lewat)}</td>
                          </tr>
                        ))}
                        <tr className="border-t-2 border-garis font-bold">
                          <td className="px-3 py-2">Total</td>
                          <td className="px-3 py-2 text-center font-mono">{fmtAngka(k.total)}</td>
                          <td className="px-3 py-2 text-center font-mono">{fmtAngka(k.qty)}</td>
                          <td className="px-3 py-2 text-center font-mono text-ok-teks">{fmtAngka(k.tepat)}</td>
                          <td className="px-3 py-2 text-center font-mono text-merek-teks">{fmtAngka(k.lewat)}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>
              <div className="flex justify-between border-t border-garis px-7 py-3 text-xs text-redup">
                <span>Diisi: Auto (System)</span>
                <span>Disimpan {disimpan}</span>
              </div>
              <div className="h-1.5 bg-merek" />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
