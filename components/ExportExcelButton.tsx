"use client";

import * as XLSX from "xlsx";
import { Download } from "lucide-react";

export default function ExportExcelButton({
  data,
  namaFile,
  namaSheet = "Laporan",
  label = "Export Excel",
}: {
  data: Record<string, string | number>[];
  namaFile: string;
  namaSheet?: string;
  label?: string;
}) {
  function unduh() {
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, namaSheet.slice(0, 31));
    XLSX.writeFile(wb, namaFile.endsWith(".xlsx") ? namaFile : `${namaFile}.xlsx`);
  }

  return (
    <button
      type="button"
      disabled={data.length === 0}
      onClick={unduh}
      className="btn h-9 border border-utama text-utama hover:bg-lembut/40 disabled:opacity-40 text-[12px]"
    >
      <Download size={14} />
      {label}
    </button>
  );
}
