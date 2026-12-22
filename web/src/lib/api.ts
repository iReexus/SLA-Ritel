export type Baris = Record<string, string>;

export class GalatApi extends Error {
  status: number;

  constructor(status: number, pesan: string) {
    super(pesan);
    this.status = status;
  }
}

interface Balasan<T> {
  success: boolean;
  data: T | null;
  error: string | null;
}

async function kirim<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { credentials: "same-origin", ...init });
  } catch {
    throw new GalatApi(0, "Server tidak terjangkau. Periksa koneksi.");
  }
  const isi = (await res.json().catch(() => null)) as Balasan<T> | null;
  if (!res.ok || !isi?.success) throw new GalatApi(res.status, isi?.error ?? `Permintaan gagal (${res.status})`);
  return isi.data as T;
}

export const api = {
  ambil: <T>(url: string) => kirim<T>(url),
  kirimJson: <T>(url: string, badan: unknown) =>
    kirim<T>(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(badan) }),
  unggah: <T>(url: string, form: FormData) => kirim<T>(url, { method: "POST", body: form }),
  /**
   * POST JSON yang tetap jalan walau layar HP dikunci / tab disembunyikan (keepalive),
   * dan menyerah setelah `batasMs` supaya tidak menggantung saat sinyal hilang.
   * Gagal jaringan / waktu habis dilempar sebagai GalatApi status 0.
   */
  kirimAndal: async <T>(url: string, badan: unknown, batasMs = 20000) => {
    const henti = new AbortController();
    const t = setTimeout(() => henti.abort(), batasMs);
    try {
      return await kirim<T>(url, { method: "POST", keepalive: true, signal: henti.signal, headers: { "content-type": "application/json" }, body: JSON.stringify(badan) });
    } finally {
      clearTimeout(t);
    }
  },
  /** Kirim di latar belakang; tetap terkirim walau halaman ditutup (keepalive). Hasil diabaikan. */
  kirimLatar: (url: string, badan: unknown) => {
    fetch(url, { method: "POST", credentials: "same-origin", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify(badan) }).catch(() => null);
  }
};

export function query(params: Record<string, string | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
  const teks = q.toString();
  return teks ? `?${teks}` : "";
}
