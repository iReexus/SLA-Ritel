import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { flushSync } from "react-dom";
import { Panel } from "../components/Bagian";
import { AreaCetak, LembarSj, type DetailSj, type Ukuran } from "../components/LabelSj";
import { Modal } from "../components/TabelOrder";
import { Pemuat, Tombol } from "../components/ui";
import { api } from "../lib/api";
import { segarkanData } from "../lib/data";
import { useSegarOtomatis } from "../lib/segar";
import { labelTanggal, pecahPicker } from "../lib/sla";
import type { SuratJalan } from "../lib/tipe";

function EditOrder({ surat, daftarPicker, daftarSprinter, onTutup, onSelesai }: { surat: SuratJalan; daftarPicker: string[]; daftarSprinter: { nama: string; aktif: boolean }[]; onTutup: () => void; onSelesai: () => void }) {
  const [teks, setTeks] = useState(surat.orders.join("\n"));
  const [bawaan, setBawaan] = useState<string[]>([]);
  const [per, setPer] = useState<Record<string, string[]>>({});
  const [sprinter, setSprinter] = useState(surat.sprinter);
  const [tiba, setTiba] = useState(surat.tiba ?? "");
  const [kembali, setKembali] = useState(surat.kembali ?? "");
  const [galat, setGalat] = useState("");
  const [kirim, setKirim] = useState(false);
  const orders = pecahOrder(teks);
  const tambahan = [...new Set(orders.filter((o) => !surat.orders.includes(o)))];
  const opsiSprinter = [...new Set([surat.sprinter, ...daftarSprinter.filter((s) => s.aktif).map((s) => s.nama)])];

  useEffect(() => {
    let batal = false;
    api
      .ambil<DetailSj>(`/api/admin/sj/${encodeURIComponent(surat.sj)}`)
      .then((d) => {
        // Default hanya diisi kalau semua order lama dikerjakan picker yang sama.
        const lama = [...new Set(d.item.map((i) => pecahPicker(i.picker ?? "").join(", ")).filter(Boolean))];
        if (!batal && lama.length === 1) setBawaan((p) => (p.length ? p : pecahPicker(lama[0])));
      })
      .catch(() => {});
    return () => {
      batal = true;
    };
  }, [surat.sj]);

  const simpan = async () => {
    if (!orders.length) return setGalat("Minimal 1 nomor pesanan");
    const kosong = tambahan.filter((o) => !(per[o] ?? bawaan).length);
    if (kosong.length) return setGalat(`Pilih picker untuk nopes baru: ${kosong.slice(0, 5).join(", ")}${kosong.length > 5 ? "..." : ""}`);
    setKirim(true);
    setGalat("");
    try {
      const pickerOrder = Object.fromEntries(tambahan.map((o) => [o, (per[o] ?? bawaan).join(", ")]));
      await api.kirimJson("/api/admin/sj-edit", { sj: surat.sj, orders, pickerOrder, sprinter, tiba: tiba.trim(), kembali: kembali.trim(), ...(bawaan.length ? { picker: bawaan.join(", ") } : {}) });
      onSelesai();
    } catch (e) {
      setGalat(e instanceof Error ? e.message : "Gagal menyimpan");
    } finally {
      setKirim(false);
    }
  };
  return (
    <Modal judul={`Edit nomor pesanan ${surat.sj}`} onTutup={onTutup}>
      <label htmlFor="edit-order" className="mb-1 block text-sm font-semibold">Nomor pesanan (satu per baris, {orders.length} order). Tambah baris untuk menambah, hapus baris untuk menghapus.</label>
      <textarea id="edit-order" value={teks} onChange={(e) => setTeks(e.target.value)} rows={Math.min(12, Math.max(4, orders.length + 2))} className="w-full rounded-[10px] border border-garis-tebal p-3 font-mono" />
      <div className="mt-3 text-sm font-semibold">
        {tambahan.length ? (
          <PickerPerNopes idAwal="edit-picker" judul={`Picker untuk nopes baru (${tambahan.length})`} orders={tambahan} daftar={daftarPicker} bawaan={bawaan} onBawaan={setBawaan} per={per} onPer={setPer} />
        ) : (
          <p className="text-xs font-medium text-redup">Tambah nopes baru untuk memilih picker-nya.</p>
        )}
        <p className="mt-1.5 text-xs font-medium text-redup">Order yang sudah ada tetap dengan picker-nya.</p>
      </div>
      <div className="mt-3 grid grid-cols-2 items-end gap-x-2 gap-y-2.5 sm:grid-cols-3 sm:gap-x-3">
        <label htmlFor="edit-sprinter" className="col-span-2 flex flex-col gap-1.5 text-sm font-semibold sm:col-span-1">
          Sprinter
          <select id="edit-sprinter" value={sprinter} onChange={(e) => setSprinter(e.target.value)} className={kontrol}>
            {opsiSprinter.map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
        </label>
        <label htmlFor="edit-tiba" className="flex flex-col gap-1.5 text-sm font-semibold">
          Jam sampai toko
          <span className="relative block">
            <input id="edit-tiba" value={tiba} onChange={(e) => setTiba(e.target.value)} placeholder="HH:MM" autoComplete="off" spellCheck={false} className={`${kontrol} pr-10 font-mono placeholder:text-neutral-400`} />
            <svg viewBox="0 0 24 24" className="pointer-events-none absolute right-3 top-1/2 size-[18px] -translate-y-1/2 text-redup" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
          </span>
        </label>
        <label htmlFor="edit-kembali" className="flex flex-col gap-1.5 text-sm font-semibold">
          Jam sampai gudang
          <span className="relative block">
            <input id="edit-kembali" value={kembali} onChange={(e) => setKembali(e.target.value)} placeholder="HH:MM" autoComplete="off" spellCheck={false} className={`${kontrol} pr-10 font-mono placeholder:text-neutral-400`} />
            <svg viewBox="0 0 24 24" className="pointer-events-none absolute right-3 top-1/2 size-[18px] -translate-y-1/2 text-redup" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
          </span>
        </label>
      </div>
      <p className="mt-1.5 text-xs font-medium text-redup">Keluar {surat.keluar || "-"} · kosongkan jam yang tidak diubah.</p>
      {galat && <p role="alert" className="mt-2 text-sm font-medium text-bahaya-teks">{galat}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <Tombol onClick={onTutup}>Batal</Tombol>
        <Tombol varian="utama" disabled={kirim} onClick={simpan}>{kirim ? "Menyimpan..." : "Simpan"}</Tombol>
      </div>
    </Modal>
  );
}

interface Ringkas {
  menunggu: SuratJalan[];
  riwayat: SuratJalan[];
  sprinter: { nama: string; aktif: boolean }[];
  sjBerikut: string;
  urutan: number;
  sekarang: string;
  hariIni: string;
}

interface Duplikat {
  order: string;
  alasan: string;
  sj?: string;
  tanggal?: string;
  sprinter?: string;
}

/** Surat jalan yang baru disimpan dari halaman ini, ditampilkan sampai data server menyusul. */
const UMUR_BARU = 30000;

function urutanDari(sj: string): number {
  const n = Number(sj.split("-").pop());
  return Number.isFinite(n) ? n : 0;
}

function gabungBaru(d: Ringkas, baru: Map<string, { surat: SuratJalan; sampai: number }>): Ringkas {
  const kini = Date.now();
  const ada = new Set(d.riwayat.map((s) => s.sj));
  for (const [sj, b] of baru) if (ada.has(sj) || b.sampai < kini) baru.delete(sj);
  if (!baru.size) return d;
  const tambahan = [...baru.values()].map((b) => b.surat);
  return {
    ...d,
    menunggu: [...tambahan, ...d.menunggu.filter((s) => !baru.has(s.sj))],
    riwayat: [...tambahan, ...d.riwayat],
    urutan: Math.max(d.urutan, ...tambahan.map((s) => urutanDari(s.sj) + 1))
  };
}

const HARI = ["MINGGU", "SENIN", "SELASA", "RABU", "KAMIS", "JUMAT", "SABTU"];
const kontrol = "min-h-11 w-full rounded-[10px] border border-garis-tebal bg-white px-3 py-2 text-base focus-visible:border-teks";

export function pecahOrder(teks: string): string[] {
  return teks.split(/[\s,;]+/).map((o) => o.trim()).filter(Boolean);
}

function useJam() {
  const [jam, setJam] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setJam(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return jam.toLocaleTimeString("id-ID", { hour12: false, timeZone: "Asia/Jakarta" }).replace(/\./g, ":");
}

function LencanaStatus({ status }: { status: string }) {
  const kelas = status === "Selesai" ? "bg-ok-muda text-ok-teks" : status === "Sampai Toko" ? "bg-neutral-100 text-teks" : "bg-waspada-muda text-waspada";
  return <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold ${kelas}`}>{status}</span>;
}

function PilihPicker({ id = "isian-picker", daftar, nilai, onUbah, placeholder, label }: { id?: string; daftar: string[]; nilai: string[]; onUbah: (v: string[]) => void; placeholder?: string; label?: string }) {
  const [cari, setCari] = useState("");
  const [buka, setBuka] = useState(false);
  const [aktif, setAktif] = useState(0);
  const q = cari.trim().replace(/\s+/g, " ").toUpperCase();
  const saran = daftar.filter((n) => !nilai.includes(n) && (!q || n.includes(q))).slice(0, 50);
  const tambah = (nama: string) => {
    const n = nama.trim().replace(/[\s,]+/g, " ").toUpperCase();
    if (n && !nilai.includes(n)) onUbah([...nilai, n]);
    setCari("");
    setAktif(0);
  };
  const hapus = (nama: string) => onUbah(nilai.filter((n) => n !== nama));
  const tekan = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setBuka(true);
      setAktif((i) => Math.max(0, Math.min(i + 1, saran.length - 1)));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setAktif((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      if (buka && saran[aktif]) tambah(saran[aktif]);
      else if (q) tambah(q);
    } else if (e.key === "Backspace" && !cari && nilai.length) {
      hapus(nilai[nilai.length - 1]);
    } else if (e.key === "Escape") {
      setBuka(false);
    }
  };
  return (
    <div className="relative" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setBuka(false)}>
      <div className="flex min-h-11 w-full flex-wrap items-center gap-1.5 rounded-[10px] border border-garis-tebal bg-white px-2 py-1.5 focus-within:border-teks">
        {nilai.map((n) => (
          <span key={n} className="flex items-center gap-1 rounded-full bg-neutral-100 py-0.5 pl-2.5 pr-1 text-sm font-semibold text-teks">
            {n}
            <button type="button" aria-label={`Hapus ${n}`} className="grid size-6 cursor-pointer place-items-center rounded-full text-redup hover:bg-neutral-200 hover:text-teks" onClick={() => hapus(n)}>×</button>
          </span>
        ))}
        <input
          id={id}
          role="combobox"
          aria-expanded={buka && saran.length > 0}
          aria-controls={`${id}-saran`}
          aria-autocomplete="list"
          aria-label={label}
          className="min-w-40 flex-1 bg-transparent px-1 py-1 text-base text-teks uppercase outline-none"
          value={cari}
          onChange={(e) => {
            setCari(e.target.value);
            setBuka(true);
            setAktif(0);
          }}
          onFocus={() => setBuka(true)}
          onKeyDown={tekan}
          placeholder={nilai.length ? "Tambah picker lain" : (placeholder ?? "Pilih satu atau beberapa picker")}
        />
      </div>
      {buka && saran.length > 0 && (
        <ul id={`${id}-saran`} role="listbox" aria-multiselectable="true" className="absolute z-20 mt-1 max-h-60 w-full overflow-auto rounded-[10px] border border-garis-tebal bg-white py-1 text-base font-normal text-teks shadow-lg" data-lenis-prevent>
          {saran.map((n, i) => (
            <li key={n} role="option" aria-selected={false}>
              <button type="button" tabIndex={-1} className={`w-full cursor-pointer px-3 py-2 text-left ${i === aktif ? "bg-neutral-100" : ""} hover:bg-neutral-100`} onMouseDown={(e) => e.preventDefault()} onClick={() => tambah(n)}>{n}</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Picker per nomor pesanan. Nopes yang belum diubah ikut picker default;
 * mengubah satu baris hanya mengubah nopes itu.
 */
function PickerPerNopes({ idAwal, judul, orders, daftar, bawaan, onBawaan, per, onPer }: {
  idAwal: string;
  judul: string;
  orders: string[];
  daftar: string[];
  bawaan: string[];
  onBawaan: (v: string[]) => void;
  per: Record<string, string[]>;
  onPer: (v: Record<string, string[]>) => void;
}) {
  const diubah = orders.filter((o) => per[o]).length;
  return (
    <div className="flex flex-col gap-1.5">
      <span>{judul}</span>
      <div className="rounded-[10px] bg-neutral-50 p-3">
        <label htmlFor={`${idAwal}-default`} className="mb-1.5 block text-sm font-semibold">Picker default</label>
        <PilihPicker id={`${idAwal}-default`} daftar={daftar} nilai={bawaan} onUbah={onBawaan} placeholder="Pilih picker yang dipakai kebanyakan nopes" />
        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-redup">
          <span>Nopes yang tidak diubah ikut picker default.{diubah ? ` ${diubah} nopes diubah sendiri.` : ""}</span>
          {diubah > 0 && (
            <button type="button" className="min-h-9 cursor-pointer rounded-lg border border-garis-tebal bg-white px-3 font-semibold text-teks hover:bg-neutral-100" onClick={() => onPer({})}>Terapkan default ke semua</button>
          )}
        </div>
      </div>
      <ul className="flex flex-col gap-2">
        {orders.map((o, i) => (
          <li key={o} className="grid items-center gap-1.5 sm:grid-cols-[minmax(0,10rem)_1fr]">
            <span className="flex items-center gap-2 font-mono text-sm text-teks">
              {o}
              {!per[o] && bawaan.length > 0 && <span className="font-sans text-xs font-medium text-redup">default</span>}
            </span>
            <PilihPicker id={`${idAwal}-${i}`} label={`Picker untuk ${o}`} daftar={daftar} nilai={per[o] ?? bawaan} onUbah={(v) => onPer({ ...per, [o]: v })} placeholder="Pilih picker" />
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function InputOrder() {
  const [data, setData] = useState<Ringkas | null>(null);
  const [galat, setGalat] = useState("");
  const [tanggal, setTanggal] = useState("");
  const [teks, setTeks] = useState("");
  const [sprinter, setSprinter] = useState("");
  const [kirim, setKirim] = useState(false);
  const [hasil, setHasil] = useState<{ jenis: "ok" | "err"; teks: string } | null>(null);
  const [duplikat, setDuplikat] = useState<Duplikat[]>([]);
  const [cetak, setCetak] = useState<DetailSj | null>(null);
  const [pratinjau, setPratinjau] = useState<DetailSj | null>(null);
  // Surat jalan yang nama konsumennya masih diambil dari Ginee. Cetak menunggu ini.
  const [ambilGinee, setAmbilGinee] = useState<string | null>(null);
  // Pratinjau dibuka sebelum server selesai menyimpan; Cetak menunggu nomor SJ resmi.
  const [menyimpanSj, setMenyimpanSj] = useState(false);
  // Nama konsumen dari Ginee, diambil sejak nopes diketik (sebelum disimpan).
  const [namaKonsumen, setNamaKonsumen] = useState<Record<string, string>>({});
  const sudahDicari = useRef(new Set<string>());
  const ukuran: Ukuran = "120";
  const [cari, setCari] = useState("");
  const [edit, setEdit] = useState<SuratJalan | null>(null);
  const [bawaan, setBawaan] = useState<string[]>([]);
  const [per, setPer] = useState<Record<string, string[]>>({});
  const [daftarPicker, setDaftarPicker] = useState<string[]>([]);
  const jam = useJam();
  const baru = useRef(new Map<string, { surat: SuratJalan; sampai: number }>());

  const muat = useCallback(async () => {
    try {
      const d = await api.ambil<Ringkas>("/api/admin/ringkas");
      setData(gabungBaru(d, baru.current));
      setGalat("");
      setTanggal((t) => t || d.hariIni);
    } catch (e: unknown) {
      setGalat(e instanceof Error ? e.message : "Gagal memuat");
    }
  }, []);

  useSegarOtomatis(muat);


  useEffect(() => {
    api.ambil<string[]>("/api/admin/picker").then(setDaftarPicker).catch(() => setDaftarPicker([]));
  }, []);

  const orders = useMemo(() => pecahOrder(teks), [teks]);

  // Ambil nama konsumen lebih awal supaya surat jalan bisa langsung dicetak sesudah simpan.
  useEffect(() => {
    const cari = [...new Set(orders)].filter((o) => /^\d{3,}$/.test(o) && !sudahDicari.current.has(o)).slice(0, 100);
    if (!cari.length) return;
    const jeda = setTimeout(() => {
      cari.forEach((o) => sudahDicari.current.add(o));
      api
        .kirimJson<{ nama: Record<string, string> }>("/api/admin/order/konsumen", { orders: cari })
        .then(({ nama }) => {
          if (!Object.keys(nama).length) return;
          setNamaKonsumen((n) => ({ ...n, ...nama }));
          setPratinjau((p) => (p ? { ...p, item: p.item.map((i) => ({ ...i, konsumen: i.konsumen || nama[i.order] || "" })) } : p));
        })
        .catch(() => cari.forEach((o) => sudahDicari.current.delete(o)));
    }, 400);
    return () => clearTimeout(jeda);
  }, [orders]);
  const tidakValid = orders.filter((o) => !/^\d{3,}$/.test(o));
  const ganda = orders.filter((o, i) => orders.indexOf(o) !== i);
  const unik = useMemo(() => [...new Set(orders)], [orders]);
  const pickerUntuk = (o: string) => per[o] ?? bawaan;
  const tanpaPicker = unik.filter((o) => !pickerUntuk(o).length);
  const hari = tanggal ? HARI[new Date(`${tanggal}T00:00:00`).getDay()] : "";
  const sjBerikut = data && tanggal ? `SJ-RTL-${tanggal.slice(2, 4)}${tanggal.slice(5, 7)}${tanggal.slice(8, 10)}-${String(data.urutan).padStart(3, "0")}` : "";
  const aktif = data?.sprinter.filter((s) => s.aktif) ?? [];
  const bisaKirim = !kirim && orders.length > 0 && orders.length <= 100 && !tidakValid.length && !ganda.length && !!sprinter && !!tanggal && tanpaPicker.length === 0;

  // Cetak hanya menunggu Ginee kalau masih ada nama yang kosong.
  const tungguNama = !!pratinjau && ambilGinee === pratinjau.surat.sj && pratinjau.item.some((i) => !i.konsumen);
  const labelCetak = menyimpanSj ? "Menyimpan surat jalan..." : tungguNama ? "Mengambil nama konsumen..." : "Cetak 2 rangkap";

  const ambilDetail = (sj: string) => api.ambil<DetailSj>(`/api/admin/sj/${encodeURIComponent(sj)}`);

  const cetakSekarang = (detail: DetailSj) => {
    flushSync(() => {
      setPratinjau(null);
      setCetak(detail);
    });
    window.print();
  };

  const simpan = async () => {
    setKirim(true);
    setHasil(null);
    setDuplikat([]);
    // Buka pratinjau langsung dari isian form supaya tidak menunggu server.
    setMenyimpanSj(true);
    setPratinjau({
      surat: { sj: sjBerikut, tanggal, keluar: jam, sprinter, orders: unik, jumlah: unik.length, status: "", tiba: "", kembali: "", dibuat: "" },
      item: unik.map((o) => ({ order: o, konsumen: namaKonsumen[o] ?? "", qty: "" })),
    });
    try {
      const r = await api.kirimJson<{ sj?: string; keluar?: string; jumlah?: number; duplikat?: Duplikat[] } & Partial<DetailSj>>("/api/admin/order", { tanggal, sprinter, orders, picker: orders.map((o) => pickerUntuk(o).join(", ")) });
      if (r.duplikat?.length) {
        setPratinjau(null);
        setDuplikat(r.duplikat);
        setHasil({ jenis: "err", teks: `${r.duplikat.length} nomor pesanan sudah pernah diinput. Batch tidak disimpan.` });
        return;
      }
      const pesan = `${r.sj} tersimpan: ${r.jumlah} order, keluar ${r.keluar}.`;
      setHasil({ jenis: "ok", teks: `${pesan} Mengambil data Ginee...` });
      setTeks("");
      setBawaan([]);
      setPer({});
      segarkanData();
      const surat = r.surat;
      // Tampilkan langsung dari balasan simpan, tanpa menunggu muat ulang.
      if (surat) {
        baru.current.set(surat.sj, { surat, sampai: Date.now() + UMUR_BARU });
        setData((d) => (d ? gabungBaru(d, baru.current) : d));
      }
      if (surat && r.item) setPratinjau((p) => ({ surat, item: r.item!.map((i) => ({ ...i, konsumen: i.konsumen || namaKonsumen[i.order] || p?.item.find((x) => x.order === i.order)?.konsumen || "" })) }));
      else setPratinjau(null);
      if (surat) setAmbilGinee(surat.sj);
      api
        .kirimJson<{ item: DetailSj["item"]; kurang: string[] }>("/api/admin/order/ginee", { orders: surat?.orders ?? orders })
        .then((g) => {
          setHasil({ jenis: "ok", teks: g.kurang.length ? `${pesan} Data Ginee belum lengkap untuk ${g.kurang.length} order, akan dilengkapi saat Sampai Gudang.` : pesan });
          if (surat) setPratinjau((p) => (p?.surat.sj === surat.sj ? { surat, item: g.item.map((i) => ({ ...i, konsumen: i.konsumen || p.item.find((x) => x.order === i.order)?.konsumen || "" })) } : p));
          segarkanData();
        })
        .catch((e: unknown) => setHasil({ jenis: "ok", teks: `${pesan} Data Ginee belum terambil (${e instanceof Error ? e.message : "galat"}), akan dicoba lagi saat Sampai Gudang.` }))
        .finally(() => setAmbilGinee((s) => (s === surat?.sj ? null : s)));
    } catch (e) {
      setPratinjau(null);
      setHasil({ jenis: "err", teks: e instanceof Error ? e.message : "Gagal menyimpan" });
    } finally {
      setKirim(false);
      setMenyimpanSj(false);
    }
  };

  const bukaUlang = async (sj: string) => {
    try {
      setPratinjau(await ambilDetail(sj));
    } catch (e) {
      setHasil({ jenis: "err", teks: e instanceof Error ? e.message : "Gagal memuat surat jalan" });
    }
  };


  const riwayat = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return (data?.riwayat ?? []).filter((s) => !q || s.sj.toLowerCase().includes(q) || s.sprinter.toLowerCase().includes(q) || s.orders.some((o) => o.includes(q)));
  }, [data, cari]);

  if (galat && !data) return <p role="alert" className="rounded-[10px] border border-[#f1b8b4] bg-bahaya-muda px-4 py-3 text-bahaya-teks">{galat}</p>;
  if (!data) return <Pemuat />;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div className="flex flex-col">
        <Panel className="flex-1" judul="Input order keluar" keterangan="Satu batch = satu surat jalan. Jam keluar diisi otomatis dari jam server saat disimpan.">
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-redup">
              Tanggal
              <input type="date" className={kontrol} value={tanggal} onChange={(e) => setTanggal(e.target.value)} />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-redup">
              Hari
              <input className={`${kontrol} bg-neutral-50`} value={hari} readOnly tabIndex={-1} />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-redup">
              Jam sekarang
              <input className={`${kontrol} bg-neutral-50 font-mono`} value={jam} readOnly tabIndex={-1} />
            </label>
          </div>
          <label className="mt-3 flex flex-col gap-1.5 text-sm font-semibold text-redup">
            Nomor pesanan (pisahkan dengan baris baru, spasi, atau koma)
            <textarea className={`${kontrol} min-h-40 font-mono`} value={teks} onChange={(e) => setTeks(e.target.value)} placeholder={"2608011234567\n2608017654321"} spellCheck={false} />
          </label>
          <div className="mt-3 text-sm font-semibold text-redup">
            {unik.length ? (
              <PickerPerNopes idAwal="isian-picker" judul={`Picker per nomor pesanan (${unik.length} nopes)`} orders={unik} daftar={daftarPicker} bawaan={bawaan} onBawaan={setBawaan} per={per} onPer={setPer} />
            ) : (
              <>
                <span>Picker</span>
                <p className="mt-1.5 rounded-[10px] bg-neutral-50 px-3 py-2.5 text-sm font-medium">Isi nomor pesanan dulu, lalu pilih picker untuk tiap nopes.</p>
              </>
            )}
          </div>
          <label className="mt-3 flex flex-col gap-1.5 text-sm font-semibold text-redup">
            Sprinter
            <select className={kontrol} value={sprinter} onChange={(e) => setSprinter(e.target.value)}>
              <option value="">Pilih sprinter</option>
              {aktif.map((s) => <option key={s.nama} value={s.nama}>{s.nama}</option>)}
            </select>
          </label>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-[10px] bg-neutral-50 px-3 py-2.5 text-sm">
            <span><b className="font-mono">{orders.length}</b> order</span>
            <span>Surat jalan: <b className="font-mono">{sjBerikut}</b></span>
            {orders.length > 100 && <span className="font-semibold text-merek-teks">Maksimal 100 order</span>}
            {tidakValid.length > 0 && <span className="font-semibold text-merek-teks">Tidak valid: {tidakValid.slice(0, 5).join(", ")}{tidakValid.length > 5 ? "..." : ""}</span>}
            {ganda.length > 0 && <span className="font-semibold text-merek-teks">Ganda: {[...new Set(ganda)].join(", ")}</span>}
            {orders.length > 0 && tanpaPicker.length > 0 && <span className="font-semibold text-merek-teks">{tanpaPicker.length} nopes belum ada picker</span>}
          </div>
          {hasil && (
            <p role={hasil.jenis === "err" ? "alert" : "status"} className={`mt-3 rounded-[10px] border px-4 py-3 font-medium ${hasil.jenis === "ok" ? "border-[#a7d7b5] bg-ok-muda text-ok-teks" : "border-[#f1b8b4] bg-bahaya-muda text-bahaya-teks"}`}>{hasil.teks}</p>
          )}
          {duplikat.length > 0 && (
            <ul className="mt-2 max-h-48 overflow-auto rounded-[10px] border border-garis text-sm" data-lenis-prevent>
              {duplikat.map((d) => (
                <li key={`${d.order}-${d.alasan}`} className="border-b border-garis px-3 py-2 last:border-0">
                  <b className="font-mono">{d.order}</b> - {d.alasan}
                  {d.sj && <> di {d.sj}</>}
                  {d.tanggal && <> ({d.tanggal}{d.sprinter ? `, ${d.sprinter}` : ""})</>}
                </li>
              ))}
            </ul>
          )}
          <div className="mt-4 flex justify-end">
            <Tombol varian="utama" besar disabled={!bisaKirim} onClick={simpan}>{kirim ? "Menyimpan..." : "Simpan dan buat surat jalan"}</Tombol>
          </div>
        </Panel>
      </div>

      <div className="flex flex-col lg:h-0 lg:min-h-full">
        <Panel className="flex min-h-0 flex-1 flex-col" judul="Menunggu sampai toko" keterangan={`${data.menunggu.length} surat jalan di perjalanan`}>
          {data.menunggu.length === 0 ? (
            <p className="text-sm text-redup">Tidak ada surat jalan yang menunggu.</p>
          ) : (
            <ul className="flex min-h-0 flex-1 flex-col gap-2 overflow-auto" data-lenis-prevent>
              {data.menunggu.map((s) => (
                <li key={s.sj} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[10px] border border-garis px-3 py-2 text-sm">
                  <b className="font-mono">{s.sj}</b>
                  <span>{s.sprinter}</span>
                  <span className="text-redup">keluar {s.keluar} · {s.jumlah} order</span>
                  <span className="ml-auto"><LencanaStatus status={s.status} /></span>
                  <span className="w-full font-mono text-xs text-redup">{s.orders.join(", ")}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>

      </div>

      <div className="lg:col-span-2">
        <Panel judul="Riwayat surat jalan" keterangan="150 terakhir" kanan={<input type="search" value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari SJ, sprinter, pesanan" aria-label="Cari riwayat" className="min-h-10 w-64 rounded-[10px] border border-garis-tebal px-3 text-sm" />}>
          <div className="max-h-[560px] overflow-auto" data-lenis-prevent>
            <table className="w-full min-w-[960px] text-sm">
              <thead className="sticky top-0 bg-white text-left text-xs uppercase tracking-wide text-redup">
                <tr><th className="py-2 pr-4 whitespace-nowrap">Surat jalan</th><th className="py-2 pr-4 whitespace-nowrap">Tanggal</th><th className="py-2 pr-4 whitespace-nowrap">Sprinter</th><th className="py-2 pr-4 whitespace-nowrap">Nomor pesanan</th><th className="py-2 pr-4 whitespace-nowrap">Keluar</th><th className="py-2 pr-4 whitespace-nowrap">Sampai toko</th><th className="py-2 pr-4 whitespace-nowrap">Sampai gudang</th><th className="py-2 pr-4 whitespace-nowrap">Status</th><th className="py-2" /></tr>
              </thead>
              <tbody>
                {riwayat.map((s) => (
                  <tr key={s.sj} className="border-t border-garis align-middle">
                    <td className="py-2 pr-4 whitespace-nowrap font-mono font-semibold">{s.sj}</td>
                    <td className="py-2 pr-4 whitespace-nowrap">{labelTanggal(s.tanggal)}</td>
                    <td className="py-2 pr-4 whitespace-nowrap">{s.sprinter}</td>
                    <td className="py-2 pr-4"><span className="font-semibold">{s.jumlah} order</span><span className="block max-w-[260px] truncate font-mono text-xs text-redup" title={s.orders.join(", ")}>{s.orders.join(", ")}</span></td>
                    <td className="py-2 pr-4 whitespace-nowrap font-mono">{s.keluar || "-"}</td>
                    <td className="py-2 pr-4 whitespace-nowrap font-mono">{s.tiba || "-"}</td>
                    <td className="py-2 pr-4 whitespace-nowrap font-mono">{s.kembali || "-"}</td>
                    <td className="py-2 pr-4 whitespace-nowrap"><LencanaStatus status={s.status} /></td>
                    <td className="py-2 text-right whitespace-nowrap">
                      <button type="button" className="mr-2 min-h-9 cursor-pointer rounded-lg border border-garis-tebal px-3 text-xs font-semibold hover:bg-neutral-100" onClick={() => setEdit(s)}>Edit</button>
                      <button type="button" className="min-h-9 cursor-pointer rounded-lg border border-garis-tebal px-3 text-xs font-semibold hover:bg-neutral-100" onClick={() => bukaUlang(s.sj)}>Cetak</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>

      {pratinjau && (
        <Modal judul={`Surat jalan ${pratinjau.surat.sj}`} onTutup={() => setPratinjau(null)}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-medium text-redup">Label 100 x 120 mm</span>
            <Tombol varian="utama" disabled={menyimpanSj || tungguNama} onClick={() => cetakSekarang(pratinjau)}>
              {labelCetak}
            </Tombol>
          </div>
          {!menyimpanSj && ambilGinee !== pratinjau.surat.sj && pratinjau.item.some((i) => !i.konsumen) && (
            <p role="status" className="mb-4 rounded-[10px] border border-[#efd2a8] bg-waspada-muda px-4 py-3 text-sm font-medium text-waspada">
              Nama konsumen belum ada di Ginee untuk {pratinjau.item.filter((i) => !i.konsumen).length} order, jadi tercetak "-". Nama akan terisi di data saat Sampai Gudang.
            </p>
          )}
          <div className="flex justify-center rounded-xl bg-neutral-100 p-4">
            <div className="flex flex-col gap-3 [&>div]:shadow-md">
              <LembarSj detail={pratinjau} ukuran={ukuran} />
            </div>
          </div>
        </Modal>
      )}
      {edit && (
        <EditOrder
          surat={edit}
          daftarPicker={daftarPicker}
          daftarSprinter={data.sprinter}
          onTutup={() => setEdit(null)}
          onSelesai={() => {
            setEdit(null);
            void muat();
            segarkanData();
          }}
        />
      )}
      <AreaCetak detail={cetak} ukuran={ukuran} />
    </div>
  );
}
