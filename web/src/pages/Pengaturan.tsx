import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Panel } from "../components/Bagian";
import { Segmen } from "../components/Periode";
import { Pemuat, Tombol, useKonfirmasi } from "../components/ui";
import { api } from "../lib/api";

interface Sprinter {
  nama: string;
  aktif: boolean;
  hp: string;
  login: string;
  pinBawaan: boolean;
}

const kontrol = "min-h-11 w-full rounded-[10px] border border-garis-tebal bg-white px-3 py-2 text-base focus-visible:border-teks";

function Info({ isi }: { isi: { jenis: "ok" | "err"; teks: string } | null }) {
  if (!isi) return null;
  return <p role={isi.jenis === "err" ? "alert" : "status"} className={`mt-3 rounded-[10px] border px-4 py-2.5 text-sm font-medium ${isi.jenis === "ok" ? "border-[#a7d7b5] bg-ok-muda text-ok-teks" : "border-[#f1b8b4] bg-bahaya-muda text-bahaya-teks"}`}>{isi.teks}</p>;
}

function FormPin({ judul, keterangan, url, pakaiLama }: { judul: string; keterangan: string; url: string; pakaiLama: boolean }) {
  const [lama, setLama] = useState("");
  const [baru, setBaru] = useState("");
  const [ulang, setUlang] = useState("");
  const [info, setInfo] = useState<{ jenis: "ok" | "err"; teks: string } | null>(null);
  const [kirim, setKirim] = useState(false);
  const simpan = async (e: FormEvent) => {
    e.preventDefault();
    if (baru !== ulang) return setInfo({ jenis: "err", teks: "Konfirmasi PIN tidak sama" });
    setKirim(true);
    try {
      await api.kirimJson(url, { lama, baru });
      setInfo({ jenis: "ok", teks: "PIN tersimpan" });
      setLama("");
      setBaru("");
      setUlang("");
    } catch (err) {
      setInfo({ jenis: "err", teks: err instanceof Error ? err.message : "Gagal menyimpan" });
    } finally {
      setKirim(false);
    }
  };
  return (
    <Panel judul={judul} keterangan={keterangan}>
      <form onSubmit={simpan} className="grid gap-3 sm:grid-cols-3">
        {pakaiLama && (
          <label className="flex flex-col gap-1.5 text-sm font-semibold text-redup">PIN lama
            <input type="password" inputMode="numeric" autoComplete="current-password" className={kontrol} value={lama} onChange={(e) => setLama(e.target.value)} required />
          </label>
        )}
        <label className="flex flex-col gap-1.5 text-sm font-semibold text-redup">PIN baru (6-12 digit)
          <input type="password" inputMode="numeric" autoComplete="new-password" pattern="\d{6,12}" className={kontrol} value={baru} onChange={(e) => setBaru(e.target.value)} required />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold text-redup">Ulangi PIN baru
          <input type="password" inputMode="numeric" autoComplete="new-password" pattern="\d{6,12}" className={kontrol} value={ulang} onChange={(e) => setUlang(e.target.value)} required />
        </label>
        <div className="flex items-end sm:col-span-3">
          <Tombol varian="utama" type="submit" disabled={kirim}>{kirim ? "Menyimpan..." : "Simpan PIN"}</Tombol>
        </div>
      </form>
      <Info isi={info} />
    </Panel>
  );
}

interface StatusGinee {
  ada: boolean;
  kedaluwarsa: string | null;
  berlaku: boolean;
}

