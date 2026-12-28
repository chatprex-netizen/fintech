import type { ReactNode, TdHTMLAttributes, ThHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

/**
 * Tabla minimalista: sin bordes externos, encabezado en gris suave y divisores finos.
 * Uso:
 *  <Table><THead><Th>Nombre</Th></THead><TBody><Tr><Td>..</Td></Tr></TBody></Table>
 */
export function Table({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("scrollbar-thin overflow-x-auto", className)}>
      <table className="w-full border-collapse text-left text-[13px]">{children}</table>
    </div>
  );
}
export function THead({ children }: { children: ReactNode }) {
  return (
    <thead>
      <tr className="text-[12px] text-zinc-500">{children}</tr>
    </thead>
  );
}
export function Th({ className, children, ...p }: ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th className={cn("whitespace-nowrap px-3 py-2 font-normal first:pl-4 last:pr-4", className)} {...p}>
      {children}
    </th>
  );
}
export function TBody({ children }: { children: ReactNode }) {
  return <tbody className="[&>tr:not(:last-child)]:border-b [&>tr]:border-zinc-100">{children}</tbody>;
}
export function Tr({ children, onClick, className }: { children: ReactNode; onClick?: () => void; className?: string }) {
  return (
    <tr onClick={onClick} className={cn("transition-colors", onClick && "cursor-pointer hover:bg-zinc-50", className)}>
      {children}
    </tr>
  );
}
export function Td({ className, children, ...p }: TdHTMLAttributes<HTMLTableCellElement>) {
  return (
    <td className={cn("whitespace-nowrap px-3 py-2.5 align-middle text-zinc-800 first:pl-4 last:pr-4", className)} {...p}>
      {children}
    </td>
  );
}
