import { db } from "@/lib/db";
import { wajibLogin } from "@/lib/auth";
import { rupiah, tanggal, tanggalWaktuJakarta } from "@/lib/format";
import Tab from "@/components/Tab";
import ExportExcelButton from "@/components/ExportExcelButton";

export const dynamic = "force-dynamic";
export default async function Laporan({ searchParams }: { searchParams: { tab?: string } }) {
  const s = await wajibLogin();
  const admin = s.peran === "Admin";
  const tabs = [
    { k: "stok", label: "Stok Saat Ini" },
    { k: "mutasi", label: "Mutasi Stok" },
    { k: "konsinyasi", label: "Konsinyasi" },
    ...(admin ? [{ k: "omset", label: "Rekap Omset" }] : []),
  ];
  const tab = tabs.some((t) => t.k === searchParams.tab) ? searchParams.tab! : "stok";

  return (
    <div className="max-w-[1200px] mx-auto">
      <h1 className="text-[26px] font-extrabold">Laporan</h1>
      <p className="text-slate-500 mb-5">Data operasional yang rapi untuk keputusan yang lebih tepat.</p>
      <Tab tabs={tabs} aktif={tab} dasar="/laporan" />
      {tab === "stok" && <StokSaatIni />}
      {tab === "mutasi" && <Mutasi />}
      {tab === "konsinyasi" && <Konsinyasi />}
      {tab === "omset" && admin && <Omset />}
    </div>
  );
}

async function StokSaatIni() {
  const batch = await db.batch.findMany({ where: { stok: { gt: 0 } }, include: { obat: true }, orderBy: { obat: { nama: "asc" } } });
  const unit = batch.reduce((a, b) => a + b.stok, 0);
  const nilai = batch.reduce((a, b) => a + b.stok * (b.hargaBeli ?? b.obat.hargaBeli), 0);
  const excelData = batch.map((b) => ({
    Kode: b.obat.kode,
    "Nama Obat": b.obat.nama,
    Batch: b.kodeBatch,
    Jenis: b.jenis,
    Kedaluwarsa: tanggal(b.kedaluwarsa),
    Stok: b.stok,
    Satuan: b.obat.satuan,
    "Harga Beli": b.hargaBeli ?? b.obat.hargaBeli,
    "Nilai Stok": b.stok * (b.hargaBeli ?? b.obat.hargaBeli),
  }));

  return (
    <>
      <div className="grid sm:grid-cols-3 gap-4 mb-4">
        {[["Jenis obat", String(new Set(batch.map((b) => b.obatId)).size)], ["Total stok", unit.toLocaleString("id-ID")], ["Nilai persediaan", rupiah(nilai)]].map(([j, n]) => (
          <div key={j} className="kartu p-5"><p className="text-slate-500 text-[13px]">{j}</p><p className="mt-2 text-[28px] font-extrabold">{n}</p></div>
        ))}
      </div>
      <div className="kartu p-5 overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="font-bold">Stok Saat Ini</h2>
          <ExportExcelButton data={excelData} namaFile="Laporan_Stok_Saat_Ini.xlsx" namaSheet="Stok Saat Ini" />
        </div>
        <table className="tabel">
          <thead><tr><th>Nama / kode</th><th>Batch</th><th>Kedaluwarsa</th><th>Stok</th><th>Satuan</th><th>Harga beli</th><th>Nilai stok</th></tr></thead>
          <tbody>{batch.map((b) => (
            <tr key={b.id}><td><b>{b.obat.nama}</b><br /><span className="text-[12px] text-slate-500">{b.obat.kode}</span></td>
              <td>{b.kodeBatch}</td><td>{tanggal(b.kedaluwarsa)}</td><td>{b.stok}</td><td>{b.obat.satuan}</td>
              <td>{rupiah(b.hargaBeli ?? b.obat.hargaBeli)}</td><td className="text-utama">{rupiah(b.stok * (b.hargaBeli ?? b.obat.hargaBeli))}</td></tr>
          ))}</tbody>
        </table>
      </div>
    </>
  );
}

