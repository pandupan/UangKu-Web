import { describe, expect, it } from "bun:test";
import { PDFDocument } from "pdf-lib";
import type { PdfReportTransaction } from "../pdf-report";
import { generateUangkuPdfReport, sanitizeWinAnsi } from "../pdf-report";

const PDF_MAGIC = "%PDF-";

async function readPdfMetadata(bytes: Uint8Array): Promise<{
  author: string | undefined;
  pageCount: number;
  title: string | undefined;
}> {
  const parsed = await PDFDocument.load(bytes);
  return {
    pageCount: parsed.getPageCount(),
    title: parsed.getTitle(),
    author: parsed.getAuthor(),
  };
}

function makeTx(
  index: number,
  overrides: Partial<PdfReportTransaction> = {}
): PdfReportTransaction {
  const day = String((index % 27) + 1).padStart(2, "0");
  const isIncome = index % 5 === 0;
  const isTransfer = index % 9 === 0;
  let txType: PdfReportTransaction["type"] = "EXPENSE";
  if (isTransfer) {
    txType = "TRANSFER";
  } else if (isIncome) {
    txType = "INCOME";
  }

  return {
    id: `tx-${index}`,
    date: `2026-12-${day}T05:00:00.000Z`,
    type: txType,
    description: `Transaksi contoh nomor ${index + 1}`,
    categoryName: isIncome ? "Gaji" : "Makan & Minum",
    walletName: "BCA",
    targetWalletName: isTransfer ? "GoPay" : null,
    amount: isIncome ? 1_500_000 : 45_000 + index * 2500,
    userId: "user-1",
    isCoupleShared: false,
    splitMode: "NONE",
    ...overrides,
  };
}

describe("sanitizeWinAnsi", () => {
  it("strips emojis and normalizes em dashes, arrows, quotes, and checkmarks", () => {
    const input =
      "Kopi \u2615 pagi \u2014 murah \u2192 \u201CHemat\u201D \u2018banget\u2019 \u2713 \u{1F680}";
    const out = sanitizeWinAnsi(input);

    expect(out).not.toContain("\u2014");
    expect(out).not.toContain("\u2192");
    expect(out).not.toContain("\u2615");
    expect(out).not.toContain("\u{1F680}");
    expect(out).toContain("-");
    expect(out).toContain("->");
    expect(out).toContain('"Hemat"');
    expect(out).toContain("'banget'");
    expect(out).toContain("v");
    for (const ch of out) {
      const code = ch.charCodeAt(0);
      expect(code >= 0x20 && code <= 0x7e).toBe(true);
    }
  });
});

describe("generateUangkuPdfReport", () => {
  it("produces a valid single-page PDF for empty transactions", async () => {
    const bytes = await generateUangkuPdfReport({
      ownerName: "Budi Santoso",
      periodLabel: "Desember 2026",
      dataScope: "personal",
      currentUserId: "user-1",
      generatedAt: new Date("2026-12-28T06:00:00.000Z"),
      transactions: [],
      wallets: [],
      coupleSummary: null,
    });

    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.byteLength).toBeGreaterThan(1000);
    const header = new TextDecoder("ascii").decode(bytes.slice(0, 5));
    expect(header).toBe(PDF_MAGIC);
    const meta = await readPdfMetadata(bytes);
    expect(meta.pageCount).toBe(1);
    expect(meta.author).toBe("UangKU");
    expect(meta.title).toContain("Desember 2026");
    console.info(
      `[pdf-test] empty report: ${bytes.byteLength} bytes, ${meta.pageCount} page(s)`
    );
  });

  it("paginates cleanly across multiple pages for 60+ transactions", async () => {
    const transactions = Array.from({ length: 65 }, (_, i) => makeTx(i));
    const bytes = await generateUangkuPdfReport({
      ownerName: "Sari Wijaya",
      periodLabel: "01-27 Des 2026",
      dataScope: "all",
      currentUserId: "user-1",
      generatedAt: new Date("2026-12-28T06:00:00.000Z"),
      transactions,
      wallets: [
        { name: "Tunai", type: "CASH", balance: 450_000 },
        { name: "BCA", type: "BANK", balance: 12_500_000 },
        { name: "GoPay", type: "EWALLET", balance: 320_000 },
      ],
      coupleSummary: {
        spaceName: "Ruang Kita",
        partnerName: "Andi",
        totalSharedBalance: 5_000_000,
        totalSharedExpense: 1_850_000,
        netDebtText: "Andi berhutang Rp 125.000 ke Sari Wijaya",
      },
    });

    const header = new TextDecoder("ascii").decode(bytes.slice(0, 5));
    const meta = await readPdfMetadata(bytes);
    expect(header).toBe(PDF_MAGIC);
    expect(meta.pageCount).toBeGreaterThanOrEqual(2);
    console.info(
      `[pdf-test] 65 tx + wallets + couple: ${bytes.byteLength} bytes, ${meta.pageCount} page(s)`
    );
  });

  it("handles unicode, emojis, em dashes, and couple scope safely without crashing", async () => {
    const trickyTransactions: PdfReportTransaction[] = [
      makeTx(0, {
        type: "EXPENSE",
        description: "Makan sushi \u{1F363} \u2014 date night \u2764\uFE0F",
        categoryName: "Kuliner \u{1F35C}",
        walletName: "OVO \u2192 Kas",
        isCoupleShared: true,
        splitMode: "EQUAL",
        amount: 275_000,
      }),
      makeTx(1, {
        type: "INCOME",
        description: "Bonus \u201CQ4\u201D \u2026 cair \u2705",
        categoryName: "Bonus \u{1F4B8}",
        walletName: "Mandiri",
        amount: 3_000_000,
      }),
    ];

    const bytes = await generateUangkuPdfReport({
      ownerName: "Rina \u2014 \u{1F60A}",
      periodLabel: "Desember 2026 \u2014 Uji",
      dataScope: "couple",
      currentUserId: "user-1",
      generatedAt: new Date("2026-12-28T06:00:00.000Z"),
      transactions: trickyTransactions,
      wallets: [
        {
          name: "Dompet Bersama \u{1F49B}",
          type: "SHARED",
          balance: 4_200_000,
          isSharedWithPartner: true,
        },
      ],
      coupleSummary: {
        spaceName: "Rina & Dimas \u2764\uFE0F",
        partnerName: "Dimas \u{1F60E}",
        totalSharedBalance: 4_200_000,
        totalSharedExpense: 275_000,
        netDebtText: "Sudah impas! \u2713",
      },
    });

    const header = new TextDecoder("ascii").decode(bytes.slice(0, 5));
    const meta = await readPdfMetadata(bytes);
    expect(header).toBe(PDF_MAGIC);
    expect(meta.pageCount).toBeGreaterThanOrEqual(1);
    console.info(
      `[pdf-test] unicode/emoji stress: ${bytes.byteLength} bytes, ${meta.pageCount} page(s)`
    );
  });
});
