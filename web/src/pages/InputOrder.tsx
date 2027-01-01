import { memo, useCallback, useEffect, useId, useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { flushSync } from "react-dom";
import { Panel } from "../components/Bagian";
import { MenungguPengambilan } from "../components/Pengambilan";
import { AreaCetak, LembarSj, type DetailSj, type Ukuran } from "../components/LabelSj";
import { Modal } from "../components/TabelOrder";
import { Pemuat, Tombol } from "../components/ui";
import { api } from "../lib/api";
import { segarkanData } from "../lib/data";
import { amatiRingkas } from "../lib/notif";
import { useSegarOtomatis } from "../lib/segar";
import { labelTanggal, pecahPicker } from "../lib/sla";
import type { SuratJalan } from "../lib/tipe";

function EditOrder({ surat, daftarPicker, daftarSprinter, onTutup, onSelesai }: { surat: SuratJalan; daftarPicker: string[]; daftarSprinter: { nama: string; aktif: boolean }[]; onTutup: () => void; onSelesai: (orders: string[]) => void }) {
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
  const opsiSprinter = useMemo(() => urutAbjad([...new Set([surat.sprinter, ...daftarSprinter.filter((s) => s.aktif).map((s) => s.nama)])]), [surat.sprinter, daftarSprinter]);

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
      onSelesai(orders);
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
        <div className="col-span-2 flex flex-col gap-1.5 text-sm font-semibold sm:col-span-1">
          <label htmlFor="edit-sprinter">Sprinter</label>
          <PilihSatuNama id="edit-sprinter" jenis="sprinter" daftar={opsiSprinter} nilai={sprinter} onUbah={setSprinter} wajib />
        </div>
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
      {tambahan.length > 0 && (
        <p className="mt-1 text-xs font-medium text-redup">
          {surat.tiba ? "Sudah sampai toko, jadi jam keluar tetap." : "Ada nopes baru: jam keluar semua order di surat jalan ini ikut jam simpan."}
        </p>
      )}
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
const MAKS_ORDER = 100;
const kontrol = "min-h-11 w-full rounded-[10px] border border-garis-tebal bg-white px-3 py-2 text-base focus-visible:border-teks";

interface BarisOrder {
  id: number;
  order: string;
  picker: string;
}

export function pecahOrder(teks: string): string[] {
  return teks.split(/[\s,;]+/).map((o) => o.trim()).filter(Boolean);
}

function rapikanEkor(rows: BarisOrder[]): BarisOrder[] {
  const hasil = [...rows];
  while (hasil.length > 1 && !hasil[hasil.length - 1].order.trim() && !hasil[hasil.length - 2].order.trim()) hasil.pop();
  return hasil;
}

const jamKini = () => new Date().toLocaleTimeString("id-ID", { hour12: false, timeZone: "Asia/Jakarta" }).replace(/\./g, ":");

function JamSekarang() {
  const [jam, setJam] = useState(jamKini);
  useEffect(() => {
    const t = setInterval(() => setJam(jamKini()), 1000);
    return () => clearInterval(t);
  }, []);
  return <input className={`${kontrol} bg-neutral-50 font-mono`} value={jam} readOnly tabIndex={-1} />;
}

function LencanaStatus({ status }: { status: string }) {
  const kelas = status === "Selesai" ? "bg-ok-muda text-ok-teks" : status === "Sampai Toko" ? "bg-neutral-100 text-teks" : "bg-waspada-muda text-waspada";
  return <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold ${kelas}`}>{status}</span>;
}

const rapikanCari = (teks: string) => teks.trim().replace(/\s+/g, " ").toUpperCase();

/** Saran nama: awalan nama dulu, lalu awalan kata (mis. "MUL" -> AMAR MULIYA), lalu yang memuat teks. */
function cariPicker(daftar: string[], q: string): string[] {
  if (!q) return daftar;
  const awal: string[] = [];
  const kata: string[] = [];
  const isi: string[] = [];
  for (const n of daftar) {
    if (n.startsWith(q)) awal.push(n);
    else if (n.includes(` ${q}`)) kata.push(n);
    else if (n.includes(q)) isi.push(n);
  }
  return [...awal, ...kata, ...isi];
}

const urutAbjad = (daftar: string[]) => [...daftar].sort((a, b) => a.localeCompare(b, "id"));

/**
 * Satu nama (picker atau sprinter). Bisa diketik: saran muncul sambil mengetik,
 * panah atas/bawah pindah, Enter atau Tab memilih yang disorot.
 * `wajib`: kolom yang dikosongkan kembali ke nama lama.
 */
function PilihSatuNama({ id: idLuar, jenis, daftar, nilai, onUbah, label, salah, wajib }: { id?: string; jenis: "picker" | "sprinter"; daftar: string[]; nilai: string; onUbah: (v: string) => void; label?: string; salah?: boolean; wajib?: boolean }) {
  const idOtomatis = useId();
  const id = idLuar ?? idOtomatis;
  const [fokus, setFokus] = useState(false);
  const [teks, setTeks] = useState("");
  const [diketik, setDiketik] = useState(false);
  const [buka, setBuka] = useState(false);
  const [aktif, setAktif] = useState(0);
  const daftarRef = useRef<HTMLUListElement>(null);
  const baruFokus = useRef(false);
  const q = diketik ? rapikanCari(teks) : "";
  const saran = useMemo(() => cariPicker(daftar, q), [daftar, q]);
  const tampil = buka && saran.length > 0;

  useEffect(() => {
    if (tampil) daftarRef.current?.querySelector(`[data-i="${aktif}"]`)?.scrollIntoView({ block: "nearest" });
  }, [aktif, tampil]);

  const bukaDaftar = () => {
    setBuka(true);
    if (!diketik) setAktif(Math.max(0, daftar.indexOf(nilai)));
  };
  const pilih = (n: string) => {
    onUbah(n);
    setTeks(n);
    setDiketik(false);
    setBuka(false);
  };
  // Keluar dari kolom: nama yang diketik persis dipakai, kolom kosong menghapus pilihan, selain itu kembali ke pilihan lama.
  const selesai = () => {
    setFokus(false);
    setBuka(false);
    if (!diketik) return;
    setDiketik(false);
    if (!q) {
      if (!wajib) onUbah("");
    } else if (daftar.includes(q)) onUbah(q);
  };
  const tekan = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!buka) bukaDaftar();
      else setAktif((i) => Math.min(i + 1, saran.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!buka) bukaDaftar();
      else setAktif((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (tampil && saran[aktif]) pilih(saran[aktif]);
      else bukaDaftar();
    } else if (e.key === "Tab") {
      // Tab tetap pindah ke kolom berikutnya; kalau sedang mengetik, nama yang disorot ikut dipilih.
      if (diketik && q && tampil && saran[aktif]) pilih(saran[aktif]);
    } else if (e.key === "Escape") {
      if (buka || diketik) e.preventDefault();
      setBuka(false);
      setDiketik(false);
      setTeks(nilai);
    }
  };

  return (
    <div className="relative" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && selesai()}>
      <input
        id={id}
        role="combobox"
        aria-expanded={tampil}
        aria-controls={`${id}-saran`}
        aria-autocomplete="list"
        aria-activedescendant={tampil && saran[aktif] ? `${id}-${aktif}` : undefined}
        aria-label={label}
        aria-invalid={salah || undefined}
        autoComplete="off"
        spellCheck={false}
        className={`${kontrol} min-w-0 pr-9 uppercase placeholder:normal-case placeholder:text-neutral-500 ${salah ? "border-bahaya-teks ring-1 ring-bahaya-teks" : ""}`}
        value={fokus ? teks : nilai}
        placeholder={`Ketik nama ${jenis}`}
        onFocus={(e) => {
          setFokus(true);
          setTeks(nilai);
          setDiketik(false);
          baruFokus.current = true;
          e.currentTarget.select();
        }}
        onMouseUp={(e) => {
          // Klik pertama jangan membatalkan blok teks, supaya ketikan langsung mengganti nama lama.
          if (baruFokus.current) e.preventDefault();
          baruFokus.current = false;
        }}
        onMouseDown={() => (fokus ? (buka ? setBuka(false) : bukaDaftar()) : bukaDaftar())}
        onChange={(e) => {
          baruFokus.current = false;
          setTeks(e.target.value);
          setDiketik(true);
          setBuka(true);
          setAktif(0);
        }}
        onKeyDown={tekan}
      />
      <svg viewBox="0 0 24 24" className="pointer-events-none absolute right-3 top-[22px] size-4 -translate-y-1/2 text-redup" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      {buka && (
        <ul ref={daftarRef} id={`${id}-saran`} role="listbox" className="absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-[10px] border border-garis-tebal bg-white py-1 text-base font-normal text-teks shadow-lg" data-lenis-prevent>
          {saran.length ? (
            saran.map((n, i) => (
              <li
                key={n}
                id={`${id}-${i}`}
                data-i={i}
                role="option"
                aria-selected={n === nilai}
                className={`cursor-pointer px-3 py-2 ${i === aktif ? "bg-neutral-100" : ""} ${n === nilai ? "font-semibold" : ""} hover:bg-neutral-100`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pilih(n)}
              >
                {n}
              </li>
            ))
          ) : (
            <li className="px-3 py-2 text-sm text-redup">{!daftar.length ? `Daftar ${jenis} belum termuat` : jenis === "sprinter" ? "Nama tidak ditemukan. Sprinter baru ditambah di menu Pengaturan." : "Nama tidak ditemukan"}</li>
          )}
        </ul>
      )}
    </div>
  );
}

function PilihPicker({ id = "isian-picker", daftar, nilai, onUbah, placeholder, label }: { id?: string; daftar: string[]; nilai: string[]; onUbah: (v: string[]) => void; placeholder?: string; label?: string }) {
  const [cari, setCari] = useState("");
  const [buka, setBuka] = useState(false);
  const [aktif, setAktif] = useState(0);
  const q = rapikanCari(cari);
  const saran = cariPicker(daftar, q).filter((n) => !nilai.includes(n)).slice(0, 50);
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

const TabelRiwayat = memo(function TabelRiwayat({ riwayat, onEdit, onCetak }: { riwayat: SuratJalan[]; onEdit: (s: SuratJalan) => void; onCetak: (sj: string) => void }) {
  return (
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
                <button type="button" className="mr-2 min-h-9 cursor-pointer rounded-lg border border-garis-tebal px-3 text-xs font-semibold hover:bg-neutral-100" onClick={() => onEdit(s)}>Edit</button>
                <button type="button" className="min-h-9 cursor-pointer rounded-lg border border-garis-tebal px-3 text-xs font-semibold hover:bg-neutral-100" onClick={() => onCetak(s.sj)}>Cetak</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
});

const ambilDetail = (sj: string) => api.ambil<DetailSj>(`/api/admin/sj/${encodeURIComponent(sj)}`);

export default function InputOrder() {
  const [data, setData] = useState<Ringkas | null>(null);
  const [galat, setGalat] = useState("");
  const [tanggal, setTanggal] = useState("");
  const idBaris = useRef(2);
  const barisBaru = (): BarisOrder => ({ id: idBaris.current++, order: "", picker: "" });
  const [baris, setBaris] = useState<BarisOrder[]>([{ id: 1, order: "", picker: "" }]);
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
  const [daftarPicker, setDaftarPicker] = useState<string[]>([]);
  const baru = useRef(new Map<string, { surat: SuratJalan; sampai: number }>());

  const muat = useCallback(async () => {
    try {
      const d = await api.ambil<Ringkas>("/api/admin/ringkas");
      amatiRingkas(d);
      setData(gabungBaru(d, baru.current));
      setGalat("");
      setTanggal((t) => t || d.hariIni);
    } catch (e: unknown) {
      setGalat(e instanceof Error ? e.message : "Gagal memuat");
    }
  }, []);

  useSegarOtomatis(muat);


  useEffect(() => {
    api.ambil<string[]>("/api/admin/picker").then((d) => setDaftarPicker(urutAbjad(d))).catch(() => setDaftarPicker([]));
  }, []);

  const orders = useMemo(() => baris.map((b) => b.order.trim()).filter(Boolean), [baris]);
  const unik = useMemo(() => [...new Set(orders)], [orders]);
  const infoBaris = useMemo(() => {
    const peta = new Map<number, { salahOrder: boolean; pesan: string }>();
    const terlihat = new Set<string>();
    for (const b of baris) {
      const o = b.order.trim();
      if (!o) continue;
      const tidakValid = !/^\d{3,}$/.test(o);
      const ganda = !tidakValid && terlihat.has(o);
      if (!tidakValid) terlihat.add(o);
      const pesan = tidakValid ? "Nomor pesanan tidak valid" : ganda ? "Nomor pesanan ganda" : !b.picker ? "Picker belum dipilih" : "";
      peta.set(b.id, { salahOrder: tidakValid || ganda, pesan });
    }
    return peta;
  }, [baris]);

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
  const tanpaPicker = baris.filter((b) => b.order.trim() && !b.picker).length;
  const hari = tanggal ? HARI[new Date(`${tanggal}T00:00:00`).getDay()] : "";
  const sjBerikut = data && tanggal ? `SJ-RTL-${tanggal.slice(2, 4)}${tanggal.slice(5, 7)}${tanggal.slice(8, 10)}-${String(data.urutan).padStart(3, "0")}` : "";
  const sprinterAktif = useMemo(() => urutAbjad((data?.sprinter ?? []).filter((s) => s.aktif).map((s) => s.nama)), [data?.sprinter]);
  const bisaTambahBaris = orders.length < MAKS_ORDER && baris.length < MAKS_ORDER + 1;
  const bisaKirim = !kirim && orders.length > 0 && orders.length <= MAKS_ORDER && !tidakValid.length && !ganda.length && tanpaPicker === 0 && !!sprinter && !!tanggal;

  const ubahOrder = (id: number, nilai: string) => {
    setBaris((rows) => {
      let baru = rows.map((b) => (b.id === id ? { ...b, order: nilai, picker: nilai.trim() ? b.picker : "" } : b));
      if (!nilai.trim()) baru = rapikanEkor(baru);
      const akhir = baru[baru.length - 1];
      if (akhir?.order.trim() && baru.filter((b) => b.order.trim()).length < MAKS_ORDER) baru = [...baru, barisBaru()];
      return baru;
    });
  };
  const ubahPicker = (id: number, picker: string) => setBaris((rows) => rows.map((b) => (b.id === id ? { ...b, picker } : b)));
  const tambahBaris = () => setBaris((rows) => (rows.length >= MAKS_ORDER + 1 || rows.filter((b) => b.order.trim()).length >= MAKS_ORDER ? rows : [...rows, barisBaru()]));
  const hapusBaris = (id: number) => {
    setBaris((rows) => {
      const sisa = rapikanEkor(rows.filter((b) => b.id !== id));
      if (!sisa.length) return [barisBaru()];
      const akhir = sisa[sisa.length - 1];
      return akhir.order.trim() && sisa.filter((b) => b.order.trim()).length < MAKS_ORDER ? [...sisa, barisBaru()] : sisa;
    });
  };
  const tempelOrder = (e: ClipboardEvent<HTMLInputElement>, id: number) => {
    const token = pecahOrder(e.clipboardData.getData("text"));
    if (token.length <= 1) return;
    e.preventDefault();
    setBaris((rows) => {
      const posisi = rows.findIndex((b) => b.id === id);
      if (posisi < 0) return rows;
      const pengganti: BarisOrder[] = token.map((order, i) => ({ id: i === 0 ? rows[posisi].id : barisBaru().id, order, picker: "" }));
      const hasil = [...rows.slice(0, posisi), ...pengganti, ...rows.slice(posisi + 1)];
      const akhir = hasil[hasil.length - 1];
      if (akhir.order.trim() && hasil.filter((b) => b.order.trim()).length < MAKS_ORDER) hasil.push(barisBaru());
      return hasil;
    });
  };

  // Cetak hanya menunggu Ginee kalau masih ada nama yang kosong.
  const tungguNama = !!pratinjau && ambilGinee === pratinjau.surat.sj && pratinjau.item.some((i) => !i.konsumen);
  const labelCetak = menyimpanSj ? "Menyimpan surat jalan..." : tungguNama ? "Mengambil nama konsumen..." : "Cetak 2 rangkap";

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
      surat: { sj: sjBerikut, tanggal, keluar: jamKini(), sprinter, orders: unik, jumlah: unik.length, status: "", tiba: "", kembali: "", dibuat: "" },
      item: unik.map((o) => ({ order: o, konsumen: namaKonsumen[o] ?? "", qty: "" })),
    });
    try {
      const r = await api.kirimJson<{ sj?: string; keluar?: string; jumlah?: number; duplikat?: Duplikat[] } & Partial<DetailSj>>("/api/admin/order", { tanggal, sprinter, orders, picker: baris.filter((b) => b.order.trim()).map((b) => b.picker) });
      if (r.duplikat?.length) {
        setPratinjau(null);
        setDuplikat(r.duplikat);
        setHasil({ jenis: "err", teks: `${r.duplikat.length} nomor pesanan sudah pernah diinput. Batch tidak disimpan.` });
        return;
      }
      const pesan = `${r.sj} tersimpan: ${r.jumlah} order, keluar ${r.keluar}.`;
      setHasil({ jenis: "ok", teks: `${pesan} Mengambil data Ginee...` });
      setBaris([barisBaru()]);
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

  const bukaUlang = useCallback(async (sj: string) => {
    try {
      setPratinjau(await ambilDetail(sj));
    } catch (e) {
      setHasil({ jenis: "err", teks: e instanceof Error ? e.message : "Gagal memuat surat jalan" });
    }
  }, []);


  const riwayat = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return (data?.riwayat ?? []).filter((s) => !q || s.sj.toLowerCase().includes(q) || s.sprinter.toLowerCase().includes(q) || s.orders.some((o) => o.includes(q)));
  }, [data, cari]);

  if (galat && !data) return <p role="alert" className="rounded-[10px] border border-[#f1b8b4] bg-bahaya-muda px-4 py-3 text-bahaya-teks">{galat}</p>;
  if (!data) return <Pemuat />;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div className="lg:col-span-2">
        <MenungguPengambilan />
      </div>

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
              <JamSekarang />
            </label>
          </div>
          <div className="mt-4">
            <div className="hidden gap-2 px-0.5 pb-1.5 text-xs font-bold uppercase tracking-wide text-redup sm:grid sm:grid-cols-[11rem_minmax(0,1fr)_2.5rem]">
              <span>No order</span>
              <span>Picker</span>
              <span />
            </div>
            <div className="flex flex-col gap-2.5 sm:gap-2">
              {baris.map((b, i) => {
                const info = infoBaris.get(b.id);
                const pesan = info?.pesan ?? "";
                const isi = b.order.trim();
                const salahOrder = info?.salahOrder ?? false;
                const salahPicker = pesan === "Picker belum dipilih";
                const tombolHapus = (kelas: string) => (
                  <button
                    type="button"
                    aria-label={`Hapus baris ${i + 1}`}
                    disabled={!isi}
                    onClick={() => hapusBaris(b.id)}
                    className={`${kelas} place-items-center rounded-[10px] text-redup ${isi ? "cursor-pointer hover:bg-neutral-100 hover:text-bahaya-teks" : "cursor-default opacity-30"}`}
                  >
                    <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M19 6l-1 14H6L5 6" /><path d="M10 11v6" /><path d="M14 11v6" /></svg>
                  </button>
                );
                return (
                  <div key={b.id} className="rounded-[10px] border border-garis p-3 sm:border-0 sm:p-0">
                    <div className="mb-1.5 flex items-center justify-between sm:hidden">
                      <span className="text-xs font-bold uppercase tracking-wide text-redup">Order {i + 1}</span>
                      {tombolHapus("grid size-8")}
                    </div>
                    <div className="grid gap-2 sm:grid-cols-[11rem_minmax(0,1fr)_2.5rem] sm:items-start">
                      <input
                        value={b.order}
                        onChange={(e) => ubahOrder(b.id, e.target.value)}
                        onPaste={(e) => tempelOrder(e, b.id)}
                        placeholder="2608011234567"
                        inputMode="numeric"
                        autoComplete="off"
                        spellCheck={false}
                        aria-label={`Nomor order baris ${i + 1}`}
                        aria-invalid={salahOrder || undefined}
                        className={`${kontrol} min-w-0 font-mono placeholder:text-neutral-400 ${salahOrder ? "border-bahaya-teks ring-1 ring-bahaya-teks" : ""}`}
                      />
                      <div className="flex min-w-0 flex-col gap-1.5">
                        <span className="text-xs font-semibold text-redup sm:sr-only" aria-hidden="true">Picker</span>
                        <PilihSatuNama jenis="picker" daftar={daftarPicker} nilai={b.picker} onUbah={(v) => ubahPicker(b.id, v)} label={`Picker untuk baris ${i + 1}`} salah={salahPicker} />
                      </div>
                      {tombolHapus("hidden h-11 w-10 sm:grid")}
                    </div>
                    {pesan && <p className="mt-1.5 text-xs font-medium text-bahaya-teks sm:pl-[11.5rem]">{pesan}</p>}
                  </div>
                );
              })}
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-2">
              <button
                type="button"
                onClick={tambahBaris}
                disabled={!bisaTambahBaris}
                className="inline-flex min-h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-garis-tebal bg-white px-3.5 text-sm font-semibold hover:bg-neutral-100 disabled:cursor-default disabled:opacity-40 sm:w-auto"
              >
                <svg viewBox="0 0 24 24" className="size-[15px]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
                Tambah baris
              </button>
              <span className="w-full text-xs font-medium text-redup sm:w-auto">Baris kosong baru muncul otomatis selama baris terakhir terisi.</span>
            </div>
          </div>
          <div className="mt-3 flex flex-col gap-1.5 text-sm font-semibold text-redup">
            <label htmlFor="isian-sprinter">Sprinter</label>
            <PilihSatuNama id="isian-sprinter" jenis="sprinter" daftar={sprinterAktif} nilai={sprinter} onUbah={setSprinter} />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-[10px] bg-neutral-50 px-3 py-2.5 text-sm">
            <span><b className="font-mono">{orders.length}</b> order</span>
            <span>Surat jalan: <b className="font-mono">{sjBerikut}</b></span>
            {orders.length > MAKS_ORDER && <span className="font-semibold text-merek-teks">Maksimal 100 order</span>}
            {tidakValid.length > 0 && <span className="font-semibold text-merek-teks">Tidak valid: {tidakValid.slice(0, 5).join(", ")}{tidakValid.length > 5 ? "..." : ""}</span>}
            {ganda.length > 0 && <span className="font-semibold text-merek-teks">Ganda: {[...new Set(ganda)].join(", ")}</span>}
            {orders.length > 0 && tanpaPicker > 0 && <span className="font-semibold text-merek-teks">{tanpaPicker} nopes belum ada picker</span>}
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
          <TabelRiwayat riwayat={riwayat} onEdit={setEdit} onCetak={bukaUlang} />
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
          onSelesai={(orders) => {
            const sj = edit.sj;
            setEdit(null);
            void muat();
            segarkanData();
            // Nopes yang ditambah lewat Edit (dan SJ yang jamnya diisi admin) belum
            // pernah diambil dari Ginee. Ambil di latar seperti sesudah Input Order;
            // order yang datanya sudah lengkap dilewati server.
            const pesan = `${sj} tersimpan.`;
            setHasil({ jenis: "ok", teks: `${pesan} Mengambil data Ginee...` });
            api
              .kirimJson<{ item: DetailSj["item"]; kurang: string[] }>("/api/admin/order/ginee", { orders })
              .then((g) => {
                setHasil({ jenis: "ok", teks: g.kurang.length ? `${pesan} Data Ginee belum lengkap untuk ${g.kurang.join(", ")}. Buka Edit lalu Simpan lagi nanti untuk mencoba ulang.` : pesan });
                segarkanData();
              })
              .catch((e: unknown) => setHasil({ jenis: "err", teks: `${pesan} Data Ginee belum terambil (${e instanceof Error ? e.message : "galat"}). Buka Edit lalu Simpan lagi untuk mencoba ulang.` }));
          }}
        />
      )}
      <AreaCetak detail={cetak} ukuran={ukuran} />
    </div>
  );
}
