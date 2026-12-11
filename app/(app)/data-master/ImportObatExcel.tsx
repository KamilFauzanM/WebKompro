"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import * as XLSX from "xlsx";
import { Upload, FileSpreadsheet } from "lucide-react";
import { importObatMassal, type BarisImportObat } from "./actions";

export default function ImportObatExcel() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [sibuk, setSibuk] = useState(false);
  const [pesan, setPesan] = useState<{ ok: boolean; teks: string } | null>(null);

  function unduhTemplate() {
    const contoh = [
      {
        Kode: "OBT-008",
        Nama: "Ibuprofen 400 mg",
        Kategori: "Obat bebas",
        Pabrik: "PT Kalbe Farma",
        Satuan: "Strip",
        "Harga Beli": 4500,
        "Harga Jual": 7000,
        "Stok Minimum": 20,
      },
      {
        Kode: "OBT-009",
        Nama: "Antasida Doen",
        Kategori: "Obat bebas",
        Pabrik: "PT Kimia Farma",
        Satuan: "Strip",
        "Harga Beli": 3000,
        "Harga Jual": 5000,
        "Stok Minimum": 30,
      },
    ];
    const ws = XLSX.utils.json_to_sheet(contoh);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Obat");
    XLSX.writeFile(wb, "Template_Import_Obat_SIAPOTEK.xlsx");
  }

  async function pilihFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setPesan(null);
    setSibuk(true);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array" });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
      const rows: BarisImportObat[] = raw.map((r) => {
        const ambil = (kunci: string[]) => {
          for (const k of Object.keys(r)) {
            if (kunci.includes(k.trim().toLowerCase())) return r[k];
          }
          return "";
        };
        return {
          kode: String(ambil(["kode", "kode obat"]) || "").trim(),
          nama: String(ambil(["nama", "nama obat"]) || "").trim(),
          kategori: String(ambil(["kategori"]) || "Obat bebas").trim(),
          pabrik: String(ambil(["pabrik", "nama pabrik"]) || "").trim(),
          satuan: String(ambil(["satuan"]) || "Strip").trim(),
          hargaBeli: Number(ambil(["harga beli", "hargabeli", "beli"]) || 0),
          hargaJual: Number(ambil(["harga jual", "hargajual", "jual"]) || 0),
          minimum: Number(ambil(["stok minimum", "minimum", "stok min", "stok min."]) || 0),
        };
      });

      const res = await importObatMassal(rows);
      if ("error" in res) {
        setPesan({ ok: false, teks: res.error });
      } else {
        setPesan({ ok: true, teks: res.ok });
        router.refresh();
      }
    } catch {
      setPesan({ ok: false, teks: "File Excel gagal dibaca. Pastikan formatnya .xlsx, .xls, atau .csv." });
    } finally {
      setSibuk(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div className="mb-4 kartu p-4 flex flex-wrap items-center justify-between gap-3">
      <div>
        <p className="font-bold text-[14px]">Import Data Obat (Excel)</p>
        <p className="text-[12px] text-slate-500">Tambahkan atau perbarui banyak obat sekaligus lewat file `.xlsx` / `.csv`.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={unduhTemplate} className="btn h-9 border border-bingkai text-slate-700 text-[12px]">
          <FileSpreadsheet size={14} /> Unduh Template
        </button>
        <button
          type="button"
          disabled={sibuk}
          onClick={() => inputRef.current?.click()}
          className="btn-utama h-9 text-[12px] disabled:opacity-50"
        >
          <Upload size={14} /> {sibuk ? "Mengimpor…" : "Import Excel"}
        </button>
        <input ref={inputRef} type="file" accept=".xlsx,.xls,.csv" onChange={pilihFile} className="hidden" />
      </div>
      {pesan && (
        <p className={`w-full text-[12px] rounded-kontrol px-3 py-2 ${pesan.ok ? "bg-green-50 text-sukses border border-green-200" : "bg-red-50 text-error border border-error"}`}>
          {pesan.teks}
        </p>
      )}
    </div>
  );
}
