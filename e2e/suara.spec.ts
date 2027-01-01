import type { Page } from "@playwright/test";
import {
  addPerson,
  befriend,
  listTransactions,
  openForm,
  pair,
  row,
  seedWallets,
} from "./catatan";
import type { TestUser } from "./helpers";
import { expect, test } from "./helpers";

const SALARY = /Gajian 5jt/u;

/** Server uji tidak punya kunci AI, jadi kalimatnya dibaca pengurai lokal yang hasilnya selalu sama. */
async function openVoice(page: Page) {
  await openForm(page);
  await page.getByTestId("fab-voice-btn").click();
  await expect(page.getByTestId("transaction-modal")).toBeHidden();
  await expect(page.getByTestId("voice-modal")).toBeVisible();
}

async function say(page: Page, words: string) {
  await page.getByTestId("voice-say-input").fill(words);
  await page.getByTestId("voice-write-btn").click();
}

const drafts = (page: Page) => page.getByTestId("draft-row");

async function saveAll(page: Page) {
  await page.getByTestId("voice-save-btn").click();
  await expect(page.getByTestId("voice-modal")).toBeHidden();
}

/** Mikrofon palsu yang mengeluarkan nada, dan jawaban server untuk rekamannya. */
async function mockMicrophone(page: Page, transcript: string | null) {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => {
      const audio = new AudioContext();
      const tone = audio.createOscillator();
      const output = audio.createMediaStreamDestination();
      tone.connect(output);
      tone.start();
      Object.assign(window, { mikrofonUji: output.stream });
      return Promise.resolve(output.stream);
    };
  });
  let uploads = 0;
  await page.route("**/api/voice/transcribe", (route) => {
    uploads += 1;
    return transcript === null
      ? route.fulfill({
          json: { error: "Suaranya terlalu pelan." },
          status: 422,
        })
      : route.fulfill({ json: { transcript } });
  });
  return {
    isLive: () =>
      page.evaluate(() =>
        (window as unknown as { mikrofonUji: MediaStream }).mikrofonUji
          .getTracks()
          .some((track) => track.readyState === "live")
      ),
    uploads: () => uploads,
  };
}

test("satu kalimat jadi dua catatan, diubah satu, lalu disimpan", async ({
  user,
}) => {
  const { page } = user;
  const { expectBalances, gopay } = await seedWallets(user);
  await openVoice(page);
  await expect(page.getByTestId("voice-write-btn")).toBeDisabled();
  await say(page, "beli kopi 25rb pakai gopay terus Budi pinjam 50rb");

  await expect(drafts(page)).toHaveCount(2);
  await expect(drafts(page).first()).toContainText("GoPay");
  await expect(drafts(page).first()).toContainText("-Rp 25.000");
  await expect(drafts(page).last()).toContainText("Piutang, Budi");
  // Belum ada yang berubah sebelum disimpan.
  await expectBalances(1_000_000, 2_000_000);

  await drafts(page).first().getByTestId("draft-edit-btn").click();
  const form = page.getByTestId("transaction-modal");
  await expect(
    form.getByTestId(`tx-wallet-select-option-${gopay}`)
  ).toBeChecked();
  await form.getByTestId("tx-amount-input").fill("30000");
  await form.getByTestId("tx-description-input").fill("Kopi susu");
  await form.getByTestId("tx-submit-btn").click();
  await expect(form).toBeHidden();
  await expect(drafts(page).first()).toContainText("Kopi susu");
  await expect(drafts(page).first()).toContainText("-Rp 30.000");

  await expect(page.getByTestId("voice-save-btn")).toHaveText(
    "Simpan 2 catatan"
  );
  await saveAll(page);
  await expect(page.getByTestId("save-success-toast")).toBeVisible();
  await expect(row(page, "Kopi susu")).toBeVisible();
  await expectBalances(950_000, 1_970_000);
});

