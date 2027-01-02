import { useEffect, useMemo, useRef, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { GrafikPersen, GrafikTahap, WARNA_TAHAP } from "../components/Grafik";
import { IsianAmbang, Kpi, Panel, Status, useAmbang } from "../components/Bagian";
import { OrderMasukRingkas } from "../components/Pengambilan";
import { PilihPeriode } from "../components/Periode";
import { TabelOrder } from "../components/TabelOrder";
import { useDataPeriode } from "../lib/data";
import { perBulan, perHari, perJam, perTipe, tahapPerJam } from "../lib/hitung";
import { angkaDari, binTelat, fmtAngka, fmtMenit, fmtPersen, lulus, rata, ringkas } from "../lib/sla";
import type { Pengguna } from "../lib/tipe";

export default function Ringkasan() {
  const pengguna = useOutletContext<Pengguna>();
  const { periode, setPeriode, daftar, data, rekaman, memuat, galat, basi } = useDataPeriode("ringkasan");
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
  const tahunan = periode?.mode === "tahun";
  const tren = useMemo(() => (tahunan ? perBulan(data, batas) : perHari(data, batas)), [data, batas, tahunan]);
  const capai = lulus(k.persen, target);

  return (
    <div className="flex flex-col gap-4">
      {pengguna.peran === "viewer" && <OrderMasukRingkas />}
      <Panel>
        {periode ? (
          <PilihPeriode
            periode={periode}
            onUbah={setPeriode}
            daftar={daftar}
            awalan={<h2 className="text-base font-semibold">Periode</h2>}
            aksi={<div className="ml-auto"><IsianAmbang {...ambang} /></div>}
          />
        ) : (
          <h2 className="text-base font-semibold">Periode</h2>
        )}
      </Panel>
      <Status memuat={memuat} galat={galat} basi={basi} kosong={!data.length} />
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
              <div className="hidden flex-1 overflow-x-auto md:block">
                <table className="w-full min-w-[560px] table-fixed text-sm">
                  <colgroup>
                    <col className="w-[26%]" />
                    <col className="w-[15%]" />
                    <col className="w-[18%]" />
                    <col className="w-[20.5%]" />
                    <col className="w-[20.5%]" />
                  </colgroup>
                  <thead className="text-xs uppercase tracking-wide text-redup">
                    <tr>
                      <th className="px-1.5 pb-2 text-center align-bottom font-normal">Tipe Order</th>
                      <th className="px-1.5 pb-2 text-center align-bottom font-normal">Jumlah Order</th>
                      <th className="px-1.5 pb-2 text-center align-bottom font-normal">Total Produk (Qty)</th>
                      <th className="rounded-t-md bg-ok-muda px-2.5 pb-2 pt-1.5 text-center align-bottom font-normal text-ok-teks">Tepat Waktu</th>
                      <th className="rounded-t-md bg-merek-muda px-2.5 pb-2 pt-1.5 text-center align-bottom font-normal text-merek-teks">Lewat Tepat Waktu</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tipe.map((t) => (
                      <tr key={t.tipe} className="border-t border-garis">
                        <td className="px-1.5 py-3 text-center align-middle">
                          <span className="block font-semibold">{t.tipe}</span>
                          <span className="mx-auto mt-1.5 block h-1.5 w-full max-w-24 overflow-hidden rounded-full bg-neutral-100"><span className="block h-full rounded-full bg-teks/70" style={{ width: `${k.total ? (t.total / k.total) * 100 : 0}%` }} /></span>
                          <span className="mt-1 block whitespace-nowrap text-xs font-normal text-redup">{fmtPersen(k.total ? (t.total / k.total) * 100 : 0)} dari total</span>
                        </td>
                        <td className="px-1.5 py-3 text-center align-middle font-mono text-[15px] font-semibold">{fmtAngka(t.total)}</td>
                        <td className="px-1.5 py-3 text-center align-middle font-mono text-[15px] font-semibold">{fmtAngka(t.qty)}</td>
                        <td className="bg-ok-muda/45 px-2.5 py-2.5 text-center align-middle text-ok-teks">
                          <span className="block font-mono text-[15px] font-bold leading-tight">{fmtAngka(t.tepat)}</span>
                          <span className="mt-px block font-mono text-xs font-bold opacity-85">{fmtPersen(t.persen)}</span>
                        </td>
                        <td className="bg-merek-muda/55 px-2.5 py-2.5 text-center align-middle text-merek-teks">
                          <span className="block font-mono text-[15px] font-bold leading-tight">{fmtAngka(t.lewat)}</span>
                          <span className="mt-px block font-mono text-xs font-bold opacity-85">{fmtPersen(t.total ? 100 - t.persen : 0)}</span>
                        </td>
                      </tr>
                    ))}
                    <tr className="border-t-2 border-teks bg-neutral-50 font-semibold">
                      <td className="px-1.5 py-3.5 text-center align-middle">Total</td>
                      <td className="px-1.5 py-3.5 text-center align-middle font-mono text-[15px]">{fmtAngka(k.total)}</td>
                      <td className="px-1.5 py-3.5 text-center align-middle font-mono text-[15px]">{fmtAngka(k.qty)}</td>
                      <td className="bg-ok-muda/80 px-2.5 py-3 text-center align-middle text-ok-teks">
                        <span className="block font-mono text-base font-bold leading-tight">{fmtAngka(k.tepat)}</span>
                        <span className="mt-px block font-mono text-xs font-bold opacity-85">{fmtPersen(k.persen)}</span>
                      </td>
                      <td className="bg-merek-muda/85 px-2.5 py-3 text-center align-middle text-merek-teks">
                        <span className="block font-mono text-base font-bold leading-tight">{fmtAngka(k.lewat)}</span>
                        <span className="mt-px block font-mono text-xs font-bold opacity-85">{fmtPersen(k.total ? 100 - k.persen : 0)}</span>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <ul className="flex flex-col md:hidden">
                {tipe.map((t) => (
                  <li key={t.tipe} className="border-t border-garis py-3 first:border-0 first:pt-0">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-semibold">{t.tipe}</span>
                      <span className="font-mono text-xs text-redup"><b className="text-sm text-teks">{fmtAngka(t.total)}</b> order · <b className="text-sm text-teks">{fmtAngka(t.qty)}</b> qty</span>
                    </div>
                    <span className="mt-1.5 block h-1.5 w-full overflow-hidden rounded-full bg-neutral-100"><span className="block h-full rounded-full bg-teks/70" style={{ width: `${k.total ? (t.total / k.total) * 100 : 0}%` }} /></span>
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      <div className="rounded-lg bg-ok-muda px-2.5 py-1.5 text-ok-teks">
                        <span className="block text-[10px] font-bold uppercase tracking-wide opacity-80">Tepat Waktu</span>
                        <span className="block font-mono text-[15px] font-bold leading-tight">{fmtAngka(t.tepat)} <span className="text-xs font-semibold opacity-80">· {fmtPersen(t.persen)}</span></span>
                      </div>
                      <div className="rounded-lg bg-merek-muda px-2.5 py-1.5 text-merek-teks">
                        <span className="block text-[10px] font-bold uppercase tracking-wide opacity-80">Lewat</span>
                        <span className="block font-mono text-[15px] font-bold leading-tight">{fmtAngka(t.lewat)} <span className="text-xs font-semibold opacity-80">· {fmtPersen(t.total ? 100 - t.persen : 0)}</span></span>
                      </div>
                    </div>
                  </li>
                ))}
                <li className="mt-1 border-t-2 border-teks pt-3">
                  <div className="flex items-baseline justify-between gap-2 font-semibold">
                    <span>Total</span>
                    <span className="font-mono text-xs text-redup"><b className="text-sm text-teks">{fmtAngka(k.total)}</b> order · <b className="text-sm text-teks">{fmtAngka(k.qty)}</b> qty</span>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <div className="rounded-lg bg-ok-muda px-2.5 py-1.5 text-ok-teks">
                      <span className="block text-[10px] font-bold uppercase tracking-wide opacity-80">Tepat Waktu</span>
                      <span className="block font-mono text-base font-bold leading-tight">{fmtAngka(k.tepat)} <span className="text-xs font-semibold opacity-80">· {fmtPersen(k.persen)}</span></span>
                    </div>
                    <div className="rounded-lg bg-merek-muda px-2.5 py-1.5 text-merek-teks">
                      <span className="block text-[10px] font-bold uppercase tracking-wide opacity-80">Lewat</span>
                      <span className="block font-mono text-base font-bold leading-tight">{fmtAngka(k.lewat)} <span className="text-xs font-semibold opacity-80">· {fmtPersen(k.total ? 100 - k.persen : 0)}</span></span>
                    </div>
                  </div>
                </li>
              </ul>
            </Panel>
            <Panel judul="Rincian Keterlambatan (Lewat Tepat Waktu)" keterangan='Tips: Klik angka merah di kolom "Jumlah Order" untuk melihat rincian ordernya di tabel bawah.'>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs uppercase tracking-wide text-redup">
                    <tr><th className="py-2 pr-3">Rentang Waktu</th><th className="py-2 pr-3">Jumlah Order</th><th className="py-2 pr-3">Rincian Tipe Order</th><th className="py-2 pl-1 text-right whitespace-nowrap">% dari Total</th></tr>
                  </thead>
                  <tbody>
                    {bin.map((b) => {
                      const aktif = binAktif?.label === b.label;
                      return (
                        <tr key={b.label} className={`border-t border-garis ${aktif ? "bg-merek-muda" : ""}`}>
                          <td className="whitespace-nowrap py-2 pr-3">{b.label}</td>
                          <td className="py-2 pr-3">
                            <button type="button" aria-pressed={aktif} title="Klik untuk filter tabel di bawah" className="min-h-8 cursor-pointer whitespace-nowrap rounded-full bg-merek px-3 font-mono text-xs font-bold text-white hover:opacity-90" onClick={() => setBinAktif(aktif ? null : b)}>{fmtAngka(b.jumlah)} →</button>
                          </td>
                          <td className="py-2 pr-1">
                            <div className="flex flex-wrap gap-1">
                              {b.tipe.length ? b.tipe.map(([t, n]) => <span key={t} className="whitespace-nowrap rounded-md bg-neutral-100 px-1.5 py-0.5 text-xs">{t}: <b>{n}</b></span>) : "-"}
                            </div>
                          </td>
                          <td className="py-2 pl-1 text-right font-mono whitespace-nowrap">{fmtPersen(b.persen)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Panel>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Panel judul="% Tepat Waktu & Volume Order per Jam Masuk WMS" keterangan={`Hover batang/garis untuk melihat detail performa · target tepat waktu ≥ ${target}%`}>
              <GrafikPersen data={jam} height={390} target={target} />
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
          <Panel
            judul={tahunan ? "Tren Tepat Waktu per Bulan" : "Tren Tepat Waktu per Hari"}
            keterangan={`Mengikuti filter di atas · target tepat waktu ≥ ${target}% per ${tahunan ? "bulan" : "hari"}${tahunan ? "" : " · geser horizontal bila hari banyak"}`}
          >
            <GrafikPersen data={tren} target={target} lebar={Math.max(560, tren.length * 64)} />
          </Panel>
          <div ref={tabelRef} className="scroll-mt-32">
            <TabelOrder data={data} semua={rekaman} batas={batas} saringTelat={binAktif} periode={periode} />
          </div>
        </>
      )}
    </div>
  );
}
