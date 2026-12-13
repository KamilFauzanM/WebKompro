"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { wajibLogin } from "@/lib/auth";
import { parseTanggalKalenderUtc, rentangWaktuHariJakartaUtc } from "@/lib/tanggal";

function ke(tab: string, p: { ok?: string; galat?: string }): never {
  const q = new URLSearchParams({ tab });
  if (p.ok) q.set("ok", p.ok);
  if (p.galat) q.set("galat", p.galat);
  revalidatePath("/", "layout");
  redirect(`/stok?${q.toString()}`);
}

const MAX_INT = 2_147_483_647;

// ---------- Pemesanan (SP-YYYYMMDD-XXX) ----------
export async function buatPemesanan(fd: FormData) {
  const sesi = await wajibLogin();
  const supplierId = Number(fd.get("supplierId"));
  const catatan = String(fd.get("catatan") || "").trim().slice(0, 500) || null;

  if (!Number.isSafeInteger(supplierId) || supplierId <= 0) {
    ke("pemesanan", { galat: "Pilih supplier terlebih dahulu." });
  }

  let nomorBaru = "";
  let galat: string | null = null;

  try {
    await db.$transaction(async (tx) => {
      const sup = await tx.supplier.findUnique({ where: { id: supplierId }, select: { id: true } });
      if (!sup) throw new Error("Supplier tidak ditemukan.");

      const { awal, akhir, penandaTanggal } = rentangWaktuHariJakartaUtc();
      const yyyy = String(penandaTanggal.getUTCFullYear());
      const mm = String(penandaTanggal.getUTCMonth() + 1).padStart(2, "0");
      const dd = String(penandaTanggal.getUTCDate()).padStart(2, "0");
      const prefix = `SP-${yyyy}${mm}${dd}-`;

      const hariIni = await tx.pemesanan.findMany({
        where: { tanggal: { gte: awal, lt: akhir }, nomor: { startsWith: prefix } },
        select: { nomor: true },
        orderBy: { nomor: "desc" },
        take: 1,
      });
      const lastSeq = hariIni[0] ? Number(hariIni[0].nomor.slice(prefix.length)) || 0 : 0;
      nomorBaru = `${prefix}${String(lastSeq + 1).padStart(3, "0")}`;

      await tx.pemesanan.create({
        data: { nomor: nomorBaru, supplierId, catatan, pembuatId: sesi.id, status: "Menunggu" },
      });
    }, { maxWait: 10_000, timeout: 20_000 });
  } catch (error) {
    galat = error instanceof Error ? error.message : "Gagal membuat pemesanan.";
  }

  if (galat) ke("pemesanan", { galat });
  ke("pemesanan", { ok: `Pesanan ${nomorBaru} berhasil dibuat.` });
}

export async function batalkanPemesanan(fd: FormData) {
  await wajibLogin();
  const id = Number(fd.get("id"));
  const p = await db.pemesanan.findUnique({ where: { id } });
  if (!p) ke("pemesanan", { galat: "Pesanan tidak ditemukan." });
  if (p.status !== "Menunggu") ke("pemesanan", { galat: `Pesanan ${p.nomor} sudah ${p.status.toLowerCase()}.` });
  await db.pemesanan.update({ where: { id }, data: { status: "Dibatalkan" } });
  ke("pemesanan", { ok: `Pesanan ${p.nomor} dibatalkan.` });
}

