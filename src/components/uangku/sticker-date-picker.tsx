"use client";

import { Calendar, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import type { KeyboardEvent } from "react";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";

export interface StickerDatePickerProps {
  className?: string;
  disabled?: boolean;
  id?: string;
  label?: string;
  maxDate?: string;
  minDate?: string;
  onChange: (isoYmd: string) => void;
  testId?: string;
  value: string;
}

const ISO_YMD_REGEX = /^(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})$/u;
const DROPDOWN_CLOSE_MS = 150;
const CALENDAR_TARGET_WIDTH = 304;
const CALENDAR_ESTIMATED_HEIGHT = 348;
const EDGE_MARGIN_PX = 8;
const CLIPPING_OVERFLOW_VALUES = new Set(["hidden", "auto", "scroll", "clip"]);

type VisualState = "closed" | "open" | "closing";
type CalendarOrigin = "top-left" | "top-right" | "bottom-left" | "bottom-right";

interface CalendarPlacement {
  horizontalAlign: "left" | "right" | "clamped";
  leftOffsetPx: number | null;
  origin: CalendarOrigin;
  widthPx: number;
}

const DEFAULT_PLACEMENT: CalendarPlacement = {
  horizontalAlign: "left",
  leftOffsetPx: null,
  origin: "top-left",
  widthPx: CALENDAR_TARGET_WIDTH,
};

function getClippingBounds(el: HTMLElement): {
  bottom: number;
  left: number;
  right: number;
  top: number;
} {
  let left = EDGE_MARGIN_PX;
  let right = window.innerWidth - EDGE_MARGIN_PX;
  let top = EDGE_MARGIN_PX;
  let bottom = window.innerHeight - EDGE_MARGIN_PX;

  let current: HTMLElement | null = el.parentElement;
  while (current && current !== document.body) {
    const style = window.getComputedStyle(current);
    const clipsX =
      CLIPPING_OVERFLOW_VALUES.has(style.overflowX) ||
      CLIPPING_OVERFLOW_VALUES.has(style.overflow);
    const clipsY =
      CLIPPING_OVERFLOW_VALUES.has(style.overflowY) ||
      CLIPPING_OVERFLOW_VALUES.has(style.overflow);

    if (clipsX || clipsY) {
      const rect = current.getBoundingClientRect();
      if (clipsX) {
        const scrollbarWidth = Math.max(0, rect.width - current.clientWidth);
        left = Math.max(left, rect.left + EDGE_MARGIN_PX);
        right = Math.min(right, rect.right - scrollbarWidth - EDGE_MARGIN_PX);
      }
      if (clipsY) {
        top = Math.max(top, rect.top + EDGE_MARGIN_PX);
        bottom = Math.min(bottom, rect.bottom - EDGE_MARGIN_PX);
      }
    }
    current = current.parentElement;
  }

  return { left, right, top, bottom };
}

function computeCalendarPlacement(triggerEl: HTMLElement): CalendarPlacement {
  const rect = triggerEl.getBoundingClientRect();
  const bounds = getClippingBounds(triggerEl);

  const availableWidth = Math.max(248, Math.floor(bounds.right - bounds.left));
  const widthPx = Math.min(CALENDAR_TARGET_WIDTH, availableWidth);

  const spaceBelow = bounds.bottom - rect.bottom;
  const spaceAbove = rect.top - bounds.top;
  const openUpward =
    spaceBelow < CALENDAR_ESTIMATED_HEIGHT && spaceAbove > spaceBelow;

  const fitsLeft = rect.left + widthPx <= bounds.right;
  const fitsRight = rect.right - widthPx >= bounds.left;

  let horizontalAlign: "left" | "right" | "clamped" = "left";
  let leftOffsetPx: number | null = null;
  let originX: "left" | "right" = "left";

  if (fitsLeft) {
    horizontalAlign = "left";
    originX = "left";
  } else if (fitsRight) {
    horizontalAlign = "right";
    originX = "right";
  } else {
    horizontalAlign = "clamped";
    const clampedLeft = Math.max(
      bounds.left,
      Math.min(rect.left, bounds.right - widthPx)
    );
    leftOffsetPx = Math.round(clampedLeft - rect.left);
    originX = clampedLeft < rect.left ? "right" : "left";
  }

  const originY = openUpward ? "bottom" : "top";
  return {
    horizontalAlign,
    leftOffsetPx,
    origin: `${originY}-${originX}`,
    widthPx,
  };
}

