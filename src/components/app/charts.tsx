"use client";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const COLORS = ["rgb(124 108 255)", "rgb(74 211 150)", "rgb(242 184 75)", "rgb(112 165 255)"];
const tick = { fill: "rgb(138 147 173)", fontSize: 11 };
const tip = { background: "rgb(24 28 45)", border: "1px solid rgb(38 43 66)", borderRadius: 8, fontSize: 12, color: "#e8ebf5" };

export function TrendChart({ data, keys, height = 240 }: { data: Record<string, string | number>[]; keys: { key: string; label: string }[]; height?: number }) {
  return (
    <div style={{ height }} role="img" aria-label="Trend chart">
      <ResponsiveContainer>
        <AreaChart data={data} margin={{ left: -20, right: 8, top: 8 }}>
          <defs>{keys.map((k, i) => <linearGradient key={k.key} id={`g${i}`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={COLORS[i]} stopOpacity={0.35} /><stop offset="1" stopColor={COLORS[i]} stopOpacity={0} /></linearGradient>)}</defs>
          <CartesianGrid stroke="rgb(38 43 66)" strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="date" tick={tick} tickFormatter={(d: string) => d.slice(5)} tickLine={false} axisLine={false} />
          <YAxis tick={tick} allowDecimals={false} tickLine={false} axisLine={false} />
          <Tooltip contentStyle={tip} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          {keys.map((k, i) => <Area key={k.key} name={k.label} dataKey={k.key} stroke={COLORS[i]} fill={`url(#g${i})`} strokeWidth={2} type="monotone" />)}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function BarsChart({ data, xKey, keys, height = 240 }: { data: Record<string, string | number>[]; xKey: string; keys: { key: string; label: string }[]; height?: number }) {
  return (
    <div style={{ height }} role="img" aria-label="Bar chart">
      <ResponsiveContainer>
        <BarChart data={data} margin={{ left: -20, right: 8, top: 8 }}>
          <CartesianGrid stroke="rgb(38 43 66)" strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey={xKey} tick={tick} tickLine={false} axisLine={false} />
          <YAxis tick={tick} allowDecimals={false} tickLine={false} axisLine={false} />
          <Tooltip contentStyle={tip} cursor={{ fill: "rgb(255 255 255 / .04)" }} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          {keys.map((k, i) => <Bar key={k.key} name={k.label} dataKey={k.key} fill={COLORS[i]} radius={[4, 4, 0, 0]} />)}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
