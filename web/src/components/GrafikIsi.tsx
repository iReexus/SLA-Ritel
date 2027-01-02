import { Column, DualAxes } from "@ant-design/charts";
import { useState, type ReactNode } from "react";
import { WARNA_STATUS, warnaStatus } from "../lib/sla";
import { WARNA_TAHAP } from "./Grafik";

const tema = {
  theme: { type: "light", fontFamily: "Fira Sans, system-ui, sans-serif" },
  autoFit: true,
  marginLeft: 2,
  marginRight: 2,
  animate: matchMedia("(prefers-reduced-motion: reduce)").matches ? false : undefined
};

const persen = (v: number) => `${Number(v).toFixed(1).replace(".", ",")}%`;
const menit = (v: number) => `${Number(v).toFixed(1).replace(".", ",")} mnt`;

export interface TitikPersen {
  x: string;
  persen: number;
  volume: number;
}

const WARNA_GARIS = "#2b5a8f";

function legendaStatus(target: number) {
  const bawah = Math.max(0, target - 10);
  const rentang = Number.isInteger(target) ? `${bawah}–${Math.max(0, target - 1)}%` : `${bawah}%–<${target}%`;
  return [
    { label: `Tercapai (≥ ${target}%)`, warna: WARNA_STATUS[0] },
    { label: `Mendekati target (${rentang})`, warna: WARNA_STATUS[1] },
    { label: `Kritis (< ${bawah}%)`, warna: WARNA_STATUS[2] }
  ];
}

interface Kotak {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

interface Segmen {
  ax: number;
  ay: number;
  bx: number;
  by: number;
}

type DataLabel = TitikPersen & { dasar: number; _dx: number };
type DataVolume = TitikPersen & { _dx: number; _dy: number };

interface KotakPlot {
  kiri: number;
  atas: number;
  lebar: number;
  tinggi: number;
}

interface Koordinat {
  marginLeft?: number;
  marginTop?: number;
  paddingLeft?: number;
  paddingTop?: number;
  width?: number;
  height?: number;
}

interface ChartSiap {
  chart?: {
    getCoordinate?: () => { getOptions?: () => Koordinat } | undefined;
    once?: (event: string, handler: () => void) => void;
  };
}

const lebarHuruf = (teks: string) =>
  [...teks].reduce((n, c) => n + (c === "." || c === "," ? 3 : c === "%" ? 8 : 6), 0);

const tumpangKotak = (a: Kotak, b: Kotak, jarak = 0) =>
  a.x0 < b.x1 + jarak && a.x1 > b.x0 - jarak && a.y0 < b.y1 + jarak && a.y1 > b.y0 - jarak;

function kotakGaris(ax: number, ay: number, bx: number, by: number, r: Kotak) {
  let t0 = 0;
  let t1 = 1;
  const dx = bx - ax;
  const dy = by - ay;
  const p = [-dx, dx, -dy, dy];
  const q = [ax - r.x0, r.x1 - ax, ay - r.y0, r.y1 - ay];
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) {
      if (q[i] < 0) return false;
    } else {
      const t = q[i] / p[i];
      if (p[i] < 0) {
        if (t > t1) return false;
        if (t > t0) t0 = t;
      } else {
        if (t < t0) return false;
        if (t < t1) t1 = t;
      }
    }
  }
  return t0 <= t1;
}

function kotakTitik(x: number, y: number, radius: number, r: Kotak) {
  const nx = Math.max(r.x0, Math.min(x, r.x1));
  const ny = Math.max(r.y0, Math.min(y, r.y1));
  return (x - nx) ** 2 + (y - ny) ** 2 < radius * radius;
}

