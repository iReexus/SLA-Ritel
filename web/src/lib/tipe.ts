export interface Pengguna {
  nama: string;
  peran: "admin" | "viewer" | string;
}

export interface SuratJalan {
  sj: string;
  tanggal: string;
  keluar: string;
  sprinter: string;
  orders: string[];
  jumlah: number;
  status: string;
  tiba: string;
  kembali: string;
  dibuat: string;
}

export interface ItemSku {
  sku: string;
  nama: string;
  qty: string;
  rak: string;
}
