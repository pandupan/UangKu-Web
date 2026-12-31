import type { Page } from "@playwright/test";
import type { TestUser } from "./helpers";
import { expect, test } from "./helpers";
import { addPerson, fillWallet, getId, START_BALANCE } from "./orang-kedua";

interface FriendsData {
  friends: { friendshipId: string; user: { id: string } }[];
  myFriendCode: string;
  outgoingRequests: { friendshipId: string }[];
  unsettledDebts: { amount: number; id: string; type: string }[];
}

function getFriends(user: TestUser) {
  return user.api<FriendsData>("GET", "/api/friends");
}

async function befriend(a: TestUser, b: TestUser): Promise<void> {
  const { myFriendCode } = await getFriends(b);
  const { friendship } = await a.api<{ friendship: { id: string } }>(
    "POST",
    "/api/friends/request",
    { friendCode: myFriendCode }
  );
  await b.api("PATCH", `/api/friends/${friendship.id}`, { action: "ACCEPT" });
}

async function searchCode(page: Page, code: string): Promise<void> {
  await page.getByTestId("friends-code-input").fill(code);
  await page.getByTestId("friends-submit-btn").click();
}

test("mengundang lewat kode, lalu diterima", async ({
  browser,
  user,
}, info) => {
  const { errors, person: raka } = await addPerson(browser, info, "Raka");
  await user.page.goto("/friends");
  await expect(user.page.getByText("Belum ada teman")).toBeVisible();

  await user.page.getByTestId("friends-add-btn").click();
  const { myFriendCode } = await getFriends(raka);
  await searchCode(user.page, ` ${myFriendCode.toLowerCase()} `);
  const found = user.page.getByTestId("friends-lookup-preview");
  await expect(found).toContainText("Raka");
  await user.page.getByTestId("friends-send-request-btn").click();
  await expect(found).toContainText("Permintaan terkirim");
  await expect(user.page.getByTestId("friends-send-request-btn")).toHaveCount(
    0
  );
  await user.page.getByTestId("friends-add-sheet-close").click();
  await expect(user.page.getByTestId("friends-sent")).toContainText("Raka");

  await raka.page.goto("/friends");
  await expect(raka.page.getByTestId("friends-attention")).toContainText(
    "Dinda Lestari"
  );
  await raka.page.getByTestId("friends-accept-btn").click();
  await expect(raka.page.getByTestId("friends-attention")).toHaveCount(0);
  await expect(raka.page.getByTestId("friends-list")).toContainText(
    "Dinda Lestari"
  );

  await user.page.reload();
  await expect(user.page.getByTestId("friends-list")).toContainText("Raka");
  await expect(user.page.getByTestId("friends-sent")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("menolak, membatalkan, dan menghapus teman", async ({
  browser,
  user,
}, info) => {
  const { errors, person: raka } = await addPerson(browser, info, "Raka");
  const { myFriendCode } = await getFriends(raka);
  const send = () =>
    user.api("POST", "/api/friends/request", { friendCode: myFriendCode });

  await send();
  await raka.page.goto("/friends");
  await raka.page.getByTestId("friends-reject-btn").click();
  await expect(raka.page.getByTestId("friends-attention")).toHaveCount(0);
  await expect(raka.page.getByText("Belum ada teman")).toBeVisible();
  expect((await getFriends(user)).outgoingRequests).toEqual([]);

  // Sesudah ditolak boleh mengundang lagi, lalu undangannya dibatalkan pengirim.
  await send();
  await user.page.goto("/friends");
  await user.page.getByTestId("friends-cancel-btn").click();
  await expect(user.page.getByTestId("friends-sent")).toHaveCount(0);
  await raka.page.reload();
  await expect(raka.page.getByText("Belum ada teman")).toBeVisible();

  await befriend(user, raka);
  await user.page.reload();
  await user.page.getByTestId(`friend-card-${await getId(raka)}`).click();
  await user.page.getByTestId("friends-remove-btn").click();
  await user.page.getByTestId("friends-remove-confirm-btn").click();
  await expect(user.page.getByTestId("friends-remove-sheet")).toHaveCount(0);
  await expect(user.page.getByText("Belum ada teman")).toBeVisible();
  expect((await getFriends(raka)).friends).toEqual([]);
  expect(errors).toEqual([]);
});

test("permintaan yang sudah dibatalkan orang lain hilang setelah ditekan", async ({
  browser,
  user,
}, info) => {
  const { person: raka } = await addPerson(browser, info, "Raka");
  const { myFriendCode } = await getFriends(user);
  const { friendship } = await raka.api<{ friendship: { id: string } }>(
    "POST",
    "/api/friends/request",
    { friendCode: myFriendCode }
  );
  await user.page.goto("/friends");
  await expect(user.page.getByTestId("friends-accept-btn")).toBeVisible();
  await raka.api("DELETE", `/api/friends/${friendship.id}`);
  await user.page.getByTestId("friends-accept-btn").click();
  await expect(
    user.page.getByRole("alert").filter({ hasText: "tidak ditemukan" })
  ).toBeVisible();
  await expect(user.page.getByTestId("friends-accept-btn")).toHaveCount(0);
});

test("kode salah, kode sendiri, dan undangan ganda", async ({
  browser,
  user,
}, info) => {
  const { person: raka } = await addPerson(browser, info, "Raka");
  const mine = (await getFriends(user)).myFriendCode;
  const his = (await getFriends(raka)).myFriendCode;
  const { page } = user;
  await page.goto("/friends");
  await page.getByTestId("friends-add-btn").click();

  await searchCode(page, "AB1");
  await expect(page.getByTestId("friends-code-error")).toContainText(
    "6 sampai 8"
  );
  await searchCode(page, "ZZZZZZZZ");
  await expect(page.getByTestId("friends-code-error")).toContainText(
    "tidak ditemukan"
  );
  await searchCode(page, mine);
  await expect(page.getByTestId("friends-lookup-preview")).toContainText(
    "Ini kodemu sendiri"
  );
  await expect(page.getByTestId("friends-send-request-btn")).toHaveCount(0);
  await expect(page.getByTestId("friends-code-error")).toHaveCount(0);
  await user.api("POST", "/api/friends/request", { friendCode: mine }, 400);

  // Tautan undangan boleh ditempel di kolom yang sama.
  await searchCode(page, `https://contoh.test/friends?add=${his}`);
  await page.getByTestId("friends-send-request-btn").click();
  await expect(page.getByTestId("friends-lookup-preview")).toContainText(
    "Permintaan terkirim"
  );
  await user.api("POST", "/api/friends/request", { friendCode: his }, 409);

  // Saling mengundang langsung menjadi teman.
  await raka.page.goto(`/friends?add=${mine}`);
  await raka.page.getByTestId("friends-send-request-btn").click();
  await expect(raka.page.getByTestId("friends-lookup-preview")).toContainText(
    "Kalian sudah berteman"
  );
  await raka.page.getByTestId("friends-add-sheet-close").click();
  await raka.page.reload();
  await expect(raka.page.getByTestId("friends-list")).toContainText(
    "Dinda Lestari"
  );
  await expect(raka.page.getByTestId("friends-add-sheet")).toHaveCount(0);
  await user.api("POST", "/api/friends/request", { friendCode: his }, 409);
});

test("menambah teman dari gambar QR", async ({ browser, user }, info) => {
  const { person: raka } = await addPerson(browser, info, "Raka");
  await raka.page.goto("/friends");
  await raka.page.getByTestId("friends-qr-open-btn").click();
  const downloading = raka.page.waitForEvent("download");
  await raka.page.getByTestId("friends-qr-download-btn").click();
  const qrPath = await (await downloading).path();

  const { page } = user;
  await page.goto("/friends");
  await page.getByTestId("friends-add-btn").click();
  await page.getByTestId("friends-scan-qr-btn").click();
  const upload = page.getByTestId("qr-scanner-file-input");
  await upload.setInputFiles("public/og-image.png");
  await expect(
    page.getByRole("alert").filter({ hasText: "QR tidak terbaca" })
  ).toBeVisible();
  await upload.setInputFiles({
    buffer: Buffer.from("bukan gambar"),
    mimeType: "image/png",
    name: "rusak.png",
  });
  await expect(
    page.getByRole("alert").filter({ hasText: "tidak bisa dibuka" })
  ).toBeVisible();
  await upload.setInputFiles(qrPath);
  await expect(page.getByTestId("friends-lookup-preview")).toContainText(
    "Raka"
  );
  await expect(page.getByTestId("friends-send-request-btn")).toBeVisible();
});

test("izin kamera ditolak tetap bisa unggah gambar", async ({ user }) => {
  const { page } = user;
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException("ditolak", "NotAllowedError"));
  });
  await page.goto("/friends");
  await page.getByTestId("friends-add-btn").click();
  await page.getByTestId("friends-scan-qr-btn").click();
  await expect(page.getByTestId("qr-scanner-camera-error")).toContainText(
    "Izin kamera ditolak"
  );
  await expect(page.getByTestId("qr-scanner-retry-btn")).toBeVisible();
  await expect(page.getByTestId("qr-scanner-file-input")).toBeEnabled();
});

