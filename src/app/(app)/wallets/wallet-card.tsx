import type { ReactNode } from "react";
import { WalletIcon } from "@/components/uangku/wallet-icons";

/** Kartu satu dompet dengan garis atas sesuai warnanya. */
export function WalletCard({
  children,
  color,
  icon,
  type,
}: {
  children: ReactNode;
  color: string;
  icon: string;
  type: string;
}) {
  return (
    <div
      className="bg-card in-[.sheet]:bg-raised flex items-center gap-4 rounded-[20px] border-t-8 p-4"
      style={{ borderColor: color }}
    >
      <WalletIcon icon={icon} size="lg" type={type} />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