function getHorizontalPositionClass(
  align: CalendarPlacement["horizontalAlign"]
): string {
  if (align === "right") {
    return "right-0 left-auto";
  }
  if (align === "left") {
    return "left-0 right-auto";
  }
  return "right-auto";
}

function getDropdownStateClass(state: VisualState): string {
  if (state === "open") {
    return "is-open";
  }
  if (state === "closing") {
    return "is-closing";
  }
  return "";
}

const WEEKDAYS_SHORT_MON_FIRST = [
  "Sen",
  "Sel",
  "Rab",
  "Kam",
  "Jum",
  "Sab",
  "Min",
] as const;

const WEEKDAYS_SHORT_SUN_FIRST = [
  "Min",
  "Sen",
  "Sel",
  "Rab",
  "Kam",
  "Jum",
  "Sab",
] as const;

const MONTHS_FULL = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
] as const;

const MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
] as const;

interface ParsedYmd {
  day: number;
  month: number;
  year: number;
}

function formatYmd(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function parseYmd(raw: string | null | undefined): ParsedYmd | null {
  if (!raw) {
    return null;
  }
  const match = ISO_YMD_REGEX.exec(raw.trim());
  if (!match) {
    return null;
  }
  const year = Number.parseInt(match.groups?.year ?? "", 10);
  const month = Number.parseInt(match.groups?.month ?? "", 10);
  const day = Number.parseInt(match.groups?.day ?? "", 10);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const check = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function getTodayWibYmd(): string {
  try {
    const formatted = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    if (ISO_YMD_REGEX.test(formatted)) {
      return formatted;
    }
  } catch {
    // Fallback below if ICU timezone database is unavailable
  }
  const wibDate = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return formatYmd(
    wibDate.getUTCFullYear(),
    wibDate.getUTCMonth() + 1,
    wibDate.getUTCDate()
  );
}

function shiftYmdDays(ymd: string, deltaDays: number): string {
  const parsed = parseYmd(ymd);
  if (!parsed) {
    return getTodayWibYmd();
  }
  const shifted = new Date(
    Date.UTC(parsed.year, parsed.month - 1, parsed.day + deltaDays, 12, 0, 0)
  );
  return formatYmd(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth() + 1,
    shifted.getUTCDate()
  );
}

function formatHumanIndonesianDate(ymd: string): string {
  const parsed = parseYmd(ymd);
  if (!parsed) {
    return ymd;
  }
  const utc = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day, 12));
  const weekday = WEEKDAYS_SHORT_SUN_FIRST[utc.getUTCDay()] ?? "";
  const monthLabel = MONTHS_SHORT[parsed.month - 1] ?? "";
  return `${weekday}, ${parsed.day} ${monthLabel} ${parsed.year}`;
}

function formatFullIndonesianAriaDate(ymd: string): string {
  const parsed = parseYmd(ymd);
  if (!parsed) {
    return ymd;
  }
  const monthLabel = MONTHS_FULL[parsed.month - 1] ?? "";
  return `${parsed.day} ${monthLabel} ${parsed.year}`;
}

function isOutOfRange(
  ymd: string,
  minDate?: string,
  maxDate?: string
): boolean {
  if (minDate && ISO_YMD_REGEX.test(minDate) && ymd < minDate) {
    return true;
  }
  if (maxDate && ISO_YMD_REGEX.test(maxDate) && ymd > maxDate) {
    return true;
  }
  return false;
}

