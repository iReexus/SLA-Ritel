import { angkaDari, kelompok, labelBulan, labelTanggal, mingguIso, rata, rentangJam, ringkas, type Rekaman } from "./sla";

export function perJam(data: Rekaman[], batas: number) {
  const valid = data.filter((r) => r.valid);
  const grup = kelompok(valid, (r) => String(r.jam));
  return rentangJam(valid).map((j) => {
    const isi = grup.get(String(j)) ?? [];
    return { x: `${String(j).padStart(2, "0")}:00`, persen: ringkas(isi, batas).persen, volume: isi.length };
  });
}

export function tahapPerJam(data: Rekaman[]) {
  const valid = data.filter((r) => r.valid);
  const grup = kelompok(valid, (r) => String(r.jam));
  return rentangJam(valid).flatMap((j) => {
    const isi = grup.get(String(j)) ?? [];
    const x = `${String(j).padStart(2, "0")}:00`;
    return [
      { x, tahap: "Proses", menit: rata(angkaDari(isi, "proses")) ?? 0 },
      { x, tahap: "Tunggu sprinter", menit: rata(angkaDari(isi, "tunggu")) ?? 0 },
      { x, tahap: "Antar", menit: rata(angkaDari(isi, "antar")) ?? 0 }
    ];
  });
}

export function perHari(data: Rekaman[], batas: number) {
  const grup = kelompok(data.filter((r) => r.valid), (r) => r.tanggal);
  return [...grup.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([t, isi]) => ({ x: labelTanggal(t), persen: ringkas(isi, batas).persen, volume: isi.length }));
}

export function perBulan(data: Rekaman[], batas: number) {
  const grup = kelompok(data.filter((r) => r.valid), (r) => r.tanggal.slice(0, 7));
  return [...grup.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, isi]) => ({ x: labelBulan(k, true), persen: ringkas(isi, batas).persen, volume: isi.length }));
}

export type Skala = "hari" | "minggu" | "bulan";

export function kunciSkala(tanggal: string, skala: Skala): string {
  if (skala === "bulan") return tanggal.slice(0, 7);
  if (skala === "minggu") return mingguIso(tanggal);
  return tanggal;
}

export function labelSkala(kunci: string, skala: Skala): string {
  if (skala === "hari") return labelTanggal(kunci);
  if (skala === "minggu") return `M${kunci.slice(-2)} ${kunci.slice(0, 4)}`;
  return kunci;
}

export function trenRata(data: Rekaman[], skala: Skala, kunci: "proses" | "antar" | "total") {
  const grup = kelompok(data.filter((r) => r.valid), (r) => kunciSkala(r.tanggal, skala));
  return [...grup.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, isi]) => ({ x: labelSkala(k, skala), rata: rata(angkaDari(isi, kunci)), volume: isi.length }));
}

export function perTipe(data: Rekaman[], batas: number) {
  const grup = kelompok(data.filter((r) => r.valid), (r) => r.tipe);
  return [...grup.entries()]
    .map(([tipe, isi]) => ({ tipe, ...ringkas(isi, batas) }))
    .sort((a, b) => b.total - a.total);
}
