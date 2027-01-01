import { describe, expect, test } from "bun:test";
import { describeSchedule, getFirstRunDate, getScheduleDay } from "./schedule";

describe("jadwal transaksi rutin", () => {
  test("kalimat jadwal mudah dibaca", () => {
    expect(describeSchedule({ frequency: "DAILY", day: 1 })).toBe("Tiap hari");
    expect(describeSchedule({ frequency: "WEEKLY", day: 1 })).toBe(
      "Tiap Senin"
    );
    expect(describeSchedule({ frequency: "MONTHLY", day: 25 })).toBe(
      "Tiap tanggal 25"
    );
  });

  test("hari pertama dihitung mulai hari ini", () => {
    // 31 Desember 2026 adalah hari Kamis.
    const today = "2026-12-31";
    expect(getFirstRunDate({ frequency: "DAILY", day: 1 }, today)).toBe(today);
    expect(getFirstRunDate({ frequency: "WEEKLY", day: 4 }, today)).toBe(today);
    expect(getFirstRunDate({ frequency: "WEEKLY", day: 3 }, today)).toBe(
      "2027-01-06"
    );
    expect(getFirstRunDate({ frequency: "MONTHLY", day: 31 }, today)).toBe(
      today
    );
    expect(getFirstRunDate({ frequency: "MONTHLY", day: 5 }, today)).toBe(
      "2027-01-05"
    );
  });

  test("tanggal 31 jatuh di akhir bulan yang lebih pendek", () => {
    expect(
      getFirstRunDate({ frequency: "MONTHLY", day: 31 }, "2027-02-01")
    ).toBe("2027-02-28");
    expect(
      getFirstRunDate({ frequency: "MONTHLY", day: 30 }, "2028-02-10")
    ).toBe("2028-02-29");
  });

  test("hari diambil dari tanggal yang dipilih", () => {
    expect(getScheduleDay("WEEKLY", "2027-01-03")).toBe(0);
    expect(getScheduleDay("MONTHLY", "2027-01-03")).toBe(3);
  });
});