interface CalendarCell {
  day: number;
  inMonth: boolean;
  ymd: string;
}

function buildCalendarCells(year: number, month: number): CalendarCell[] {
  const firstDayUtc = new Date(Date.UTC(year, month - 1, 1, 12));
  // Convert Sunday=0..Saturday=6 into Monday=0..Sunday=6
  const startOffset = (firstDayUtc.getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, month, 0, 12)).getUTCDate();
  const totalSlots = Math.ceil((startOffset + daysInMonth) / 7) * 7;

  const cells: CalendarCell[] = [];
  for (let i = 0; i < totalSlots; i += 1) {
    const dayOffset = i - startOffset + 1;
    const cellDate = new Date(Date.UTC(year, month - 1, dayOffset, 12));
    const cellYear = cellDate.getUTCFullYear();
    const cellMonth = cellDate.getUTCMonth() + 1;
    const cellDay = cellDate.getUTCDate();
    cells.push({
      ymd: formatYmd(cellYear, cellMonth, cellDay),
      day: cellDay,
      inMonth: cellYear === year && cellMonth === month,
    });
  }
  return cells;
}

function getDayCellClasses(params: {
  isDisabled: boolean;
  isSelected: boolean;
  isToday: boolean;
  inMonth: boolean;
}): string {
  if (params.isDisabled) {
    return "border-2 border-transparent text-[#5B5868] opacity-35";
  }
  if (params.isSelected) {
    return "border-2 border-[#111111] bg-[#FFD54F] font-extrabold text-[#111111] shadow-[2px_2px_0_#111111]";
  }
  if (params.isToday) {
    return "border-2 border-[#FFD54F] bg-[#2B2A35] font-extrabold text-[#FFD54F] hover:bg-[#353445]";
  }
  if (params.inMonth) {
    return "border-2 border-transparent font-bold text-[#FAF8F4] hover:border-[#464556] hover:bg-[#2B2B34]";
  }
  return "border-2 border-transparent font-medium text-[#757186] hover:bg-[#26262F] hover:text-[#FAF8F4]";
}

