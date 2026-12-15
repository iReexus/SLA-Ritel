import { useEffect, useMemo, useRef, useState } from "react";
import { GrafikPersen, GrafikTahap, WARNA_TAHAP } from "../components/Grafik";
import { IsianAmbang, Kpi, Panel, Status, useAmbang } from "../components/Bagian";
import { PilihPeriode } from "../components/Periode";
import { TabelOrder } from "../components/TabelOrder";
import { useDataPeriode } from "../lib/data";
import { perHari, perJam, perTipe, tahapPerJam } from "../lib/hitung";
import { angkaDari, binTelat, fmtAngka, fmtMenit, fmtPersen, lulus, rata, ringkas } from "../lib/sla";

export default function Ringkasan() {
  const { periode, setPeriode, daftar, data, rekaman, memuat, galat } = useDataPeriode("ringkasan");
  const ambang = useAmbang();
  const { batas, target } = ambang;
  const [binAktif, setBinAktif] = useState<{ bawah: number; atas: number; label: string } | null>(null);
  const tabelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (binAktif) tabelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [binAktif]);

  const k = useMemo(() => ringkas(data, batas), [data, batas]);
  const tipe = useMemo(() => perTipe(data, batas).sort((a, b) => a.tipe.localeCompare(b.tipe)), [data, batas]);
  const valid = useMemo(() => data.filter((r) => r.valid), [data]);
  const bin = useMemo(() => binTelat(data, batas), [data, batas]);
  const jam = useMemo(() => perJam(data, batas), [data, batas]);
  const tahap = useMemo(() => tahapPerJam(data), [data]);
  const hari = useMemo(() => perHari(data, batas), [data, batas]);
  const capai = lulus(k.persen, target);

  return (
    <div className="flex flex-col gap-4">
      <Panel judul="Periode" kanan={<IsianAmbang {...ambang} />}>
        {periode && <PilihPeriode periode={periode} onUbah={setPeriode} daftar={daftar} />}
      </Panel>
      <Status memuat={memuat} galat={galat} kosong={!data.length} />
      {!memuat && !galat && data.length > 0 && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            <Kpi label="Total Order" nilai={fmtAngka(k.total)} />
            <Kpi label={`Tepat Waktu (maks ${batas} mnt)`} nilai={fmtAngka(k.tepat)} nada="baik" catatan={k.total ? `${fmtPersen(k.persen)} dari total SLA` : "-"} />
            <Kpi label={`Lewat Tepat Waktu (> ${batas} mnt)`} nilai={fmtAngka(k.lewat)} nada={k.lewat ? "buruk" : "netral"} catatan={k.total ? `${fmtPersen(100 - k.persen)} dari total SLA` : "-"} />
            <Kpi label="Rata-rata Waktu Total" nilai={fmtMenit(k.rata)} catatan={<>median: {fmtMenit(k.median)} | <b className="text-teks">P80: {fmtMenit(k.p80)}</b></>} />
            <Kpi label={`Target Tepat Waktu (≥ ${target}%)`} nilai={k.total ? fmtPersen(k.persen) : "-"} nada={capai ? "baik" : "buruk"} catatan={k.total ? <span className={capai ? "text-ok-teks" : "text-merek-teks"}>{capai ? "Target Tercapai" : "Belum Terpenuhi"}</span> : undefined} />
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Panel judul="Ringkasan per Tipe Order" className="flex flex-col">
              <div className="flex-1 overflow-x-auto">
                <table className="h-full w-full text-sm">
                  <thead className="text-left text-xs uppercase tracking-wide text-redup">
                    <tr><th className="py-2 pr-3">Tipe Order</th><th className="py-2 pr-3 text-right">Jumlah Order</th><th className="py-2 pr-3 text-right">Total Produk (Qty)</th><th className="py-2 pr-3 text-right">Tepat Waktu</th><th className="py-2 text-right">Lewat Tepat Waktu</th></tr>
                  </thead>
                  <tbody>
                    {tipe.map((t) => (
                      <tr key={t.tipe} className="border-t border-garis">
                        <td className="py-2 pr-3">
                          <span className="block font-medium">{t.tipe}</span>
                          <span className="mt-1 block h-1.5 w-full max-w-24 overflow-hidden rounded-full bg-neutral-100"><span className="block h-full rounded-full bg-teks/70" style={{ width: `${k.total ? (t.total / k.total) * 100 : 0}%` }} /></span>
                          <span className="whitespace-nowrap text-xs text-redup">{fmtPersen(k.total ? (t.total / k.total) * 100 : 0)} dari total</span>
                        </td>
                        <td className="py-2 pr-3 text-right font-mono">{fmtAngka(t.total)}</td>
                        <td className="py-2 pr-3 text-right font-mono">{fmtAngka(t.qty)}</td>
                        <td className="py-2 pr-3 text-right font-mono text-ok-teks whitespace-nowrap">{fmtAngka(t.tepat)} ({fmtPersen(t.persen)})</td>
                        <td className="py-2 text-right font-mono text-merek-teks whitespace-nowrap">{fmtAngka(t.lewat)} ({fmtPersen(t.total ? 100 - t.persen : 0)})</td>
                      </tr>
                    ))}
                    <tr className="border-t-2 border-teks font-semibold">
                      <td className="py-2 pr-3">Total</td>
                      <td className="py-2 pr-3 text-right font-mono">{fmtAngka(k.total)}</td>
                      <td className="py-2 pr-3 text-right font-mono">{fmtAngka(k.qty)}</td>
                      <td className="py-2 pr-3 text-right font-mono text-ok-teks whitespace-nowrap">{fmtAngka(k.tepat)} ({fmtPersen(k.persen)})</td>
                      <td className="py-2 text-right font-mono text-merek-teks whitespace-nowrap">{fmtAngka(k.lewat)} ({fmtPersen(k.total ? 100 - k.persen : 0)})</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </Panel>
            {k.lewat > 0 && (
              <Panel judul="Rincian Keterlambatan (Lewat Tepat Waktu)" keterangan='Tips: Klik angka merah di kolom "Jumlah Order" untuk melihat rincian ordernya di tabel bawah.'>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-left text-xs uppercase tracking-wide text-redup">
                      <tr><th className="py-2 pr-3">Rentang Waktu</th><th className="py-2 pr-3">Jumlah Order</th><th className="py-2 pr-3">Rincian Tipe Order</th><th className="py-2 text-right">% dari Total Lewat Tepat Waktu</th></tr>
                    </thead>
                    <tbody>
                      {bin.map((b) => {
                        const aktif = binAktif?.label === b.label;
                        return (
                          <tr key={b.label} className={`border-t border-garis ${aktif ? "bg-merek-muda" : ""}`}>
                            <td className="whitespace-nowrap py-2 pr-3">{b.label}</td>
                            <td className="py-2 pr-3">
                              <button type="button" aria-pressed={aktif} title="Klik untuk filter tabel di bawah" className="min-h-8 cursor-pointer rounded-full bg-merek px-3 font-mono text-xs font-bold text-white hover:opacity-90" onClick={() => setBinAktif(aktif ? null : b)}>{fmtAngka(b.jumlah)} →</button>
                            </td>
                            <td className="py-2 pr-3">
                              <div className="flex flex-wrap gap-1">
                                {b.tipe.length ? b.tipe.map(([t, n]) => <span key={t} className="rounded-md bg-neutral-100 px-1.5 py-0.5 text-xs">{t}: <b>{n}</b></span>) : "-"}
                              </div>
                            </td>
                            <td className="py-2 text-right font-mono">{fmtPersen(b.persen)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Panel>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Panel judul="% Tepat Waktu & Volume Order per Jam Masuk WMS" keterangan="Hover batang/garis untuk melihat detail performa">
              <GrafikPersen data={jam} height={390} />
            </Panel>
            <Panel judul="Rata-rata Durasi per Tahap, per Jam" keterangan="Proses order · Tunggu sprinter · Antar ke toko (menit)">
              <div className="flex flex-col gap-3">
                <div className="min-w-0 flex-1">
                  <GrafikTahap data={tahap} />
                </div>
                <dl className="grid grid-cols-3 gap-3 rounded-xl border border-garis bg-neutral-50 px-4 py-3">
                  <dt className="col-span-3 text-[11px] font-bold uppercase tracking-wider text-redup">Rata-rata total</dt>
                  {(["proses", "tunggu", "antar"] as const).map((k, i) => (
                    <dd key={k}>
                      <span className="flex items-center gap-1.5 text-xs text-redup">
                        <span className="size-2.5 rounded-sm" style={{ background: WARNA_TAHAP[i] }} />
                        {["Proses", "Tunggu", "Antar"][i]}
                      </span>
                      <b className="mt-0.5 block text-lg">{fmtMenit(rata(angkaDari(valid, k)))}</b>
                    </dd>
                  ))}
                </dl>
              </div>
            </Panel>
          </div>
          <Panel judul="Tren Tepat Waktu per Hari" keterangan="Mengikuti filter di atas · geser horizontal bila hari banyak">
            <GrafikPersen data={hari} volume={false} />
          </Panel>
          <div ref={tabelRef} className="scroll-mt-32">
            <TabelOrder data={data} semua={rekaman} batas={batas} saringTelat={binAktif} />
          </div>
        </>
      )}
    </div>
  );
}