function tataLabel(data: TitikPersen[], puncak: number, batasDalam: number, plot: KotakPlot) {
  const { kiri, atas: atasPlot, lebar: lebarPlot, tinggi: tinggiPlot } = plot;
  const bawahPlot = atasPlot + tinggiPlot;
  const jumlah = data.length;
  const jarak = lebarPlot / jumlah;
  const renggang = 2;
  const setengahV = 11;
  const cx = (i: number) => kiri + (i + 0.5) * jarak;
  const yVolume = (v: number) => bawahPlot - (v / (puncak * 1.15)) * tinggiPlot;
  const titik = data.map((d, i) => ({ x: cx(i), y: yVolume(d.volume) }));
  const segmen: Segmen[] = [];
  for (let i = 0; i < jumlah - 1; i++) {
    segmen.push({ ax: titik[i].x, ay: titik[i].y, bx: titik[i + 1].x, by: titik[i + 1].y });
  }
  const kotakLabel: Kotak[] = [];
  const kotakBadge: Kotak[] = [];
  const hasilLabel: DataLabel[] = [];
  const hasilVolume: DataVolume[] = [];
  for (let i = 0; i < jumlah; i++) {
    const d = data[i];
    const x = cx(i);
    const barTop = (d.persen / 100) * tinggiPlot;
    const dasarAwal = d.persen >= batasDalam ? d.persen - (d.persen >= 20 ? 5 : d.persen >= 12 ? 8 : 4) : d.persen + 1;
    const pil = Math.max(0, Math.min(100, dasarAwal)) / 100 * tinggiPlot;
    const target = d.persen >= batasDalam ? Math.max(4, barTop - 14) : pil;
    const teksP = `${Math.round(d.persen)}%`;
    const setengahP = (lebarHuruf(teksP) - 1) / 2;
    const calon: number[] = [];
    if (d.persen >= batasDalam) {
      const atas = barTop - 14;
      if (atas >= 4) {
        for (let b = 4; b <= Math.floor(atas); b++) calon.push(b);
      }
    } else {
      const bawah = Math.ceil(barTop) + 1;
      const atas = tinggiPlot - 12;
      if (atas >= bawah) {
        for (let b = bawah; b <= atas; b++) calon.push(b);
      }
    }
    if (!calon.length) calon.push(Math.max(4, Math.min(tinggiPlot - 12, pil)));
    calon.sort((a, b) => Math.abs(a - target) - Math.abs(b - target));
    const py = yVolume(d.volume);
    const teksV = d.volume ? d.volume.toLocaleString("id-ID") : "";
    const wV = lebarHuruf(teksV) + 10;
    const sideY = Math.max(atasPlot + 2 + setengahV, Math.min(bawahPlot - 2 - setengahV, py));
    const calonBadge = [
      { dx: 0, dy: -(8 + setengahV) },
      { dx: 0, dy: 8 + setengahV },
      { dx: -(8 + wV / 2), dy: -(8 + setengahV) },
      { dx: 8 + wV / 2, dy: -(8 + setengahV) },
      { dx: -(8 + wV / 2), dy: 8 + setengahV },
      { dx: 8 + wV / 2, dy: 8 + setengahV },
      { dx: 10 + wV / 2, dy: sideY - py },
      { dx: -(10 + wV / 2), dy: sideY - py }
    ];
    const geser = [0, -4, 4, -7, 7, -9, 9];
    let pilihan: { label: DataLabel; volume: DataVolume; kotakLabel: Kotak; kotakBadge: Kotak } | null = null;
    for (const b of calon) {
      for (const dx of geser) {
        const kotakL: Kotak = { x0: x + dx - setengahP, x1: x + dx + setengahP, y0: bawahPlot - (b + 10), y1: bawahPlot - (b + 3) };
        if (segmen.some((s) => kotakGaris(s.ax, s.ay, s.bx, s.by, { x0: kotakL.x0 - renggang, x1: kotakL.x1 + renggang, y0: kotakL.y0 - renggang, y1: kotakL.y1 + renggang }))) continue;
        if (titik.some((p) => kotakTitik(p.x, p.y, 8, kotakL))) continue;
        if (kotakBadge.some((k) => tumpangKotak(kotakL, k, renggang))) continue;
        if (kotakLabel.some((k) => tumpangKotak(kotakL, k, renggang))) continue;
        const label: DataLabel = { ...d, dasar: (b / tinggiPlot) * 100, _dx: dx };
        if (!d.volume) {
          pilihan = { label, volume: { ...d, _dx: 0, _dy: 0 }, kotakLabel: kotakL, kotakBadge: { x0: x, x1: x, y0: py, y1: py } };
          break;
        }
        for (const c of calonBadge) {
          const kotakB: Kotak = { x0: x + c.dx - wV / 2, x1: x + c.dx + wV / 2, y0: py + c.dy - setengahV, y1: py + c.dy + setengahV };
          if (kotakB.x0 < kiri + 2 || kotakB.x1 > kiri + lebarPlot - 2 || kotakB.y0 < atasPlot + 2 || kotakB.y1 > bawahPlot - 2) continue;
          if (tumpangKotak(kotakB, kotakL, renggang)) continue;
          if (kotakLabel.some((k) => tumpangKotak(kotakB, k, renggang))) continue;
          if (kotakBadge.some((k) => tumpangKotak(kotakB, k, renggang))) continue;
          if (titik.some((p) => kotakTitik(p.x, p.y, 8, kotakB))) continue;
          if (segmen.some((s) => kotakGaris(s.ax, s.ay, s.bx, s.by, { x0: kotakB.x0 - renggang, x1: kotakB.x1 + renggang, y0: kotakB.y0 - renggang, y1: kotakB.y1 + renggang }))) continue;
          pilihan = { label, volume: { ...d, _dx: c.dx, _dy: c.dy }, kotakLabel: kotakL, kotakBadge: kotakB };
          break;
        }
        if (pilihan) break;
      }
      if (pilihan) break;
    }
    if (!pilihan) {
      const b = Math.max(4, Math.min(tinggiPlot - 12, pil));
      const kotakL: Kotak = { x0: x - setengahP, x1: x + setengahP, y0: bawahPlot - (b + 10), y1: bawahPlot - (b + 3) };
      pilihan = {
        label: { ...d, dasar: (b / tinggiPlot) * 100, _dx: 0 },
        volume: { ...d, _dx: 0, _dy: 0 },
        kotakLabel: kotakL,
        kotakBadge: { x0: x - wV / 2, x1: x + wV / 2, y0: py - setengahV, y1: py + setengahV }
      };
    }
    hasilLabel.push(pilihan.label);
    hasilVolume.push(pilihan.volume);
    kotakLabel.push(pilihan.kotakLabel);
    if (d.volume) kotakBadge.push(pilihan.kotakBadge);
  }
  return { label: hasilLabel, volume: hasilVolume };
}

