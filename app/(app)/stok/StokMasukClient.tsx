"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2, ChevronDown, ChevronUp } from "lucide-react";
import { rupiah } from "@/lib/format";
import { simpanStokMasuk, type BarisStokMasuk } from "./actions";

type ObatOpt = { id: number; nama: string; satuan: string; hargaBeli: number };
type SupplierOpt = { id: number; nama: string };
type PesananOpt = { id: number; nomor: string; supplierId: number; supplierNama: string };

const buatBaris = (obat: ObatOpt[]): BarisStokMasuk => ({
  obatId: obat[0]?.id ?? 0,
  kodeBatch: "",
  kedaluwarsa: "",
  jumlah: 1,
  hargaDistributor: obat[0]?.hargaBeli ?? 0,
  diskonPersen: 0,
  ppnPersen: 11,
});

const hitungBersih = (hargaDist: number, diskon: number, ppn: number) =>
  Math.round(Math.max(0, hargaDist) * (1 - Math.min(100, Math.max(0, diskon)) / 100) * (1 + Math.min(100, Math.max(0, ppn)) / 100));

export default function StokMasukClient({
  obat,
  supplier,
  pesanan,
}: {
  obat: ObatOpt[];
  supplier: SupplierOpt[];
  pesanan: PesananOpt[];
}) {
  const router = useRouter();
  const [jenis, setJenis] = useState<"Beli putus" | "Konsinyasi">("Beli putus");
  const [pemesananId, setPemesananId] = useState<string>("");
  const [supplierId, setSupplierId] = useState<number>(supplier[0]?.id ?? 0);
  const [invoice, setInvoice] = useState("");
  const [items, setItems] = useState<BarisStokMasuk[]>([buatBaris(obat)]);
  const [terlipat, setTerlipat] = useState<Record<number, boolean>>({});
  const [sibuk, setSibuk] = useState(false);
  const [error, setError] = useState("");

  function pilihPesanan(val: string) {
    setPemesananId(val);
    const p = pesanan.find((x) => String(x.id) === val);
    if (p) setSupplierId(p.supplierId);
  }

  function ubahBaris<K extends keyof BarisStokMasuk>(idx: number, key: K, val: BarisStokMasuk[K]) {
    setItems((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const next = { ...row, [key]: val };
        if (key === "obatId") {
          const o = obat.find((x) => x.id === Number(val));
          if (o) next.hargaDistributor = o.hargaBeli;
        }
        return next;
      }),
    );
  }

  function tambahBaris() {
    setItems((prev) => {
      // Otomatis minimize baris sebelumnya yang sudah terisi agar hemat scroll
      const nextLipat: Record<number, boolean> = {};
      prev.forEach((_, i) => { nextLipat[i] = true; });
      setTerlipat(nextLipat);
      return [...prev, buatBaris(obat)];
    });
  }

  function hapusBaris(idx: number) {
    setItems((prev) => prev.filter((_, i) => i !== idx));
    setTerlipat({});
  }

  const totalFaktur = items.reduce(
    (sum, it) => sum + hitungBersih(it.hargaDistributor, it.diskonPersen, it.ppnPersen) * (it.jumlah || 0),
    0,
  );

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSibuk(true);
    const res = await simpanStokMasuk({
      jenis,
      pemesananId: pemesananId ? Number(pemesananId) : null,
      supplierId,
      invoice,
      items,
    });
    setSibuk(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    router.push(`/stok?tab=daftar&ok=${encodeURIComponent(res.pesan)}`);
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="kartu p-5 grid gap-5 max-w-[980px]">
      {/* Pilihan Jenis di paling atas */}
      <div>
        <label className="font-semibold text-[13px] block mb-2">Jenis stok masuk</label>
        <div className="flex gap-2">
          {(["Beli putus", "Konsinyasi"] as const).map((j) => (
            <button
              type="button"
              key={j}
              onClick={() => setJenis(j)}
              className={`btn h-10 px-4 ${jenis === j ? "bg-utama text-white" : "border border-bingkai text-slate-600"}`}
            >
              {j}
            </button>
          ))}
        </div>
        {jenis === "Konsinyasi" && (
          <p className="mt-1.5 text-[12px] text-purple-700">
            Batch akan ditandai sebagai <b>Konsinyasi (titipan)</b> di Daftar Stok dan tercatat di Laporan › Konsinyasi.
          </p>
        )}
      </div>

      {/* Info Faktur & Nomor Pesanan */}
      <div className="grid sm:grid-cols-3 gap-4">
        <div>
          <label className="font-semibold text-[13px]">Nomor pesanan</label>
          <select value={pemesananId} onChange={(e) => pilihPesanan(e.target.value)} className="input mt-1">
            <option value="">— Tanpa nomor pesanan —</option>
            {pesanan.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nomor} · {p.supplierNama}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="font-semibold text-[13px]">Supplier</label>
          <select value={supplierId} onChange={(e) => setSupplierId(Number(e.target.value))} required className="input mt-1">
            {supplier.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nama}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="font-semibold text-[13px]">Nomor invoice (faktur supplier)</label>
          <input value={invoice} onChange={(e) => setInvoice(e.target.value)} className="input mt-1" placeholder="INV-KF-1226-018" />
        </div>
      </div>

      {/* Daftar Baris Obat */}
      <div className="grid gap-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h2 className="font-bold text-[15px]">Daftar obat dalam faktur ({items.length} baris)</h2>
          <button
            type="button"
            onClick={tambahBaris}
            className="btn h-9 border border-utama text-utama hover:bg-lembut/40"
          >
            <Plus size={15} />
            Tambah baris obat
          </button>
        </div>

        {items.map((row, idx) => {
          const bersih = hitungBersih(row.hargaDistributor, row.diskonPersen, row.ppnPersen);
          const subtotal = bersih * (row.jumlah || 0);
          const namaObat = obat.find((o) => o.id === row.obatId)?.nama ?? "Pilih obat";
          const minimized = !!terlipat[idx];

          return (
            <div key={idx} className="rounded-kontrol border border-bingkai p-4 bg-slate-50/60 grid gap-3">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setTerlipat((p) => ({ ...p, [idx]: !p[idx] }))}
                  className="flex items-center gap-2 text-left min-w-0 flex-1"
                >
                  <span className="p-1 rounded bg-white border border-bingkai text-slate-600 shrink-0">
                    {minimized ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
                  </span>
                  <div className="min-w-0">
                    <span className="text-[12px] font-bold text-utama">Item #{idx + 1}</span>
                    {minimized && (
                      <p className="text-[13px] font-semibold text-teks truncate">
                        {namaObat} · {row.kodeBatch || "Batch belum diisi"} · {row.jumlah} × {rupiah(bersih)} ={" "}
                        <span className="text-utama">{rupiah(subtotal)}</span>
                      </p>
                    )}
                  </div>
                </button>
                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => setTerlipat((p) => ({ ...p, [idx]: !p[idx] }))}
                    className="text-[12px] font-semibold text-slate-600 hover:text-utama"
                  >
                    {minimized ? "Buka" : "Perkecil"}
                  </button>
                  {items.length > 1 && (
                    <button
                      type="button"
                      onClick={() => hapusBaris(idx)}
                      className="text-[12px] font-semibold text-error flex items-center gap-1"
                    >
                      <Trash2 size={14} /> Hapus
                    </button>
                  )}
                </div>
              </div>

              {!minimized && (
                <>
                  <div className="grid sm:grid-cols-4 gap-3">
                    <div className="sm:col-span-2">
                      <label className="font-semibold text-[12px]">Obat</label>
                      <select
                        value={row.obatId}
                        onChange={(e) => ubahBaris(idx, "obatId", Number(e.target.value))}
                        required
                        className="input mt-1 bg-white"
                      >
                        {obat.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.nama} ({o.satuan})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="font-semibold text-[12px]">Kode batch</label>
                      <input
                        value={row.kodeBatch}
                        onChange={(e) => ubahBaris(idx, "kodeBatch", e.target.value)}
                        required
                        className="input mt-1 bg-white"
                        placeholder="PCM2608"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-[12px]">Kedaluwarsa</label>
                      <input
                        type="date"
                        value={row.kedaluwarsa}
                        onChange={(e) => ubahBaris(idx, "kedaluwarsa", e.target.value)}
                        required
                        className="input mt-1 bg-white"
                      />
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-4 gap-3">
                    <div>
                      <label className="font-semibold text-[12px]">Jumlah</label>
                      <input
                        type="number"
                        min={1}
                        required
                        value={row.jumlah || ""}
                        onChange={(e) => ubahBaris(idx, "jumlah", Number(e.target.value) || 0)}
                        className="input mt-1 bg-white"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-[12px]">Harga distributor / satuan (Rp)</label>
                      <input
                        type="number"
                        min={0}
                        required
                        value={row.hargaDistributor}
                        onChange={(e) => ubahBaris(idx, "hargaDistributor", Number(e.target.value) || 0)}
                        className="input mt-1 bg-white"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-[12px]">Diskon (%)</label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step="0.1"
                        value={row.diskonPersen}
                        onChange={(e) => ubahBaris(idx, "diskonPersen", Number(e.target.value) || 0)}
                        className="input mt-1 bg-white"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-[12px]">PPN (%)</label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step="0.1"
                        value={row.ppnPersen}
                        onChange={(e) => ubahBaris(idx, "ppnPersen", Number(e.target.value) || 0)}
                        className="input mt-1 bg-white"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-bingkai text-[13px]">
                    <span className="text-slate-600">
                      Harga beli bersih / satuan: <b className="text-utama">{rupiah(bersih)}</b>
                      <span className="text-[11px] text-slate-500 ml-1">(otomatis perbarui Data Master › Obat)</span>
                    </span>
                    <span className="font-bold text-teks">Subtotal: {rupiah(subtotal)}</span>
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>

      {/* Ringkasan Total Faktur */}
      <div className="flex items-center justify-between bg-lembut rounded-kontrol px-4 py-3 text-utama">
        <div>
          <p className="text-[12px] font-semibold">Total Faktur ({jenis})</p>
          <p className="text-[11px]">Sudah termasuk diskon & PPN semua baris obat</p>
        </div>
        <b className="text-[22px]">{rupiah(totalFaktur)}</b>
      </div>

      {error && <p className="text-[13px] text-error bg-red-50 border border-error rounded-kontrol px-3 py-2">{error}</p>}

      <button disabled={sibuk} className="btn-utama disabled:opacity-50">
        {sibuk ? "Menyimpan…" : `Simpan stok masuk (${items.length} obat)`}
      </button>
    </form>
  );
}
