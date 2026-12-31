import type { WalletTypeValue } from "./accounting";
import { jsonObject } from "./d1";

/** Kolom yang boleh dikirim ke klien, sebagai potongan SQL berisi objek JSON. */

export interface WalletRef {
  color: string;
  coupleSpaceId: string | null;
  icon: string;
  id: string;
  isArchived: boolean;
  isSharedWithPartner: boolean;
  name: string;
  type: WalletTypeValue;
  userId: string;
}

export interface CategoryItem {
  color: string;
  icon: string;
  id: string;
  isDefault: boolean;
  kind: "EXPENSE" | "INCOME";
  name: string;
  userId: string;
}

export interface UserRef {
  id: string;
  image: string | null;
  name: string;
}

export interface FriendRef extends UserRef {
  friendCode: string | null;
}

export interface Profile extends FriendRef {
  email: string;
  emailMonthlyRecap: boolean;
  emailVerified: boolean;
  emailWeeklyRecap: boolean;
}

/** Tanpa saldo: dompet yang menempel pada catatan bisa milik orang lain. */
export const walletRefJson = (alias: string) =>
  jsonObject(
    alias,
    ["id", "userId", "coupleSpaceId", "name", "type", "color", "icon"],
    ["isSharedWithPartner", "isArchived"]
  );

export const categoryJson = (alias: string) =>
  jsonObject(
    alias,
    ["id", "userId", "name", "kind", "icon", "color"],
    ["isDefault"]
  );

export const userRefJson = (alias: string) =>
  jsonObject(alias, ["id", "name", "image"]);

export const friendJson = (alias: string) =>
  jsonObject(alias, ["id", "name", "image", "friendCode"]);

export const profileJson = (alias: string) =>
  jsonObject(
    alias,
    ["id", "name", "email", "image", "friendCode"],
    ["emailVerified", "emailWeeklyRecap", "emailMonthlyRecap"]
  );