export function GrafikPersen({ data, height = 300, volume = true, target, lebar }: { data: TitikPersen[]; height?: number; volume?: boolean; target: number; lebar?: number }) {
  const [plot, setPlot] = useState<KotakPlot | null>(null);
  if (!data.length) return <Kosong height={height} />;
  const batang = {
    type: "interval",
    yField: "persen",
    style: { fill: (d: TitikPersen) => warnaStatus(d.persen, target), maxWidth: 38, radiusTopLeft: 4, radiusTopRight: 4 },
    scale: { x: { paddingInner: 0.3, paddingOuter: 0.15 }, y: { domainMin: 0, domainMax: 100 } },
    axis: { x: { title: false, labelAutoRotate: false }, y: { title: false, labelFormatter: (v: number) => `${v}%` } },
    tooltip: false
  };
  const puncak = Math.max(1, ...data.map((d) => d.volume));
  const skalaVolume = { y: { domainMin: 0, domainMax: puncak * 1.15, nice: false } };
  const batasDalam = volume ? 6 : 12;
  const lebarGrafik = lebar ?? (volume ? 560 : Math.max(560, data.length * 64));
  const kotakPlot = plot ?? { kiri: 42, atas: 16, lebar: Math.max(120, lebarGrafik - 72), tinggi: Math.max(120, height - 55) };
  const tata = volume ? tataLabel(data, puncak, batasDalam, kotakPlot) : null;
  const dataLabel: DataLabel[] = tata?.label ?? data.map((d) => ({ ...d, dasar: d.persen >= batasDalam ? d.persen - 6 : d.persen + 1, _dx: 0 }));
  const dataVolume: DataVolume[] = tata?.volume ?? data.map((d) => ({ ...d, _dx: 0, _dy: 0 }));
  const angkaBatang = {
    type: "text",
    data: dataLabel,
    yField: "dasar",
    scale: { y: { domainMin: 0, domainMax: 100 } },
    axis: { y: false },
    tooltip: false,
    style: {
      text: (d: TitikPersen) => (d.volume ? `${Math.round(d.persen)}%` : ""),
      fontSize: volume ? 10 : 11,
      fontWeight: 700,
      fill: (d: TitikPersen) => (d.persen >= batasDalam ? "#ffffff" : "#0a0a0a"),
      textAlign: "center",
      textBaseline: "bottom",
      dx: (d: DataLabel) => d._dx
    }
  };
  const garis = [
    {
      type: "line",
      yField: "volume",
      style: { stroke: WARNA_GARIS, lineWidth: 2.5 },
      scale: skalaVolume,
      axis: { y: { position: "right", title: false, grid: false, labelFormatter: (v: number) => Math.round(v).toLocaleString("id-ID") } },
      tooltip: false
    },
    {
      type: "point",
      yField: "volume",
      scale: skalaVolume,
      style: { fill: "#ffffff", stroke: WARNA_GARIS, lineWidth: 2, r: 4 },
      tooltip: false,
      axis: { y: false }
    }
  ];
  const teksVolume = {
    type: "text",
    data: dataVolume,
    yField: "volume",
    scale: skalaVolume,
    axis: { y: false },
    tooltip: false,
    style: {
      text: (d: TitikPersen) => (d.volume ? d.volume.toLocaleString("id-ID") : ""),
      fontSize: 10,
      fontWeight: 700,
      fill: WARNA_GARIS,
      textAlign: "center",
      textBaseline: "middle",
      dx: (d: DataVolume) => d._dx,
      dy: (d: DataVolume) => d._dy,
      background: true,
      backgroundFill: "#ffffff",
      backgroundOpacity: 1,
      backgroundFillOpacity: 1,
      backgroundStroke: "#b9c9df",
      backgroundRadius: 4,
      backgroundPadding: [1, 4]
    }
  };
  const siap = (c: ChartSiap) => {
    const baca = () => {
      const o = c.chart?.getCoordinate?.()?.getOptions?.();
      if (!o || o.width === undefined || o.height === undefined) return;
      const kiri = (o.marginLeft ?? 0) + (o.paddingLeft ?? 0);
      const atas = (o.marginTop ?? 0) + (o.paddingTop ?? 0);
      const baru: KotakPlot = { kiri, atas, lebar: o.width, tinggi: o.height };
      setPlot((lama) =>
        lama &&
        Math.abs(lama.kiri - baru.kiri) < 0.5 &&
        Math.abs(lama.atas - baru.atas) < 0.5 &&
        Math.abs(lama.lebar - baru.lebar) < 0.5 &&
        Math.abs(lama.tinggi - baru.tinggi) < 0.5
          ? lama
          : baru
      );
    };
    if (c.chart?.getCoordinate?.()?.getOptions?.()) baca();
    else c.chart?.once?.("afterrender", baca);
  };
  return (
    <>
      <ul className="mb-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-redup">
        {legendaStatus(target).map((l) => (
          <li key={l.label} className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm" style={{ background: l.warna }} />
            {l.label}
          </li>
        ))}
        {volume && (
          <li className="flex items-center gap-1.5 font-semibold" style={{ color: WARNA_GARIS }}>
            <span className="h-0.5 w-4" style={{ background: WARNA_GARIS }} />
            Volume Order
          </li>
        )}
      </ul>
      <div className="-mx-4 sm:-mx-5">
        <Geser lebar={lebarGrafik}>
          <DualAxes {...tema} height={height} data={data} xField="x" legend={false} onReady={siap} children={volume ? [batang, ...garis, angkaBatang, teksVolume] : [batang, angkaBatang]} />
        </Geser>
      </div>
    </>
  );
}

