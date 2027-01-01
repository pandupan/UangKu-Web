import type { Browser, TestInfo } from "@playwright/test";
import type { TestUser } from "./helpers";
import { createUser, watchErrors } from "./helpers";

export const START_BALANCE = 500_000;

/** Orang lain dengan ukuran layar yang sama. Periksa `errors` di akhir tes. */
export async function addPerson(
  browser: Browser,
  info: TestInfo,
  name: string
) {
  const { baseURL, contextOptions, viewport } = info.project.use;
  const person = await createUser(browser, baseURL ?? "", name, {
    ...contextOptions,
    viewport,
  });
  return { errors: watchErrors(person.page), person };
}

export async function getId(user: TestUser): Promise<string> {
  const { user: me } = await user.api<{ user: { id: string } }>(
    "GET",
    "/api/profile"
  );
  return me.id;
}

/**
 * Mengisi dompet Tunai bawaan dan mengembalikan pembaca saldonya.
 * Tidak membuat dompet lain, jadi dompet ini selalu yang terpilih.
 */
export async function fillWallet(user: TestUser) {
  const list = async () =>
    (
      await user.api<{ wallets: { balance: number; id: string }[] }>(
        "GET",
        "/api/wallets"
      )
    ).wallets;
  const [{ id }] = await list();
  await user.api("PATCH", `/api/wallets/${id}`, { balance: START_BALANCE });
  return {
    balance: async () =>
      (await list()).find((wallet) => wallet.id === id)?.balance,
    id,
  };
}
