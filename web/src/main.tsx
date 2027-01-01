import { lazy, StrictMode, Suspense, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import "./index.css";
import { JagaGalat } from "./components/JagaGalat";
import { Layout, menuUntuk } from "./components/Layout";
import { Pemuat } from "./components/ui";
import { api, GalatApi } from "./lib/api";
import type { Pengguna } from "./lib/tipe";
import { Login } from "./pages/Login";

const Ringkasan = lazy(() => import("./pages/Ringkasan"));
const Perbandingan = lazy(() => import("./pages/Perbandingan"));
const KinerjaPicker = lazy(() => import("./pages/Kinerja").then((m) => ({ default: m.KinerjaPicker })));
const KinerjaSprinter = lazy(() => import("./pages/Kinerja").then((m) => ({ default: m.KinerjaSprinter })));
const Laporan = lazy(() => import("./pages/Laporan"));
const InputOrder = lazy(() => import("./pages/InputOrder"));
const Pengaturan = lazy(() => import("./pages/Pengaturan"));
const Sprinter = lazy(() => import("./pages/Sprinter"));

const KUNCI_MUAT = "sla:muat-versi";

window.addEventListener("vite:preloadError", (e) => {
  if (Date.now() - Number(sessionStorage.getItem(KUNCI_MUAT)) < 60000) return;
  e.preventDefault();
  sessionStorage.setItem(KUNCI_MUAT, String(Date.now()));
  location.reload();
});

type Status = { tahap: "memuat" } | { tahap: "tamu" } | { tahap: "galat"; pesan: string } | { tahap: "masuk"; pengguna: Pengguna };

function Dasbor() {
  const [status, setStatus] = useState<Status>({ tahap: "memuat" });
  const [percobaan, setPercobaan] = useState(0);

  useEffect(() => {
    if (status.tahap !== "galat") return;
    const t = setTimeout(() => setPercobaan((n) => n + 1), 5000);
    return () => clearTimeout(t);
  }, [status]);

  useEffect(() => {
    api
      .ambil<Pengguna>("/api/saya")
      .then((pengguna) => setStatus({ tahap: "masuk", pengguna }))
      .catch((e: unknown) => {
        if (e instanceof GalatApi && (e.status === 401 || e.status === 403)) setStatus({ tahap: "tamu" });
        else setStatus({ tahap: "galat", pesan: e instanceof Error ? e.message : "Gagal memuat" });
      });
  }, [percobaan]);

  if (status.tahap === "memuat") return <div className="mx-auto max-w-sm p-6"><Pemuat teks="Membuka dashboard..." /></div>;
  if (status.tahap === "galat") return <p role="alert" className="p-6 text-bahaya-teks">{status.pesan} Mencoba lagi otomatis...</p>;
  if (status.tahap === "tamu") return <Login />;

  const admin = status.pengguna.peran === "admin";
  const awal = menuUntuk(status.pengguna.peran)[0].ke;
  return (
    <Routes>
      <Route element={<Layout pengguna={status.pengguna} />}>
        <Route index element={<Navigate to={awal} replace />} />
        <Route path="ringkasan" element={<Ringkasan />} />
        <Route path="perbandingan" element={<Perbandingan />} />
        <Route path="picker" element={<KinerjaPicker />} />
        <Route path="kinerja-sprinter" element={<KinerjaSprinter />} />
        <Route path="laporan" element={<Laporan />} />
        {admin && <Route path="input" element={<InputOrder />} />}
        {admin && <Route path="pengaturan" element={<Pengaturan />} />}
        <Route path="*" element={<Navigate to={awal} replace />} />
      </Route>
    </Routes>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <JagaGalat>
    <BrowserRouter>
      <Suspense fallback={<div className="mx-auto max-w-sm p-6"><Pemuat teks="Memuat halaman..." /></div>}>
        <Routes>
          <Route path="/sprinter" element={<Sprinter />} />
          <Route path="/*" element={<Dasbor />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
    </JagaGalat>
  </StrictMode>
);