export interface TitikRata {
  x: string;
  rata: number | null;
  volume: number;
}

export function GrafikVolumeRata({ data, height = 300, judulRata }: { data: TitikRata[]; height?: number; judulRata: string }) {
  if (!data.length) return <Kosong height={height} />;
  return (
    <DualAxes
      {...tema}
      height={height}
      data={data}
      xField="x"
      legend={false}
      children={[
        {
          type: "interval",
          yField: "volume",
          style: { fill: "#d4d4d4", maxWidth: 40, radiusTopLeft: 4, radiusTopRight: 4 },
          axis: { y: { title: "Jumlah order" } },
          tooltip: { items: [{ channel: "y", name: "Order", valueFormatter: (v: number) => v.toLocaleString("id-ID") }] }
        },
        {
          type: "line",
          yField: "rata",
          style: { stroke: "#f8290a", lineWidth: 2.5 },
          axis: { y: { position: "right", title: judulRata } },
          tooltip: { items: [{ channel: "y", name: judulRata, valueFormatter: menit }] }
        },
        { type: "point", yField: "rata", style: { fill: "#f8290a", r: 3 }, tooltip: false, axis: false }
      ]}
    />
  );
}

export interface TitikTahap {
  x: string;
  tahap: string;
  menit: number;
}

export function GrafikTahap({ data, height = 300, grup = false }: { data: TitikTahap[]; height?: number; grup?: boolean }) {
  if (!data.length) return <Kosong height={height} />;
  return (
    <div className="-mx-4 sm:-mx-5">
      <Geser lebar={420}>
      <Column
        {...tema}
        height={height}
        data={data}
        xField="x"
        yField="menit"
        colorField="tahap"
        stack={!grup}
        group={grup}
        scale={{ color: { range: WARNA_TAHAP }, x: { paddingInner: 0.3, paddingOuter: 0.15 } }}
        style={{ maxWidth: 34 }}
        label={{ text: (d: TitikTahap) => (d.menit >= 1 ? d.menit.toFixed(1).replace(".", ",") : ""), position: "inside", style: { fontSize: 10, fontWeight: 700, fill: "#ffffff" } }}
        axis={{ x: { title: false, labelAutoRotate: false }, y: { title: false, labelFormatter: (v: number) => `${v} mnt` } }}
        legend={{ color: { position: "top" } }}
        tooltip={false}
      />
      </Geser>
    </div>
  );
}