export function StickerDatePicker({
  value,
  onChange,
  id,
  label,
  disabled = false,
  className = "",
  testId,
  minDate,
  maxDate,
}: StickerDatePickerProps) {
  const generatedId = useId();
  const triggerId = id ?? `sticker-date-${generatedId}`;

  const todayWib = useMemo(() => getTodayWibYmd(), []);
  const effectiveValue = useMemo(() => {
    const parsed = parseYmd(value);
    return parsed ? formatYmd(parsed.year, parsed.month, parsed.day) : todayWib;
  }, [todayWib, value]);

  const initialParts = useMemo(
    () => parseYmd(effectiveValue) ?? { year: 2026, month: 1, day: 1 },
    [effectiveValue]
  );

  const [mounted, setMounted] = useState(false);
  const [visualState, setVisualState] = useState<VisualState>("closed");
  const [placement, setPlacement] =
    useState<CalendarPlacement>(DEFAULT_PLACEMENT);
  const [viewYear, setViewYear] = useState(initialParts.year);
  const [viewMonth, setViewMonth] = useState(initialParts.month);
  const [focusedYmd, setFocusedYmd] = useState(effectiveValue);

  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const dayButtonRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const openFrameRef = useRef<number | null>(null);

  const isOpen = visualState === "open";

  const clearTimers = useCallback(() => {
    if (closeTimerRef.current !== null) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (openFrameRef.current !== null) {
      cancelAnimationFrame(openFrameRef.current);
      openFrameRef.current = null;
    }
  }, []);

  const closePopup = useCallback(
    (restoreFocus = false) => {
      clearTimers();
      setVisualState((prev) => (prev === "closed" ? prev : "closing"));
      closeTimerRef.current = setTimeout(() => {
        setVisualState("closed");
        setMounted(false);
        closeTimerRef.current = null;
      }, DROPDOWN_CLOSE_MS);
      if (restoreFocus) {
        triggerRef.current?.focus();
      }
    },
    [clearTimers]
  );

  const openPopup = useCallback(() => {
    if (disabled) {
      return;
    }
    clearTimers();

    const parsed = parseYmd(effectiveValue);
    if (parsed) {
      setViewYear(parsed.year);
      setViewMonth(parsed.month);
    }
    setFocusedYmd(effectiveValue);

    if (triggerRef.current) {
      setPlacement(computeCalendarPlacement(triggerRef.current));
    }

    setMounted(true);
    setVisualState("closed");
    openFrameRef.current = requestAnimationFrame(() => {
      setVisualState("open");
      openFrameRef.current = null;
    });
  }, [clearTimers, disabled, effectiveValue]);

  useEffect(() => clearTimers, [clearTimers]);

  // Recompute popup placement on window resize while open
  useEffect(() => {
    if (!mounted) {
      return;
    }
    const handleResize = () => {
      if (triggerRef.current) {
        setPlacement(computeCalendarPlacement(triggerRef.current));
      }
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [mounted]);

  // Outside click and Escape key close
  useEffect(() => {
    if (!mounted) {
      return;
    }
    const handlePointerDown = (event: PointerEvent) => {
      if (
        wrapperRef.current &&
        !wrapperRef.current.contains(event.target as Node)
      ) {
        closePopup(false);
      }
    };
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        closePopup(true);
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [closePopup, mounted]);

  const cells = useMemo(
    () => buildCalendarCells(viewYear, viewMonth),
    [viewMonth, viewYear]
  );

  const weeks = useMemo(() => {
    const rows: CalendarCell[][] = [];
    for (let i = 0; i < cells.length; i += 7) {
      rows.push(cells.slice(i, i + 7));
    }
    return rows;
  }, [cells]);

  const shortcuts = useMemo(
    () => [
      { id: "today", label: "Hari ini", ymd: todayWib },
      { id: "yesterday", label: "Kemarin", ymd: shiftYmdDays(todayWib, -1) },
      {
        id: "two-days-ago",
        label: "2 hari lalu",
        ymd: shiftYmdDays(todayWib, -2),
      },
    ],
    [todayWib]
  );

  const shiftViewMonth = useCallback(
    (deltaMonths: number) => {
      setViewMonth((prevMonth) => {
        const date = new Date(
          Date.UTC(viewYear, prevMonth - 1 + deltaMonths, 1, 12)
        );
        setViewYear(date.getUTCFullYear());
        return date.getUTCMonth() + 1;
      });
    },
    [viewYear]
  );

  function selectDate(nextYmd: string) {
    if (isOutOfRange(nextYmd, minDate, maxDate)) {
      return;
    }
    onChange(nextYmd);
    closePopup(true);
  }

  function moveFocusedDate(nextYmd: string) {
    const parsed = parseYmd(nextYmd);
    if (!parsed) {
      return;
    }
    setFocusedYmd(nextYmd);
    setViewYear(parsed.year);
    setViewMonth(parsed.month);
    requestAnimationFrame(() => {
      dayButtonRefs.current[nextYmd]?.focus();
    });
  }

  function handleDayKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    cellYmd: string
  ) {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      moveFocusedDate(shiftYmdDays(cellYmd, 1));
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      moveFocusedDate(shiftYmdDays(cellYmd, -1));
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      moveFocusedDate(shiftYmdDays(cellYmd, 7));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      moveFocusedDate(shiftYmdDays(cellYmd, -7));
    } else if (event.key === "PageDown") {
      event.preventDefault();
      const parsed = parseYmd(cellYmd);
      if (parsed) {
        const nextMonthDate = new Date(
          Date.UTC(parsed.year, parsed.month, Math.min(parsed.day, 28), 12)
        );
        moveFocusedDate(
          formatYmd(
            nextMonthDate.getUTCFullYear(),
            nextMonthDate.getUTCMonth() + 1,
            nextMonthDate.getUTCDate()
          )
        );
      }
    } else if (event.key === "PageUp") {
      event.preventDefault();
      const parsed = parseYmd(cellYmd);
      if (parsed) {
        const prevMonthDate = new Date(
          Date.UTC(parsed.year, parsed.month - 2, Math.min(parsed.day, 28), 12)
        );
        moveFocusedDate(
          formatYmd(
            prevMonthDate.getUTCFullYear(),
            prevMonthDate.getUTCMonth() + 1,
            prevMonthDate.getUTCDate()
          )
        );
      }
    }
  }

  const relativeTag = useMemo(() => {
    if (effectiveValue === todayWib) {
      return "Hari ini";
    }
    if (effectiveValue === shiftYmdDays(todayWib, -1)) {
      return "Kemarin";
    }
    return null;
  }, [effectiveValue, todayWib]);

  const popoverPositionClass = placement.origin.startsWith("bottom-")
    ? "bottom-full mb-2"
    : "top-full mt-2";
  const horizontalPositionClass = getHorizontalPositionClass(
    placement.horizontalAlign
  );

  const dropdownStateClass = getDropdownStateClass(visualState);

  const monthHeading = `${MONTHS_FULL[viewMonth - 1] ?? ""} ${viewYear}`;

  return (
    <div className={`relative ${className}`} ref={wrapperRef}>
      {label ? (
        <label
          className="mb-1 block text-xs font-bold text-[#FAF8F4]"
          htmlFor={triggerId}
        >
          {label}
        </label>
      ) : null}

      <button
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        className={`t-focus flex min-h-[44px] w-full items-center justify-between gap-2 rounded-2xl border-[2.5px] border-[#111111] bg-[#FAF8F4] px-3.5 py-2 text-left text-base font-bold text-[#111111] shadow-[2px_2px_0_#111111] transition-[background-color,border-color,color,box-shadow] duration-150 ease-out sm:text-sm ${
          disabled ? "opacity-55" : "hover:bg-white"
        }`}
        data-testid={testId}
        disabled={disabled}
        id={triggerId}
        onClick={() => {
          if (isOpen) {
            closePopup(false);
          } else {
            openPopup();
          }
        }}
        ref={triggerRef}
        type="button"
      >
        <span className="flex min-w-0 flex-1 items-center gap-2.5">
          <Calendar
            aria-hidden="true"
            className="h-4 w-4 shrink-0 text-[#111111]"
          />
          <span className="truncate font-bold text-[#111111] tabular-nums">
            {formatHumanIndonesianDate(effectiveValue)}
          </span>
        </span>

        <span className="flex shrink-0 items-center gap-1.5">
          {relativeTag ? (
            <span className="rounded-full border border-[#111111] bg-[#FFD54F] px-2 py-0.5 text-[10px] font-extrabold text-[#111111]">
              {relativeTag}
            </span>
          ) : null}
          <ChevronDown
            aria-hidden="true"
            className={`h-4 w-4 shrink-0 text-[#111111] transition-transform duration-200 ease-out motion-reduce:transition-none ${
              isOpen ? "rotate-180" : "rotate-0"
            }`}
          />
        </span>
      </button>

      {mounted ? (
        <div
          aria-label="Pilih tanggal"
          className={`t-dropdown ${dropdownStateClass} ${popoverPositionClass} ${horizontalPositionClass} absolute z-[80] max-w-[calc(100vw-2rem)] overflow-hidden overscroll-contain rounded-2xl border-[2.5px] border-[#111111] bg-[#1D1D22] p-3 text-[#FAF8F4] shadow-[0_8px_0_#111111]`}
          data-origin={placement.origin}
          role="dialog"
          style={{
            width: `${placement.widthPx}px`,
            ...(placement.horizontalAlign === "clamped" &&
            placement.leftOffsetPx !== null
              ? { left: `${placement.leftOffsetPx}px` }
              : {}),
          }}
        >
          {/* Quick shortcuts */}
          <div className="mb-3 flex flex-wrap gap-1.5">
            {shortcuts.map((shortcut) => {
              const shortcutDisabled = isOutOfRange(
                shortcut.ymd,
                minDate,
                maxDate
              );
              const isSelected = effectiveValue === shortcut.ymd;
              return (
                <button
                  className={`t-btn t-focus rounded-full border-2 px-2.5 py-1 text-[11px] font-extrabold ${
                    isSelected
                      ? "border-[#111111] bg-[#FFD54F] text-[#111111] shadow-[2px_2px_0_#111111]"
                      : "border-[#343440] bg-[#161618] text-[#FAF8F4] hover:border-[#FFD54F]/70"
                  } ${shortcutDisabled ? "opacity-40" : ""}`}
                  data-testid={
                    testId ? `${testId}-shortcut-${shortcut.id}` : undefined
                  }
                  disabled={shortcutDisabled}
                  key={shortcut.id}
                  onClick={() => selectDate(shortcut.ymd)}
                  type="button"
                >
                  {shortcut.label}
                </button>
              );
            })}
          </div>

          {/* Month & year header */}
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <button
              aria-label="Bulan sebelumnya"
              className="sticker-btn t-focus flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#FAF8F4] text-[#111111] hover:bg-[#FFD54F]"
              onClick={() => shiftViewMonth(-1)}
              type="button"
            >
              <ChevronLeft aria-hidden="true" className="h-4 w-4 shrink-0" />
            </button>

            <span className="font-display text-sm font-bold text-[#FAF8F4]">
              {monthHeading}
            </span>

            <button
              aria-label="Bulan berikutnya"
              className="sticker-btn t-focus flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#FAF8F4] text-[#111111] hover:bg-[#FFD54F]"
              onClick={() => shiftViewMonth(1)}
              type="button"
            >
              <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0" />
            </button>
          </div>

          {/* Calendar grid table */}
          <table className="w-full table-fixed border-separate border-spacing-1">
            <thead>
              <tr>
                {WEEKDAYS_SHORT_MON_FIRST.map((dayName) => (
                  <th
                    className="py-1 text-center text-[11px] font-bold text-[#A8A4B3]"
                    key={dayName}
                    scope="col"
                  >
                    {dayName}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {weeks.map((week) => (
                <tr key={week[0]?.ymd ?? "week"}>
                  {week.map((cell) => {
                    const cellDisabled = isOutOfRange(
                      cell.ymd,
                      minDate,
                      maxDate
                    );
                    const isSelected = cell.ymd === effectiveValue;
                    const isToday = cell.ymd === todayWib;
                    const isTabStop = cell.ymd === focusedYmd;
                    return (
                      <td className="p-0 text-center" key={cell.ymd}>
                        <button
                          aria-label={formatFullIndonesianAriaDate(cell.ymd)}
                          aria-pressed={isSelected}
                          className={`t-focus relative flex h-9 w-full items-center justify-center rounded-xl text-xs tabular-nums transition-[background-color,border-color,color,box-shadow] duration-150 ease-out ${getDayCellClasses(
                            {
                              isDisabled: cellDisabled,
                              isSelected,
                              isToday,
                              inMonth: cell.inMonth,
                            }
                          )}`}
                          data-testid={
                            testId ? `${testId}-day-${cell.ymd}` : undefined
                          }
                          disabled={cellDisabled}
                          onClick={() => selectDate(cell.ymd)}
                          onKeyDown={(e) => handleDayKeyDown(e, cell.ymd)}
                          ref={(el) => {
                            dayButtonRefs.current[cell.ymd] = el;
                          }}
                          tabIndex={isTabStop ? 0 : -1}
                          type="button"
                        >
                          <span>{cell.day}</span>
                          {isToday && !isSelected ? (
                            <span
                              aria-hidden="true"
                              className="absolute bottom-1 h-1 w-1 rounded-full bg-[#FFD54F]"
                            />
                          ) : null}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
