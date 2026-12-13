"use client";
import { useRef } from "react";
import { motion, useMotionValue, useReducedMotion, useScroll, useSpring, useTransform } from "motion/react";
import { BadgeCheck, Check, Mail, Radar, Sparkles } from "lucide-react";

const steps = [
  ["Research your company", "done"],
  ["Explore competitors", "done"],
  ["Define campaigns", "done"],
  ["Find customers", "done"],
  ["Read buying signals", "run"],
  ["Find decision makers", "wait"],
  ["Write drafts", "wait"],
] as const;

/**
 * A CSS 3D product scene driven by Motion: the stage leans toward the pointer on a spring and
 * drifts with scroll. Only transforms are animated; with reduced motion the stage stays still.
 * Everything shown is an illustration and is labelled "Sample".
 */
export function Hero3D() {
  const root = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const px = useMotionValue(0);
  const py = useMotionValue(0);
  const spring = { stiffness: 90, damping: 18, mass: 0.8 };
  const rotateY = useSpring(useTransform(px, [-0.5, 0.5], [-9, 9]), spring);
  const rotateX = useSpring(useTransform(py, [-0.5, 0.5], [14, 2]), spring);
  const { scrollYProgress } = useScroll({ target: root, offset: ["start start", "end start"] });
  const y = useTransform(scrollYProgress, [0, 1], [0, 70]);

  const move = (e: React.PointerEvent) => {
    const el = root.current;
    if (!el || reduce || e.pointerType === "touch") return;
    const r = el.getBoundingClientRect();
    px.set((e.clientX - r.left) / r.width - 0.5);
    py.set((e.clientY - r.top) / r.height - 0.5);
  };
  const leave = () => { px.set(0); py.set(0); };

  return (
    <motion.div ref={root} onPointerMove={move} onPointerLeave={leave} initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8, delay: 0.2, ease: [0.16, 1, 0.3, 1] }} className="scene3d relative mx-auto h-[360px] w-full max-w-5xl select-none sm:h-[480px] lg:h-[540px]" aria-hidden>
      <div className="sway3d absolute inset-0"><motion.div style={reduce ? undefined : { rotateX, rotateY, y }} className="stage3d absolute inset-0">
        {/* floor */}
        <div className="plate3d absolute left-1/2 top-[56%] h-[70%] w-[92%]" />

        {/* main: pipeline */}
        <div className="card3d c-main absolute left-1/2 top-1/2 w-[78%] max-w-[470px]">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-[.14em] text-fg/60"><Radar className="h-3.5 w-3.5 text-pop" />Agent pipeline</div>
            <span className="rounded-full border border-fg/15 px-2 py-0.5 text-[10px] uppercase tracking-wide text-fg/60">Sample</span>
          </div>
          <ul className="space-y-1.5">
            {steps.map(([t, s], i) => (
              <li key={t} className="flex items-center gap-3 rounded-lg bg-fg/[.04] px-3 py-2 text-[13px]">
                <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[10px] ${s === "done" ? "bg-pop text-pop-fg" : s === "run" ? "border border-pop text-pop" : "border border-fg/20 text-fg/40"}`}>
                  {s === "done" ? <Check className="h-3 w-3" strokeWidth={3} /> : i + 1}
                </span>
                <span className={s === "wait" ? "text-fg/40" : "text-fg/90"}>{t}</span>
                {s === "run" && <span className="ml-auto h-1 w-16 overflow-hidden rounded-full bg-white/10"><span className="bar3d block h-full w-full rounded-full bg-pop" /></span>}
              </li>
            ))}
          </ul>
        </div>

        {/* lead card */}
        <div className="card3d c-lead absolute left-[2%] top-[8%] hidden w-[40%] max-w-[250px] sm:block">
          <div className="mb-2 flex items-center justify-between"><span className="text-[11px] uppercase tracking-[.14em] text-fg/55">Lead</span><span className="rounded-full border border-fg/15 px-2 py-0.5 text-[10px] uppercase tracking-wide text-fg/60">Sample</span></div>
          <div className="text-sm font-semibold text-fg">Example Dental Clinic</div>
          <div className="mt-1 text-xs text-fg/55">Signal: no online booking found</div>
          <div className="mt-3 flex items-center justify-between">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/15 px-2 py-0.5 text-[11px] text-emerald-300"><BadgeCheck className="h-3 w-3" />Verified</span>
            <span className="text-lg font-semibold text-fg">8<span className="text-xs text-fg/45">/10</span></span>
          </div>
        </div>

        {/* email draft */}
        <div className="card3d c-mail absolute right-[1%] top-[44%] hidden w-[42%] max-w-[260px] sm:block">
          <div className="mb-2 flex items-center justify-between"><span className="flex items-center gap-1.5 text-[11px] uppercase tracking-[.14em] text-fg/55"><Mail className="h-3.5 w-3.5" />Draft</span><span className="rounded-full border border-fg/15 px-2 py-0.5 text-[10px] uppercase tracking-wide text-fg/60">Sample</span></div>
          <div className="space-y-1.5"><div className="h-2 w-4/5 rounded bg-white/25" /><div className="h-2 w-full rounded bg-white/10" /><div className="h-2 w-11/12 rounded bg-white/10" /><div className="h-2 w-2/3 rounded bg-white/10" /></div>
          <div className="mt-3 inline-flex h-7 items-center rounded-md bg-fg px-3 text-[11px] font-semibold text-mk">Awaiting your approval</div>
        </div>

        {/* floating chips */}
        <div className="chip3d c-chip1 absolute left-[8%] top-[72%] hidden items-center gap-1.5 rounded-full border border-fg/15 bg-mk/50 px-3 py-1.5 text-xs text-fg/80 backdrop-blur sm:flex"><Sparkles className="h-3.5 w-3.5 text-pop" />Nothing sends without you</div>
        <div className="chip3d c-chip2 absolute right-[10%] top-[6%] hidden items-center gap-1.5 rounded-full border border-fg/15 bg-mk/50 px-3 py-1.5 text-xs text-fg/80 backdrop-blur sm:flex"><Check className="h-3.5 w-3.5 text-pop" />7 steps, one URL</div>
      </motion.div></div>
    </motion.div>
  );
}
