import { lazy, Suspense, type ComponentProps, type ComponentType } from "react";

export const WARNA_TAHAP = ["#2b5a8f", "#e09a22", "#4c8f6c"];

const muatGrafik = () => import("./GrafikIsi");

function tunda<P extends { height?: number }>(Isi: ComponentType<P>) {
  return function GrafikTunda(props: P) {
    return (
      <Suspense fallback={<div style={{ height: props.height ?? 300 }} className="grid place-items-center text-sm text-redup">Memuat grafik...</div>}>
        <Isi {...props} />
      </Suspense>
    );
  };
}

type Modul = Awaited<ReturnType<typeof muatGrafik>>;

export const GrafikPersen = tunda<ComponentProps<Modul["GrafikPersen"]>>(lazy(() => muatGrafik().then((m) => ({ default: m.GrafikPersen }))));
export const GrafikVolumeRata = tunda<ComponentProps<Modul["GrafikVolumeRata"]>>(lazy(() => muatGrafik().then((m) => ({ default: m.GrafikVolumeRata }))));
export const GrafikTahap = tunda<ComponentProps<Modul["GrafikTahap"]>>(lazy(() => muatGrafik().then((m) => ({ default: m.GrafikTahap }))));
export const GrafikBanding = tunda<ComponentProps<Modul["GrafikBanding"]>>(lazy(() => muatGrafik().then((m) => ({ default: m.GrafikBanding }))));