test("kamera mati begitu lembar ditutup", async ({ user }) => {
  const { page } = user;
  await page.addInitScript(() => {
    const canvas = document.createElement("canvas");
    canvas.getContext("2d")?.fillRect(0, 0, 10, 10);
    const stream = canvas.captureStream(5);
    Object.assign(window, { kameraUji: stream });
    navigator.mediaDevices.getUserMedia = () => Promise.resolve(stream);
  });
  const isLive = () =>
    page.evaluate(() =>
      (window as unknown as { kameraUji: MediaStream }).kameraUji
        .getTracks()
        .some((track) => track.readyState === "live")
    );
  await page.goto("/friends");
  await page.getByTestId("friends-add-btn").click();
  await page.getByTestId("friends-scan-qr-btn").click();
  await expect(page.locator("video")).toBeVisible();
  expect(await isLive()).toBe(true);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("friends-add-sheet")).toHaveCount(0);
  expect(await isLive()).toBe(false);
});

test("hutang piutang dua arah: ditolak, dibayar, dan saldo keduanya pas", async ({
  browser,
  user,
}, info) => {
  const { errors, person: raka } = await addPerson(browser, info, "Raka");
  await befriend(user, raka);
  const [mine, his] = [await fillWallet(user), await fillWallet(raka)];
  const rakaId = await getId(raka);
  const today = new Date().toISOString();
  await user.api("POST", "/api/transactions", {
    amount: 75_000,
    counterpartyUserId: rakaId,
    date: today,
    description: "Tiket konser",
    type: "RECEIVABLE",
    walletId: mine.id,
  });
  await user.api("POST", "/api/transactions", {
    amount: 20_000,
    counterpartyUserId: rakaId,
    date: today,
    description: "Bensin",
    type: "DEBT",
  });
  expect(await mine.balance()).toBe(START_BALANCE - 75_000);
  expect(await his.balance()).toBe(START_BALANCE);

  await user.page.goto("/friends");
  await expect(user.page.getByTestId("friends-totals")).toContainText(
    "Rp 75.000"
  );
  await expect(user.page.getByTestId("friends-totals")).toContainText(
    "Rp 20.000"
  );
  await expect(user.page.getByTestId(`friend-card-${rakaId}`)).toContainText(
    "Perlu bayar kamu Rp 55.000"
  );

  const receivable = (await getFriends(user)).unsettledDebts.find(
    (tx) => tx.type === "RECEIVABLE"
  );
  const debt = (await getFriends(raka)).unsettledDebts.find(
    (tx) => tx.type === "DEBT"
  );
  const pay = async () => {
    await raka.page.goto("/friends");
    await raka.page.getByTestId(`friend-card-${await getId(user)}`).click();
    await raka.page.getByTestId(`debt-settle-${debt?.id}`).click();
    await raka.page.getByTestId("settle-mark-paid-submit-btn").click();
    await expect(raka.page.getByTestId("settle-modal")).toHaveCount(0);
  };

  // Ditandai sudah dibayar, tetapi uangnya belum masuk: tidak ada saldo yang berubah.
  await pay();
  await user.page.reload();
  const attention = user.page.getByTestId("friends-attention");
  await expect(attention).toContainText("Raka bilang sudah bayar");
  await user.page.getByTestId(`debt-settle-${receivable?.id}`).click();
  await user.page.getByTestId("settle-reject-btn").click();
  await expect(attention).toHaveCount(0);
  expect(await mine.balance()).toBe(START_BALANCE - 75_000);
  expect(await his.balance()).toBe(START_BALANCE);

  // Dibayar lagi dan dikonfirmasi.
  await pay();
  await user.page.reload();
  await user.page.getByTestId(`debt-settle-${receivable?.id}`).click();
  await user.page.getByTestId("settle-confirm-btn").click();
  await expect(attention).toHaveCount(0);
  await expect(user.page.getByTestId(`friend-card-${rakaId}`)).toContainText(
    "Kamu perlu bayar Rp 20.000"
  );
  expect(await mine.balance()).toBe(START_BALANCE);
  expect(await his.balance()).toBe(START_BALANCE - 75_000);

  // Arah sebaliknya: sekarang pengguna yang membayar.
  const [myDebt] = (await getFriends(user)).unsettledDebts;
  await user.page.getByTestId(`friend-card-${rakaId}`).click();
  await user.page.getByTestId(`debt-settle-${myDebt.id}`).click();
  await user.page.getByTestId("settle-mark-paid-submit-btn").click();
  await expect(user.page.getByTestId(`friend-card-${rakaId}`)).toContainText(
    "menunggu dicek"
  );
  expect(await mine.balance()).toBe(START_BALANCE);

  await raka.page.goto("/friends");
  const [incoming] = (await getFriends(raka)).unsettledDebts;
  await raka.page.getByTestId(`debt-settle-${incoming.id}`).click();
  await raka.page.getByTestId("settle-confirm-btn").click();
  await expect(raka.page.getByTestId("friends-attention")).toHaveCount(0);
  await expect(raka.page.getByTestId("friends-list")).toContainText(
    "Tidak ada hutang"
  );
  expect(await mine.balance()).toBe(START_BALANCE - 20_000);
  expect(await his.balance()).toBe(START_BALANCE - 75_000 + 20_000);
  expect(errors).toEqual([]);
});

