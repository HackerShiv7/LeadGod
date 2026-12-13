"use client";
import { useRef } from "react";
import { motion, useScroll, useTransform, type MotionValue } from "motion/react";
import { Globe2, PenLine, Search, Target, Telescope, Users } from "lucide-react";

type Agent = { n: string; t: string; d: string; out: string };
const icons = [Globe2, Telescope, Target, Search, Users, PenLine];
const STEP = 60; // degrees between cards (6 agents)
const RADIUS = 440;

const deg = (v: number) => (v * Math.PI) / 180;

function RingCard({ a, i, rot }: { a: Agent; i: number; rot: MotionValue<number> }) {
  const Icon = icons[i];
  // Cards facing the viewer are bright; cards on the far side of the ring fade out.
  const opacity = useTransform(rot, (r) => 0.12 + 0.88 * Math.max(0, Math.cos(deg(r + i * STEP))) ** 1.5);
  const scale = useTransform(rot, (r) => 0.9 + 0.1 * Math.max(0, Math.cos(deg(r + i * STEP))));
  return (
    // rotateY first, then push out along z: the wrapper turns, the inner card translates (transform order matters).
    <div style={{ transform: `rotateY(${i * STEP}deg)`, transformStyle: "preserve-3d" }} className="absolute left-1/2 top-1/2 -ml-[170px] -mt-[190px] h-[380px] w-[340px]">
    <motion.div style={{ opacity, scale, z: RADIUS }} className="h-full w-full">
      <div className="h-full rounded-3xl border border-white/15 bg-gradient-to-b from-white/[.12] to-white/[.03] p-7 shadow-[0_40px_90px_-30px_rgba(0,0,0,.9)] backdrop-blur-md">
        <div className="mb-6 flex items-center justify-between">
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-[#C8FF3D] text-black"><Icon className="h-6 w-6" /></span>
          <span className="font-serif text-5xl italic text-white/25">{i + 1}</span>
        </div>
        <div className="text-xs font-semibold uppercase tracking-[.14em] text-[#C8FF3D]">{a.n} agent</div>
        <h3 className="mt-2 text-2xl font-semibold leading-tight text-white">{a.t}</h3>
        <p className="mt-3 text-[15px] leading-relaxed text-white/65">{a.d}</p>
        <div className="mt-5 rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white/80"><span className="mr-2 rounded bg-white/10 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-white/60">Sample</span>{a.out}</div>
      </div>
    </motion.div>
    </div>
  );
}

/**
 * Scroll-driven 3D carousel: as the page scrolls, the ring of agent cards turns one step per agent.
 * Desktop only; phones and reduced-motion users get the plain card grid instead (see globals.css).
 */
export function AgentsRing({ agents }: { agents: Agent[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  const rot = useTransform(scrollYProgress, [0.08, 0.92], [0, -STEP * (agents.length - 1)]);
  const active = useTransform(rot, (r) => Math.round(-r / STEP) + 1);
  const bar = useTransform(scrollYProgress, [0.08, 0.92], [0, 1]);
  return (
    <div ref={ref} className="ring-only relative hidden h-[420vh] lg:block" aria-label="The six agents, in order">
      <div className="sticky top-24 flex h-[calc(100vh-7rem)] items-center justify-center overflow-visible" style={{ perspective: 1700, perspectiveOrigin: "50% 45%" }}>
        <motion.div style={{ rotateY: rot, transformStyle: "preserve-3d" }} className="relative h-full w-full">
          {agents.map((a, i) => <RingCard key={a.n} a={a} i={i} rot={rot} />)}
        </motion.div>
        <div className="pointer-events-none absolute bottom-2 left-1/2 w-64 -translate-x-1/2 text-center text-xs text-white/50">
          <div className="mb-2 h-0.5 overflow-hidden rounded-full bg-white/10"><motion.div style={{ scaleX: bar }} className="h-full origin-left bg-[#C8FF3D]" /></div>
          <motion.span>{active}</motion.span> / {agents.length} · scroll to turn
        </div>
      </div>
    </div>
  );
}
