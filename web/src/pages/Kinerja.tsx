import { useMemo, useState } from "react";
import { Kpi, Panel, Status } from "../components/Bagian";
import { GrafikVolumeRata } from "../components/Grafik";
import { PilihPeriode, Segmen } from "../components/Periode";
import { useDataPeriode } from "../lib/data";
import { trenRata, type Skala } from "../lib/hitung";
import { angkaDari, fmtAngka, fmtMenit, fmtPersen, kelompok, labelSprinter, median, pecahPicker, rata, ringkas, type Rekaman } from "../lib/sla";
import { useAmbang } from "../components/Bagian";

const SKALA: { nilai: Skala; label: string }[] = [
  { nilai: "hari", label: "Harian" },
  { nilai: "minggu", label: "Mingguan" },
  { nilai: "bulan", label: "Bulanan" }
];

function PilihOrang({ daftar, nilai, onUbah, label }: { daftar: string[]; nilai: string; onUbah: (v: string) => void; label: string }) {
  return (
    <label className="flex flex-col gap-1 text-xs font-semibold text-redup">
      {label}
      <select value={nilai} onChange={(e) => onUbah(e.target.value)} className="min-h-10 rounded-[10px] border border-garis-tebal bg-white px-3 text-base text-teks">
        <option value="">Semua</option>
        {daftar.map((d) => <option key={d} value={d}>{d}</option>)}
      </select>
    </label>
  );
}

