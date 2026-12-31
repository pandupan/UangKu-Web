import { formatIDR } from "@/lib/accounting";
import type { CoupleMemberItem, CoupleSpaceSummary } from "./types";

/** Siapa membayar di awal dan berapa porsi sebenarnya, per orang. */
export function CoupleComparison({
  currentUserId,
  members,
  summary,
}: {
  currentUserId: string;
  members: readonly CoupleMemberItem[];
  summary: CoupleSpaceSummary;
}) {
  const people = members.map((member) => ({
    bars: [
      {
        amount: summary.paidByMember[member.userId] ?? 0,
        color: member.userId === currentUserId ? "bg-kuning" : "bg-mint",
        label: "Dibayar di awal",
      },
      {
        amount: summary.effectiveShareByMember[member.userId] ?? 0,
        color: "bg-lavender",
        label: "Porsi sebenarnya",
      },
    ],
    id: member.userId,
    name: member.userId === currentUserId ? "Kamu" : member.user.name,
  }));
  const max = Math.max(
    1,
    ...people.flatMap(({ bars }) => bars.map((bar) => bar.amount))
  );

  return (
    <div className="grid gap-5">
      {people.map(({ bars, id, name }) => (
        <div className="grid gap-2" key={id}>
          <h3 className="text-cream text-[15px] font-bold wrap-anywhere">
            {name}
          </h3>
          {bars.map(({ amount, color, label }) => (
            <div key={label}>
              <p className="flex flex-wrap justify-between gap-x-3 text-sm">
                <span className="text-soft">{label}</span>
                <span className="font-bold tabular-nums">
                  {formatIDR(amount)}
                </span>
              </p>
              <div className="bg-line mt-1 h-2 overflow-hidden rounded-full">
                <div
                  className={`h-full rounded-full ${color}`}
                  style={{ width: `${(amount / max) * 100}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