function TokenGinee() {
  const [status, setStatus] = useState<StatusGinee | null>(null);
  const [token, setToken] = useState("");
  const [info, setInfo] = useState<{ jenis: "ok" | "err"; teks: string } | null>(null);
  const [kirim, setKirim] = useState(false);
  useEffect(() => {
    api.ambil<StatusGinee>("/api/admin/ginee").then(setStatus).catch((e: unknown) => setInfo({ jenis: "err", teks: e instanceof Error ? e.message : "Gagal memuat" }));
  }, []);
  const simpan = async (e: FormEvent) => {
    e.preventDefault();
    setKirim(true);
    try {
      setStatus(await api.kirimJson<StatusGinee>("/api/admin/ginee", { token }));
      setToken("");
      setInfo({ jenis: "ok", teks: "Token Ginee tersimpan dan sudah diuji" });
    } catch (err) {
      setInfo({ jenis: "err", teks: err instanceof Error ? err.message : "Gagal menyimpan" });
    } finally {
      setKirim(false);
    }
  };
  const sampai = status?.kedaluwarsa ? new Date(status.kedaluwarsa).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }) : "";
  return (
    <Panel judul="Token Ginee" keterangan="Dipakai untuk mengisi Konsumen, Jam Masuk WMS, Jam Selesai Proses, dan Data_SKU otomatis. Ambil dari ginee.com: DevTools > Application > Cookies > _iam_token.">
      <p className="mb-3 text-sm">
        {!status ? "Memuat status..." : !status.ada ? <span className="font-semibold text-merek-teks">Belum ada token</span> : status.berlaku ? <>Aktif sampai <b>{sampai}</b></> : <span className="font-semibold text-merek-teks">Kedaluwarsa sejak {sampai}, ganti dengan token baru</span>}
      </p>
      <form onSubmit={simpan} className="flex flex-wrap gap-2">
        <input type="password" autoComplete="off" spellCheck={false} className={`${kontrol} flex-1 font-mono`} value={token} onChange={(e) => setToken(e.target.value)} placeholder="Tempel token _iam_token" aria-label="Token Ginee" required />
        <Tombol varian="utama" type="submit" disabled={kirim || !token.trim()}>{kirim ? "Menguji..." : "Simpan token"}</Tombol>
      </form>
      <Info isi={info} />
    </Panel>
  );
}

function DaftarPicker() {
  const [daftar, setDaftar] = useState<string[] | null>(null);
  const [nama, setNama] = useState("");
  const [edit, setEdit] = useState<{ lama: string; baru: string } | null>(null);
  const [info, setInfo] = useState<{ jenis: "ok" | "err"; teks: string } | null>(null);
  const [kirim, setKirim] = useState(false);
  const [tanyakan, dialog] = useKonfirmasi();
  useEffect(() => {
    api.ambil<string[]>("/api/admin/picker").then(setDaftar).catch((e: unknown) => setInfo({ jenis: "err", teks: e instanceof Error ? e.message : "Gagal memuat" }));
  }, []);
  const ubah = async (target: string, hapus: boolean, baru?: string) => {
    if (baru !== undefined && baru.trim().toUpperCase() === target) return setEdit(null);
    if (hapus && !(await tanyakan("Hapus picker?", `${target} akan dihapus dari daftar picker. Data SLA lama tidak berubah.`, "Hapus"))) return;
    setKirim(true);
    try {
      setDaftar(await api.kirimJson<string[]>("/api/admin/picker", { nama: target, hapus, baru }));
      setInfo({ jenis: "ok", teks: baru ? `${target} diganti menjadi ${baru.toUpperCase()}` : hapus ? `${target} dihapus` : `${target.toUpperCase()} ditambahkan` });
      if (baru) setEdit(null);
      else if (!hapus) setNama("");
    } catch (e) {
      setInfo({ jenis: "err", teks: e instanceof Error ? e.message : "Gagal menyimpan" });
    } finally {
      setKirim(false);
    }
  };
  return (
    <Panel judul="Nama picker" keterangan="Daftar pilihan picker di Input Order. Tersimpan di tab Master_Picker.">
      <form onSubmit={(e) => { e.preventDefault(); ubah(nama, false); }} className="mb-3 flex flex-wrap gap-2">
        <input className={`${kontrol} flex-1 uppercase`} value={nama} onChange={(e) => setNama(e.target.value)} placeholder="Nama picker baru" aria-label="Nama picker baru" maxLength={30} required />
        <Tombol varian="utama" type="submit" disabled={kirim || !nama.trim()}>Tambah picker</Tombol>
      </form>
      {!daftar ? <Pemuat /> : !daftar.length ? <p className="text-sm text-redup">Belum ada picker</p> : (
        <ul className="flex flex-wrap gap-2">
          {daftar.map((n) => edit?.lama === n ? (
            <li key={n}>
              <form onSubmit={(e) => { e.preventDefault(); ubah(n, false, edit.baru); }} className="flex items-center gap-1 rounded-full border-2 border-teks py-0.5 pl-3 pr-1">
                <input autoFocus className="w-36 bg-transparent text-sm font-semibold uppercase outline-none" value={edit.baru} onChange={(e) => setEdit({ lama: n, baru: e.target.value })} aria-label={`Nama baru untuk ${n}`} maxLength={30} required />
                <button type="submit" disabled={kirim || !edit.baru.trim()} className="min-h-7 cursor-pointer rounded-full bg-teks px-3 text-xs font-semibold text-white disabled:opacity-50">Simpan</button>
                <button type="button" onClick={() => setEdit(null)} className="min-h-7 cursor-pointer rounded-full px-2 text-xs font-semibold text-redup hover:bg-neutral-100">Batal</button>
              </form>
            </li>
          ) : (
            <li key={n} className="flex items-center gap-1 rounded-full border border-garis-tebal py-1 pl-3 pr-1 text-sm font-semibold">
              {n}
              <button type="button" disabled={kirim} onClick={() => setEdit({ lama: n, baru: n })} aria-label={`Ubah ${n}`} className="grid size-7 cursor-pointer place-items-center rounded-full text-redup hover:bg-neutral-100 hover:text-teks disabled:opacity-50">
                <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z" /></svg>
              </button>
              <button type="button" disabled={kirim} onClick={() => ubah(n, true)} aria-label={`Hapus ${n}`} className="grid size-7 cursor-pointer place-items-center rounded-full text-redup hover:bg-bahaya-muda hover:text-bahaya-teks disabled:opacity-50">
                <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
              </button>
            </li>
          ))}
        </ul>
      )}
      <Info isi={info} />
      {dialog}
    </Panel>
  );
}

