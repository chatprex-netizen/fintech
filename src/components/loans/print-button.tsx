"use client";

import { useEffect } from "react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

export function PrintButton({ autoPrint = false }: { autoPrint?: boolean }) {
  useEffect(() => {
    if (!autoPrint) return;
    const t = setTimeout(() => window.print(), 350);
    return () => clearTimeout(t);
  }, [autoPrint]);

  return (
    <Button onClick={() => window.print()}>
      <Printer className="h-4 w-4" strokeWidth={1.75} />
      Imprimir / Guardar PDF
    </Button>
  );
}
