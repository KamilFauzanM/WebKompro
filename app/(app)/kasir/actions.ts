"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { wajibLogin } from "@/lib/auth";
import { awalHariJakartaUtc, rentangWaktuHariJakartaUtc } from "@/lib/tanggal";

type ItemInput = { obatId: number; jumlah: number; diskonItem?: number };
type Input = { items: ItemInput[]; diskon: number; metode: string; tunai: number };
type Hasil = { error: string } | { kode: string; kembalian: number };

const METODE_PEMBAYARAN = ["Tunai", "QRIS", "Debit"] as const;

function validasiDanGabungkanItems(items: unknown): { obatId: number; jumlah: number; diskonItem: number }[] | null {
  if (!Array.isArray(items) || items.length === 0 || items.length > 100) return null;
  const perObat = new Map<number, { jumlah: number; diskonItem: number }>();
  for (const item of items) {
    if (!item || typeof item !== "object") return null;
    const obatId = Number((item as ItemInput).obatId);
    const jumlah = Number((item as ItemInput).jumlah);
    const diskonItem = Number((item as ItemInput).diskonItem ?? 0);
    if (
      !Number.isSafeInteger(obatId) || obatId <= 0 ||
      !Number.isSafeInteger(jumlah) || jumlah <= 0 ||
      !Number.isSafeInteger(diskonItem) || diskonItem < 0
    ) return null;
    const prev = perObat.get(obatId) ?? { jumlah: 0, diskonItem: 0 };
    const totalJumlah = prev.jumlah + jumlah;
    const totalDiskon = prev.diskonItem + diskonItem;
    if (!Number.isSafeInteger(totalJumlah) || !Number.isSafeInteger(totalDiskon)) return null;
    perObat.set(obatId, { jumlah: totalJumlah, diskonItem: totalDiskon });
  }
  return Array.from(perObat, ([obatId, v]) => ({ obatId, jumlah: v.jumlah, diskonItem: v.diskonItem }));
}

/**
 * Menyelesaikan penjualan dengan FEFO. Perubahan batch, transaksi, item,
 * dan mutasi stok terjadi dalam satu transaksi database.
 */
