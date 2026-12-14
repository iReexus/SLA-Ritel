import { useState, type FormEvent } from "react";
import { Tombol } from "../components/ui";
import { api } from "../lib/api";

export function Login() {
  const [pin, setPin] = useState("");
  const [galat, setGalat] = useState("");
  const [kirim, setKirim] = useState(false);

  const masuk = async (e: FormEvent) => {
    e.preventDefault();
    setKirim(true);
    setGalat("");
    try {
      await api.kirimJson("/api/masuk", { pin });
      location.reload();
    } catch (err) {
      setGalat(err instanceof Error ? err.message : "Gagal masuk");
      setPin("");
    } finally {
      setKirim(false);
    }
  };

  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <form onSubmit={masuk} className="w-full max-w-sm rounded-2xl border border-garis bg-white p-7">
        <img src="/logo.png" alt="Logo CRA" width={56} height={56} className="size-14" />
        <h1 className="mt-4 text-2xl font-bold tracking-tight">SLA Pengiriman Ritel</h1>
        <p className="mb-6 text-sm text-redup">Honda Cengkareng. Masuk dengan PIN admin atau viewer.</p>
        <label className="flex flex-col gap-1.5 text-sm font-semibold text-redup">
          PIN
          <input
            type="password"
            inputMode="numeric"
            autoComplete="current-password"
            autoFocus
            required
            pattern="\d{4,12}"
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
            className="min-h-14 w-full rounded-[10px] border-2 border-teks px-4 text-center font-mono text-2xl tracking-[0.4em]"
          />
        </label>
        {galat && <p role="alert" className="mt-3 text-sm font-medium text-bahaya-teks">{galat}</p>}
        <Tombol varian="utama" besar type="submit" disabled={kirim || pin.length < 4} className="mt-5 w-full">
          {kirim ? "Memeriksa..." : "Masuk"}
        </Tombol>
        <a href="/sprinter" className="mt-4 block text-center text-sm font-semibold text-merek-teks underline">Halaman sprinter</a>
      </form>
    </main>
  );
}
