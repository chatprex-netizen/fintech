"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { money, moneyShort, number } from "@/lib/format";

export function MinimalBarChart({
  data,
  dataKey,
  color = "#18181b",
  isCurrency = false,
  labelTitle = "Valor",
}: {
  data: Record<string, string | number>[];
  dataKey: string;
  color?: string;
  isCurrency?: boolean;
  labelTitle?: string;
}) {
  return (
    <div className="h-[220px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="#f4f4f5" />
          <XAxis
            dataKey="label"
            axisLine={false}
            tickLine={false}
            tick={{ fill: "#a1a1aa", fontSize: 12 }}
            dy={8}
            minTickGap={16}
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            tick={{ fill: "#a1a1aa", fontSize: 12 }}
            tickFormatter={(v: number) =>
              v === 0 ? "0" : isCurrency ? moneyShort(v).replace("S/ ", "") : number(v)
            }
            width={54}
          />
          <Tooltip
            cursor={{ fill: "#f4f4f5", opacity: 0.6 }}
            content={({ active, payload, label }) => {
              if (!active || !payload?.length) return null;
              const val = Number(payload[0]?.value ?? 0);
              return (
                <div className="rounded-lg bg-white px-3 py-2 text-[12.5px] ring-1 ring-zinc-100">
                  <div className="font-medium text-zinc-900">{label}</div>
                  <div className="mt-0.5 flex items-center gap-2 text-zinc-600">
                    <span>{labelTitle}:</span>
                    <span className="num font-medium text-zinc-900">
                      {isCurrency ? money(val) : number(val)}
                    </span>
                  </div>
                </div>
              );
            }}
          />
          <Bar dataKey={dataKey} fill={color} radius={[4, 4, 0, 0]} maxBarSize={32} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