export async function bayar(input: Input): Promise<Hasil> {
  const sesi = await wajibLogin();
  if (!input || typeof input !== "object") return { error: "Data transaksi tidak valid." };

  const items = validasiDanGabungkanItems(input.items);
  if (!items) return { error: "Keranjang kosong atau berisi jumlah/diskon obat yang tidak valid." };
  if (!Number.isSafeInteger(input.diskon) || input.diskon < 0) return { error: "Diskon harus berupa angka bulat dan tidak boleh negatif." };
  if (!Number.isSafeInteger(input.tunai) || input.tunai < 0 || input.tunai > 2_147_483_647) return { error: "Jumlah pembayaran tidak valid." };
  if (!(METODE_PEMBAYARAN as readonly string[]).includes(input.metode)) return { error: "Metode pembayaran tidak dikenal." };

  try {
    const hasil = await db.$transaction(async (tx) => {
      const baris: { obatId: number; batchId: number; jumlah: number; harga: number; diskon: number; hargaPokok: number | null }[] = [];
      let subtotalKotor = 0;
      let totalDiskonItem = 0;
      const awalHari = awalHariJakartaUtc();

      for (const item of items) {
        const obat = await tx.obat.findUnique({ where: { id: item.obatId } });
        if (!obat || !Number.isSafeInteger(obat.hargaJual) || obat.hargaJual <= 0) {
          throw new Error("Data obat tidak valid atau harga jual belum benar.");
        }

        const subtotalBaris = obat.hargaJual * item.jumlah;
        if (item.diskonItem > subtotalBaris) {
          throw new Error(`Diskon item untuk ${obat.nama} melebihi subtotal item.`);
        }

        const batch = await tx.batch.findMany({
          where: { obatId: obat.id, stok: { gt: 0 }, kedaluwarsa: { gte: awalHari } },
          orderBy: [{ kedaluwarsa: "asc" }, { id: "asc" }],
        });
        const tersedia = batch.reduce((total, current) => total + current.stok, 0);
        if (tersedia < item.jumlah) throw new Error(`Stok ${obat.nama} tidak cukup. Tersedia ${tersedia}.`);

        let sisa = item.jumlah;
        let diskonTersisa = item.diskonItem;
        for (const b of batch) {
          if (sisa <= 0) break;
          const ambil = Math.min(b.stok, sisa);
          if (ambil <= 0) continue;

          const perubahan = await tx.batch.updateMany({
            where: { id: b.id, stok: { gte: ambil } },
            data: { stok: { decrement: ambil } },
          });
          if (perubahan.count !== 1) {
            throw new Error(`Stok ${obat.nama} berubah saat transaksi. Muat ulang kasir lalu coba lagi.`);
          }

          const diskonBaris = Math.min(diskonTersisa, obat.hargaJual * ambil);
          diskonTersisa -= diskonBaris;

          baris.push({
            obatId: obat.id,
            batchId: b.id,
            jumlah: ambil,
            harga: obat.hargaJual,
            diskon: diskonBaris,
            hargaPokok: b.hargaBeli,
          });
          sisa -= ambil;
        }
        if (sisa > 0) throw new Error(`Stok ${obat.nama} berubah saat transaksi. Muat ulang kasir lalu coba lagi.`);

        subtotalKotor += subtotalBaris;
        totalDiskonItem += item.diskonItem;
        if (!Number.isSafeInteger(subtotalKotor) || subtotalKotor > 2_147_483_647) {
          throw new Error("Total transaksi melebihi batas nominal yang didukung.");
        }
      }

      const subtotalSetelahDiskonItem = subtotalKotor - totalDiskonItem;
      if (input.diskon > subtotalSetelahDiskonItem) throw new Error("Diskon transaksi tidak boleh melebihi subtotal.");
      const totalDiskon = totalDiskonItem + input.diskon;
      const total = subtotalKotor - totalDiskon;
      if (input.metode === "Tunai" && input.tunai < total) throw new Error("Uang tunai kurang dari total transaksi.");

      const { penandaTanggal } = rentangWaktuHariJakartaUtc();
      const yyyy = String(penandaTanggal.getUTCFullYear());
      const mm = String(penandaTanggal.getUTCMonth() + 1).padStart(2, "0");
      const dd = String(penandaTanggal.getUTCDate()).padStart(2, "0");
      const kode = `TRX-${dd}${mm}${yyyy.slice(-2)}-${randomUUID().slice(0, 6).toUpperCase()}`;
      const dibayar = input.metode === "Tunai" ? input.tunai : total;
      const kembalian = input.metode === "Tunai" ? input.tunai - total : 0;

      const shift = await tx.shift.findFirst({ where: { penggunaId: sesi.id, kunciAktif: String(sesi.id), tutupPada: null } });
      if (process.env.SHIFT_WAJIB === "true" && !shift) {
        throw new Error("Buka shift terlebih dahulu sebelum melayani transaksi.");
      }

      await tx.transaksi.create({
        data: {
          kode,
          kasirId: sesi.id,
          shiftId: shift?.id ?? null,
          diskon: totalDiskon,
          total,
          metode: input.metode,
          dibayar,
          kembalian,
          item: { create: baris },
        },
      });

      for (const item of baris) {
        await tx.mutasi.create({
          data: { batchId: item.batchId, jenis: "Penjualan", jumlah: -item.jumlah, referensi: kode, petugasId: sesi.id },
        });
      }

      return { kode, kembalian };
    }, { maxWait: 10_000, timeout: 20_000 });

    revalidatePath("/", "layout");
    return hasil;
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Transaksi gagal." };
  }
}

/** Membatalkan transaksi penjualan (khusus Admin) dan mengembalikan stok batch otomatis. */
export async function batalkanTransaksi(input: { transaksiId: number; alasan: string }): Promise<{ ok: true } | { error: string }> {
  const sesi = await wajibLogin(true); // Khusus Admin
  const transaksiId = Number(input.transaksiId);
  const alasan = String(input.alasan || "").trim().slice(0, 300);

  if (!Number.isSafeInteger(transaksiId) || transaksiId <= 0) return { error: "Transaksi tidak valid." };
  if (!alasan) return { error: "Alasan pembatalan wajib diisi." };

  try {
    await db.$transaction(async (tx) => {
      const trx = await tx.transaksi.findUnique({
        where: { id: transaksiId },
        include: { item: true },
      });
      if (!trx) throw new Error("Transaksi tidak ditemukan.");
      if (trx.dibatalkan) throw new Error("Transaksi ini sudah pernah dibatalkan.");

      const updated = await tx.transaksi.updateMany({
        where: { id: transaksiId, dibatalkan: false },
        data: { dibatalkan: true, alasanBatal: alasan, dibatalkanPada: new Date() },
      });
      if (updated.count !== 1) throw new Error("Transaksi sudah dibatalkan.");

      for (const it of trx.item) {
        await tx.batch.update({
          where: { id: it.batchId },
          data: { stok: { increment: it.jumlah } },
        });
        await tx.mutasi.create({
          data: {
            batchId: it.batchId,
            jenis: "Retur",
            jumlah: it.jumlah,
            referensi: trx.kode,
            catatan: `Batal transaksi: ${alasan}`,
            petugasId: sesi.id,
          },
        });
      }
    }, { maxWait: 10_000, timeout: 20_000 });

    revalidatePath("/", "layout");
    return { ok: true };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Gagal membatalkan transaksi." };
  }
}