export default function Pengaturan() {
  const [sprinter, setSprinter] = useState<Sprinter[] | null>(null);
  const [info, setInfo] = useState<{ jenis: "ok" | "err"; teks: string } | null>(null);
  const [pinBaru, setPinBaru] = useState<{ nama: string; pin: string } | null>(null);
  const [sibuk, setSibuk] = useState("");
  const [namaBaru, setNamaBaru] = useState("");
  const [tanyakan, dialog] = useKonfirmasi();
  const [tab, setTab] = useState<"sprinter" | "picker">("sprinter");
  const [ubahan, setUbahan] = useState<{ nama: string; baru: string; hp: string } | null>(null);

  const muat = useCallback(() => {
    api.ambil<{ sprinter: Sprinter[] }>("/api/admin/ringkas").then((d) => setSprinter(d.sprinter)).catch((e: unknown) => setInfo({ jenis: "err", teks: e instanceof Error ? e.message : "Gagal memuat" }));
  }, []);
  useEffect(muat, [muat]);

  const ubahAktif = async (s: Sprinter) => {
    setSibuk(s.nama);
    try {
      await api.kirimJson("/api/admin/sprinter/aktif", { nama: s.nama, aktif: !s.aktif });
      setInfo({ jenis: "ok", teks: `${s.nama} sekarang ${s.aktif ? "nonaktif" : "aktif"}` });
      muat();
    } catch (e) {
      setInfo({ jenis: "err", teks: e instanceof Error ? e.message : "Gagal mengubah" });
    } finally {
      setSibuk("");
    }
  };

  const reset = async (s: Sprinter) => {
    if (!(await tanyakan(`Reset PIN ${s.nama}?`, "PIN lama langsung tidak berlaku. PIN baru ditampilkan sekali.", "Reset PIN"))) return;
    setSibuk(s.nama);
    try {
      setPinBaru(await api.kirimJson<{ nama: string; pin: string }>("/api/admin/sprinter/reset", { nama: s.nama }));
      muat();
    } catch (e) {
      setInfo({ jenis: "err", teks: e instanceof Error ? e.message : "Gagal reset" });
    } finally {
      setSibuk("");
    }
  };

  const tambah = async (e: FormEvent) => {
    e.preventDefault();
    setSibuk("+");
    try {
      setPinBaru(await api.kirimJson<{ nama: string; pin: string }>("/api/admin/sprinter/tambah", { nama: namaBaru }));
      setNamaBaru("");
      setInfo(null);
      muat();
    } catch (err) {
      setInfo({ jenis: "err", teks: err instanceof Error ? err.message : "Gagal menambah" });
    } finally {
      setSibuk("");
    }
  };

  const simpanUbahan = async (e: FormEvent) => {
    e.preventDefault();
    if (!ubahan) return;
    setSibuk(ubahan.nama);
    try {
      const r = await api.kirimJson<{ nama: string; pin: string | null }>("/api/admin/sprinter/ubah", ubahan);
      if (r.pin) setPinBaru({ nama: r.nama, pin: r.pin });
      setInfo({ jenis: "ok", teks: `Data ${r.nama} tersimpan` });
      setUbahan(null);
      muat();
    } catch (err) {
      setInfo({ jenis: "err", teks: err instanceof Error ? err.message : "Gagal menyimpan" });
    } finally {
      setSibuk("");
    }
  };

  const hapus = async (s: Sprinter) => {
    if (!(await tanyakan(`Hapus sprinter ${s.nama}?`, "Akunnya tidak bisa login lagi. Riwayat surat jalan tetap tersimpan.", "Hapus"))) return;
    setSibuk(s.nama);
    try {
      await api.kirimJson("/api/admin/sprinter/hapus", { nama: s.nama });
      setInfo({ jenis: "ok", teks: `${s.nama} dihapus` });
      muat();
    } catch (e) {
      setInfo({ jenis: "err", teks: e instanceof Error ? e.message : "Gagal menghapus" });
    } finally {
      setSibuk("");
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <Segmen label="Kelola data" nilai={tab} onUbah={setTab} opsi={[{ nilai: "sprinter", label: "Sprinter" }, { nilai: "picker", label: "Picker" }]} />
      {tab === "picker" ? <DaftarPicker /> : <Panel judul="Akun sprinter" keterangan="Klik status untuk aktif/nonaktif. Hapus ada di menu Ubah. Sprinter baru dan Reset PIN mendapat PIN 4 digit.">
        <form onSubmit={tambah} className="mb-3 flex flex-wrap gap-2">
          <input className={`${kontrol} flex-1 uppercase`} value={namaBaru} onChange={(e) => setNamaBaru(e.target.value)} placeholder="Nama sprinter baru" aria-label="Nama sprinter baru" maxLength={30} required />
          <Tombol varian="utama" type="submit" disabled={sibuk === "+" || !namaBaru.trim()}>{sibuk === "+" ? "Menyimpan..." : "Tambah sprinter"}</Tombol>
        </form>
        {!sprinter ? <Pemuat /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-redup">
                <tr><th className="py-2 pr-3">Nama</th><th className="py-2 pr-3">No HP</th><th className="py-2 pr-3">Terakhir login</th><th className="py-2 pr-3">Status</th><th className="py-2" /></tr>
              </thead>
              <tbody>
                {sprinter.map((s) => ubahan?.nama === s.nama ? (
                  <tr key={s.nama} className="border-t border-garis">
                    <td className="py-2 pr-3"><input form="form-ubah-sprinter" autoFocus className={`${kontrol} uppercase`} value={ubahan.baru} onChange={(e) => setUbahan({ ...ubahan, baru: e.target.value })} aria-label="Nama sprinter" maxLength={30} required /></td>
                    <td className="py-2 pr-3"><input form="form-ubah-sprinter" inputMode="tel" className={`${kontrol} font-mono`} value={ubahan.hp} onChange={(e) => setUbahan({ ...ubahan, hp: e.target.value })} aria-label="No HP" maxLength={20} placeholder="08..." /></td>
                    <td colSpan={2} className="py-2 pr-3 text-xs text-redup">{ubahan.baru.trim().toUpperCase() !== s.nama && "Ganti nama membuat PIN baru"}</td>
                    <td className="py-2 text-right whitespace-nowrap">
                      <form id="form-ubah-sprinter" onSubmit={simpanUbahan} className="inline">
                        <button type="submit" disabled={sibuk === s.nama || !ubahan.baru.trim()} className="mr-2 min-h-9 cursor-pointer rounded-lg bg-teks px-3 text-xs font-semibold text-white disabled:opacity-50">{sibuk === s.nama ? "Menyimpan..." : "Simpan"}</button>
                      </form>
                      <button type="button" onClick={() => setUbahan(null)} className="mr-2 min-h-9 cursor-pointer rounded-lg border border-garis-tebal px-3 text-xs font-semibold hover:bg-neutral-100">Batal</button>
                      <button type="button" disabled={sibuk === s.nama} onClick={() => hapus(s)} className="min-h-9 cursor-pointer rounded-lg px-3 text-xs font-semibold text-bahaya-teks hover:bg-bahaya-muda disabled:opacity-50">Hapus sprinter</button>
                    </td>
                  </tr>
                ) : (
                  <tr key={s.nama} className="border-t border-garis">
                    <td className="py-2 pr-3 font-semibold">{s.nama}{s.pinBawaan && <span className="ml-2 rounded-full bg-waspada-muda px-2 py-0.5 text-xs font-bold text-waspada">PIN bawaan</span>}</td>
                    <td className="py-2 pr-3 font-mono">{s.hp || "-"}</td>
                    <td className="py-2 pr-3 text-redup">{s.login || "Belum pernah"}</td>
                    <td className="py-2 pr-3">
                      <button type="button" disabled={sibuk === s.nama} onClick={() => ubahAktif(s)} aria-label={`${s.nama} ${s.aktif ? "aktif, klik untuk nonaktifkan" : "nonaktif, klik untuk aktifkan"}`} title={s.aktif ? "Klik untuk nonaktifkan" : "Klik untuk aktifkan"} className={`inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-semibold disabled:opacity-50 ${s.aktif ? "bg-ok-muda text-ok-teks hover:brightness-95" : "bg-neutral-100 text-redup hover:bg-neutral-200"}`}>
                        <span className={`size-2 rounded-full ${s.aktif ? "bg-ok-teks" : "bg-neutral-400"}`} />{s.aktif ? "Aktif" : "Nonaktif"}
                      </button>
                    </td>
                    <td className="py-2 text-right whitespace-nowrap">
                      <button type="button" disabled={sibuk === s.nama} onClick={() => setUbahan({ nama: s.nama, baru: s.nama, hp: s.hp })} className="mr-2 min-h-9 cursor-pointer rounded-lg border border-garis-tebal px-3 text-xs font-semibold hover:bg-neutral-100 disabled:opacity-50">Ubah</button>
                      <button type="button" disabled={sibuk === s.nama} onClick={() => reset(s)} className="min-h-9 cursor-pointer rounded-lg border border-garis-tebal px-3 text-xs font-semibold hover:bg-neutral-100 disabled:opacity-50">Reset PIN</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Info isi={info} />
        {pinBaru && (
          <div role="status" className="mt-3 rounded-[10px] border-2 border-teks px-4 py-3">
            <p className="text-sm">PIN baru untuk <b>{pinBaru.nama}</b> (catat sekarang, tidak ditampilkan lagi):</p>
            <p className="font-mono text-3xl font-bold tracking-[0.3em]">{pinBaru.pin}</p>
            <button type="button" className="mt-1 cursor-pointer text-sm underline" onClick={() => setPinBaru(null)}>Sembunyikan</button>
          </div>
        )}
      </Panel>}
      {dialog}
      <TokenGinee />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <FormPin judul="PIN admin" keterangan="Dipakai untuk Input Order, Upload WMS, dan Pengaturan." url="/api/admin/pin" pakaiLama />
        <FormPin judul="PIN viewer" keterangan="Akses lihat-saja ke dashboard (tanpa Input Order)." url="/api/admin/pin-viewer" pakaiLama={false} />
      </div>
    </div>
  );
}
