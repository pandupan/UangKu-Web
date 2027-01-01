import { getCounterpartyName } from "@/components/uangku/transaction-row";
import type {
  FriendsResponse,
  TransactionItem,
} from "@/components/uangku/types";
import { formatIDR } from "@/lib/accounting";

/** Teman, atau orang yang sudah bukan teman tetapi hutangnya belum lunas. */
export interface Person {
  code: string | null;
  debts: TransactionItem[];
  /** `null` berarti sudah bukan teman. */
  friendshipId: string | null;
  id: string;
  image: string | null;
  name: string;
}

export function sumDebts(
  debts: readonly TransactionItem[],
  type: "DEBT" | "RECEIVABLE"
): number {
  return debts
    .filter((tx) => tx.type === type)
    .reduce((sum, tx) => sum + tx.amount, 0);
}

/** Spasi tetap, supaya "Rp" tidak terpisah baris dari angkanya. */
export function rupiah(amount: number): string {
  return formatIDR(amount).replace(" ", "\u00A0");
}

export function describeBalance(debts: readonly TransactionItem[]): string {
  const net = sumDebts(debts, "RECEIVABLE") - sumDebts(debts, "DEBT");
  if (net > 0) {
    return `Perlu bayar kamu ${rupiah(net)}`;
  }
  const allPaid = debts.every(
    (tx) => tx.type === "DEBT" && tx.debtStatus === "PENDING_CONFIRMATION"
  );
  if (net < 0 && allPaid) {
    return `Sudah kamu bayar ${rupiah(-net)}, menunggu dicek`;
  }
  if (net < 0) {
    return `Kamu perlu bayar ${rupiah(-net)}`;
  }
  return debts.length > 0
    ? `Impas, ${debts.length} catatan belum lunas`
    : "Tidak ada hutang";
}

/** Yang masih punya hutang piutang di atas, sisanya sesuai urutan dari server. */
export function listPeople({
  friends,
  unsettledDebts = [],
}: FriendsResponse): Person[] {
  const debtsById = Map.groupBy(unsettledDebts, (tx) => tx.counterpartyUserId);
  const people: Person[] = friends.map(({ friendshipId, user }) => ({
    code: user.friendCode,
    debts: debtsById.get(user.id) ?? [],
    friendshipId,
    id: user.id,
    image: user.image,
    name: user.name,
  }));
  const friendIds = new Set(people.map((person) => person.id));
  for (const [id, debts] of debtsById) {
    if (id && !friendIds.has(id)) {
      people.push({
        code: null,
        debts,
        friendshipId: null,
        id,
        image: debts[0].counterpartyUser?.image ?? null,
        name: getCounterpartyName(debts[0]) ?? "Teman",
      });
    }
  }
  return people.sort(
    (a, b) => Number(b.debts.length > 0) - Number(a.debts.length > 0)
  );
}
