"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { wajibLogin } from "@/lib/auth";
import { parseTanggalKalenderUtc } from "@/lib/tanggal";

function ke(tab: string, p: { ok?: string; galat?: string }): never {
  const q = new URLSearchParams({ tab });
  if (p.ok) q.set("ok", p.ok);
  if (p.galat) q.set("galat", p.galat);
  revalidatePath("/", "layout");
  redirect(`/stok?${q.toString()}`);
}

/** Penerimaan stok manual. Perubahan batch dan mutasi dilakukan atomik. */
export async function stokMasuk(fd: FormData) {
  const sesi = await wajibLogin();
  const obatId = Number(fd.get("obatId"));
  const supplierRaw = Number(fd.get("supplierId"));
  const supplierId = Number.isSafeInteger(supplierRaw) && supplierRaw > 0 ? supplierRaw : null;
  const kodeBatch = String(fd.get("kodeBatch") || "").trim().toUpperCase();
  const tanggalExp = String(fd.get("kedaluwarsa") || "").trim();
  const kedaluwarsa = parseTanggalKalenderUtc(tanggalExp);
  const jumlah = Number(fd.get("jumlah"));
  const invoice = String(fd.get("invoice") || "").trim().slice(0, 100) || "TANPA-INVOICE";

  if (!Number.isSafeInteger(obatId) || obatId <= 0) {
    ke("masuk", { galat: "Pilih obat terlebih dahulu." });
  }
  if (!kodeBatch || kodeBatch.length > 80) {
    ke("masuk", { galat: "Kode batch wajib diisi (maksimal 80 karakter)." });
  }
  if (!kedaluwarsa) {
    ke("masuk", { galat: "Tanggal kedaluwarsa tidak valid." });
  }
  if (!Number.isSafeInteger(jumlah) || jumlah <= 0 || jumlah > 2_147_483_647) {
    ke("masuk", { galat: "Jumlah stok masuk harus berupa angka bulat lebih dari 0." });
  }

  let namaObat = "";
  let galat: string | null = null;

  try {
    await db.$transaction(async (tx) => {
      const obat = await tx.obat.findUnique({ where: { id: obatId }, select: { id: true, nama: true, hargaBeli: true } });
      if (!obat) throw new Error("Obat tidak ditemukan.");
      namaObat = obat.nama;

      if (supplierId && !(await tx.supplier.findUnique({ where: { id: supplierId }, select: { id: true } }))) {
        throw new Error("Supplier tidak ditemukan.");
      }

      const lama = await tx.batch.findUnique({ where: { obatId_kodeBatch: { obatId, kodeBatch } } });
      if (lama && lama.kedaluwarsa.getTime() !== kedaluwarsa.getTime()) {
        throw new Error("Kode batch sudah tercatat dengan tanggal kedaluwarsa berbeda. Periksa nomor batch.");
      }

      const hargaMasuk = Number.isSafeInteger(obat.hargaBeli) && obat.hargaBeli > 0 ? obat.hargaBeli : null;
      const batch = await tx.batch.upsert({
        where: { obatId_kodeBatch: { obatId, kodeBatch } },
        update: { stok: { increment: jumlah }, ...(supplierId ? { supplierId } : {}) },
        create: { obatId, kodeBatch, kedaluwarsa, stok: jumlah, supplierId, hargaBeli: hargaMasuk },
      });

      if (hargaMasuk !== null) {
        const stokSebelumMasuk = batch.stok - jumlah;
        // Jika HPP lama tidak diketahui sementara masih ada stok, jangan menebak HPP-nya.
        if (stokSebelumMasuk === 0) {
          await tx.batch.update({ where: { id: batch.id }, data: { hargaBeli: hargaMasuk } });
        } else if (lama?.hargaBeli !== null && lama?.hargaBeli !== undefined) {
          const nilaiLama = BigInt(stokSebelumMasuk) * BigInt(lama.hargaBeli);
          const nilaiMasuk = BigInt(jumlah) * BigInt(hargaMasuk);
          const kuantitasTotal = BigInt(batch.stok);
          const hargaRata = Number((nilaiLama + nilaiMasuk + kuantitasTotal / BigInt(2)) / kuantitasTotal);
          if (!Number.isSafeInteger(hargaRata) || hargaRata < 0 || hargaRata > 2_147_483_647) {
            throw new Error("Perhitungan harga beli batch melebihi batas nominal yang didukung.");
          }
          await tx.batch.update({ where: { id: batch.id }, data: { hargaBeli: hargaRata } });
        }
      }

      await tx.mutasi.create({
        data: { batchId: batch.id, jenis: "Pembelian", jumlah, referensi: invoice, petugasId: sesi.id },
      });
    }, { maxWait: 10_000, timeout: 20_000 });
  } catch (error) {
    galat = error instanceof Error ? error.message : "Gagal menyimpan stok masuk.";
  }

  if (galat) ke("masuk", { galat });
  ke("daftar", { ok: `Stok masuk ${namaObat} (${kodeBatch}) sebanyak ${jumlah} berhasil disimpan.` });
}

/** Penyesuaian stok fisik dan pencatatan selisih dilakukan dalam satu transaksi. */
export async function sesuaikan(fd: FormData) {
  const sesi = await wajibLogin();
  const batchId = Number(fd.get("batchId"));
  const fisik = Number(fd.get("fisik"));
  const alasan = String(fd.get("alasan") || "").trim();
  const catatan = String(fd.get("catatan") || "").trim().slice(0, 500);

  if (!Number.isSafeInteger(batchId) || batchId <= 0) {
    ke("penyesuaian", { galat: "Pilih obat dan batch terlebih dahulu." });
  }
  if (!Number.isSafeInteger(fisik) || fisik < 0 || fisik > 2_147_483_647) {
    ke("penyesuaian", { galat: "Stok fisik harus berupa angka bulat 0 atau lebih." });
  }
  if (!alasan || !catatan) {
    ke("penyesuaian", { galat: "Alasan penyesuaian dan catatan wajib diisi." });
  }

  let infoBatch = "";
  let galat: string | null = null;

  try {
    await db.$transaction(async (tx) => {
      const batch = await tx.batch.findUnique({
        where: { id: batchId },
        include: { obat: { select: { nama: true } } },
      });
      if (!batch) throw new Error("Batch obat tidak ditemukan.");
      if (batch.stok === fisik) {
        throw new Error("Stok fisik sama dengan stok sistem, tidak ada perubahan yang perlu disimpan.");
      }

      const perubahan = await tx.batch.updateMany({
        where: { id: batchId, stok: batch.stok },
        data: { stok: fisik },
      });
      if (perubahan.count !== 1) {
        throw new Error("Stok batch berubah saat penyesuaian. Muat ulang halaman lalu coba lagi.");
      }

      await tx.mutasi.create({
        data: { batchId, jenis: "Penyesuaian", jumlah: fisik - batch.stok, referensi: alasan, catatan, petugasId: sesi.id },
      });

      infoBatch = `${batch.obat.nama} (${batch.kodeBatch}) diperbarui dari ${batch.stok} menjadi ${fisik}`;
    }, { maxWait: 10_000, timeout: 20_000 });
  } catch (error) {
    galat = error instanceof Error ? error.message : "Gagal menyimpan penyesuaian stok.";
  }

  if (galat) ke("penyesuaian", { galat });
  ke("penyesuaian", { ok: `Penyesuaian berhasil: ${infoBatch}.` });
}
