"use client";

import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { money, moneyShort } from "@/lib/format";

export type MonthlyFlowPoint = {
  month: string;
  label: string;
  colocaciones: number;
  recaudacion: number;
};

export function PlacementsChart({ data }: { data: MonthlyFlowPoint[] }) {
  return (
    <div className="h-[240px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
          <defs>
            <linearGradient id="fillColocaciones" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#18181b" stopOpacity={0.12} />
              <stop offset="100%" stopColor="#18181b" stopOpacity={0} />
            </linearGradient>
            <linearGradient id="fillRecaudacion" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1f8a68" stopOpacity={0.16} />
              <stop offset="100%" stopColor="#1f8a68" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="#f4f4f5" />
          <XAxis
            dataKey="label"
            axisLine={false}
            tickLine={false}
            tick={{ fill: "#a1a1aa", fontSize: 12 }}
            dy={8}
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            tick={{ fill: "#a1a1aa", fontSize: 12 }}
            tickFormatter={(v: number) => (v === 0 ? "0" : moneyShort(v).replace("S/ ", ""))}
            width={56}
          />
          <Tooltip
            cursor={{ stroke: "#e4e4e7", strokeWidth: 1 }}
            content={({ active, payload, label }) => {
              if (!active || !payload?.length) return null;
              return (
                <div className="rounded-lg bg-white px-3 py-2 text-[12.5px] ring-1 ring-zinc-100">
                  <div className="mb-1 font-medium text-zinc-900">{label}</div>
                  {payload.map((entry) => (
                    <div key={entry.dataKey as string} className="flex items-center justify-between gap-4 text-zinc-600">
                      <span className="flex items-center gap-1.5">
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: entry.color }}
                        />
                        {entry.dataKey === "colocaciones" ? "Colocaciones" : "Recaudación"}
                      </span>
                      <span className="num font-medium text-zinc-900">
                        {money(Number(entry.value ?? 0))}
                      </span>
                    </div>
                  ))}
                </div>
              );
            }}
          />
          <Area
            type="monotone"
            dataKey="colocaciones"
            stroke="#18181b"
            strokeWidth={1.75}
            fill="url(#fillColocaciones)"
            activeDot={{ r: 3.5, fill: "#18181b", strokeWidth: 0 }}
          />
          <Area
            type="monotone"
            dataKey="recaudacion"
            stroke="#1f8a68"
            strokeWidth={1.75}
            fill="url(#fillRecaudacion)"
            activeDot={{ r: 3.5, fill: "#1f8a68", strokeWidth: 0 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
