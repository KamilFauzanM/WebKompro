import { db } from "@/lib/db";
import { wajibLogin } from "@/lib/auth";
import { tanggal, sisaHari } from "@/lib/format";
import { statusBatch } from "@/lib/status";
import Tab from "@/components/Tab";
import Lencana from "@/components/Lencana";
import { buatPemesanan, batalkanPemesanan, sesuaikan } from "./actions";
import StokMasukClient from "./StokMasukClient";
import { ambilSaranRestok } from "@/lib/saran-restok";
import PanelSaranAi from "@/components/PanelSaranAi";

export const dynamic = "force-dynamic";
const TABS = [
  { k: "daftar", label: "Daftar Stok" },
  { k: "pemesanan", label: "Pemesanan" },
  { k: "masuk", label: "Stok Masuk" },
  { k: "penyesuaian", label: "Penyesuaian" },
];

export default async function Stok({
  searchParams,
}: {
  searchParams: { tab?: string; ok?: string; galat?: string };
}) {
  await wajibLogin();
  const tab = TABS.some((item) => item.k === searchParams.tab) ? searchParams.tab! : "daftar";
  const [batch, obat, supplier, pemesanan, saranAi] = await Promise.all([
    db.batch.findMany({
      include: { obat: true, supplier: true },
      orderBy: [{ obat: { nama: "asc" } }, { kedaluwarsa: "asc" }],
    }),
    db.obat.findMany({ orderBy: { nama: "asc" } }),
    db.supplier.findMany({ orderBy: { nama: "asc" } }),
    db.pemesanan.findMany({ include: { supplier: true, pembuat: true }, orderBy: { tanggal: "desc" }, take: 50 }),
    tab === "pemesanan" ? ambilSaranRestok() : Promise.resolve([]),
  ]);

  const pesananAktif = pemesanan
    .filter((p) => p.status === "Menunggu")
    .map((p) => ({ id: p.id, nomor: p.nomor, supplierId: p.supplierId, supplierNama: p.supplier.nama }));

  return (
    <div className="max-w-[1200px] mx-auto">
      <h1 className="text-[26px] font-extrabold">Stok obat</h1>
      <p className="text-slate-500 mb-5">Pantau setiap batch, pemesanan, penerimaan, dan penyesuaian stok.</p>
      <Tab tabs={TABS} aktif={tab} dasar="/stok" />

      {searchParams.ok && (
        <p className="mb-4 text-[13px] text-sukses bg-green-50 border border-green-200 rounded-kontrol px-3 py-2">
          {searchParams.ok}
        </p>
      )}
      {searchParams.galat && (
        <p className="mb-4 text-[13px] text-error bg-red-50 border border-error rounded-kontrol px-3 py-2">
          {searchParams.galat}
        </p>
      )}

      {tab === "daftar" && (
        <div className="kartu p-5 overflow-x-auto">
          <table className="tabel">
            <thead>
              <tr>
                <th>Nama / kode</th>
                <th>Batch</th>
                <th>Kedaluwarsa</th>
                <th>Stok / min.</th>
                <th>Satuan</th>
                <th>Supplier</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {batch.map((b) => {
                const st = statusBatch(b.stok, b.obat.minimum, b.kedaluwarsa);
                return (
                  <tr key={b.id}>
                    <td>
                      <b>{b.obat.nama}</b>
                      <br />
                      <span className="text-slate-500 text-[12px]">{b.obat.kode}</span>
                    </td>
                    <td>{b.kodeBatch}</td>
                    <td>
                      {tanggal(b.kedaluwarsa)}
                      <br />
                      <span className="text-[12px] text-slate-500">
                        {sisaHari(b.kedaluwarsa) < 0 ? "Sudah lewat" : `Sisa ${sisaHari(b.kedaluwarsa)} hari`}
                      </span>
                    </td>
                    <td>
                      {b.stok} / {b.obat.minimum}
                    </td>
                    <td>{b.obat.satuan}</td>
                    <td>{b.supplier?.nama ?? "-"}</td>
                    <td>
                      <div className="flex flex-wrap gap-1">
                        <Lencana {...st} />
                        {b.jenis === "Konsinyasi" && <Lencana label="Konsinyasi" kelas="bg-purple-50 text-purple-700" />}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {tab === "pemesanan" && (
        <div>
          <PanelSaranAi saran={saranAi} supplier={supplier.map((s) => ({ id: s.id, nama: s.nama }))} />
          <div className="grid lg:grid-cols-[1fr_340px] gap-5 items-start">
          <div className="kartu p-5 overflow-x-auto">
            <h2 className="font-bold mb-1">Daftar pemesanan (SP)</h2>
            <p className="text-[12px] text-slate-500 mb-3">Nomor pesanan otomatis dibuat (mis. SP-20261211-001) dan dipilih saat input Stok Masuk.</p>
            <table className="tabel">
              <thead>
                <tr>
                  <th>Nomor SP</th>
                  <th>Tanggal</th>
                  <th>Supplier</th>
                  <th>Catatan pesanan</th>
                  <th>Status</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {pemesanan.length === 0 && (
                  <tr>
                    <td colSpan={6} className="text-slate-500">Belum ada pemesanan. Buat pesanan baru di formulir samping.</td>
                  </tr>
                )}
                {pemesanan.map((p) => {
                  const kelas =
                    p.status === "Diterima"
                      ? "bg-green-50 text-sukses"
                      : p.status === "Dibatalkan"
                        ? "bg-slate-100 text-slate-600"
                        : "bg-amber-50 text-amber-700";
                  return (
                    <tr key={p.id}>
                      <td><b>{p.nomor}</b></td>
                      <td>{tanggal(p.tanggal)}</td>
                      <td>{p.supplier.nama}</td>
                      <td className="text-[13px] text-slate-600 max-w-[260px]">{p.catatan || "—"}</td>
                      <td><Lencana label={p.status} kelas={kelas} /></td>
                      <td className="text-right">
                        {p.status === "Menunggu" && (
                          <form action={batalkanPemesanan} className="inline">
                            <input type="hidden" name="id" value={p.id} />
                            <button className="text-[12px] font-bold text-error">Batalkan</button>
                          </form>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <form action={buatPemesanan} className="kartu p-5 grid gap-3">
            <h2 className="font-bold">Buat pesanan baru</h2>
            <div>
              <label className="font-semibold text-[13px]">Supplier tujuan</label>
              <select name="supplierId" required className="input mt-1">
                {supplier.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nama}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-semibold text-[13px]">Catatan / daftar obat dipesan</label>
              <textarea
                name="catatan"
                rows={4}
                className="input mt-1 !h-auto py-2"
                placeholder="Contoh: Paracetamol 500mg 2 box, Amoxicillin 1 box"
              />
            </div>
            <p className="text-[12px] text-slate-500">Nomor SP otomatis terbentuk saat disimpan.</p>
            <button className="btn-utama">Buat nomor pesanan</button>
          </form>
          </div>
        </div>
      )}

      {tab === "masuk" && (
        <StokMasukClient
          obat={obat.map((o) => ({ id: o.id, nama: o.nama, satuan: o.satuan, hargaBeli: o.hargaBeli }))}
          supplier={supplier.map((s) => ({ id: s.id, nama: s.nama }))}
          pesanan={pesananAktif}
        />
      )}

      {tab === "penyesuaian" && (
        <form action={sesuaikan} className="kartu p-5 grid gap-4 max-w-[560px]">
          <div>
            <label className="font-semibold text-[13px]">Obat dan batch</label>
            <select name="batchId" required className="input mt-1">
              {batch.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.obat.nama} · {b.kodeBatch} {b.jenis === "Konsinyasi" ? "[Konsinyasi] " : ""}(stok sistem {b.stok})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="font-semibold text-[13px]">Stok fisik</label>
            <input name="fisik" type="number" min={0} required className="input mt-1" />
          </div>
          <div>
            <label className="font-semibold text-[13px]">Alasan penyesuaian</label>
            <select name="alasan" className="input mt-1">
              <option>Kemasan rusak</option>
              <option>Stok opname</option>
              <option>Koreksi pencatatan</option>
              <option>Retur konsinyasi</option>
            </select>
          </div>
          <div>
            <label className="font-semibold text-[13px]">Catatan wajib</label>
            <input name="catatan" required className="input mt-1" />
          </div>
          <p className="text-[12px] text-slate-500">
            Setiap perubahan tersimpan di laporan Mutasi Stok dan tidak dapat dihapus. Pilih <b>Retur konsinyasi</b> untuk mencatat barang titipan yang dikembalikan ke supplier.
          </p>
          <button className="btn-utama">Simpan penyesuaian</button>
        </form>
      )}
    </div>
  );
}
