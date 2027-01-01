import { UangkuMascotSticker } from "@/components/uangku/illustrations";
import type { IconName } from "./icon";
import { Icon } from "./icon";

const WALLETS = [
  { name: "Tunai", balance: "Rp 425.000", color: "bg-kuning" },
  { name: "BCA", balance: "Rp 5.870.000", color: "bg-lavender" },
  { name: "GoPay", balance: "Rp 164.000", color: "bg-mint" },
];

const RECENT: {
  amount: string;
  color: string;
  detail: string;
  icon: IconName;
  title: string;
}[] = [
  {
    title: "Kopi susu",
    detail: "Hari ini, GoPay",
    amount: "-Rp 25.000",
    icon: "food",
    color: "text-coral",
  },
  {
    title: "Belanja mingguan",
    detail: "Kemarin, BCA",
    amount: "-Rp 312.000",
    icon: "bag",
    color: "text-lavender",
  },
];

/**
 * Tiruan Beranda aplikasi. Hanya gambar: dibacakan sebagai satu kalimat, dan
 * diperkecil utuh di kolom sempit supaya nominalnya tidak patah.
 */
export function PhonePreview() {
  return (
    <div
      aria-label="Contoh Beranda UangKU: total uang Rp 6.459.000 di tiga dompet, uang masuk dan keluar bulan ini, sisa anggaran, dan catatan terakhir."
      className="sticker-card-lg bg-canvas mx-auto w-[350px] space-y-3.5 rounded-[36px] p-4 text-sm max-[389px]:[zoom:0.8] md:max-lg:[zoom:0.9]"
      role="img"
    >
      <p className="font-display px-1 pt-1 text-xl font-semibold">
        Halo, Dinda
      </p>
      <div className="sticker-card bg-kuning text-ink rounded-3xl p-3.5">
        <div className="flex items-start justify-between">
          <div>
            <p className="font-semibold">Uangmu sekarang</p>
            <p className="font-display text-3xl font-semibold">Rp 6.459.000</p>
          </div>
          <UangkuMascotSticker className="h-12 w-12" />
        </div>
        <div className="mt-3 grid grid-cols-3 gap-1.5">
          {WALLETS.map((wallet) => (
            <div
              className="border-ink min-w-0 rounded-xl border-2 bg-white px-1.5 py-1.5"
              key={wallet.name}
            >
              <p className="flex items-center gap-1 text-xs font-semibold">
                <span className={`h-2.5 w-2.5 rounded-sm ${wallet.color}`} />
                {wallet.name}
              </p>
              <p className="text-[11px] font-bold tracking-tight whitespace-nowrap">
                {wallet.balance}
              </p>
            </div>
          ))}
        </div>
      </div>
      <div className="text-ink grid grid-cols-2 gap-3 font-semibold">
        <div className="sticker-card-sm bg-mint rounded-2xl px-3.5 py-2">
          Masuk
          <p className="font-display text-lg">Rp 6.500.000</p>
        </div>
        <div className="sticker-card-sm bg-bata rounded-2xl px-3.5 py-2">
          Keluar
          <p className="font-display text-lg">Rp 1.010.000</p>
        </div>
      </div>
      <div className="panel p-3.5">
        <p className="font-display text-base font-semibold">Anggaran</p>
        <BudgetBar />
      </div>
      <div className="space-y-3 px-1 pb-1">
        <p className="font-display text-base font-semibold">Terakhir dicatat</p>
        {RECENT.map((item) => (
          <div className="flex items-center gap-3" key={item.title}>
            <span className={`bg-raised rounded-xl p-2.5 ${item.color}`}>
              <Icon name={item.icon} />
            </span>
            <p className="min-w-0 flex-1 font-bold">
              {item.title}
              <span className="text-muted block font-medium">
                {item.detail}
              </span>
            </p>
            <p className="font-bold tabular-nums">{item.amount}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Contoh satu baris anggaran, dipakai juga di daftar fitur. */
export function BudgetBar() {
  return (
    <div className="mt-2 text-sm">
      <p className="flex justify-between gap-2 font-bold">
        Makan &amp; Minum
        <span className="text-kuning">Sisa Rp 65.000</span>
      </p>
      <div className="bg-line my-1.5 h-2.5 overflow-hidden rounded-full">
        <div className="bg-kuning h-full w-[78%] rounded-full" />
      </div>
      <p className="text-muted">Rp 235.000 dari Rp 300.000</p>
    </div>
  );
}
