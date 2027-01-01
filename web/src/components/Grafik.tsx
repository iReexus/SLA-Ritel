import { Column, DualAxes } from "@ant-design/charts";
import type { ReactNode } from "react";
import { WARNA_STATUS, warnaStatus } from "../lib/sla";

const tema = {
  theme: { type: "light", fontFamily: "Fira Sans, system-ui, sans-serif" },
  autoFit: true,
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

export function GrafikPersen({ data, height = 300, volume = true, target, lebar }: { data: TitikPersen[]; height?: number; volume?: boolean; target: number; lebar?: number }) {
  if (!data.length) return <Kosong height={height} />;
  const batang = {
    type: "interval",
    yField: "persen",
    style: { fill: (d: TitikPersen) => warnaStatus(d.persen, target), maxWidth: 34, radiusTopLeft: 4, radiusTopRight: 4 },
    scale: { x: { paddingInner: 0.3, paddingOuter: 0.15 }, y: { domainMin: 0, domainMax: 100 } },
    axis: { x: { title: false, labelAutoRotate: false }, y: { title: false, labelFormatter: (v: number) => `${v}%` } },
    tooltip: { items: [{ channel: "y", name: "Tepat waktu", valueFormatter: persen }] }
  };
  const puncak = Math.max(1, ...data.map((d) => d.volume));
  const skalaVolume = { y: { domainMin: 0, domainMax: puncak * 1.15, nice: false } };
  const tinggiPlot = Math.max(120, height - 52);
  const batasDalam = volume ? 6 : 12;
  const dasarAwal = (d: TitikPersen) =>
    d.persen >= batasDalam ? d.persen - (volume ? (d.persen >= 20 ? 12 : d.persen >= 12 ? 8 : 4) : 6) : d.persen + 1;
  const dataLabel = data.map((d) => {
    let dasar = dasarAwal(d);
    if (volume && d.volume > 0 && d.persen >= batasDalam) {
      const yVolume = (d.volume / (puncak * 1.15)) * tinggiPlot;
      const bawah = (dasar / 100) * tinggiPlot;
      if (yVolume + 10 > bawah && yVolume - 10 < bawah + 10) {
        const atas = ((yVolume + 13) / tinggiPlot) * 100;
        const turun = ((yVolume - 23) / tinggiPlot) * 100;
        if (yVolume + 23 <= (d.persen / 100) * tinggiPlot - 3) dasar = atas;
        else if (yVolume - 23 >= 2) dasar = turun;
      }
    }
    return { ...d, dasar };
  });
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
      textBaseline: "bottom"
    }
  };
  const jumlah = data.length;
  const garis = [
    {
      type: "line",
      yField: "volume",
      style: { stroke: WARNA_GARIS, lineWidth: 2.5 },
      scale: skalaVolume,
      axis: { y: { position: "right", title: false, grid: false, labelFormatter: (v: number) => Math.round(v).toLocaleString("id-ID") } },
      tooltip: { items: [{ channel: "y", name: "Order", valueFormatter: (v: number) => v.toLocaleString("id-ID") }] }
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
  const dataVolume = data.map((d) => {
    const yVolume = (d.volume / (puncak * 1.15)) * tinggiPlot;
    let naik = 0;
    if (d.volume > 0) {
      if (yVolume < 9) naik = 9 - yVolume;
      if (d.persen < batasDalam) {
        const labelAtas = ((d.persen + 1) / 100) * tinggiPlot + 10;
        if (yVolume - 9 + naik < labelAtas + 2) naik = labelAtas + 11 - yVolume;
      }
    }
    return { ...d, _naik: naik };
  });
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
      textAlign: (_: TitikPersen, i: number) => (i === jumlah - 1 ? "end" : "start"),
      textBaseline: "middle",
      dx: (_: TitikPersen, i: number) => (i === jumlah - 1 ? -8 : 8),
      dy: (d: TitikPersen & { _naik: number }) => -d._naik,
      background: true,
      backgroundFill: "#ffffff",
      backgroundOpacity: 1,
      backgroundFillOpacity: 1,
      backgroundStroke: "#b9c9df",
      backgroundRadius: 4,
      backgroundPadding: [1, 4]
    }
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
      <Geser lebar={lebar ?? (volume ? 560 : Math.max(560, data.length * 64))}>
        <DualAxes {...tema} height={height} data={data} xField="x" legend={false} children={volume ? [batang, ...garis, angkaBatang, teksVolume] : [batang, angkaBatang]} />
      </Geser>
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

export const WARNA_TAHAP = ["#2b5a8f", "#e09a22", "#4c8f6c"];

export function GrafikTahap({ data, height = 300, grup = false }: { data: TitikTahap[]; height?: number; grup?: boolean }) {
  if (!data.length) return <Kosong height={height} />;
  return (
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
      tooltip={{ items: [{ channel: "y", valueFormatter: menit }] }}
    />
    </Geser>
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