export function KinerjaPicker() {
  const { periode, setPeriode, daftar, data, memuat, galat, basi } = useDataPeriode("picker");
  const [picker, setPicker] = useState("");
  const [skala, setSkala] = useState<Skala>("hari");
  const valid = useMemo(() => data.filter((r) => r.valid && r.picker !== "-"), [data]);
  // Order dengan beberapa picker dihitung penuh untuk setiap picker-nya.
  const perPicker = useMemo(() => valid.flatMap((r) => pecahPicker(r.picker).map((nama) => ({ ...r, picker: nama }))), [valid]);
  const semuaPicker = useMemo(() => [...new Set(perPicker.map((r) => r.picker))].sort(), [perPicker]);
  const pilih = useMemo(() => (picker ? perPicker.filter((r) => r.picker === picker) : valid), [perPicker, valid, picker]);
  const proses = angkaDari(pilih, "proses");
  const tipe = useMemo(() => [...new Set(valid.map((r) => r.tipe))].sort(), [valid]);

  const matriks = useMemo(() => {
    const grup = kelompok(perPicker, (r) => r.picker);
    return [...grup.entries()]
      .map(([nama, isi]) => {
        const perTipe = new Map([...kelompok(isi, (r) => r.tipe).entries()].map(([t, x]) => [t, { n: x.length, qty: x.reduce((a, r) => a + r.qty, 0), rata: rata(angkaDari(x, "proses")) }]));
        return { nama, n: isi.length, qty: isi.reduce((a, r) => a + r.qty, 0), rata: rata(angkaDari(isi, "proses")), median: median(angkaDari(isi, "proses")), perTipe };
      })
      .sort((a, b) => b.n - a.n);
  }, [perPicker]);

  const terlambat = useMemo(() => {
    const maks = new Map<string, number>();
    for (const t of tipe) {
      const nilai = matriks.map((m) => m.perTipe.get(t)?.rata).filter((v): v is number => v !== null && v !== undefined);
      if (nilai.length > 1) maks.set(t, Math.max(...nilai));
    }
    return maks;
  }, [matriks, tipe]);

  const tren = useMemo(() => trenRata(pilih, skala, "proses"), [pilih, skala]);
  const rataTipe = useMemo(() => [...kelompok(pilih, (r) => r.tipe).entries()].map(([t, x]) => ({ t, rata: rata(angkaDari(x, "proses")) })), [pilih]);

  return (
    <div className="flex flex-col gap-4">
      <Panel judul="Periode" kanan={<PilihOrang label="Picker" daftar={semuaPicker} nilai={picker} onUbah={setPicker} />}>
        {periode && <PilihPeriode periode={periode} onUbah={setPeriode} daftar={daftar} />}
      </Panel>
      <Status memuat={memuat} galat={galat} basi={basi} kosong={!valid.length} />
      {!memuat && !galat && valid.length > 0 && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Kpi label="Order diproses" nilai={fmtAngka(pilih.length)} catatan={picker || "Semua picker"} />
            <Kpi label="Rata-rata proses" nilai={fmtMenit(rata(proses))} />
            <Kpi label="Median proses" nilai={fmtMenit(median(proses))} />
            <Kpi label="Rata-rata per tipe" nilai={<span className="block text-sm leading-6">{rataTipe.map((x) => <span key={x.t} className="block">{x.t}: {fmtMenit(x.rata)}</span>)}</span>} />
          </div>
          <Panel judul="Picker x tipe order" keterangan="Qty = total produk yang diambil. Rata-rata menit proses. Baris kecil di bawahnya: jumlah order · qty. Sel merah = picker paling lambat untuk tipe itu. Order dengan beberapa picker (beserta qty-nya) dihitung untuk setiap picker.">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[840px] text-sm">
                <thead className="text-left text-xs uppercase tracking-wide text-redup">
                  <tr>
                    <th className="py-2 pr-3">Picker</th><th className="py-2 pr-3 text-right">Order</th><th className="py-2 pr-3 text-right">Qty</th><th className="py-2 pr-3 text-right">Rata-rata</th><th className="py-2 pr-3 text-right">Median</th>
                    {tipe.map((t) => <th key={t} className="py-2 pr-3 text-right">{t}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {matriks.map((m) => (
                    <tr key={m.nama} className={`border-t border-garis ${picker === m.nama ? "bg-merek-muda" : ""}`}>
                      <td className="whitespace-nowrap py-2 pr-3 align-middle font-medium">{m.nama}</td>
                      <td className="whitespace-nowrap py-2 pr-3 text-right align-middle font-mono">{fmtAngka(m.n)}</td>
                      <td className="whitespace-nowrap py-2 pr-3 text-right align-middle font-mono">{fmtAngka(m.qty)}</td>
                      <td className="whitespace-nowrap py-2 pr-3 text-right align-middle font-mono">{fmtMenit(m.rata)}</td>
                      <td className="whitespace-nowrap py-2 pr-3 text-right align-middle font-mono">{fmtMenit(m.median)}</td>
                      {tipe.map((t) => {
                        const sel = m.perTipe.get(t);
                        const lambat = sel?.rata !== null && sel?.rata !== undefined && terlambat.get(t) === sel.rata;
                        return (
                          <td key={t} className={`whitespace-nowrap py-2 pr-3 text-right align-middle font-mono ${lambat ? "bg-bahaya-muda font-semibold text-bahaya-teks" : ""}`}>
                            {sel ? (
                              <>
                                <span className="block leading-[1.35]">{fmtMenit(sel.rata)}</span>
                                <span className={`mt-px block text-[11px] leading-[1.35] ${lambat ? "font-medium opacity-80" : "font-normal text-redup"}`}>
                                  {fmtAngka(sel.n)} order · {fmtAngka(sel.qty)} qty
                                </span>
                              </>
                            ) : "-"}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
          <Panel judul="Tren volume dan rata-rata proses" kanan={<Segmen label="Skala tren" nilai={skala} opsi={SKALA} onUbah={setSkala} />}>
            <GrafikVolumeRata data={tren} judulRata="Rata-rata proses" />
          </Panel>
        </>
      )}
    </div>
  );
}

function barisSprinter(isi: Rekaman[], batas: number) {
  const antar = angkaDari(isi, "antar");
  return { n: isi.length, rata: rata(antar), median: median(antar), persen: ringkas(isi, batas).persen, kembali: rata(angkaDari(isi, "kembali")) };
}

export function KinerjaSprinter() {
  const { periode, setPeriode, daftar, data, memuat, galat, basi } = useDataPeriode("kinerja-sprinter");
  const { batas } = useAmbang();
  const [sprinter, setSprinter] = useState("");
  const [skala, setSkala] = useState<Skala>("hari");
  const valid = useMemo(() => data.filter((r) => r.valid && r.sprinter), [data]);
  const semua = useMemo(() => [...new Set(valid.map((r) => r.sprinter))].sort(), [valid]);
  const pilih = useMemo(() => (sprinter ? valid.filter((r) => r.sprinter === sprinter) : valid), [valid, sprinter]);
  const k = barisSprinter(pilih, batas);
  const tabel = useMemo(() => [...kelompok(valid, (r) => r.sprinter).entries()].map(([nama, isi]) => ({ nama, ...barisSprinter(isi, batas) })).sort((a, b) => b.n - a.n), [valid, batas]);
  const tren = useMemo(() => trenRata(pilih, skala, "antar"), [pilih, skala]);

  return (
    <div className="flex flex-col gap-4">
      <Panel judul="Periode" kanan={<PilihOrang label="Sprinter" daftar={semua} nilai={sprinter} onUbah={setSprinter} />}>
        {periode && <PilihPeriode periode={periode} onUbah={setPeriode} daftar={daftar} />}
      </Panel>
      <Status memuat={memuat} galat={galat} basi={basi} kosong={!valid.length} />
      {!memuat && !galat && valid.length > 0 && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Kpi label="Order diantar" nilai={fmtAngka(k.n)} catatan={sprinter ? labelSprinter(sprinter) : "Semua sprinter"} />
            <Kpi label="Rata-rata antar" nilai={fmtMenit(k.rata)} catatan="Gudang ke toko" />
            <Kpi label="Median antar" nilai={fmtMenit(k.median)} catatan="Gudang ke toko" />
            <Kpi label="Rata-rata kembali" nilai={fmtMenit(k.kembali)} catatan="Toko ke gudang" />
          </div>
          <Panel judul="Per sprinter">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="text-left text-xs uppercase tracking-wide text-redup">
                  <tr><th className="py-2 pr-3">Sprinter</th><th className="py-2 pr-3 text-right">Order</th><th className="py-2 pr-3 text-right">Rata-rata antar</th><th className="py-2 pr-3 text-right">Median antar</th><th className="py-2 pr-3 text-right">% tepat waktu</th><th className="py-2 text-right">Rata-rata kembali</th></tr>
                </thead>
                <tbody>
                  {tabel.map((s) => (
                    <tr key={s.nama} className={`border-t border-garis ${sprinter === s.nama ? "bg-merek-muda" : ""}`}>
                      <td className="py-2 pr-3 font-medium">{labelSprinter(s.nama)}</td>
                      <td className="py-2 pr-3 text-right font-mono">{fmtAngka(s.n)}</td>
                      <td className="py-2 pr-3 text-right font-mono">{fmtMenit(s.rata)}</td>
                      <td className="py-2 pr-3 text-right font-mono">{fmtMenit(s.median)}</td>
                      <td className="py-2 pr-3 text-right font-mono">{fmtPersen(s.persen)}</td>
                      <td className="py-2 text-right font-mono">{fmtMenit(s.kembali)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
          <Panel judul="Tren volume dan rata-rata antar" kanan={<Segmen label="Skala tren" nilai={skala} opsi={SKALA} onUbah={setSkala} />}>
            <GrafikVolumeRata data={tren} judulRata="Rata-rata antar" />
          </Panel>
        </>
      )}
    </div>
  );
}
