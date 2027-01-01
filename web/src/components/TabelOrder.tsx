import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api } from "../lib/api";
import { fmtMenit, keCsv, labelSprinter, labelTanggal, unduh, type Rekaman } from "../lib/sla";
import type { ItemSku } from "../lib/tipe";

export function Modal({ judul, onTutup, children }: { judul: string; onTutup: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onClose={onTutup}
      onClick={(e) => e.target === ref.current && ref.current?.close()}
      className="m-auto w-[min(640px,calc(100vw-2rem))] rounded-2xl border border-garis bg-white p-0 text-teks backdrop:bg-black/50"
      data-lenis-prevent
    >
      <div className="flex items-center justify-between border-b border-garis px-5 py-3">
        <h2 className="text-lg font-semibold">{judul}</h2>
        <button type="button" onClick={() => ref.current?.close()} className="grid size-10 cursor-pointer place-items-center rounded-lg hover:bg-neutral-100" aria-label="Tutup">
          <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
        </button>
      </div>
      <div className="max-h-[70vh] overflow-auto p-5">{children}</div>
    </dialog>
  );
}

function ModalSku({ rekaman, onTutup }: { rekaman: Rekaman; onTutup: () => void }) {
  const [item, setItem] = useState<ItemSku[] | null>(null);
  const [galat, setGalat] = useState("");
  useEffect(() => {
    api.ambil<ItemSku[]>(`/api/sku/${encodeURIComponent(rekaman.order)}`).then(setItem).catch((e: unknown) => setGalat(e instanceof Error ? e.message : "Gagal memuat SKU"));
  }, [rekaman.order]);
  return (
    <Modal judul={`Pesanan ${rekaman.order}`} onTutup={onTutup}>
      <dl className="mb-4 grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-3">
        <div><dt className="text-redup">Konsumen</dt><dd className="font-semibold">{rekaman.konsumen || "-"}</dd></div>
        <div><dt className="text-redup">Tanggal</dt><dd className="font-semibold">{labelTanggal(rekaman.tanggal)}</dd></div>
        <div><dt className="text-redup">Total</dt><dd className="font-semibold">{fmtMenit(rekaman.total)}</dd></div>
      </dl>
      {galat && <p role="alert" className="text-bahaya-teks">{galat}</p>}
      {!item && !galat && <p className="text-redup">Memuat SKU...</p>}
      {item && item.length === 0 && <p className="text-redup">SKU belum ada.</p>}
      {item && item.length > 0 && (
        <table className="w-full text-left text-sm">
          <thead className="text-redup"><tr><th className="py-1.5 pr-3">SKU</th><th className="py-1.5 pr-3">Produk</th><th className="py-1.5 pr-3 text-right">Qty</th><th className="py-1.5">Rak</th></tr></thead>
          <tbody>
            {item.map((s, i) => (
              <tr key={i} className="border-t border-garis">
                <td className="py-1.5 pr-3 font-mono">{s.sku}</td><td className="py-1.5 pr-3">{s.nama}</td><td className="py-1.5 pr-3 text-right">{s.qty}</td><td className="py-1.5 font-mono">{s.rak}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Modal>
  );
}

type KunciUrut = "tanggal" | "order" | "konsumen" | "tipe" | "sprinter" | "picker" | "proses" | "tunggu" | "antar" | "total";

const KOLOM: { k: KunciUrut; label: string; angka?: boolean }[] = [
  { k: "tanggal", label: "Tanggal" },
  { k: "order", label: "No Pesanan" },
  { k: "konsumen", label: "Konsumen" },
  { k: "tipe", label: "Tipe" },
  { k: "picker", label: "Picker" },
  { k: "sprinter", label: "Sprinter" },
  { k: "proses", label: "Proses", angka: true },
  { k: "tunggu", label: "Tunggu", angka: true },
  { k: "antar", label: "Antar", angka: true },
  { k: "total", label: "Total", angka: true }
];

const PER_HALAMAN = 50;

export function TabelOrder({ data, semua, batas, saringTelat, judul, periode }: { data: Rekaman[]; semua?: Rekaman[]; batas: number; saringTelat?: { bawah: number; atas: number; label: string } | null; judul?: ReactNode; periode?: unknown }) {
  const [cari, setCari] = useState("");
  const [hanyaTelat, setHanyaTelat] = useState(false);
  const [urut, setUrut] = useState<{ k: KunciUrut; naik: boolean }>({ k: "tanggal", naik: false });
  const [halamanPilih, setHalaman] = useState(0);
  const [pilih, setPilih] = useState<Rekaman | null>(null);

  const tampil = useMemo(() => {
    const q = cari.trim().toLowerCase();
    let isi = data.filter((r) => !q || [r.order, r.konsumen, r.sprinter, r.picker, r.tipe, r.sj].some((v) => v.toLowerCase().includes(q)));
    if (hanyaTelat) isi = isi.filter((r) => r.valid && (r.total ?? 0) > batas);
    if (saringTelat) isi = isi.filter((r) => r.valid && (r.total ?? 0) > saringTelat.bawah && (r.total ?? 0) <= saringTelat.atas);
    const arah = urut.naik ? 1 : -1;
    return [...isi].sort((a, b) => {
      const x = a[urut.k];
      const y = b[urut.k];
      if (typeof x === "string" && typeof y === "string") return x.localeCompare(y) * arah || a.jamKeluar.localeCompare(b.jamKeluar) * arah;
      return (((x as number | null) ?? -1) - ((y as number | null) ?? -1)) * arah;
    });
  }, [data, cari, hanyaTelat, saringTelat, urut, batas]);

  const tanggalLain = useMemo(() => {
    const q = cari.trim().toLowerCase();
    if (!q || tampil.length || !semua) return [];
    return [...new Set(semua.filter((r) => r.order.toLowerCase().includes(q) || r.konsumen.toLowerCase().includes(q)).map((r) => r.tanggal))].sort();
  }, [cari, tampil, semua]);

  useEffect(() => setHalaman(0), [cari, hanyaTelat, saringTelat, periode]);
  const jumlahHalaman = Math.max(1, Math.ceil(tampil.length / PER_HALAMAN));
  const halaman = Math.min(halamanPilih, jumlahHalaman - 1);
  const potong = tampil.slice(halaman * PER_HALAMAN, (halaman + 1) * PER_HALAMAN);

  const csv = () =>
    unduh(
      `sla-ritel-${new Date().toISOString().slice(0, 10)}.csv`,
      keCsv(
        ["Tanggal", "No Pesanan", "Konsumen", "Qty", "Tipe", "Picker", "Sprinter", "Jam Keluar", "Jam Sampai", "Proses", "Tunggu", "Antar", "Total", "Status", "No SJ"],
        tampil.map((r) => [r.tanggal, r.order, r.konsumen, r.qty, r.tipe, r.picker, r.sprinter, r.jamKeluar, r.jamSampai, r.proses ?? "", r.tunggu ?? "", r.antar ?? "", r.total ?? "", !r.valid ? `Diabaikan: ${r.alasan}` : (r.total ?? 0) <= batas ? "Tepat waktu" : "Lewat Tepat Waktu", r.sj])
      )
    );

  return (
    <section className="rounded-xl border border-garis bg-white">
      <div className="flex flex-wrap items-center gap-3 border-b border-garis p-4">
        {judul ?? <h2 className="mr-auto text-lg font-semibold">Rincian Order</h2>}
        <input type="search" value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari No Pesanan atau Nama Konsumen..." aria-label="Cari order" className="min-h-10 w-full rounded-[10px] border border-garis-tebal px-3 text-sm sm:w-72" />
        <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={hanyaTelat} onChange={(e) => setHanyaTelat(e.target.checked)} className="size-4 accent-merek" />
          Hanya lewat tepat waktu
        </label>
        <button type="button" onClick={csv} className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-[10px] border border-garis-tebal px-3 text-sm font-semibold hover:bg-neutral-100">
          <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 4v12m0 0-4-4m4 4 4-4M4 20h16" /></svg>
          CSV
        </button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[960px] text-left text-sm">
          <thead className="bg-neutral-50 text-xs uppercase tracking-wide text-redup">
            <tr>
              {KOLOM.map((c) => (
                <th key={c.k} scope="col" aria-sort={urut.k === c.k ? (urut.naik ? "ascending" : "descending") : "none"} className={`px-3 py-2.5 font-semibold ${c.angka ? "text-right" : ""}`}>
                  <button type="button" className="cursor-pointer uppercase hover:text-teks" onClick={() => setUrut((u) => ({ k: c.k, naik: u.k === c.k ? !u.naik : !c.angka }))}>
                    {c.label}
                    {urut.k === c.k ? (urut.naik ? " ^" : " v") : ""}
                  </button>
                </th>
              ))}
              <th scope="col" className="px-3 py-2.5 font-semibold">Status</th>
            </tr>
          </thead>
          <tbody>
            {potong.map((r, i) => {
              const telat = r.valid && (r.total ?? 0) > batas;
              return (
                <tr key={`${r.order}-${i}`} onClick={() => setPilih(r)} className="cursor-pointer border-t border-garis transition-colors duration-150 hover:bg-merek-muda">
                  <td className="px-3 py-2 whitespace-nowrap">{labelTanggal(r.tanggal)}</td>
                  <td className="px-3 py-2 font-mono">
                    <button type="button" className="cursor-pointer underline decoration-garis-tebal underline-offset-2" onClick={(e) => (e.stopPropagation(), setPilih(r))}>{r.order}</button>
                  </td>
                  <td className="max-w-48 truncate px-3 py-2" title={r.konsumen}>{r.konsumen || "-"}</td>
                  <td className="px-3 py-2">{r.tipe}</td>
                  <td className="px-3 py-2">{r.picker}</td>
                  <td className="px-3 py-2">{labelSprinter(r.sprinter)}</td>
                  <td className="px-3 py-2 text-right">{fmtMenit(r.proses)}</td>
                  <td className="px-3 py-2 text-right">{fmtMenit(r.tunggu)}</td>
                  <td className="px-3 py-2 text-right">{fmtMenit(r.antar)}</td>
                  <td className={`px-3 py-2 text-right font-semibold ${telat ? "text-merek-teks" : ""}`}>{fmtMenit(r.total)}</td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {!r.valid ? (
                      <span className="text-xs text-redup" title={r.alasan}>Diabaikan: {r.alasan}</span>
                    ) : telat ? (
                      <span className="rounded-full bg-bahaya-muda px-2.5 py-0.5 text-xs font-bold text-bahaya-teks">Lewat Tepat Waktu</span>
                    ) : (
                      <span className="rounded-full bg-ok-muda px-2.5 py-0.5 text-xs font-bold text-ok-teks">Tepat waktu</span>
                    )}
                  </td>
                </tr>
              );
            })}
            {potong.length === 0 && (
              <tr><td colSpan={11} className="px-3 py-8 text-center text-redup">{tanggalLain.length ? `Order ditemukan di tanggal ${tanggalLain.map((t) => labelTanggal(t)).join(", ")}, di luar periode yang dipilih. Ubah periode di atas untuk melihatnya.` : "Tidak ada order yang cocok"}</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-garis px-4 py-3 text-sm text-redup">
        <span>{tampil.length.toLocaleString("id-ID")} order{saringTelat ? ` (filter ${saringTelat.label})` : ""}</span>
        <div className="flex items-center gap-2">
          <button type="button" disabled={halaman === 0} onClick={() => setHalaman(halaman - 1)} className="min-h-9 cursor-pointer rounded-lg border border-garis-tebal px-3 font-semibold disabled:cursor-not-allowed disabled:opacity-50">Sebelumnya</button>
          <span>{halaman + 1} / {jumlahHalaman}</span>
          <button type="button" disabled={halaman + 1 >= jumlahHalaman} onClick={() => setHalaman(halaman + 1)} className="min-h-9 cursor-pointer rounded-lg border border-garis-tebal px-3 font-semibold disabled:cursor-not-allowed disabled:opacity-50">Berikutnya</button>
        </div>
      </div>
      {pilih && <ModalSku rekaman={pilih} onTutup={() => setPilih(null)} />}
    </section>
  );
}
