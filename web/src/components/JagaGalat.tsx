import { Component, type ReactNode } from "react";
import { Tombol } from "./ui";

export class JagaGalat extends Component<{ children: ReactNode }, { galat: boolean }> {
  state = { galat: false };

  static getDerivedStateFromError() {
    return { galat: true };
  }

  componentDidCatch(e: unknown) {
    console.error("[halaman]", e);
  }

  render() {
    if (!this.state.galat) return this.props.children;
    return (
      <div role="alert" className="mx-auto max-w-md rounded-xl border border-garis bg-white p-5">
        <h2 className="text-lg font-semibold">Halaman gagal ditampilkan</h2>
        <p className="mb-4 mt-1 text-sm text-redup">Muat ulang untuk mengambil versi terbaru. Data yang sudah tersimpan tidak hilang.</p>
        <Tombol varian="utama" onClick={() => location.reload()}>Muat ulang</Tombol>
      </div>
    );
  }
}
