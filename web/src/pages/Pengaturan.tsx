import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Panel } from "../components/Bagian";
import { Pemuat, Tombol } from "../components/ui";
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

export default function Pengaturan() {
  const [sprinter, setSprinter] = useState<Sprinter[] | null>(null);
  const [info, setInfo] = useState<{ jenis: "ok" | "err"; teks: string } | null>(null);
  const [pinBaru, setPinBaru] = useState<{ nama: string; pin: string } | null>(null);
  const [sibuk, setSibuk] = useState("");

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
    if (!confirm(`Reset PIN ${s.nama}? PIN lama langsung tidak berlaku.`)) return;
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

  return (
    <div className="flex flex-col gap-4">
      <Panel judul="Akun sprinter" keterangan="Nonaktifkan sprinter yang sudah tidak bertugas. Reset PIN menghasilkan PIN 4 digit baru.">
        {!sprinter ? <Pemuat /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-redup">
                <tr><th className="py-2 pr-3">Nama</th><th className="py-2 pr-3">No HP</th><th className="py-2 pr-3">Terakhir login</th><th className="py-2 pr-3">Status</th><th className="py-2" /></tr>
              </thead>
              <tbody>
                {sprinter.map((s) => (
                  <tr key={s.nama} className="border-t border-garis">
                    <td className="py-2 pr-3 font-semibold">{s.nama}{s.pinBawaan && <span className="ml-2 rounded-full bg-waspada-muda px-2 py-0.5 text-xs font-bold text-waspada">PIN bawaan</span>}</td>
                    <td className="py-2 pr-3 font-mono">{s.hp || "-"}</td>
                    <td className="py-2 pr-3 text-redup">{s.login || "Belum pernah"}</td>
                    <td className="py-2 pr-3">{s.aktif ? <span className="font-semibold text-ok-teks">Aktif</span> : <span className="text-redup">Nonaktif</span>}</td>
                    <td className="py-2 text-right whitespace-nowrap">
                      <button type="button" disabled={sibuk === s.nama} onClick={() => ubahAktif(s)} className="mr-2 min-h-9 cursor-pointer rounded-lg border border-garis-tebal px-3 text-xs font-semibold hover:bg-neutral-100 disabled:opacity-50">{s.aktif ? "Nonaktifkan" : "Aktifkan"}</button>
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
      </Panel>
      <TokenGinee />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <FormPin judul="PIN admin" keterangan="Dipakai untuk Input Order, Upload WMS, dan Pengaturan." url="/api/admin/pin" pakaiLama />
        <FormPin judul="PIN viewer" keterangan="Akses lihat-saja ke dashboard (tanpa Input Order)." url="/api/admin/pin-viewer" pakaiLama={false} />
      </div>
    </div>
  );
}
