import { describe, expect, test } from "bun:test";
import { getCurrentMonthKey, shiftDateKey } from "@/lib/dates";
import {
  applyFilters,
  getMonthToReveal,
  parseFilters,
  toApiQuery,
} from "../transaction-filters";

const parse = (query: string) => parseFilters(new URLSearchParams(query));

describe("membaca saringan dari URL", () => {
  test("tanpa saringan: bulan ini", () => {
    expect(parse("")).toEqual({
      categoryId: "",
      couple: "",
      debtStatus: "",
      friendId: "",
      month: getCurrentMonthKey(),
      q: "",
      type: "",
      walletId: "",
    });
  });

  test("nilai ngawur diabaikan", () => {
    expect(
      parse("type=APA&month=2026-13&debtStatus=x&couple=yes")
    ).toMatchObject({
      couple: "",
      debtStatus: "",
      month: getCurrentMonthKey(),
      type: "",
    });
  });

  test("hutang dan teman tampil semua bulan, kecuali bulannya dipilih", () => {
    expect(parse("type=debt")).toMatchObject({ month: "ALL", type: "DEBT" });
    expect(parse("friendId=bayu").month).toBe("ALL");
    expect(parse("debtStatus=UNPAID&month=2026-03").month).toBe("2026-03");
  });

  test("tautan lama dengan search= masih jalan", () => {
    expect(parse("search=kopi").q).toBe("kopi");
  });
});

describe("mengubah saringan", () => {
  test("yang kosong dihapus dan yang lain dibiarkan", () => {
    expect(
      applyFilters("type=DEBT&q=kopi&dari=email", {
        month: "2026-03",
        type: "",
      })
    ).toBe("q=kopi&dari=email&month=2026-03");
  });

  test("kata cari baru menggantikan search= lama", () => {
    expect(applyFilters("search=kopi", { q: "teh" })).toBe("q=teh");
  });
});

test("query API: belum lunas mencakup yang menunggu konfirmasi", () => {
  const query = new URLSearchParams(
    toApiQuery(parse("debtStatus=UNPAID&couple=1&q=nasi goreng&walletId=w1"))
  );
  expect(Object.fromEntries(query)).toEqual({
    coupleOnly: "true",
    debtStatus: "UNSETTLED",
    search: "nasi goreng",
    walletId: "w1",
  });
});

test("setelah menyimpan, bulan catatannya dibuka", () => {
  expect(getMonthToReveal("2026-03", ["2026-03-05"])).toBeNull();
  expect(getMonthToReveal("ALL", ["2026-02-05"])).toBeNull();
  expect(getMonthToReveal("2026-03", undefined)).toBeNull();
  expect(getMonthToReveal("2026-03", ["2026-02-05", "2026-02-09"])).toBe(
    "2026-02"
  );
  expect(getMonthToReveal("2026-03", ["2026-01-05", "2026-02-09"])).toBe("ALL");
});

test("geser tanggal melewati batas bulan dan tahun", () => {
  expect(shiftDateKey("2027-01-01", -1)).toBe("2026-12-31");
  expect(shiftDateKey("2028-02-28", 1)).toBe("2028-02-29");
});
