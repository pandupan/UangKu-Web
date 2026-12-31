import { describe, expect, test } from "bun:test";
import { safeNextPath, withNext } from "../site";

describe("tujuan setelah masuk", () => {
  test.each([
    ["/couple?join=ABCD2345", "/couple?join=ABCD2345"],
    ["/friends?add=ABCD2345", "/friends?add=ABCD2345"],
    ["/dashboard?voice=1", "/dashboard?voice=1"],
    ["/settings/../wallets", "/wallets"],
  ])("menerima halaman aplikasi %s", (next, expected) => {
    expect(safeNextPath(next)).toBe(expected);
  });

  test.each([
    null,
    undefined,
    "",
    "dashboard",
    "https://jahat.example/dashboard",
    "//jahat.example/dashboard",
    "/\\jahat.example/dashboard",
    "/\t/jahat.example/dashboard",
    "/dashboard/..//jahat.example",
    "//",
    "javascript:alert(1)",
    "/api/export",
    "/login",
    "/dashboardpalsu",
  ])("menolak %p", (next) => {
    expect(safeNextPath(next)).toBe("/dashboard");
  });

  test("hanya membawa tujuan yang bukan Beranda", () => {
    expect(withNext("/login", "/dashboard")).toBe("/login");
    expect(withNext("/login", "//jahat.example")).toBe("/login");
    expect(withNext("/login", "/couple?join=A")).toBe(
      "/login?next=%2Fcouple%3Fjoin%3DA"
    );
  });
});
