"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";

export type FaqItem = {
  question: string;
  answer: string;
};

export function FaqAccordion({ items }: { items: FaqItem[] }) {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <div className="divide-y divide-zinc-100 rounded-xl bg-zinc-50">
      {items.map((item, idx) => {
        const isOpen = openIndex === idx;
        return (
          <div key={item.question}>
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => setOpenIndex(isOpen ? null : idx)}
              className="focus-ring flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-[14.5px] font-medium text-zinc-900 transition-colors hover:text-accent-700"
            >
              <span>{item.question}</span>
              <ChevronDown
                className={cn(
                  "h-4 w-4 shrink-0 text-zinc-400 transition-transform duration-200",
                  isOpen && "rotate-180 text-zinc-700",
                )}
                strokeWidth={1.75}
              />
            </button>
            {isOpen && (
              <div className="px-5 pb-4 text-[13.5px] leading-relaxed text-zinc-600">
                {item.answer}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
