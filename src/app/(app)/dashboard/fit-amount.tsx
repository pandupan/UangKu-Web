import { Balance } from "@/components/uangku/layout-parts";
import { formatIDR } from "@/lib/accounting";

/** Lebar satu angka kira-kira 0,58 kali ukuran hurufnya. */
const FIT = 100 / 0.58;

/** Nominal satu baris yang mengecil bila angkanya panjang. Ukuran terbesarnya `--max`. */
export function FitAmount({ value }: { value: number }) {
  const { length } = formatIDR(value);
  return (
    <span className="@container block whitespace-nowrap">
      <span style={{ fontSize: `min(var(--max), ${FIT / length}cqw)` }}>
        <Balance value={value} />
      </span>
    </span>
  );
}
