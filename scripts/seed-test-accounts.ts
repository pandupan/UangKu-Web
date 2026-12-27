/**
 * Repeatable seed script for UangKU local/demo test accounts:
 * - andi@uangku.test (Andi Pratama)
 * - sari@uangku.test (Sari Dewi)
 *
 * NOTE: `.test` addresses are RFC 2606 reserved domains. UangKU's
 * `isNonDeliverableTestEmail` helper automatically skips outbound email
 * delivery for these accounts so zero Resend quota is consumed.
 *
 * Safety:
 * - Defaults to `--dry-run` (no HTTP requests sent).
 * - Pass `--execute` to actually create/seed accounts against `--base-url`.
 * - Executing requires `--password=<value>` or `TEST_ACCOUNT_PASSWORD` env var.
 *
 * Usage:
 *   bun run scripts/seed-test-accounts.ts
 *   TEST_ACCOUNT_PASSWORD="YourLocalPassword1!" bun run scripts/seed-test-accounts.ts --execute
 *   bun run scripts/seed-test-accounts.ts --base-url=http://localhost:3000 --password="YourLocalPassword1!" --execute
 */

interface SeedWalletSpec {
  balance: number;
  color: string;
  icon: string;
  name: string;
  type: "BANK" | "EWALLET" | "INVESTMENT";
}

interface SeedAccountSpec {
  email: string;
  name: string;
  sampleTransactions: Array<{
    amount: number;
    description: string;
    type: "INCOME" | "EXPENSE";
    walletName: string;
  }>;
  wallets: SeedWalletSpec[];
}

interface CliOptions {
  baseUrl: string;
  execute: boolean;
  password: string;
}

const TRAILING_SLASH_REGEX = /\/+$/u;
const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "::1"]);

const SEED_ACCOUNTS: readonly SeedAccountSpec[] = [
  {
    name: "Andi Pratama",
    email: "andi@uangku.test",
    wallets: [
      {
        name: "BCA",
        type: "BANK",
        balance: 3_500_000,
        color: "#60A5FA",
        icon: "bca",
      },
      {
        name: "GoPay",
        type: "EWALLET",
        balance: 450_000,
        color: "#8AE8A8",
        icon: "gopay",
      },
      {
        name: "Bibit",
        type: "INVESTMENT",
        balance: 2_000_000,
        color: "#FFD54F",
        icon: "bibit",
      },
    ],
    sampleTransactions: [
      {
        type: "INCOME",
        amount: 6_500_000,
        description: "Gaji bulanan",
        walletName: "BCA",
      },
      {
        type: "EXPENSE",
        amount: 35_000,
        description: "Kopi susu dan roti",
        walletName: "GoPay",
      },
    ],
  },
  {
    name: "Sari Dewi",
    email: "sari@uangku.test",
    wallets: [
      {
        name: "Mandiri",
        type: "BANK",
        balance: 4_200_000,
        color: "#FFD54F",
        icon: "mandiri",
      },
      {
        name: "OVO",
        type: "EWALLET",
        balance: 350_000,
        color: "#A78BFA",
        icon: "ovo",
      },
      {
        name: "Stockbit",
        type: "INVESTMENT",
        balance: 1_500_000,
        color: "#8AE8A8",
        icon: "stockbit",
      },
    ],
    sampleTransactions: [
      {
        type: "INCOME",
        amount: 7_000_000,
        description: "Gaji bulanan",
        walletName: "Mandiri",
      },
      {
        type: "EXPENSE",
        amount: 48_000,
        description: "Makan siang kantor",
        walletName: "OVO",
      },
    ],
  },
];

function writeLine(stream: NodeJS.WriteStream, text: string): void {
  stream.write(`${text}\n`);
}

function parseCliArgs(argv: readonly string[]): CliOptions {
  let baseUrl = "http://localhost:3000";
  let execute = false;
  let password = process.env.TEST_ACCOUNT_PASSWORD?.trim() ?? "";

  for (const arg of argv) {
    if (arg === "--execute") {
      execute = true;
    } else if (arg === "--dry-run") {
      execute = false;
    } else if (arg.startsWith("--base-url=")) {
      baseUrl = arg.slice("--base-url=".length).trim();
    } else if (arg.startsWith("--password=")) {
      password = arg.slice("--password=".length).trim();
    }
  }

  return {
    baseUrl: baseUrl.replace(TRAILING_SLASH_REGEX, ""),
    execute,
    password,
  };
}

function extractCookieHeader(response: Response): string {
  const headersWithSetCookie = response.headers as Headers & {
    getSetCookie?: () => string[];
  };
  const cookies = headersWithSetCookie.getSetCookie?.() ?? [];
  if (cookies.length > 0) {
    return cookies.map((entry) => entry.split(";")[0]).join("; ");
  }

  const single = response.headers.get("set-cookie");
  return single ? (single.split(";")[0] ?? "") : "";
}

