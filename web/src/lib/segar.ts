import { useEffect, useRef } from "react";

/**
 * Jeda polling halaman Input Order dan Sprinter. Server menyimpan cache papan
 * 4 detik, jadi berapa pun HP yang membuka halaman, satu instance server paling
 * banyak membaca Google Sheets sekitar 15 kali per menit untuk polling ini.
 */
export const JEDA_SEGAR = 10000;

/**
 * Muat ulang data secara berkala selama tab terlihat, langsung muat saat tab
 * kembali terlihat / jendela difokus / koneksi kembali, dan berhenti saat tab
 * disembunyikan. Tidak menumpuk permintaan bila yang sebelumnya belum selesai.
 */
export function useSegarOtomatis(muat: () => Promise<unknown>, aktif = true, jeda = JEDA_SEGAR) {
  const muatRef = useRef(muat);
  useEffect(() => {
    muatRef.current = muat;
  });

  useEffect(() => {
    if (!aktif) return;
    let jalan = false;
    let mulai = 0;
    const tarik = async (paksa = false) => {
      if (jalan || (!paksa && document.hidden)) return;
      jalan = true;
      mulai = Date.now();
      try {
        await muatRef.current();
      } catch {
        // galat sudah ditampilkan oleh fungsi muat
      } finally {
        jalan = false;
      }
    };
    const terlihat = () => {
      if (!document.hidden && Date.now() - mulai > 2000) void tarik();
    };
    void tarik(true);
    const t = setInterval(() => void tarik(), jeda);
    document.addEventListener("visibilitychange", terlihat);
    window.addEventListener("focus", terlihat);
    window.addEventListener("online", terlihat);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", terlihat);
      window.removeEventListener("focus", terlihat);
      window.removeEventListener("online", terlihat);
    };
  }, [aktif, jeda]);
}