test("dompet dan kategori baru dibuat bersama catatannya", async ({ user }) => {
  const { page } = user;
  await openVoice(page);
  await say(
    page,
    "Tambah dompet SeaBank saldo awal 500rb, bikin kategori Skincare, terus beli serum 150rb pakai SeaBank kategori Skincare"
  );
  await expect(drafts(page)).toHaveCount(3);
  await expect(drafts(page).last()).toContainText("Skincare, SeaBank");

  // Mengubah nama dompet ikut mengubah catatan yang memakainya.
  await drafts(page).first().getByTestId("draft-edit-btn").click();
  await page.getByTestId("wallet-name-input").fill("SeaBank Utama");
  await page.getByTestId("wallet-submit-btn").click();
  await expect(drafts(page).last()).toContainText("Skincare, SeaBank Utama");
  await drafts(page).nth(1).getByTestId("draft-edit-btn").click();
  await page.getByTestId("category-name-input").fill("Perawatan");
  await page.getByTestId("category-submit-btn").click();
  await expect(drafts(page).last()).toContainText("Perawatan, SeaBank Utama");

  await saveAll(page);
  await expect(row(page, "serum")).toContainText("Perawatan, SeaBank Utama");
  const { wallets } = await user.api<{
    wallets: { balance: number; name: string }[];
  }>("GET", "/api/wallets");
  expect(wallets).toContainEqual(
    expect.objectContaining({ balance: 350_000, name: "SeaBank Utama" })
  );
});

test("gagal di tengah tidak menyimpan dompetnya dua kali", async ({ user }) => {
  const { page } = user;
  await openVoice(page);
  await say(
    page,
    "Tambah dompet SeaBank saldo awal 500rb, terus beli serum 150rb pakai SeaBank"
  );
  await expect(drafts(page)).toHaveCount(2);
  await page.route(
    "**/api/transactions",
    (route) =>
      route.fulfill({ json: { error: "Koneksi terputus." }, status: 409 }),
    { times: 1 }
  );
  await page.getByTestId("voice-save-btn").click();
  await expect(page.getByTestId("voice-error")).toHaveText("Koneksi terputus.");
  await expect(drafts(page)).toHaveCount(1);
  await expect(drafts(page).first()).toContainText("SeaBank");
  await saveAll(page);
  const { wallets } = await user.api<{
    wallets: { balance: number; name: string }[];
  }>("GET", "/api/wallets");
  expect(wallets.filter(({ name }) => name === "SeaBank")).toMatchObject([
    { balance: 350_000 },
  ]);
});

test("bayar hutang lama melunasi catatannya, bukan membuat hutang baru", async ({
  user,
}) => {
  const { page } = user;
  const { expectBalances, gopay } = await seedWallets(user);
  await user.api("POST", "/api/transactions", {
    amount: 50_000,
    counterpartyName: "Budi",
    date: "2026-12-20",
    description: "Pinjam buat makan",
    type: "DEBT",
  });
  await openVoice(page);
  await say(page, "aku sudah bayar hutang ke Budi 50rb");
  await expect(drafts(page)).toHaveCount(1);
  await expect(drafts(page)).toContainText("Bayar hutang ke Budi");
  await page.getByTestId(`draft-settlement-wallet-option-${gopay}`).click();
  await saveAll(page);
  await expectBalances(1_000_000, 1_950_000);
  expect(await listTransactions(user)).toContainEqual(
    expect.objectContaining({
      debtStatus: "SETTLED",
      description: "Pinjam buat makan",
    })
  );
});

test("bukan soal uang, kosong, dan contoh kalimat", async ({ user }) => {
  const { page } = user;
  await openVoice(page);
  await say(page, "buatkan resep kue bolu");
  await expect(page.getByTestId("voice-error")).toContainText(
    "khusus untuk mencatat"
  );
  await expect(page.getByTestId("voice-say-input")).toBeFocused();

  await page.getByTestId("voice-say-input").fill("");
  await page.getByTestId("voice-example").nth(1).click();
  await expect(page.getByTestId("voice-say-input")).toHaveValue(SALARY);
  await expect(page.getByTestId("voice-example")).toHaveCount(0);
  await page.getByTestId("voice-write-btn").click();
  await expect(drafts(page)).toHaveCount(2);

  // Membuang semuanya lalu mengulang tidak menghapus kalimatnya.
  await drafts(page).first().getByTestId("draft-remove-btn").click();
  await drafts(page).first().getByTestId("draft-remove-btn").click();
  await expect(page.getByTestId("voice-save-btn")).toHaveCount(0);
  await page.getByTestId("voice-again-btn").click();
  await expect(page.getByTestId("voice-say-input")).toHaveValue(SALARY);
});

