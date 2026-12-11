import { db } from "@/lib/db";
import { wajibLogin } from "@/lib/auth";
import { awalHariJakartaUtc } from "@/lib/tanggal";
import { tanggal } from "@/lib/format";
import { ambilPengaturan } from "@/lib/pengaturan";
import Tab from "@/components/Tab";
import KasirClient from "./KasirClient";
import RiwayatClient, { type RiwayatTrx } from "./RiwayatClient";

export const dynamic = "force-dynamic";

const TABS = [
  { k: "transaksi", label: "Transaksi Baru" },
  { k: "riwayat", label: "Riwayat" },
];

export default async function Kasir({ searchParams }: { searchParams: { tab?: string } }) {
  const sesi = await wajibLogin();
  const tab = TABS.some((t) => t.k === searchParams.tab) ? searchParams.tab! : "transaksi";

  const awalHari = awalHariJakartaUtc();
  const [obat, pengaturan, transaksi] = await Promise.all([
    tab === "transaksi"
      ? db.obat.findMany({
          include: { batch: { orderBy: [{ kedaluwarsa: "asc" }, { id: "asc" }] } },
          orderBy: { nama: "asc" },
        })
      : Promise.resolve([]),
    ambilPengaturan(),
    tab === "riwayat"
      ? db.transaksi.findMany({
          include: {
            kasir: { select: { nama: true } },
            item: { include: { obat: { select: { nama: true, satuan: true } }, batch: { select: { kodeBatch: true } } } },
          },
          orderBy: { waktu: "desc" },
          take: 100,
        })
      : Promise.resolve([]),
  ]);

  const daftarObat = obat.map((o) => {
    const layak = o.batch.filter((b) => b.kedaluwarsa >= awalHari && b.stok > 0);
    const fefo = layak[0] ?? null;
    return {
      id: o.id,
      kode: o.kode,
      nama: o.nama,
      kategori: o.kategori,
      satuan: o.satuan,
      harga: o.hargaJual,
      stok: layak.reduce((total, b) => total + b.stok, 0),
      batchFefo: fefo
        ? { kodeBatch: fefo.kodeBatch, kedaluwarsa: tanggal(fefo.kedaluwarsa), stok: fefo.stok }
        : null,
    };
  });

  const daftarRiwayat: RiwayatTrx[] = transaksi.map((t) => ({
    id: t.id,
    kode: t.kode,
    waktuTampil: t.waktu.toLocaleString("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }),
    kasirNama: t.kasir.nama,
    metode: t.metode,
    diskon: t.diskon,
    total: t.total,
    dibayar: t.dibayar,
    kembalian: t.kembalian,
    dibatalkan: t.dibatalkan,
    alasanBatal: t.alasanBatal,
    items: t.item.map((it) => ({
      id: it.id,
      namaObat: it.obat.nama,
      kodeBatch: it.batch.kodeBatch,
      satuan: it.obat.satuan,
      jumlah: it.jumlah,
      harga: it.harga,
      diskon: it.diskon,
    })),
  }));

  return (
    <div className="max-w-[1200px] mx-auto">
      <h1 className="text-[26px] font-extrabold">Kasir</h1>
      <p className="text-slate-500 mb-5">Pelayanan cepat, transaksi tercatat dan dapat ditelusuri.</p>
      <Tab tabs={TABS} aktif={tab} dasar="/kasir" />
      {tab === "transaksi" ? (
        <KasirClient obat={daftarObat} />
      ) : (
        <RiwayatClient daftar={daftarRiwayat} isAdmin={sesi.peran === "Admin"} namaApotek={pengaturan.namaApotek} />
      )}
    </div>
  );
}