export async function buatDrafDariSaran(fd: FormData) {
  const sesi = await wajibLogin();
  const supplierId = Number(fd.get("supplierId"));
  const namaObat = String(fd.get("namaObat") || "").trim();
  const satuan = String(fd.get("satuan") || "").trim().toLowerCase();
  const jumlah = Number(fd.get("jumlah"));
  const ringkasanAi = String(fd.get("ringkasanAi") || "").trim();

  if (!Number.isSafeInteger(supplierId) || supplierId <= 0) {
    ke("pemesanan", { galat: "Tambahkan minimal satu supplier di Data Master terlebih dahulu." });
  }
  if (!namaObat || !Number.isSafeInteger(jumlah) || jumlah <= 0) {
    ke("pemesanan", { galat: "Data saran pemesanan tidak valid." });
  }

  let nomorBaru = "";
  let galat: string | null = null;

  try {
    await db.$transaction(async (tx) => {
      const sup = await tx.supplier.findUnique({ where: { id: supplierId }, select: { id: true } });
      if (!sup) throw new Error("Supplier tidak ditemukan.");

      const { awal, akhir, penandaTanggal } = rentangWaktuHariJakartaUtc();
      const yyyy = String(penandaTanggal.getUTCFullYear());
      const mm = String(penandaTanggal.getUTCMonth() + 1).padStart(2, "0");
      const dd = String(penandaTanggal.getUTCDate()).padStart(2, "0");
      const prefix = `SP-${yyyy}${mm}${dd}-`;

      const hariIni = await tx.pemesanan.findMany({
        where: { tanggal: { gte: awal, lt: akhir }, nomor: { startsWith: prefix } },
        select: { nomor: true },
        orderBy: { nomor: "desc" },
        take: 1,
      });
      const lastSeq = hariIni[0] ? Number(hariIni[0].nomor.slice(prefix.length)) || 0 : 0;
      nomorBaru = `${prefix}${String(lastSeq + 1).padStart(3, "0")}`;

      const catatan = `[Saran AI] ${namaObat} — pesan ${jumlah} ${satuan}${ringkasanAi ? ` (${ringkasanAi})` : ""}`.slice(0, 500);
      await tx.pemesanan.create({
        data: { nomor: nomorBaru, supplierId, catatan, pembuatId: sesi.id, status: "Menunggu" },
      });
    }, { maxWait: 10_000, timeout: 20_000 });
  } catch (error) {
    galat = error instanceof Error ? error.message : "Gagal membuat draf pemesanan.";
  }

  if (galat) ke("pemesanan", { galat });
  ke("pemesanan", { ok: `Draf pesanan ${nomorBaru} (${namaObat} · ${jumlah} ${satuan}) berhasil dibuat dari Saran AI.` });
}

// ---------- Stok Masuk (Multi-item, Konsinyasi, Diskon %, PPN %) ----------
export type BarisStokMasuk = {
  obatId: number;
  kodeBatch: string;
  kedaluwarsa: string;
  jumlah: number;
  hargaDistributor: number;
  diskonPersen: number;
  ppnPersen: number;
};

export type InputStokMasuk = {
  jenis: "Beli putus" | "Konsinyasi";
  pemesananId: number | null;
  supplierId: number;
  invoice: string;
  items: BarisStokMasuk[];
};

