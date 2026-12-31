import { expect, test } from "./helpers";

const PAGES = [
  "/dashboard",
  "/transactions",
  "/wallets",
  "/friends",
  "/settings",
];

for (const path of PAGES) {
  test(`halaman ${path} terbuka dan tidak melebar ke samping`, async ({
    user,
  }) => {
    await user.page.goto(path);
    await expect(user.page.getByRole("heading", { level: 1 })).toBeVisible();
    const overflow = await user.page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
}