export function GrafikBanding({ data, height = 300, satuan }: { data: { x: string; grup: string; nilai: number }[]; height?: number; satuan: "persen" | "menit" }) {
  if (!data.length) return <Kosong height={height} />;
  return (
    <Column
      {...tema}
      height={height}
      data={data}
      xField="x"
      yField="nilai"
      colorField="grup"
      group
      scale={{ color: { range: ["#2b5a8f", "#e09a22"] }, x: { paddingInner: 0.2 }, y: satuan === "persen" ? { domainMax: 100 } : {} }}
      style={{ maxWidth: 28, radiusTopLeft: 3, radiusTopRight: 3 }}
      label={{
        text: (d: { nilai: number }) => (satuan === "persen" ? String(Math.round(d.nilai)) : d.nilai.toFixed(1).replace(".", ",")),
        position: "inside",
        style: { fontSize: satuan === "persen" ? 9 : 11, fontWeight: 700, fill: "#ffffff" }
      }}
      axis={{ x: { title: false, labelAutoRotate: false }, y: { title: false, labelFormatter: (v: number) => (satuan === "persen" ? `${v}%` : `${v} mnt`) } }}
      legend={{ color: { position: "top" } }}
      tooltip={{ items: [{ channel: "y", valueFormatter: satuan === "persen" ? persen : menit }] }}
    />
  );
}

function Geser({ children, lebar = 560 }: { children: ReactNode; lebar?: number }) {
  return (
    <div className="w-0 min-w-full overflow-x-auto">
      <div style={{ minWidth: lebar }}>{children}</div>
    </div>
  );
}

function Kosong({ height }: { height: number }) {
  return (
    <div style={{ height }} className="grid place-items-center rounded-lg border border-dashed border-garis-tebal text-sm text-redup">
      Belum ada data untuk periode ini
    </div>
  );
}
