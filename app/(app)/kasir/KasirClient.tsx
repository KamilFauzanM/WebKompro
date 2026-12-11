"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, Plus, Minus, Trash2, Info, X } from "lucide-react";
import { bayar } from "./actions";
import { rupiah } from "@/lib/format";

type BatchFefo = { kodeBatch: string; kedaluwarsa: string; stok: number };
type Obat = {
  id: number;
  kode: string;
  nama: string;
  kategori: string;
  satuan: string;
  harga: number;
  stok: number;
  batchFefo: BatchFefo | null;
};
type ItemKeranjang = { jumlah: number; diskonItem: number };

const KATEGORI = ["Semua obat", "Obat bebas", "Obat keras", "Suplemen"];
const METODE = ["Tunai", "QRIS", "Debit"];

export default function KasirClient({ obat }: { obat: Obat[] }) {
  const router = useRouter();
  const [cari, setCari] = useState("");
  const [kat, setKat] = useState(KATEGORI[0]);
  const [keranjang, setKeranjang] = useState<Record<number, ItemKeranjang>>({});
  const [diskon, setDiskon] = useState(0);
  const [metode, setMetode] = useState("Tunai");
  const [tunai, setTunai] = useState(0);
  const [pesan, setPesan] = useState<{ ok: boolean; teks: string } | null>(null);
  const [sibuk, setSibuk] = useState(false);

  // State pop-up bawah layar (bottom sheet) saat klik + Tambah
  const [pilihObat, setPilihObat] = useState<Obat | null>(null);
  const [qtyPopup, setQtyPopup] = useState(1);
  const [diskonPopup, setDiskonPopup] = useState(0);

  const tampil = useMemo(
    () => obat.filter((o) => (kat === KATEGORI[0] || o.kategori === kat) && (o.nama + o.kode).toLowerCase().includes(cari.toLowerCase())),
    [obat, cari, kat],
  );
  const baris = obat.filter((o) => (keranjang[o.id]?.jumlah || 0) > 0);
  const subtotal = baris.reduce((a, o) => {
    const it = keranjang[o.id];
    return a + Math.max(0, o.harga * it.jumlah - it.diskonItem);
  }, 0);
  const total = Math.max(0, subtotal - diskon);
  const kembalian = metode === "Tunai" ? Math.max(0, tunai - total) : 0;

  function bukaPopup(o: Obat) {
    const existing = keranjang[o.id];
    setPilihObat(o);
    setQtyPopup(existing?.jumlah ? existing.jumlah : 1);
    setDiskonPopup(existing?.diskonItem ?? 0);
  }

  function masukkanKeKeranjang() {
    if (!pilihObat) return;
    const jumlah = Math.min(pilihObat.stok, Math.max(1, qtyPopup));
    const maxDiskon = pilihObat.harga * jumlah;
    const diskonItem = Math.min(maxDiskon, Math.max(0, Math.round(diskonPopup)));
    setKeranjang((p) => ({ ...p, [pilihObat.id]: { jumlah, diskonItem } }));
    setPilihObat(null);
  }

  const ubahQtyKeranjang = (o: Obat, d: number) =>
    setKeranjang((p) => {
      const cur = p[o.id] ?? { jumlah: 0, diskonItem: 0 };
      const nextQty = Math.min(o.stok, Math.max(0, cur.jumlah + d));
      if (nextQty === 0) {
        const copy = { ...p };
        delete copy[o.id];
        return copy;
      }
      return { ...p, [o.id]: { jumlah: nextQty, diskonItem: Math.min(cur.diskonItem, o.harga * nextQty) } };
    });

  async function proses() {
    setSibuk(true);
    const r = await bayar({
      items: baris.map((o) => ({
        obatId: o.id,
        jumlah: keranjang[o.id].jumlah,
        diskonItem: keranjang[o.id].diskonItem,
      })),
      diskon,
      metode,
      tunai: metode === "Tunai" ? tunai : total,
    });
    setSibuk(false);
    if ("error" in r) { setPesan({ ok: false, teks: r.error }); return; }
    setPesan({ ok: true, teks: `${r.kode} lunas.${r.kembalian ? ` Kembalian ${rupiah(r.kembalian)}.` : ""}` });
    setKeranjang({}); setDiskon(0); setTunai(0);
    router.refresh();
  }

  const subtotalPopup = pilihObat ? Math.max(0, pilihObat.harga * qtyPopup - Math.min(pilihObat.harga * qtyPopup, Math.max(0, diskonPopup))) : 0;

  return (
    <>
      <div className="grid gap-5 lg:grid-cols-[1fr_380px] items-start">
        <div>
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input className="input pl-10" placeholder="Cari nama atau kode obat…" value={cari} onChange={(e) => setCari(e.target.value)} />
          </div>
          <div className="flex gap-2 mt-3 flex-wrap">
            {KATEGORI.map((k) => (
              <button key={k} onClick={() => setKat(k)}
                className={`text-[12px] font-semibold px-3 py-1.5 rounded-full ${kat === k ? "bg-lembut text-utama" : "bg-slate-100 text-slate-600"}`}>{k}</button>
            ))}
          </div>
          <div className="grid sm:grid-cols-2 gap-4 mt-4">
            {tampil.map((o) => (
              <div key={o.id} className="kartu p-4">
                <p className="font-bold">{o.nama}</p>
                <p className="text-[12px] text-slate-500">{o.kode} · Stok {o.stok} {o.satuan.toLowerCase()} · {o.kategori}</p>
                <div className="flex items-center justify-between mt-4">
                  <p className="font-extrabold text-utama text-[18px]">{rupiah(o.harga)}</p>
                  <button disabled={o.stok === 0} onClick={() => bukaPopup(o)} className="btn border border-bingkai text-utama disabled:opacity-40">
                    <Plus size={16} />Tambah
                  </button>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-4 flex gap-3 p-4 rounded-kontrol bg-lembut text-[13px] text-utama">
            <Info size={16} className="shrink-0 mt-0.5" />
            <p><b>Pengeluaran stok mengikuti FEFO.</b> Batch terdekat kedaluwarsa dipilih otomatis. Obat kedaluwarsa tidak dapat dijual.</p>
          </div>
        </div>

        <aside className="kartu p-5">
          <div className="flex justify-between items-start">
            <h2 className="font-bold text-[16px]">Keranjang</h2>
            <button onClick={() => setKeranjang({})} className="text-[12px] font-bold text-utama">Kosongkan</button>
          </div>
          {baris.length === 0 && <p className="mt-4 text-slate-500 text-[13px]">Belum ada obat. Klik Tambah pada daftar obat.</p>}
          {baris.map((o) => {
            const it = keranjang[o.id];
            const bersihItem = Math.max(0, o.harga * it.jumlah - it.diskonItem);
            return (
              <div key={o.id} className="mt-3 pb-3 border-b border-bingkai">
                <div className="flex justify-between">
                  <button type="button" onClick={() => bukaPopup(o)} className="font-semibold text-left hover:text-utama">{o.nama}</button>
                  <button onClick={() => ubahQtyKeranjang(o, -it.jumlah)} aria-label="Hapus"><Trash2 size={14} className="text-slate-500" /></button>
                </div>
                <div className="flex items-center justify-between mt-2">
                  <div className="flex items-center gap-2 border border-bingkai rounded-kontrol">
                    <button className="p-2" onClick={() => ubahQtyKeranjang(o, -1)} aria-label="Kurangi"><Minus size={12} /></button>
                    <span className="w-6 text-center font-semibold">{it.jumlah}</span>
                    <button className="p-2" onClick={() => ubahQtyKeranjang(o, 1)} aria-label="Tambah"><Plus size={12} /></button>
                  </div>
                  <span className="text-[12px] text-slate-500">× {rupiah(o.harga)}</span>
                  <b>{rupiah(bersihItem)}</b>
                </div>
                {it.diskonItem > 0 && (
                  <p className="mt-1 text-[11px] text-utama text-right">Diskon item: −{rupiah(it.diskonItem)}</p>
                )}
              </div>
            );
          })}
          <div className="flex justify-between mt-4 text-slate-500"><span>Subtotal</span><b className="text-teks">{rupiah(subtotal)}</b></div>
          <label className="block mt-3 font-semibold text-[13px]">Diskon transaksi (Rp)</label>
          <input className="input mt-1" type="number" min={0} value={diskon || ""} onChange={(e) => setDiskon(Math.max(0, Number(e.target.value) || 0))} />
          <div className="mt-3 flex justify-between items-center bg-lembut rounded-kontrol px-4 py-3 text-utama">
            <b>Total</b><b className="text-[22px]">{rupiah(total)}</b>
          </div>
          <p className="mt-4 text-[13px] font-semibold">Cara bayar</p>
          <div className="flex gap-2 mt-2">
            {METODE.map((m) => (
              <button key={m} onClick={() => setMetode(m)}
                className={`btn h-9 ${metode === m ? "bg-utama text-white" : "border border-bingkai text-utama"}`}>{m}</button>
            ))}
          </div>
          {metode === "Tunai" && (
            <div className="grid grid-cols-2 gap-3 mt-3">
              <div><label className="text-[13px] font-semibold">Tunai diterima (Rp)</label>
                <input className="input mt-1" type="number" min={0} value={tunai || ""} onChange={(e) => setTunai(Math.max(0, Number(e.target.value) || 0))} /></div>
              <div><p className="text-[13px] text-slate-500">Kembalian</p><p className="mt-3 font-extrabold text-utama text-[18px]">{rupiah(kembalian)}</p></div>
            </div>
          )}
          {pesan && <p className={`mt-3 text-[13px] rounded-kontrol px-3 py-2 ${pesan.ok ? "bg-lembut text-utama" : "bg-red-50 text-error"}`}>{pesan.teks}</p>}
          <button disabled={sibuk || baris.length === 0} onClick={proses} className="btn-utama w-full mt-4 disabled:opacity-50">
            {sibuk ? "Memproses…" : `Bayar · ${rupiah(total)}`}
          </button>
        </aside>
      </div>

      {/* Pop-up tambah item dari bawah layar (Bottom Sheet) */}
      {pilihObat && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 backdrop-blur-[1px]">
          <div className="fixed inset-0" onClick={() => setPilihObat(null)} aria-hidden="true" />
          <div className="relative z-10 w-full max-w-[480px] bg-white rounded-t-2xl border-t border-bingkai p-5 shadow-2xl">
            <div className="w-10 h-1 rounded-full bg-slate-300 mx-auto mb-3" />
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-extrabold text-[18px]">{pilihObat.nama}</h3>
                <p className="text-[12px] text-slate-500">{pilihObat.kode} · {pilihObat.kategori}</p>
              </div>
              <button
                type="button"
                onClick={() => setPilihObat(null)}
                className="p-1.5 rounded-kontrol text-slate-500 hover:bg-slate-100"
                aria-label="Tutup"
              >
                <X size={18} />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 text-[13px] bg-slate-50 rounded-kontrol p-3 border border-bingkai">
              <div>
                <p className="text-[11px] text-slate-500">Harga / {pilihObat.satuan.toLowerCase()}</p>
                <p className="font-bold text-utama text-[15px]">{rupiah(pilihObat.harga)}</p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Stok tersedia</p>
                <p className="font-bold">{pilihObat.stok} {pilihObat.satuan}</p>
              </div>
              <div className="col-span-2 pt-2 border-t border-bingkai">
                <p className="text-[11px] text-slate-500">Batch dipilih otomatis (FEFO)</p>
                <p className="font-semibold text-teks">
                  {pilihObat.batchFefo
                    ? `${pilihObat.batchFefo.kodeBatch} · Kedaluwarsa ${pilihObat.batchFefo.kedaluwarsa}`
                    : "—"}
                </p>
              </div>
            </div>

            <div className="mt-4 flex items-center justify-between">
              <div>
                <p className="font-semibold text-[13px]">Jumlah</p>
                <p className="text-[12px] text-slate-500">Satuan: {pilihObat.satuan}</p>
              </div>
              <div className="flex items-center gap-3 border border-bingkai rounded-kontrol px-1 py-1">
                <button
                  type="button"
                  onClick={() => setQtyPopup((q) => Math.max(1, q - 1))}
                  className="p-2 rounded-kontrol hover:bg-slate-100"
                  aria-label="Kurangi jumlah"
                >
                  <Minus size={16} />
                </button>
                <span className="w-8 text-center font-extrabold text-[16px]">{qtyPopup}</span>
                <button
                  type="button"
                  onClick={() => setQtyPopup((q) => Math.min(pilihObat.stok, q + 1))}
                  className="p-2 rounded-kontrol hover:bg-slate-100"
                  aria-label="Tambah jumlah"
                >
                  <Plus size={16} />
                </button>
              </div>
            </div>

            <div className="mt-4">
              <label className="font-semibold text-[13px]">Diskon per item (Rp)</label>
              <input
                type="number"
                min={0}
                max={pilihObat.harga * qtyPopup}
                value={diskonPopup || ""}
                onChange={(e) => setDiskonPopup(Math.max(0, Number(e.target.value) || 0))}
                placeholder="0"
                className="input mt-1"
              />
            </div>

            <div className="mt-4 flex items-center justify-between bg-lembut rounded-kontrol px-4 py-2.5 text-utama">
              <span className="text-[13px] font-semibold">Subtotal item</span>
              <b className="text-[18px]">{rupiah(subtotalPopup)}</b>
            </div>

            <button
              type="button"
              onClick={masukkanKeKeranjang}
              className="btn-utama w-full mt-4"
            >
              Masukkan ke keranjang
            </button>
          </div>
        </div>
      )}
    </>
  );
}
