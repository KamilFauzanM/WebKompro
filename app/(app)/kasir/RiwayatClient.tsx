"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Printer, Share2, X, Ban, Check } from "lucide-react";
import { rupiah } from "@/lib/format";
import { batalkanTransaksi } from "./actions";

export type RiwayatItem = {
  id: number;
  namaObat: string;
  kodeBatch: string;
  satuan: string;
  jumlah: number;
  harga: number;
  diskon: number;
};

export type RiwayatTrx = {
  id: number;
  kode: string;
  waktuTampil: string;
  kasirNama: string;
  metode: string;
  diskon: number;
  total: number;
  dibayar: number | null;
  kembalian: number | null;
  dibatalkan: boolean;
  alasanBatal: string | null;
  items: RiwayatItem[];
};

export default function RiwayatClient({
  daftar,
  isAdmin,
  namaApotek,
}: {
  daftar: RiwayatTrx[];
  isAdmin: boolean;
  namaApotek: string;
}) {
  const router = useRouter();
  const [pilih, setPilih] = useState<RiwayatTrx | null>(null);
  const [alasan, setAlasan] = useState("");
  const [bukaFormBatal, setBukaFormBatal] = useState(false);
  const [sibuk, setSibuk] = useState(false);
  const [galat, setGalat] = useState("");
  const [tersalin, setTersalin] = useState(false);

  function buatTeksStruk(t: RiwayatTrx) {
    const garis = "------------------------------";
    const barisItem = t.items
      .map(
        (it) =>
          `${it.namaObat} (${it.kodeBatch})\n  ${it.jumlah} x ${rupiah(it.harga)}${it.diskon > 0 ? ` - ${rupiah(it.diskon)}` : ""} = ${rupiah(it.jumlah * it.harga - it.diskon)}`,
      )
      .join("\n");
    return [
      namaApotek.toUpperCase(),
      garis,
      `No. Transaksi : ${t.kode}`,
      `Waktu         : ${t.waktuTampil}`,
      `Kasir         : ${t.kasirNama}`,
      `Cara Bayar    : ${t.metode}`,
      t.dibatalkan ? `STATUS        : DIBATALKAN (${t.alasanBatal ?? "-"})` : "",
      garis,
      barisItem,
      garis,
      t.diskon > 0 ? `Diskon Total  : -${rupiah(t.diskon)}` : "",
      `TOTAL BAYAR   : ${rupiah(t.total)}`,
      t.dibayar !== null ? `Dibayar       : ${rupiah(t.dibayar)}` : "",
      t.kembalian !== null && t.kembalian > 0 ? `Kembalian     : ${rupiah(t.kembalian)}` : "",
      garis,
      "Terima kasih, semoga lekas sembuh.",
    ]
      .filter(Boolean)
      .join("\n");
  }

  function cetakStruk(t: RiwayatTrx) {
    const w = window.open("", "_blank", "width=380,height=600");
    if (!w) return;
    w.document.write(`<!doctype html><html><head><title>Struk ${t.kode}</title>
      <style>body{font-family:monospace;font-size:13px;padding:16px;white-space:pre-wrap;line-height:1.45;}@media print{body{padding:0;}}</style>
      </head><body>${buatTeksStruk(t).replace(/</g, "&lt;")}</body></html>`);
    w.document.close();
    w.focus();
    w.print();
  }

  async function bagikanStruk(t: RiwayatTrx) {
    const teks = buatTeksStruk(t);
    if (typeof navigator !== "undefined" && "share" in navigator) {
      try {
        await navigator.share({ title: `Struk ${t.kode}`, text: teks });
        return;
      } catch {
        // fallback ke clipboard
      }
    }
    await navigator.clipboard.writeText(teks);
    setTersalin(true);
    setTimeout(() => setTersalin(false), 2000);
  }

  async function konfirmasiBatal() {
    if (!pilih) return;
    setGalat("");
    setSibuk(true);
    const res = await batalkanTransaksi({ transaksiId: pilih.id, alasan });
    setSibuk(false);
    if ("error" in res) {
      setGalat(res.error);
      return;
    }
    setPilih(null);
    setBukaFormBatal(false);
    setAlasan("");
    router.refresh();
  }

  return (
    <>
      <div className="kartu p-5 overflow-x-auto">
        <h2 className="font-bold">Riwayat Transaksi Penjualan</h2>
        <p className="text-[12px] text-slate-500 mb-3">
          Klik transaksi untuk melihat detail, mencetak/membagikan struk, atau membatalkan (khusus Admin).
        </p>
        <table className="tabel">
          <thead>
            <tr>
              <th>No. transaksi</th>
              <th>Waktu</th>
              <th>Kasir</th>
              <th>Cara bayar</th>
              <th>Total</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {daftar.length === 0 && (
              <tr>
                <td colSpan={7} className="text-slate-500">
                  Belum ada riwayat transaksi penjualan.
                </td>
              </tr>
            )}
            {daftar.map((t) => (
              <tr key={t.id} className={t.dibatalkan ? "opacity-60" : ""}>
                <td><b>{t.kode}</b></td>
                <td className="text-[13px]">{t.waktuTampil}</td>
                <td>{t.kasirNama.split(" ")[0]}</td>
                <td>{t.metode}</td>
                <td className="font-semibold text-utama">{rupiah(t.total)}</td>
                <td>
                  <span
                    className={`inline-block text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                      t.dibatalkan ? "bg-red-50 text-error" : "bg-green-50 text-sukses"
                    }`}
                  >
                    {t.dibatalkan ? "Dibatalkan" : "Selesai"}
                  </span>
                </td>
                <td className="text-right">
                  <button
                    type="button"
                    onClick={() => {
                      setPilih(t);
                      setBukaFormBatal(false);
                      setAlasan("");
                      setGalat("");
                    }}
                    className="text-[12px] font-bold text-utama"
                  >
                    Detail
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {pilih && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-[1px]">
          <div className="fixed inset-0" onClick={() => setPilih(null)} aria-hidden="true" />
          <div className="relative z-10 w-full max-w-[480px] max-h-[90vh] overflow-y-auto bg-white rounded-2xl border border-bingkai p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-bingkai">
              <div>
                <h3 className="font-extrabold text-[18px]">{pilih.kode}</h3>
                <p className="text-[12px] text-slate-500">
                  {pilih.waktuTampil} · Kasir: {pilih.kasirNama} · {pilih.metode}
                </p>
              </div>
              <button type="button" onClick={() => setPilih(null)} className="p-1.5 rounded-kontrol text-slate-500 hover:bg-slate-100">
                <X size={18} />
              </button>
            </div>

            {pilih.dibatalkan && (
              <p className="mt-3 text-[12px] text-error bg-red-50 border border-error rounded-kontrol px-3 py-2">
                <b>Transaksi Dibatalkan:</b> {pilih.alasanBatal || "—"} (stok telah dikembalikan ke batch).
              </p>
            )}

            <div className="mt-3 divide-y divide-bingkai">
              {pilih.items.map((it) => (
                <div key={it.id} className="py-2.5 flex items-start justify-between gap-2 text-[13px]">
                  <div>
                    <p className="font-semibold">{it.namaObat}</p>
                    <p className="text-[11px] text-slate-500">
                      Batch {it.kodeBatch} · {it.jumlah} {it.satuan.toLowerCase()} × {rupiah(it.harga)}
                      {it.diskon > 0 ? ` (diskon −${rupiah(it.diskon)})` : ""}
                    </p>
                  </div>
                  <b>{rupiah(it.jumlah * it.harga - it.diskon)}</b>
                </div>
              ))}
            </div>

            <div className="mt-3 pt-3 border-t border-bingkai grid gap-1 text-[13px]">
              {pilih.diskon > 0 && (
                <div className="flex justify-between text-slate-500">
                  <span>Total diskon</span>
                  <span>−{rupiah(pilih.diskon)}</span>
                </div>
              )}
              <div className="flex justify-between text-[16px] font-extrabold text-utama">
                <span>Total bayar</span>
                <span>{rupiah(pilih.total)}</span>
              </div>
              {pilih.dibayar !== null && (
                <div className="flex justify-between text-slate-500">
                  <span>Dibayar</span>
                  <span>{rupiah(pilih.dibayar)}</span>
                </div>
              )}
              {pilih.kembalian !== null && pilih.kembalian > 0 && (
                <div className="flex justify-between text-slate-500">
                  <span>Kembalian</span>
                  <span>{rupiah(pilih.kembalian)}</span>
                </div>
              )}
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" onClick={() => cetakStruk(pilih)} className="btn-utama flex-1">
                <Printer size={16} /> Cetak Struk
              </button>
              <button type="button" onClick={() => bagikanStruk(pilih)} className="btn flex-1 border border-bingkai text-utama">
                {tersalin ? <Check size={16} /> : <Share2 size={16} />}
                {tersalin ? "Struk Disalin" : "Bagikan Struk"}
              </button>
            </div>

            {isAdmin && !pilih.dibatalkan && (
              <div className="mt-4 pt-3 border-t border-bingkai">
                {!bukaFormBatal ? (
                  <button
                    type="button"
                    onClick={() => setBukaFormBatal(true)}
                    className="btn w-full border border-error text-error hover:bg-red-50"
                  >
                    <Ban size={15} /> Batalkan Transaksi (Admin)
                  </button>
                ) : (
                  <div className="grid gap-2.5 bg-red-50/70 p-3 rounded-kontrol border border-red-200">
                    <label className="text-[12px] font-bold text-error">Alasan pembatalan (wajib)</label>
                    <input
                      value={alasan}
                      onChange={(e) => setAlasan(e.target.value)}
                      placeholder="Contoh: Salah input jumlah obat"
                      className="input bg-white"
                    />
                    <p className="text-[11px] text-slate-600">Stok semua batch dalam transaksi ini akan otomatis dikembalikan.</p>
                    {galat && <p className="text-[12px] text-error">{galat}</p>}
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={sibuk}
                        onClick={konfirmasiBatal}
                        className="btn flex-1 bg-error text-white disabled:opacity-50"
                      >
                        {sibuk ? "Membatalkan…" : "Konfirmasi Batal"}
                      </button>
                      <button type="button" onClick={() => setBukaFormBatal(false)} className="btn border border-bingkai bg-white text-slate-600">
                        Tutup
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
