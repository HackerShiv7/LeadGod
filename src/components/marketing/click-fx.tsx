"use client";
import { useEffect } from "react";
import { animate } from "motion";

/**
 * Click feedback for every ".btn-fx" button or link on the marketing site:
 * a ripple that grows from the exact click point, then a short "pressed" squash (CSS :active).
 * Uses Motion; skipped when the visitor prefers reduced motion.
 */
export function ClickFx() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const onDown = (e: PointerEvent) => {
      const el = (e.target as Element | null)?.closest<HTMLElement>(".btn-fx");
      if (!el) return;
      const r = el.getBoundingClientRect();
      const size = Math.hypot(r.width, r.height) * 2;
      const dot = document.createElement("span");
      dot.setAttribute("aria-hidden", "true");
      Object.assign(dot.style, {
        position: "absolute", left: `${e.clientX - r.left - size / 2}px`, top: `${e.clientY - r.top - size / 2}px`,
        width: `${size}px`, height: `${size}px`, borderRadius: "50%", pointerEvents: "none", zIndex: "2",
        background: "radial-gradient(circle, rgba(255,255,255,.75) 0%, rgba(255,255,255,0) 65%)", opacity: "0.9",
      });
      el.appendChild(dot);
      animate(dot, { transform: ["scale(0)", "scale(1)"], opacity: [0.9, 0] }, { duration: 0.65, ease: [0.16, 1, 0.3, 1] }).finished.then(() => dot.remove(), () => dot.remove());
    };
    document.addEventListener("pointerdown", onDown, { passive: true });
    return () => document.removeEventListener("pointerdown", onDown);
  }, []);
  return null;
}
