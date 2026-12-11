"use server";
import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { buatSesi, hapusSesi, type Peran } from "@/lib/auth";
import { SANDI_MIN } from "@/lib/master";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function masuk(fd: FormData) {
  const email = String(fd.get("email") || "").trim().toLowerCase();
  const sandi = String(fd.get("sandi") || "");
  const u = await db.pengguna.findUnique({ where: { email } });
  if (!u || !(await bcrypt.compare(sandi, u.sandi))) {
    return { error: "Email atau kata sandi salah." };
  }
  if (!u.aktif) {
    if (u.menunggu) return { error: "Akun Anda masih berstatus Menunggu persetujuan Admin." };
    return { error: "Akun Anda tidak aktif. Hubungi Admin apotek." };
  }
  await buatSesi({ id: u.id, nama: u.nama, peran: u.peran as Peran, tokenVersion: u.tokenVersion });
  redirect("/beranda");
}

export async function daftar(fd: FormData) {
  const nama = String(fd.get("nama") || "").trim();
  const email = String(fd.get("email") || "").trim().toLowerCase();
  const sandi = String(fd.get("sandi") || "");
  const ulang = String(fd.get("ulang") || "");

  if (!nama || nama.length > 100) return { error: "Nama lengkap wajib diisi." };
  if (!EMAIL.test(email)) return { error: "Format email belum benar." };
  if (sandi.length < SANDI_MIN) return { error: `Kata sandi minimal ${SANDI_MIN} karakter.` };
  if (sandi !== ulang) return { error: "Pengulangan kata sandi tidak sama." };

  const ada = await db.pengguna.findUnique({ where: { email } });
  if (ada) return { error: "Email ini sudah terdaftar. Silakan masuk atau gunakan email lain." };

  await db.pengguna.create({
    data: {
      nama,
      email,
      sandi: await bcrypt.hash(sandi, 10),
      peran: "Staf",
      aktif: false,
      menunggu: true,
    },
  });
  return { ok: "Pendaftaran berhasil! Akun Anda berstatus Menunggu dan akan aktif setelah disetujui Admin." };
}

export async function keluar() {
  hapusSesi();
  redirect("/login");
}