test("catat piutang dari halaman teman, tetap terlihat setelah tidak berteman", async ({
  browser,
  user,
}, info) => {
  const { person: raka } = await addPerson(browser, info, "Raka");
  await befriend(user, raka);
  const wallet = await fillWallet(user);
  const rakaId = await getId(raka);
  const { page } = user;
  await page.goto("/friends");
  await page.getByTestId(`friend-card-${rakaId}`).click();
  await page.getByTestId("friends-record-debt-btn").click();
  await page.getByTestId("tx-amount-input").fill("45000");
  await page.getByTestId("tx-more-btn").click();
  await page.getByTestId("tx-description-input").fill("Makan siang");
  await page.getByTestId("tx-submit-btn").click();
  await expect(page.getByTestId(`friend-card-${rakaId}`)).toContainText(
    "Perlu bayar kamu Rp 45.000"
  );
  expect((await getFriends(raka)).unsettledDebts).toMatchObject([
    { amount: 45_000, type: "DEBT" },
  ]);
  expect(await wallet.balance()).toBe(START_BALANCE - 45_000);

  const [{ friendshipId }] = (await getFriends(user)).friends;
  await user.api("DELETE", `/api/friends/${friendshipId}`);
  await page.reload();
  await page.getByTestId(`friend-card-${rakaId}`).click();
  const sheet = page.getByTestId("friend-sheet");
  await expect(sheet).toContainText("Kalian sudah tidak berteman");
  await expect(sheet).toContainText("Makan siang");
  await expect(page.getByTestId("friends-record-debt-btn")).toHaveCount(0);
});

test("nama panjang dan nominal besar muat di layar 320px", async ({
  browser,
  user,
}, info) => {
  const { person } = await addPerson(
    browser,
    info,
    "Bartholomeus Kertanegara Wijayakusumahadiningrat Santosa"
  );
  await befriend(user, person);
  await user.api("POST", "/api/transactions", {
    amount: 350_000_000_000,
    counterpartyUserId: await getId(person),
    date: new Date().toISOString(),
    description: "Pinjaman modal usaha perkebunan kelapa sawit keluarga besar",
    type: "DEBT",
  });
  await user.page.setViewportSize({ height: 700, width: 320 });
  await user.page.goto("/friends");
  await expect(user.page.getByTestId("friends-totals")).toContainText(
    "350.000.000.000"
  );
  const overflow = () =>
    user.page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
  expect(await overflow()).toBeLessThanOrEqual(0);
  await user.page.getByTestId(`friend-card-${await getId(person)}`).click();
  const sheet = user.page.getByTestId("friend-sheet");
  await expect(sheet).toBeVisible();
  expect(
    await sheet.evaluate((element) => element.scrollWidth - element.clientWidth)
  ).toBeLessThanOrEqual(0);
});