export async function simpanStokMasuk(input: InputStokMasuk): Promise<{ ok: true; pesan: string } | { ok: false; error: string }> {
  const sesi = await wajibLogin();
  const jenis = input.jenis === "Konsinyasi" ? "Konsinyasi" : "Beli putus";
  const supplierId = Number(input.supplierId);
  const pemesananId = input.pemesananId && Number.isSafeInteger(Number(input.pemesananId)) && Number(input.pemesananId) > 0
    ? Number(input.pemesananId)
    : null;
  const invoice = String(input.invoice || "").trim().slice(0, 100) || "TANPA-INVOICE";

  if (!Number.isSafeInteger(supplierId) || supplierId <= 0) {
    return { ok: false, error: "Pilih supplier terlebih dahulu." };
  }
  if (!Array.isArray(input.items) || input.items.length === 0) {
    return { ok: false, error: "Tambahkan minimal satu baris obat." };
  }

  const parsedItems: {
    obatId: number;
    kodeBatch: string;
    kedaluwarsa: Date;
    jumlah: number;
    hargaDistributor: number;
    diskonPersen: number;
    ppnPersen: number;
    hargaBeliBersih: number;
    subtotal: number;
  }[] = [];

  for (let i = 0; i < input.items.length; i++) {
    const it = input.items[i];
    const no = i + 1;
    const obatId = Number(it.obatId);
    const kodeBatch = String(it.kodeBatch || "").trim().toUpperCase();
    const kedaluwarsa = parseTanggalKalenderUtc(String(it.kedaluwarsa || "").trim());
    const jumlah = Number(it.jumlah);
    const hargaDistributor = Number(it.hargaDistributor);
    const diskonPersen = Number(it.diskonPersen || 0);
    const ppnPersen = Number(it.ppnPersen || 0);

    if (!Number.isSafeInteger(obatId) || obatId <= 0) return { ok: false, error: `Baris ${no}: pilih obat.` };
    if (!kodeBatch || kodeBatch.length > 80) return { ok: false, error: `Baris ${no}: kode batch wajib diisi.` };
    if (!kedaluwarsa) return { ok: false, error: `Baris ${no}: tanggal kedaluwarsa tidak valid.` };
    if (!Number.isSafeInteger(jumlah) || jumlah <= 0 || jumlah > MAX_INT) return { ok: false, error: `Baris ${no}: jumlah harus angka bulat > 0.` };
    if (!Number.isSafeInteger(hargaDistributor) || hargaDistributor < 0 || hargaDistributor > MAX_INT) {
      return { ok: false, error: `Baris ${no}: harga distributor tidak valid.` };
    }
    if (!Number.isFinite(diskonPersen) || diskonPersen < 0 || diskonPersen > 100) {
      return { ok: false, error: `Baris ${no}: diskon harus antara 0% sampai 100%.` };
    }
    if (!Number.isFinite(ppnPersen) || ppnPersen < 0 || ppnPersen > 100) {
      return { ok: false, error: `Baris ${no}: PPN harus antara 0% sampai 100%.` };
    }

    const hargaBeliBersih = Math.round(hargaDistributor * (1 - diskonPersen / 100) * (1 + ppnPersen / 100));
    const subtotal = hargaBeliBersih * jumlah;
    if (!Number.isSafeInteger(hargaBeliBersih) || !Number.isSafeInteger(subtotal) || subtotal > MAX_INT) {
      return { ok: false, error: `Baris ${no}: nominal melebihi batas yang didukung.` };
    }

    parsedItems.push({ obatId, kodeBatch, kedaluwarsa, jumlah, hargaDistributor, diskonPersen, ppnPersen, hargaBeliBersih, subtotal });
  }

  const totalFaktur = parsedItems.reduce((a, b) => a + b.subtotal, 0);
  if (!Number.isSafeInteger(totalFaktur) || totalFaktur > MAX_INT) {
    return { ok: false, error: "Total faktur melebihi batas nominal yang didukung." };
  }

  try {
    await db.$transaction(async (tx) => {
      const supplier = await tx.supplier.findUnique({ where: { id: supplierId }, select: { id: true } });
      if (!supplier) throw new Error("Supplier tidak ditemukan.");

      if (pemesananId) {
        const pesanan = await tx.pemesanan.findUnique({ where: { id: pemesananId } });
        if (!pesanan) throw new Error("Nomor pesanan tidak ditemukan.");
        if (pesanan.status !== "Menunggu") throw new Error(`Pesanan ${pesanan.nomor} sudah berstatus ${pesanan.status}.`);
      }

      const { penandaTanggal } = rentangWaktuHariJakartaUtc();
      const yyyy = String(penandaTanggal.getUTCFullYear());
      const mm = String(penandaTanggal.getUTCMonth() + 1).padStart(2, "0");
      const dd = String(penandaTanggal.getUTCDate()).padStart(2, "0");
      const kodePembelian = `PO-${dd}${mm}${yyyy.slice(-2)}-${randomUUID().slice(0, 6).toUpperCase()}`;

      const pembelian = await tx.pembelian.create({
        data: {
          kode: kodePembelian,
          jenis,
          pemesananId,
          supplierId,
          nomorInvoice: invoice,
          total: totalFaktur,
          terbayar: jenis === "Beli putus" ? totalFaktur : 0,
          status: jenis === "Beli putus" ? "Lunas" : "Belum Lunas",
          pembuatId: sesi.id,
        },
      });

      for (const item of parsedItems) {
        const obat = await tx.obat.findUnique({ where: { id: item.obatId }, select: { id: true, nama: true } });
        if (!obat) throw new Error("Salah satu obat tidak ditemukan.");

        const lama = await tx.batch.findUnique({ where: { obatId_kodeBatch: { obatId: item.obatId, kodeBatch: item.kodeBatch } } });
        if (lama && lama.kedaluwarsa.getTime() !== item.kedaluwarsa.getTime()) {
          throw new Error(`Kode batch ${item.kodeBatch} untuk ${obat.nama} sudah tercatat dengan tanggal kedaluwarsa berbeda.`);
        }

        const batch = await tx.batch.upsert({
          where: { obatId_kodeBatch: { obatId: item.obatId, kodeBatch: item.kodeBatch } },
          update: {
            stok: { increment: item.jumlah },
            supplierId,
            jenis,
            hargaBeli: item.hargaBeliBersih,
          },
          create: {
            obatId: item.obatId,
            kodeBatch: item.kodeBatch,
            kedaluwarsa: item.kedaluwarsa,
            stok: item.jumlah,
            supplierId,
            jenis,
            hargaBeli: item.hargaBeliBersih,
          },
        });

        // Perbarui otomatis "Harga beli" di Data Master › Obat dengan harga beli bersih terbaru
        if (item.hargaBeliBersih > 0) {
          await tx.obat.update({
            where: { id: item.obatId },
            data: { hargaBeli: item.hargaBeliBersih },
          });
        }

        await tx.pembelianItem.create({
          data: {
            pembelianId: pembelian.id,
            obatId: item.obatId,
            batchId: batch.id,
            jumlah: item.jumlah,
            hargaDistributor: item.hargaDistributor,
            diskonPersen: item.diskonPersen,
            ppnPersen: item.ppnPersen,
            hargaBeli: item.hargaBeliBersih,
            subtotal: item.subtotal,
          },
        });

        await tx.mutasi.create({
          data: {
            batchId: batch.id,
            jenis: "Pembelian",
            jumlah: item.jumlah,
            referensi: invoice,
            catatan: jenis === "Konsinyasi" ? "Stok masuk konsinyasi" : null,
            petugasId: sesi.id,
          },
        });
      }

      if (pemesananId) {
        await tx.pemesanan.update({ where: { id: pemesananId }, data: { status: "Diterima" } });
      }
    }, { maxWait: 10_000, timeout: 25_000 });

    revalidatePath("/", "layout");
    return {
      ok: true,
      pesan: `Stok masuk (${jenis}) untuk ${parsedItems.length} item obat berhasil disimpan (Faktur: ${invoice}).`,
    };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Gagal menyimpan stok masuk." };
  }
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
  if (!Number.isSafeInteger(fisik) || fisik < 0 || fisik > MAX_INT) {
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

      const jenisMutasi = alasan === "Retur konsinyasi" && fisik < batch.stok ? "Retur" : "Penyesuaian";
      await tx.mutasi.create({
        data: { batchId, jenis: jenisMutasi, jumlah: fisik - batch.stok, referensi: alasan, catatan, petugasId: sesi.id },
      });

      infoBatch = `${batch.obat.nama} (${batch.kodeBatch}) diperbarui dari ${batch.stok} menjadi ${fisik}`;
    }, { maxWait: 10_000, timeout: 20_000 });
  } catch (error) {
    galat = error instanceof Error ? error.message : "Gagal menyimpan penyesuaian stok.";
  }

  if (galat) ke("penyesuaian", { galat });
  ke("penyesuaian", { ok: `Penyesuaian berhasil: ${infoBatch}.` });
}
