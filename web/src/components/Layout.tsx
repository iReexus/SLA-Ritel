import { useEffect, useRef, useState, type ReactNode } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { api } from "../lib/api";
import { segarkanData } from "../lib/data";
import { useGulirHalus } from "../lib/gerak";
import { izinNotif, matikanNotif, nyalakanNotif, sudahDiklik, tesNotif, tutupKotak, useKotakNotif, useNotifAktif, usePantauSampai } from "../lib/notif";
import type { Pengguna } from "../lib/tipe";

const MENU = [
  { ke: "/ringkasan", label: "Ringkasan" },
  { ke: "/perbandingan", label: "Perbandingan" },
  { ke: "/picker", label: "Kinerja Picker" },
  { ke: "/kinerja-sprinter", label: "Kinerja Sprinter" },
  { ke: "/laporan", label: "Laporan Harian" },
  { ke: "/input", label: "Input Order", admin: true },
  { ke: "/pengaturan", label: "Pengaturan", admin: true }
];

export function menuUntuk(peran: string) {
  return MENU.filter((m) => !m.admin || peran === "admin");
}

function Ikon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

const tombolAtas = "inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-[10px] border border-garis-tebal bg-white px-3 text-sm font-semibold transition-colors duration-150 hover:bg-neutral-100 disabled:opacity-60";