test("hasil yang belum disimpan tidak hilang karena salah tutup", async ({
  user,
}) => {
  const { page } = user;
  await openVoice(page);
  await say(page, "beli kopi 25rb");
  await expect(drafts(page)).toHaveCount(1);

  // Esc di lembar ubah hanya menutup lembar itu.
  await drafts(page).first().getByTestId("draft-edit-btn").click();
  await expect(page.getByTestId("transaction-modal")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("transaction-modal")).toBeHidden();
  await expect(drafts(page)).toHaveCount(1);

  await page.keyboard.press("Escape");
  await page.getByTestId("discard-keep-btn").click();
  await expect(drafts(page)).toHaveCount(1);
  await page.keyboard.press("Escape");
  await page.getByTestId("discard-confirm-btn").click();
  await expect(page.getByTestId("voice-modal")).toBeHidden();
  expect(await listTransactions(user)).toEqual([]);
});

test("merekam: hasilnya ditulis, dan mikrofon mati setelah selesai", async ({
  user,
}) => {
  const { page } = user;
  const microphone = await mockMicrophone(page, "beli bensin 40rb");
  await openVoice(page);
  await page.getByTestId("voice-record-btn").click();
  await expect(page.getByRole("timer")).toHaveText("0:01");
  await expect(page.getByTestId("voice-say-input")).not.toBeEditable();
  expect(await microphone.isLive()).toBe(true);
  await page.getByTestId("voice-record-btn").click();
  await expect(drafts(page)).toContainText("Rp 40.000");
  expect(await microphone.isLive()).toBe(false);
});

test("rekaman yang ditutup di tengah jalan tidak dikirim", async ({ user }) => {
  const { page } = user;
  const microphone = await mockMicrophone(page, "beli bensin 40rb");
  await openVoice(page);
  await page.getByTestId("voice-record-btn").click();
  await expect(page.getByRole("timer")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("voice-modal")).toBeHidden();
  expect(await microphone.isLive()).toBe(false);
  await page.waitForTimeout(300);
  expect(microphone.uploads()).toBe(0);
});

test("rekaman tidak terbaca atau izin ditolak: bisa langsung mengetik", async ({
  user,
}) => {
  const { page } = user;
  await mockMicrophone(page, null);
  await openVoice(page);
  await page.getByTestId("voice-record-btn").click();
  await expect(page.getByRole("timer")).toBeVisible();
  await page.getByTestId("voice-record-btn").click();
  await expect(page.getByTestId("voice-error")).toHaveText(
    "Suaranya terlalu pelan."
  );
  await expect(page.getByTestId("voice-say-input")).toBeFocused();

  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException("ditolak", "NotAllowedError"));
  });
  await page.getByTestId("voice-record-btn").click();
  await expect(page.getByTestId("voice-error")).toContainText("Izin mikrofon");
});

const receivables = async (user: TestUser) =>
  (await listTransactions(user)).filter(({ type }) => type === "RECEIVABLE");

test("berdua: bayar masing-masing memotong dompet keduanya", async ({
  browser,
  user,
}, info) => {
  const { errors, person: raka } = await addPerson(browser, info, "Raka");
  await pair(user, raka);
  const { page } = user;
  const mine = await seedWallets(user);
  const his = await seedWallets(raka);
  await openVoice(page);
  await say(page, "jajan berdua masing-masing 50rb pakai gopay");
  await expect(drafts(page)).toContainText("Bayar masing-masing, porsi Raka");
  await expect(drafts(page)).toContainText("Rp 100.000");
  await saveAll(page);
  await mine.expectBalances(1_000_000, 1_950_000);
  await his.expectBalances(950_000, 2_000_000);
  expect(await receivables(user)).toEqual([]);
  expect(errors).toEqual([]);
});

test("dua teman bernama sama ditanyakan dulu", async ({
  browser,
  user,
}, info) => {
  const [first, second] = [
    await addPerson(browser, info, "Budi Santoso"),
    await addPerson(browser, info, "Budi Hartono"),
  ];
  await befriend(user, first.person);
  await befriend(user, second.person);
  const { page } = user;
  await openVoice(page);
  await say(page, "Budi pinjam 50rb");
  await page
    .getByTestId("draft-candidates")
    .getByRole("radio", { name: "Budi Hartono" })
    .click();
  await saveAll(page);
  expect(await receivables(first.person)).toEqual([]);
  expect(await listTransactions(second.person)).toMatchObject([
    { amount: 50_000, type: "DEBT" },
  ]);
});
