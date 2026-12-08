import { TableCell, TableRow } from "@/components/ui/table";

/** Baris placeholder saat tabel kosong. */
export function TableEmpty({
  colSpan,
  children,
}: {
  colSpan: number;
  children: React.ReactNode;
}) {
  return (
    <TableRow>
      <TableCell colSpan={colSpan} className="py-12 text-center text-slate-400">
        {children}
      </TableCell>
    </TableRow>
  );
}
