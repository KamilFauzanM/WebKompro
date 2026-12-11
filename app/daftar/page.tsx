"use client";
import { useState } from "react";
import Link from "next/link";
import { User, Mail, KeyRound, Eye, EyeOff, ArrowRight, UserPlus } from "lucide-react";
import { daftar } from "../login/actions";

export default function Daftar() {
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  const [sibuk, setSibuk] = useState(false);
  const [lihatSandi, setLihatSandi] = useState(false);
  const [lihatUlang, setLihatUlang] = useState(false);

  return (
    <main className="min-h-screen grid place-items-center px-4 py-8">
      <form
        className="w-full max-w-[440px]"
        action={async (fd) => {
          setError("");
          setOk("");
          setSibuk(true);
          const r = await daftar(fd);
          setSibuk(false);
          if (r?.error) setError(r.error);
          if (r?.ok) setOk(r.ok);
        }}
      >
        <div className="grid place-items-center w-14 h-14 rounded-2xl bg-lembut text-utama">
          <UserPlus size={24} />
        </div>
        <h1 className="mt-5 text-[30px] font-extrabold">Daftar akun baru</h1>
        <p className="mt-2 text-slate-500">
          Akun baru akan masuk dengan status <b>Menunggu</b> hingga diaktifkan oleh Admin apotek.
        </p>

        <label className="block mt-6 font-semibold" htmlFor="nama">Nama lengkap</label>
        <div className="relative mt-2">
          <User size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input id="nama" name="nama" required placeholder="Nama lengkap Anda" className="input pl-10" />
        </div>

        <label className="block mt-4 font-semibold" htmlFor="email">Email</label>
        <div className="relative mt-2">
          <Mail size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input id="email" name="email" type="email" required placeholder="nama@apotek.id" className="input pl-10" />
        </div>

        <label className="block mt-4 font-semibold" htmlFor="sandi">Kata sandi</label>
        <div className="relative mt-2">
          <KeyRound size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            id="sandi"
            name="sandi"
            type={lihatSandi ? "text" : "password"}
            required
            minLength={8}
            placeholder="Minimal 8 karakter"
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

        <label className="block mt-4 font-semibold" htmlFor="ulang">Ulangi kata sandi</label>
        <div className="relative mt-2">
          <KeyRound size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            id="ulang"
            name="ulang"
            type={lihatUlang ? "text" : "password"}
            required
            minLength={8}
            placeholder="Ketik ulang kata sandi"
            className="input pl-10 pr-10"
          />
          <button
            type="button"
            onClick={() => setLihatUlang((v) => !v)}
            aria-label={lihatUlang ? "Sembunyikan ulangi kata sandi" : "Tampilkan ulangi kata sandi"}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-utama"
          >
            {lihatUlang ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>

        {error && <p className="mt-3 text-[12px] text-error bg-red-50 border border-error rounded-kontrol px-3 py-2">{error}</p>}
        {ok && <p className="mt-3 text-[13px] text-sukses bg-green-50 border border-green-200 rounded-kontrol px-3 py-2">{ok}</p>}

        <button disabled={sibuk} className="btn-utama w-full mt-5 disabled:opacity-50">
          <ArrowRight size={16} />
          {sibuk ? "Mendaftar…" : "Daftar akun"}
        </button>

        <p className="mt-6 text-center text-[13px] text-slate-600">
          Sudah punya akun?{" "}
          <Link href="/login" className="font-bold text-utama hover:underline">
            Masuk di sini
          </Link>
        </p>
      </form>
    </main>
  );
}
