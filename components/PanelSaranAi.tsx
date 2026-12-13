import { Sparkles, ArrowRight } from "lucide-react";
import type { SaranRestok } from "@/lib/saran-restok";
import { buatDrafDariSaran } from "@/app/(app)/stok/actions";
import Lencana from "./Lencana";

export default function PanelSaranAi({
  saran,
  supplier,
}: {
  saran: SaranRestok[];
  supplier: { id: number; nama: string }[];
}) {
  return (
    <section className="kartu p-5 mb-5 border-teal-200 bg-gradient-to-br from-teal-50/60 to-white">
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="flex items-center gap-2.5">
          <div className="grid place-items-center w-9 h-9 rounded-kontrol bg-utama text-white shrink-0">
            <Sparkles size={18} />
          </div>
          <div>
            <h2 className="font-extrabold text-[16px] text-teks">Saran Stok &amp; Pemesanan (AI)</h2>
            <p className="text-[12px] text-slate-500">
              Dianalisis otomatis dari riwayat penjualan 30 hari terakhir &amp; stok layak jual saat ini. Tekan untuk langsung jadi draf Pemesanan.
            </p>
          </div>
        </div>
        <Lencana
          label={`${saran.length} rekomendasi`}
          kelas={saran.length > 0 ? "bg-lembut text-utama" : "bg-slate-100 text-slate-600"}
        />
      </div>

      {saran.length === 0 ? (
        <p className="text-[13px] text-slate-600 bg-white rounded-kontrol border border-bingkai px-4 py-3">
          Semua stok obat saat ini masih mencukupi berdasarkan batas minimum dan kecepatan penjualan 30 hari terakhir.
        </p>
      ) : (
        <div className="grid gap-3">
          {saran.map((s) => {
            const defaultSup = s.supplierId ?? supplier[0]?.id ?? 0;
            const ringkasanAi =
              s.perMinggu > 0 && s.sisaHariStok !== null
                ? `±${s.perMinggu}/${s.satuan.toLowerCase()}/minggu, cukup ${s.sisaHariStok} hari`
                : `stok ${s.stokLayak}/${s.minimum}`;
            return (
              <form
                key={s.obatId}
                action={buatDrafDariSaran}
                className="bg-white rounded-kontrol border border-bingkai p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
              >
                <input type="hidden" name="namaObat" value={s.nama} />
                <input type="hidden" name="satuan" value={s.satuan} />
                <input type="hidden" name="ringkasanAi" value={ringkasanAi} />

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Lencana
                      label={s.urgensi}
                      kelas={s.urgensi === "Kritis" ? "bg-red-50 text-error" : "bg-amber-50 text-amber-700"}
                    />
                    <span className="font-bold text-[14px]">{s.nama}</span>
                    <span className="text-[11px] text-slate-500">{s.kode}</span>
                  </div>
                  <p className="mt-1.5 text-[13px] text-slate-700 leading-snug">
                    &ldquo;{s.kalimatAi}&rdquo;
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <select
                    name="supplierId"
                    defaultValue={defaultSup}
                    required
                    aria-label="Supplier"
                    className="h-9 px-2.5 rounded-kontrol border border-bingkai text-[12px] bg-white max-w-[170px]"
                  >
                    {supplier.map((sup) => (
                      <option key={sup.id} value={sup.id}>
                        {sup.nama}
                      </option>
                    ))}
                  </select>
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      name="jumlah"
                      min={1}
                      defaultValue={s.saranJumlah}
                      required
                      aria-label="Jumlah pesan"
                      className="w-20 h-9 px-2 rounded-kontrol border border-bingkai text-[12px] font-bold text-center bg-white"
                    />
                    <span className="text-[12px] text-slate-500">{s.satuan.toLowerCase()}</span>
                  </div>
                  <button
                    type="submit"
                    disabled={supplier.length === 0}
                    className="btn-utama h-9 px-3 text-[12px] disabled:opacity-40"
                  >
                    Buat Draf <ArrowRight size={14} />
                  </button>
                </div>
              </form>
            );
          })}
        </div>
      )}
    </section>
  );
}
