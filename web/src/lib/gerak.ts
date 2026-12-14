import { useEffect, type RefObject } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { animate } from "motion";
import Lenis from "lenis";

gsap.registerPlugin(ScrollTrigger);

export const kurangiGerak = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function useGulirHalus(progres: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    if (kurangiGerak()) return;
    const lenis = new Lenis({ autoRaf: false });
    lenis.on("scroll", ScrollTrigger.update);
    const detak = (waktu: number) => lenis.raf(waktu * 1000);
    gsap.ticker.add(detak);
    gsap.ticker.lagSmoothing(0);
    const garis = progres.current
      ? gsap.to(progres.current, {
          scaleX: 1,
          ease: "none",
          scrollTrigger: { trigger: document.body, start: "top top", end: "bottom bottom", scrub: true }
        })
      : null;
    return () => {
      garis?.scrollTrigger?.kill();
      garis?.kill();
      gsap.ticker.remove(detak);
      lenis.destroy();
    };
  }, [progres]);
}

export function munculkan(el: Element, jeda = 0) {
  if (kurangiGerak()) return;
  animate(el, { opacity: [0, 1], transform: ["translateY(16px)", "translateY(0)"] }, { duration: 0.45, delay: jeda });
}

export function segarkanGulir() {
  ScrollTrigger.refresh();
}