export function Layout({ pengguna }: { pengguna: Pengguna }) {
  const progres = useRef<HTMLDivElement>(null);
  const berkas = useRef<HTMLInputElement>(null);
  const [info, setInfo] = useState<{ jenis: "ok" | "err"; teks: ReactNode } | null>(null);
  const [unggah, setUnggah] = useState(false);
  const menu = useRef<HTMLElement>(null);
  const { pathname } = useLocation();
  useGulirHalus(progres);
  const admin = pengguna.peran === "admin";
  const notifAktif = useNotifAktif();
  usePantauSampai(admin);

  const kotakNotif = useKotakNotif();
  const izin = izinNotif();
  const hanyaHalaman = notifAktif && izin !== "granted";
  const [diklik, setDiklik] = useState(sudahDiklik);
  useEffect(() => {
    if (diklik) return;
    const tandai = () => setDiklik(true);
    window.addEventListener("pointerdown", tandai, { once: true });
    window.addEventListener("keydown", tandai, { once: true });
    return () => {
      window.removeEventListener("pointerdown", tandai);
      window.removeEventListener("keydown", tandai);
    };
  }, [diklik]);

  const ubahNotif = async () => {
    if (notifAktif) {
      matikanNotif();
      tutupKotak();
      setInfo({ jenis: "ok", teks: "Notifikasi sampai toko/gudang dimatikan." });
      return;
    }
    const h = await nyalakanNotif();
    if (h === "aktif") setInfo({ jenis: "ok", teks: "Notifikasi aktif. Biarkan tab ini tetap terbuka (boleh di belakang). Kalau notifikasi Windows tidak muncul, kotak di kanan bawah halaman ini tetap muncul dengan suara." });
    else if (h === "ditolak")
      setInfo({ jenis: "err", teks: "Notifikasi aktif di halaman ini saja (kotak + suara). Notifikasi Windows belum diizinkan: klik ikon di kiri alamat web > Notifikasi > Izinkan, lalu muat ulang." });
    else setInfo({ jenis: "err", teks: "Browser ini tidak mendukung notifikasi Windows. Notifikasi tetap tampil di halaman ini (kotak + suara)." });
  };

  useEffect(() => {
    menu.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [pathname]);

  const kirimWms = async (file: File) => {
    setUnggah(true);
    setInfo(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const h = await api.unggah<{ ditambahkan: number; dobel: number; baris: number }>("/api/wms", form);
      setInfo({ jenis: "ok", teks: `Upload WMS selesai: ${h.ditambahkan} order baru ditambahkan, ${h.dobel} order sudah ada (${h.baris} baris dibaca).` });
    } catch (e) {
      setInfo({ jenis: "err", teks: e instanceof Error ? e.message : "Upload gagal" });
    } finally {
      setUnggah(false);
      if (berkas.current) berkas.current.value = "";
    }
  };

  const keluar = async () => {
    await api.kirimJson("/api/keluar", {}).catch(() => null);
    location.href = "/";
  };

  return (
    <div className="min-h-dvh">
      <div ref={progres} className="fixed inset-x-0 top-0 z-50 h-0.5 origin-left scale-x-0 bg-merek" aria-hidden="true" />
      <header className="sticky top-0 z-40 border-b border-garis bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-2 px-4 pt-3 sm:px-6">
          <img src="/logo.png" alt="Logo CRA" width={40} height={40} className="size-10" />
          <div className="mr-auto min-w-0 leading-tight">
            <p className="text-[17px] font-bold tracking-tight">SLA Pengiriman Ritel</p>
            <p className="text-xs text-redup">Honda Cengkareng</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {pengguna.peran === "admin" && (
              <>
                <input ref={berkas} type="file" accept=".xlsx,.xls" className="hidden" onChange={(e) => e.target.files?.[0] && kirimWms(e.target.files[0])} />
                <button type="button" className={tombolAtas} disabled={unggah} aria-label="Upload Excel WMS" onClick={() => berkas.current?.click()}>
                  <Ikon d="M12 16V4m0 0-4 4m4-4 4 4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
                  <span className="hidden sm:inline">{unggah ? "Mengunggah..." : "Upload Excel WMS"}</span>
                </button>
              </>
            )}
            {admin && (
              <>
                <button type="button" className={`${tombolAtas} ${notifAktif ? "border-merek bg-merek-muda text-merek-teks hover:bg-merek-muda" : ""}`} aria-pressed={notifAktif} aria-label={notifAktif ? "Matikan notifikasi sampai toko dan gudang" : "Nyalakan notifikasi sampai toko dan gudang"} title={hanyaHalaman ? "Notifikasi Windows belum diizinkan; notifikasi tampil di halaman ini saja" : "Notifikasi bersuara saat surat jalan sampai toko atau sampai gudang"} onClick={ubahNotif}>
                  <Ikon d={notifAktif ? "M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0" : "M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0M3 3l18 18"} />
                  <span className="hidden sm:inline">{!notifAktif ? "Notifikasi" : hanyaHalaman ? "Notifikasi nyala (di halaman)" : "Notifikasi nyala"}</span>
                </button>
                {notifAktif && (
                  <button type="button" className={tombolAtas} onClick={tesNotif} title="Bunyikan contoh notifikasi">
                    Tes
                  </button>
                )}
              </>
            )}
            <button type="button" className={tombolAtas} aria-label="Muat ulang" onClick={segarkanData}>
              <Ikon d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" />
              <span className="hidden sm:inline">Muat ulang</span>
            </button>
            <span className="hidden rounded-full bg-neutral-100 sm:inline px-3 py-1 text-xs font-bold uppercase tracking-wide text-redup">{pengguna.peran}</span>
            <button type="button" className={tombolAtas} aria-label="Keluar" onClick={keluar}>
              <Ikon d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H3" />
              <span className="hidden sm:inline">Keluar</span>
            </button>
          </div>
          <nav ref={menu} aria-label="Menu utama" className="-mb-px flex w-full gap-1 overflow-x-auto [scrollbar-width:none]">
            {menuUntuk(pengguna.peran).map((m) => (
              <NavLink
                key={m.ke}
                to={m.ke}
                className={({ isActive }) =>
                  `whitespace-nowrap border-b-[3px] px-3 py-2.5 text-sm font-semibold transition-colors duration-150 ${
                    isActive ? "border-merek text-teks" : "border-transparent text-redup hover:text-teks"
                  }`
                }
              >
                {m.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {info && (
          <div role={info.jenis === "err" ? "alert" : "status"} className={`mb-4 flex items-start justify-between gap-3 rounded-[10px] border px-4 py-3 font-medium ${info.jenis === "ok" ? "border-[#a7d7b5] bg-ok-muda text-ok-teks" : "border-[#f1b8b4] bg-bahaya-muda text-bahaya-teks"}`}>
            <span>{info.teks}</span>
            <button type="button" className="cursor-pointer text-sm underline" onClick={() => setInfo(null)}>Tutup</button>
          </div>
        )}
        {admin && notifAktif && !diklik && (
          <p role="status" className="mb-4 rounded-[10px] border border-[#efd2a8] bg-waspada-muda px-4 py-3 text-sm font-medium text-waspada">
            Suara notifikasi belum aktif. Klik di mana saja di halaman ini sekali (Chrome memblokir suara sampai halaman diklik setelah dimuat ulang).
          </p>
        )}
        <Outlet />
      </main>
      {kotakNotif.length > 0 && (
        <div role="status" aria-live="polite" className="fixed bottom-4 right-4 z-50 flex w-[min(360px,calc(100vw-2rem))] flex-col gap-2">
          {kotakNotif.map((k) => (
            <div key={k.id} className={`flex items-start gap-3 rounded-xl border bg-white px-4 py-3 shadow-lg ${k.jenis === "gudang" ? "border-[#a7d7b5]" : "border-merek"}`}>
              <span className={`mt-1 size-2.5 flex-none rounded-full ${k.jenis === "gudang" ? "bg-ok-teks" : "bg-merek"}`} aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="font-mono text-sm font-bold">{k.judul}</p>
                <p className="text-sm text-redup">{k.isi}</p>
              </div>
              <button type="button" className="cursor-pointer text-sm font-semibold text-redup underline hover:text-teks" onClick={() => tutupKotak(k.id)}>Tutup</button>
            </div>
          ))}
          {kotakNotif.length > 1 && (
            <button type="button" className="self-end cursor-pointer rounded-[10px] border border-garis-tebal bg-white px-3 py-1.5 text-sm font-semibold shadow hover:bg-neutral-100" onClick={() => tutupKotak()}>Tutup semua</button>
          )}
        </div>
      )}
    </div>
  );
}