async function authenticateAccount(
  baseUrl: string,
  account: SeedAccountSpec,
  password: string
): Promise<string> {
  const signUpRes = await fetch(`${baseUrl}/api/auth/sign-up/email`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: account.name,
      email: account.email,
      password,
    }),
  });

  if (signUpRes.ok) {
    const cookie = extractCookieHeader(signUpRes);
    writeLine(process.stdout, `[created] ${account.email}`);
    return cookie;
  }

  const signInRes = await fetch(`${baseUrl}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: account.email,
      password,
    }),
  });

  if (!signInRes.ok) {
    const body = await signInRes.text();
    throw new Error(
      `Gagal mendaftar atau login untuk ${account.email} (HTTP ${signInRes.status}): ${body}`
    );
  }

  writeLine(process.stdout, `[existing] ${account.email}`);
  return extractCookieHeader(signInRes);
}

async function ensureWalletsAndSamples(
  baseUrl: string,
  cookie: string,
  account: SeedAccountSpec
): Promise<void> {
  const authHeaders = {
    "Content-Type": "application/json",
    ...(cookie ? { Cookie: cookie } : {}),
  };

  const walletsRes = await fetch(`${baseUrl}/api/wallets`, {
    headers: authHeaders,
  });
  if (!walletsRes.ok) {
    throw new Error(
      `Gagal membaca daftar dompet untuk ${account.email} (HTTP ${walletsRes.status})`
    );
  }

  const walletsJson = (await walletsRes.json()) as {
    wallets?: Array<{ id: string; name: string }>;
  };
  const walletMap = new Map<string, string>(
    (walletsJson.wallets ?? []).map((wallet) => [wallet.name, wallet.id])
  );

  await Promise.all(
    account.wallets.map(async (spec) => {
      if (walletMap.has(spec.name)) {
        writeLine(
          process.stdout,
          `  - [skip wallet] ${spec.name} sudah tersedia`
        );
        return;
      }

      const createRes = await fetch(`${baseUrl}/api/wallets`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify(spec),
      });
      if (!createRes.ok) {
        const body = await createRes.text();
        throw new Error(
          `Gagal membuat dompet ${spec.name} untuk ${account.email}: ${body}`
        );
      }

      const created = (await createRes.json()) as { wallet?: { id: string } };
      if (created.wallet?.id) {
        walletMap.set(spec.name, created.wallet.id);
      }
      writeLine(process.stdout, `  - [created wallet] ${spec.name}`);
    })
  );

  const txRes = await fetch(`${baseUrl}/api/transactions`, {
    headers: authHeaders,
  });
  if (!txRes.ok) {
    throw new Error(
      `Gagal memeriksa transaksi untuk ${account.email} (HTTP ${txRes.status})`
    );
  }

  const txJson = (await txRes.json()) as { transactions?: unknown[] };
  if ((txJson.transactions?.length ?? 0) > 0) {
    writeLine(
      process.stdout,
      `  - [skip transactions] ${account.email} sudah memiliki transaksi`
    );
    return;
  }

  const today = new Date().toISOString().slice(0, 10);
  const items = account.sampleTransactions
    .map((tx) => {
      const walletId = walletMap.get(tx.walletName);
      if (!walletId) {
        return null;
      }
      return {
        type: tx.type,
        amount: tx.amount,
        description: tx.description,
        date: today,
        walletId,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  if (items.length === 0) {
    return;
  }

  const createTxRes = await fetch(`${baseUrl}/api/transactions`, {
    method: "POST",
    headers: authHeaders,
    body: JSON.stringify({ items }),
  });
  if (!createTxRes.ok) {
    const body = await createTxRes.text();
    throw new Error(
      `Gagal membuat transaksi contoh untuk ${account.email}: ${body}`
    );
  }

  writeLine(
    process.stdout,
    `  - [created transactions] ${items.length} transaksi contoh`
  );
}

async function main(): Promise<void> {
  const options = parseCliArgs(process.argv.slice(2));
  const parsedUrl = new URL(options.baseUrl);
  const isLocal = LOCAL_HOSTNAMES.has(parsedUrl.hostname);

  writeLine(process.stdout, `Target URL : ${options.baseUrl}`);
  writeLine(
    process.stdout,
    `Mode       : ${options.execute ? "EXECUTE" : "DRY-RUN (default, aman)"}`
  );
  writeLine(
    process.stdout,
    "Catatan    : Alamat .test otomatis melewati pengiriman email sehingga kuota Resend tidak terpakai."
  );

  if (!isLocal) {
    writeLine(
      process.stderr,
      `Peringatan : Host ${parsedUrl.hostname} bukan localhost. Pastikan target memang disengaja sebelum memakai --execute.`
    );
  }

  if (!options.execute) {
    writeLine(process.stdout, "\nRencana akun uji coba:");
    for (const account of SEED_ACCOUNTS) {
      const walletNames = account.wallets.map((w) => w.name).join(", ");
      writeLine(
        process.stdout,
        `- ${account.name} <${account.email}> | Dompet: Tunai (auto), ${walletNames} | ${account.sampleTransactions.length} transaksi contoh`
      );
    }
    writeLine(
      process.stdout,
      "\nTidak ada perubahan yang dilakukan. Tambahkan --execute beserta --password=<pass> atau env TEST_ACCOUNT_PASSWORD untuk menjalankan."
    );
    return;
  }

  if (!options.password) {
    writeLine(
      process.stderr,
      "Error: Mode --execute memerlukan password via --password=<pass> atau environment variable TEST_ACCOUNT_PASSWORD."
    );
    process.exitCode = 1;
    return;
  }

  await Promise.all(
    SEED_ACCOUNTS.map(async (account) => {
      const cookie = await authenticateAccount(
        options.baseUrl,
        account,
        options.password
      );
      await ensureWalletsAndSamples(options.baseUrl, cookie, account);
    })
  );

  writeLine(process.stdout, "\nSeeding akun uji coba selesai.");
}

main().catch((error) => {
  writeLine(
    process.stderr,
    error instanceof Error ? error.message : String(error)
  );
  process.exitCode = 1;
});