async function Mutasi() {
  const m = await db.mutasi.findMany({ include: { batch: { include: { obat: true } }, petugas: true }, orderBy: { waktu: "desc" }, take: 100 });
  const excelData = m.map((x) => ({
    Waktu: x.waktu.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }),
    Referensi: x.referensi,
    "Nama Obat": x.batch.obat.nama,
    Batch: x.batch.kodeBatch,
    Jenis: x.jenis,
    Masuk: x.jumlah > 0 ? x.jumlah : 0,
    Keluar: x.jumlah < 0 ? -x.jumlah : 0,
    Petugas: x.petugas.nama,
    Catatan: x.catatan ?? "",
  }));

  return (
    <div className="kartu p-5 overflow-x-auto">
      <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
        <div>
          <h2 className="font-bold">Mutasi Stok</h2>
          <p className="text-[12px] text-slate-500">100 pergerakan stok terbaru. Setiap perubahan dapat ditelusuri.</p>
        </div>
        <ExportExcelButton data={excelData} namaFile="Laporan_Mutasi_Stok.xlsx" namaSheet="Mutasi Stok" />
      </div>
      <table className="tabel">
        <thead><tr><th>Waktu / referensi</th><th>Obat / batch</th><th>Jenis</th><th>Masuk</th><th>Keluar</th><th>Petugas</th></tr></thead>
        <tbody>{m.map((x) => (
          <tr key={x.id}>
            <td>{x.waktu.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}<br /><span className="text-[12px] text-slate-500">{x.referensi}</span></td>
            <td><b>{x.batch.obat.nama}</b><br /><span className="text-[12px] text-slate-500">{x.batch.kodeBatch}</span></td>
            <td>{x.jenis}</td><td>{x.jumlah > 0 ? x.jumlah : "—"}</td><td>{x.jumlah < 0 ? -x.jumlah : "—"}</td><td>{x.petugas.nama.split(" ")[0]}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

async function Konsinyasi() {
  const batches = await db.batch.findMany({
    where: { jenis: "Konsinyasi" },
    include: {
      obat: true,
      supplier: true,
      item: { where: { transaksi: { dibatalkan: false } }, select: { jumlah: true, hargaPokok: true } },
      mutasi: { where: { OR: [{ jenis: "Retur" }, { referensi: "Retur konsinyasi" }] }, select: { jumlah: true } },
    },
    orderBy: [{ supplier: { nama: "asc" } }, { obat: { nama: "asc" } }],
  });

  const rows = batches.map((b) => {
    const hargaUnit = b.hargaBeli ?? b.obat.hargaBeli;
    const terjual = b.item.reduce((sum, it) => sum + it.jumlah, 0);
    const harusDibayar = b.item.reduce((sum, it) => sum + it.jumlah * (it.hargaPokok ?? hargaUnit), 0);
    const diretur = b.mutasi.reduce((sum, m) => sum + (m.jumlah < 0 ? -m.jumlah : 0), 0);
    return {
      id: b.id,
      obatNama: b.obat.nama,
      kodeBatch: b.kodeBatch,
      satuan: b.obat.satuan.toLowerCase(),
      supplier: b.supplier?.nama ?? "—",
      sisa: b.stok,
      terjual,
      harusDibayar,
      diretur,
    };
  });

  const totalTerjual = rows.reduce((a, r) => a + r.terjual, 0);
  const totalBayar = rows.reduce((a, r) => a + r.harusDibayar, 0);
  const totalRetur = rows.reduce((a, r) => a + r.diretur, 0);

  const excelData = rows.map((r) => ({
    "Nama Obat": r.obatNama,
    Batch: r.kodeBatch,
    Supplier: r.supplier,
    "Sisa Titipan": r.sisa,
    Terjual: r.terjual,
    "Harus Dibayar (Rp)": r.harusDibayar,
    Diretur: r.diretur,
  }));

  return (
    <>
      <div className="grid sm:grid-cols-3 gap-4 mb-4">
        {[
          ["Barang titipan terjual", `${totalTerjual.toLocaleString("id-ID")} unit`],
          ["Harus dibayar ke supplier", rupiah(totalBayar)],
          ["Barang titipan diretur", `${totalRetur.toLocaleString("id-ID")} unit`],
        ].map(([j, n]) => (
          <div key={j} className="kartu p-5">
            <p className="text-slate-500 text-[13px]">{j}</p>
            <p className="mt-2 text-[26px] font-extrabold">{n}</p>
          </div>
        ))}
      </div>

      <div className="kartu p-5 overflow-x-auto">
        <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
          <div>
            <h2 className="font-bold">Laporan Barang Konsinyasi (Titipan)</h2>
            <p className="text-[12px] text-slate-500">
              Menampilkan barang titipan yang sudah terjual, kewajiban bayar ke supplier, dan barang yang diretur.
            </p>
          </div>
          <ExportExcelButton data={excelData} namaFile="Laporan_Konsinyasi.xlsx" namaSheet="Konsinyasi" />
        </div>
        <table className="tabel">
          <thead>
            <tr>
              <th>Obat / batch</th>
              <th>Supplier</th>
              <th>Sisa titipan</th>
              <th>Terjual</th>
              <th>Harus dibayar</th>
              <th>Diretur</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="text-slate-500">
                  Belum ada stok konsinyasi. Input barang titipan lewat Stok › Stok Masuk (pilih Jenis: Konsinyasi).
                </td>
              </tr>
            )}
            {rows.map((r) => (
              <tr key={r.id}>
                <td>
                  <b>{r.obatNama}</b>
                  <br />
                  <span className="text-[12px] text-slate-500">{r.kodeBatch}</span>
                </td>
                <td>{r.supplier}</td>
                <td>{r.sisa} {r.satuan}</td>
                <td><b>{r.terjual}</b> {r.satuan}</td>
                <td className="text-utama font-semibold">{rupiah(r.harusDibayar)}</td>
                <td>{r.diretur > 0 ? `${r.diretur} ${r.satuan}` : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

async function Omset() {
  const trx = await db.transaksi.findMany({ where: { dibatalkan: false }, orderBy: { waktu: "desc" } });
  const hari = new Map<string, { n: number; diskon: number; bersih: number; tunai: number; non: number }>();
  for (const t of trx) {
    const k = tanggalWaktuJakarta(t.waktu);
    const h = hari.get(k) ?? { n: 0, diskon: 0, bersih: 0, tunai: 0, non: 0 };
    h.n++; h.diskon += t.diskon; h.bersih += t.total;
    if (t.metode === "Tunai") h.tunai += t.total; else h.non += t.total;
    hari.set(k, h);
  }
  const bersih = trx.reduce((a, t) => a + t.total, 0);
  const diskon = trx.reduce((a, t) => a + t.diskon, 0);

  const excelData = [...hari].map(([k, h]) => ({
    Tanggal: k,
    "Jumlah Transaksi": h.n,
    "Omset Kotor (Rp)": h.bersih + h.diskon,
    "Diskon (Rp)": h.diskon,
    "Omset Bersih (Rp)": h.bersih,
    "Tunai (Rp)": h.tunai,
    "Nontunai (Rp)": h.non,
  }));

  return (
    <>
      <div className="grid sm:grid-cols-3 gap-4 mb-4">
        {[["Omset bersih", rupiah(bersih)], ["Transaksi selesai", String(trx.length)], ["Diskon diberikan", rupiah(diskon)]].map(([j, n]) => (
          <div key={j} className="kartu p-5"><p className="text-slate-500 text-[13px]">{j}</p><p className="mt-2 text-[28px] font-extrabold">{n}</p></div>
        ))}
      </div>
      <div className="kartu p-5 overflow-x-auto">
        <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
          <div>
            <h2 className="font-bold">Rekap Omset</h2>
            <p className="text-[12px] text-slate-500">Pendapatan penjualan bersih (transaksi batal dikecualikan) · Khusus Admin</p>
          </div>
          <ExportExcelButton data={excelData} namaFile="Laporan_Rekap_Omset.xlsx" namaSheet="Rekap Omset" />
        </div>
        <table className="tabel">
          <thead><tr><th>Tanggal</th><th>Transaksi</th><th>Omset kotor</th><th>Diskon</th><th>Omset bersih</th><th>Tunai</th><th>Nontunai</th></tr></thead>
          <tbody>
            {hari.size === 0 && <tr><td colSpan={7} className="text-slate-500">Belum ada transaksi. Coba buat satu di menu Kasir.</td></tr>}
            {[...hari].map(([k, h]) => (
              <tr key={k}><td><b>{k}</b></td><td>{h.n}</td><td>{rupiah(h.bersih + h.diskon)}</td><td>{rupiah(h.diskon)}</td><td>{rupiah(h.bersih)}</td><td>{rupiah(h.tunai)}</td><td className="text-utama">{rupiah(h.non)}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
