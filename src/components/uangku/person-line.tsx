import type { ReactNode } from "react";
import { UserAvatar } from "./user-avatar";

/** Foto, nama, dan satu baris keterangan. `children` berisi tombol di sebelah kanan. */
export function PersonLine({
  children,
  image,
  name,
  note,
  testId,
}: {
  children?: ReactNode;
  image?: string | null;
  name: string;
  note?: ReactNode;
  testId?: string;
}) {
  return (
    <span
      className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-2 py-1.5"
      data-testid={testId}
    >
      <UserAvatar image={image} name={name} />
      <span className="min-w-0 flex-[1_1_8rem] text-left">
        <span className="text-cream block text-[15px] font-bold wrap-anywhere">
          {name}
        </span>
        {note ? (
          <span className="text-muted block text-sm wrap-anywhere">{note}</span>
        ) : null}
      </span>
      {children}
    </span>
  );
}
