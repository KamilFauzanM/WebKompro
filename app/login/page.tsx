"use client";
import { useState } from "react";
import Link from "next/link";
import { Mail, Eye, EyeOff, KeyRound, ArrowRight } from "lucide-react";
import { masuk } from "./actions";

export default function Login() {
  const [error, setError] = useState("");
  const [lihatSandi, setLihatSandi] = useState(false);

  return (
    <main className="min-h-screen grid place-items-center px-4">
      <form className="w-full max-w-[440px]"
        action={async (fd) => { const r = await masuk(fd); if (r?.error) setError(r.error); }}>
        <div className="grid place-items-center w-14 h-14 rounded-2xl bg-lembut text-utama"><KeyRound size={24} /></div>
        <h1 className="mt-5 text-[32px] font-extrabold">Selamat datang kembali</h1>
        <p className="mt-2 text-slate-500">Masuk ke SIAPOTEK untuk memulai pelayanan apotek.</p>

        <label className="block mt-8 font-semibold" htmlFor="email">Email</label>
        <div className="relative mt-2">
          <Mail size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input id="email" name="email" type="email" required placeholder="nama@sehatsentosa.id" className="input pl-10" />
        </div>

        <label className="block mt-5 font-semibold" htmlFor="sandi">Kata sandi</label>
        <div className="relative mt-2">
          <KeyRound size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            id="sandi"
            name="sandi"
            type={lihatSandi ? "text" : "password"}
            required
            placeholder="Masukkan kata sandi"
            className="input pl-10 pr-10"
          />
          <button
            type="button"
            onClick={() => setLihatSandi((v) => !v)}
            aria-label={lihatSandi ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-utama"
          >
            {lihatSandi ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>

        {error && <p className="mt-3 text-[12px] text-error border border-error rounded-kontrol px-3 py-2">{error}</p>}

        <button className="btn-utama w-full mt-5"><ArrowRight size={16} />Masuk ke SIAPOTEK</button>
        <p className="mt-6 text-center text-[13px] text-slate-600">
          Belum memiliki akun?{" "}
          <Link href="/daftar" className="font-bold text-utama hover:underline">
            Daftar
          </Link>
        </p>
      </form>
    </main>
  );
}
