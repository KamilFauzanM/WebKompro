import { db } from "./db";
import { awalHariJakartaUtc, TAMBAH_HARI_MS } from "./tanggal";

export type SaranRestok = {
  obatId: number;
  kode: string;
  nama: string;
  satuan: string;
  stokLayak: number;
  minimum: number;
  terjual30Hari: number;
  perMinggu: number;
  sisaHariStok: number | null;
  saranJumlah: number;
  urgensi: "Kritis" | "Segera";
  supplierId: number | null;
  supplierNama: string | null;
  kalimatAi: string;
};

function bulatkanPesan(n: number) {
  if (n <= 10) return Math.max(5, Math.ceil(n / 5) * 5);
  if (n <= 100) return Math.ceil(n / 5) * 5;
  return Math.ceil(n / 10) * 10;
}

/**
 * Menganalisis riwayat penjualan 30 hari terakhir dan stok layak jual saat ini
 * untuk menghasilkan saran pemesanan obat (AI Restock Assistant).
 */
export async function ambilSaranRestok(): Promise<SaranRestok[]> {
  const awalHari = awalHariJakartaUtc();
  const sejak30Hari = new Date(Date.now() - 30 * TAMBAH_HARI_MS);

  const [obatList, item30Hari] = await Promise.all([
    db.obat.findMany({
      include: {
        batch: {
          include: { supplier: { select: { id: true, nama: true } } },
          orderBy: { id: "desc" },
        },
      },
      orderBy: { nama: "asc" },
    }),
    db.itemTransaksi.groupBy({
      by: ["obatId"],
      where: {
        transaksi: {
          dibatalkan: false,
          waktu: { gte: sejak30Hari },
        },
      },
      _sum: { jumlah: true },
    }),
  ]);

  const terjualMap = new Map<number, number>();
  for (const row of item30Hari) {
    terjualMap.set(row.obatId, row._sum.jumlah ?? 0);
  }

  const hasil: SaranRestok[] = [];

  for (const o of obatList) {
    const stokLayak = o.batch
      .filter((b) => b.kedaluwarsa >= awalHari && b.stok > 0)
      .reduce((sum, b) => sum + b.stok, 0);

    const terjual30Hari = terjualMap.get(o.id) ?? 0;
    const rataPerHari = terjual30Hari / 30;
    const perMinggu = terjual30Hari > 0 ? Math.max(1, Math.round((terjual30Hari / 30) * 7)) : 0;
    const sisaHariStok = rataPerHari > 0 ? Math.floor(stokLayak / rataPerHari) : null;

    const dibawahMin = stokLayak < o.minimum;
    const menipisBerdasarkanJual = sisaHariStok !== null && sisaHariStok <= 14;
    if (!dibawahMin && !menipisBerdasarkanJual) continue;

    // Target persediaan: cukup untuk 30 hari penjualan atau minimal 2x stok minimum
    const targetStok = Math.max(
      o.minimum * 2,
      Math.ceil(rataPerHari * 30),
      o.minimum + 10,
    );
    const saranJumlah = bulatkanPesan(Math.max(5, targetStok - stokLayak));
    const urgensi: "Kritis" | "Segera" =
      stokLayak === 0 || (sisaHariStok !== null && sisaHariStok <= 5) || stokLayak < o.minimum / 2
        ? "Kritis"
        : "Segera";

    const batchDenganSupplier = o.batch.find((b) => b.supplier !== null);
    const supplierId = batchDenganSupplier?.supplier?.id ?? null;
    const supplierNama = batchDenganSupplier?.supplier?.nama ?? null;
    const sat = o.satuan.toLowerCase();

    let kalimatAi: string;
    if (perMinggu > 0 && stokLayak === 0) {
      kalimatAi = `${o.nama} terjual ±${perMinggu} ${sat}/minggu dan stok layak jual habis, pesan ${saranJumlah} ${sat}.`;
    } else if (perMinggu > 0 && sisaHariStok !== null) {
      kalimatAi = `${o.nama} terjual ±${perMinggu} ${sat}/minggu, stok cukup ${sisaHariStok} hari lagi, pesan ${saranJumlah} ${sat}.`;
    } else if (stokLayak === 0) {
      kalimatAi = `${o.nama} stok layak jual habis (minimum ${o.minimum} ${sat}), segera pesan ${saranJumlah} ${sat}.`;
    } else {
      kalimatAi = `${o.nama} tersisa ${stokLayak} ${sat} (di bawah minimum ${o.minimum} ${sat}), pesan ${saranJumlah} ${sat}.`;
    }

    hasil.push({
      obatId: o.id,
      kode: o.kode,
      nama: o.nama,
      satuan: o.satuan,
      stokLayak,
      minimum: o.minimum,
      terjual30Hari,
      perMinggu,
      sisaHariStok,
      saranJumlah,
      urgensi,
      supplierId,
      supplierNama,
      kalimatAi,
    });
  }

  // Urutkan yang paling kritis & sisa hari paling pendek terlebih dahulu
  hasil.sort((a, b) => {
    if (a.urgensi !== b.urgensi) return a.urgensi === "Kritis" ? -1 : 1;
    const ha = a.sisaHariStok ?? 999;
    const hb = b.sisaHariStok ?? 999;
    if (ha !== hb) return ha - hb;
    return a.stokLayak - b.stokLayak;
  });

  return hasil;
}
