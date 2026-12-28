"use client";

import { Check, ChevronDown, Search, X } from "lucide-react";
import type { KeyboardEvent, ReactNode } from "react";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";

export interface StickerSelectOption {
  badge?: string;
  colorDot?: string;
  disabled?: boolean;
  icon?: ReactNode;
  label: string;
  subtitle?: string;
  value: string;
}

export interface StickerSelectProps {
  className?: string;
  disabled?: boolean;
  emptyText?: string;
  id?: string;
  label?: string;
  onChange: (val: string) => void;
  options: readonly StickerSelectOption[];
  placeholder?: string;
  searchable?: boolean;
  triggerTestId?: string;
  value: string;
}

type VisualState = "closed" | "open" | "closing";

interface DropdownGeometry {
  bottom?: number;
  left: number;
  listMaxHeight: number;
  origin: "top-left" | "bottom-left";
  top?: number;
  width: number;
}

const DROPDOWN_CLOSE_MS = 150;
const VIEWPORT_MARGIN = 12;
const DROPDOWN_GAP = 8;
const SEARCH_BAR_HEIGHT = 54;

function computeDropdownGeometry(
  rect: DOMRect,
  viewportWidth: number,
  viewportHeight: number,
  showSearch: boolean
): DropdownGeometry {
  const spaceBelow =
    viewportHeight - rect.bottom - DROPDOWN_GAP - VIEWPORT_MARGIN;
  const spaceAbove = rect.top - DROPDOWN_GAP - VIEWPORT_MARGIN;
  const openUpward = spaceBelow < 220 && spaceAbove > spaceBelow;
  const width = Math.min(rect.width, viewportWidth - VIEWPORT_MARGIN * 2);
  const left = Math.max(
    VIEWPORT_MARGIN,
    Math.min(rect.left, viewportWidth - width - VIEWPORT_MARGIN)
  );
  const availableSpace = openUpward ? spaceAbove : spaceBelow;
  const listMaxHeight = Math.max(
    120,
    Math.min(256, availableSpace - (showSearch ? SEARCH_BAR_HEIGHT : 0))
  );

  if (openUpward) {
    return {
      left,
      width,
      bottom: viewportHeight - rect.top + DROPDOWN_GAP,
      origin: "bottom-left",
      listMaxHeight,
    };
  }
  return {
    left,
    width,
    top: rect.bottom + DROPDOWN_GAP,
    origin: "top-left",
    listMaxHeight,
  };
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

function getOptionRowClasses(
  isDisabled: boolean,
  isSelected: boolean,
  isHighlighted: boolean
): string {
  if (isDisabled) {
    return "opacity-45";
  }
  if (isSelected) {
    return "border-2 border-[#111111] bg-[#FFD54F] font-extrabold text-[#111111] shadow-[2px_2px_0_#111111]";
  }
  if (isHighlighted) {
    return "border-2 border-[#3E3E4B] bg-[#2D2D36] font-bold text-[#FAF8F4]";
  }
  return "border-2 border-transparent font-semibold text-[#FAF8F4] hover:bg-[#2A2A32]";
}

function findNextEnabledIndex(
  list: readonly StickerSelectOption[],
  start: number,
  direction: 1 | -1
): number {
  const total = list.length;
  if (total === 0) {
    return -1;
  }
  let idx = start;
  let remaining = total;
  while (remaining > 0) {
    idx = (idx + direction + total) % total;
    if (!list[idx]?.disabled) {
      return idx;
    }
    remaining -= 1;
  }
  return -1;
}

function findLastEnabledIndex(list: readonly StickerSelectOption[]): number {
  let idx = list.length - 1;
  while (idx >= 0) {
    if (!list[idx]?.disabled) {
      return idx;
    }
    idx -= 1;
  }
  return -1;
}

function OptionLeadingVisual({
  icon,
  colorDot,
}: {
  colorDot?: string;
  icon?: ReactNode;
}) {
  if (icon) {
    return <span className="shrink-0">{icon}</span>;
  }
  if (colorDot) {
    return (
      <span
        aria-hidden="true"
        className="h-3 w-3 shrink-0 rounded-full border-[1.5px] border-[#111111]"
        style={{ backgroundColor: colorDot }}
      />
    );
  }
  return null;
}

function StickerSelectOptionRow({
  index,
  isHighlighted,
  isSelected,
  listboxId,
  onHover,
  onSelect,
  option,
  registerRef,
  triggerTestId,
}: {
  index: number;
  isHighlighted: boolean;
  isSelected: boolean;
  listboxId: string;
  onHover: (idx: number) => void;
  onSelect: (opt: StickerSelectOption) => void;
  option: StickerSelectOption;
  registerRef: (idx: number, el: HTMLButtonElement | null) => void;
  triggerTestId?: string;
}) {
  const rowClasses = getOptionRowClasses(
    Boolean(option.disabled),
    isSelected,
    isHighlighted
  );

  return (
    <button
      aria-disabled={option.disabled || undefined}
      aria-selected={isSelected}
      className={`flex min-h-[40px] w-full items-center justify-between gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition-[background-color,border-color,color,box-shadow] duration-150 ease-out ${rowClasses}`}
      data-testid={
        triggerTestId ? `${triggerTestId}-option-${option.value}` : undefined
      }
      disabled={option.disabled}
      id={`${listboxId}-opt-${index}`}
      onClick={() => onSelect(option)}
      onMouseEnter={() => {
        if (!option.disabled) {
          onHover(index);
        }
      }}
      ref={(el) => registerRef(index, el)}
      role="option"
      tabIndex={-1}
      type="button"
    >
      <span className="flex min-w-0 flex-1 items-center gap-2.5">
        <OptionLeadingVisual colorDot={option.colorDot} icon={option.icon} />
        <span className="min-w-0 flex-1">
          <span className="block truncate leading-snug">{option.label}</span>
          {option.subtitle ? (
            <span
              className={`block truncate text-xs tabular-nums ${
                isSelected
                  ? "font-bold text-[#111111]/80"
                  : "font-medium text-[#A8A4B3]"
              }`}
            >
              {option.subtitle}
            </span>
          ) : null}
        </span>
      </span>

      <span className="flex shrink-0 items-center gap-1.5">
        {option.badge ? (
          <span
            className={`rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${
              isSelected
                ? "border-[#111111] bg-[#111111] text-[#FFD54F]"
                : "border-[#111111] bg-[#2F2F3A] text-[#FAF8F4]"
            }`}
          >
            {option.badge}
          </span>
        ) : null}
        {isSelected ? (
          <Check
            aria-hidden="true"
            className="h-4 w-4 shrink-0 text-[#111111]"
            strokeWidth={3}
          />
        ) : null}
      </span>
    </button>
  );
}

function StickerSelectTriggerValue({
  placeholder,
  selectedOption,
}: {
  placeholder: string;
  selectedOption: StickerSelectOption | null;
}) {
  if (!selectedOption) {
    return (
      <span className="truncate font-semibold text-[#5B5868]">
        {placeholder}
      </span>
    );
  }
  return (
    <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
      <span className="truncate font-bold text-[#111111]">
        {selectedOption.label}
      </span>
      {selectedOption.subtitle ? (
        <span className="truncate text-xs font-semibold text-[#555263] tabular-nums">
          {selectedOption.subtitle}
        </span>
      ) : null}
    </span>
  );
}

function StickerSelectSearchBar({
  activeDescendantId,
  inputRef,
  listboxId,
  onClear,
  onKeyDown,
  onQueryChange,
  query,
}: {
  activeDescendantId?: string;
  inputRef: React.RefObject<HTMLInputElement | null>;
  listboxId: string;
  onClear: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
  onQueryChange: (value: string) => void;
  query: string;
}) {
  return (
    <div className="border-b-2 border-[#111111] bg-[#161618] p-2">
      <div className="relative flex items-center">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute left-3 h-4 w-4 text-[#A8A4B3]"
        />
        <input
          aria-activedescendant={activeDescendantId}
          aria-autocomplete="list"
          aria-controls={listboxId}
          aria-label="Cari pilihan"
          className="t-focus w-full rounded-xl border-2 border-[#34343F] bg-[#222226] py-1.5 pr-8 pl-9 text-base font-semibold text-[#FAF8F4] placeholder:text-[#A8A4B3] sm:text-sm"
          onChange={(e) => onQueryChange(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Cari pilihan..."
          ref={inputRef}
          type="text"
          value={query}
        />
        {query ? (
          <button
            aria-label="Hapus pencarian"
            className="t-focus absolute right-2 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[#A8A4B3] transition-[background-color,color] duration-150 ease-out hover:bg-[#34343F] hover:text-white"
            onClick={onClear}
            type="button"
          >
            <X aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function StickerSelect({
  value,
  onChange,
  options,
  placeholder = "Pilih salah satu...",
  label,
  id,
  disabled = false,
  searchable = false,
  className = "",
  triggerTestId,
  emptyText = "Tidak ada pilihan yang cocok.",
}: StickerSelectProps) {
  const generatedId = useId();
  const triggerId = id ?? `sticker-select-${generatedId}`;
  const listboxId = `${triggerId}-listbox`;

  const [mounted, setMounted] = useState(false);
  const [visualState, setVisualState] = useState<VisualState>("closed");
  const [menuGeometry, setMenuGeometry] = useState<DropdownGeometry | null>(
    null
  );
  const [query, setQuery] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState(-1);

  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const listboxRef = useRef<HTMLDivElement | null>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const openFrameRef = useRef<number | null>(null);

  const isOpen = visualState === "open";
  const showSearch = searchable || options.length > 8;

  const updateMenuGeometry = useCallback(() => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) {
      return;
    }
    setMenuGeometry(
      computeDropdownGeometry(
        rect,
        window.innerWidth,
        window.innerHeight,
        showSearch
      )
    );
  }, [showSearch]);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value]
  );

  const filteredOptions = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) {
      return options;
    }
    return options.filter((opt) => {
      const hay =
        `${opt.label} ${opt.subtitle ?? ""} ${opt.badge ?? ""}`.toLowerCase();
      return hay.includes(trimmed);
    });
  }, [options, query]);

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

  const closeMenu = useCallback(
    (restoreFocus = false) => {
      clearTimers();
      setVisualState((prev) => (prev === "closed" ? prev : "closing"));
      closeTimerRef.current = setTimeout(() => {
        setVisualState("closed");
        setMounted(false);
        setQuery("");
        closeTimerRef.current = null;
      }, DROPDOWN_CLOSE_MS);

      if (restoreFocus) {
        triggerRef.current?.focus();
      }
    },
    [clearTimers]
  );

  const openMenu = useCallback(() => {
    if (disabled) {
      return;
    }
    clearTimers();
    updateMenuGeometry();

    const initialIdx = options.findIndex(
      (opt) => opt.value === value && !opt.disabled
    );
    const firstEnabled = options.findIndex((opt) => !opt.disabled);
    setHighlightedIndex(initialIdx >= 0 ? initialIdx : firstEnabled);

    setMounted(true);
    setVisualState("closed");

    openFrameRef.current = requestAnimationFrame(() => {
      setVisualState("open");
      openFrameRef.current = null;
    });
  }, [clearTimers, disabled, options, updateMenuGeometry, value]);

  useEffect(() => clearTimers, [clearTimers]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    if (showSearch) {
      searchInputRef.current?.focus();
    } else {
      listboxRef.current?.focus();
    }
  }, [isOpen, showSearch]);

  useEffect(() => {
    if (!isOpen || highlightedIndex < 0) {
      return;
    }
    optionRefs.current[highlightedIndex]?.scrollIntoView({
      block: "nearest",
    });
  }, [highlightedIndex, isOpen]);

  useEffect(() => {
    if (!mounted) {
      return;
    }
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      const insideTrigger = wrapperRef.current?.contains(target) ?? false;
      const insideMenu = menuRef.current?.contains(target) ?? false;
      if (!(insideTrigger || insideMenu)) {
        closeMenu(false);
      }
    };
    const handleDocKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        closeMenu(true);
      }
    };
    const handleScroll = (event: Event) => {
      if (
        menuRef.current &&
        event.target instanceof Node &&
        menuRef.current.contains(event.target)
      ) {
        return;
      }
      updateMenuGeometry();
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleDocKeyDown);
    window.addEventListener("scroll", handleScroll, {
      capture: true,
      passive: true,
    });
    window.addEventListener("resize", updateMenuGeometry, { passive: true });
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleDocKeyDown);
      window.removeEventListener("scroll", handleScroll, { capture: true });
      window.removeEventListener("resize", updateMenuGeometry);
    };
  }, [closeMenu, mounted, updateMenuGeometry]);

  const handleSelectOption = useCallback(
    (opt: StickerSelectOption) => {
      if (opt.disabled) {
        return;
      }
      onChange(opt.value);
      closeMenu(true);
    },
    [closeMenu, onChange]
  );

  const registerOptionRef = useCallback(
    (idx: number, el: HTMLButtonElement | null) => {
      optionRefs.current[idx] = el;
    },
    []
  );

  function handleTriggerKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (disabled) {
      return;
    }
    const openKeys = ["ArrowDown", "ArrowUp", "Enter", " "];
    if (openKeys.includes(event.key)) {
      event.preventDefault();
      if (!isOpen) {
        openMenu();
      }
    }
  }

  function selectHighlightedOption() {
    const target = filteredOptions[highlightedIndex];
    if (target && !target.disabled) {
      handleSelectOption(target);
    }
  }

  function handleMenuKeyDown(event: KeyboardEvent<HTMLElement>) {
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        setHighlightedIndex((prev) =>
          findNextEnabledIndex(filteredOptions, prev, 1)
        );
        return;
      case "ArrowUp":
        event.preventDefault();
        setHighlightedIndex((prev) =>
          findNextEnabledIndex(filteredOptions, Math.max(prev, 0), -1)
        );
        return;
      case "Home":
        event.preventDefault();
        setHighlightedIndex(filteredOptions.findIndex((opt) => !opt.disabled));
        return;
      case "End":
        event.preventDefault();
        setHighlightedIndex(findLastEnabledIndex(filteredOptions));
        return;
      case "Enter":
        event.preventDefault();
        selectHighlightedOption();
        return;
      case " ":
        if (!showSearch) {
          event.preventDefault();
          selectHighlightedOption();
        }
        return;
      case "Tab":
        closeMenu(false);
        return;
      default:
        return;
    }
  }

  const activeDescendantId =
    isOpen && highlightedIndex >= 0 && filteredOptions[highlightedIndex]
      ? `${listboxId}-opt-${highlightedIndex}`
      : undefined;

  const dropdownStateClass = getDropdownStateClass(visualState);
  const dropdownOrigin = menuGeometry?.origin ?? "top-left";

  const dropdownContent =
    mounted && menuGeometry && typeof document !== "undefined"
      ? createPortal(
          <div
            className={`t-dropdown ${dropdownStateClass} fixed z-[90] overflow-hidden rounded-2xl border-[2.5px] border-[#111111] bg-[#1D1D22] shadow-[0_8px_0_#111111]`}
            data-origin={dropdownOrigin}
            ref={menuRef}
            style={{
              left: menuGeometry.left,
              width: menuGeometry.width,
              top: menuGeometry.top,
              bottom: menuGeometry.bottom,
            }}
          >
            {showSearch ? (
              <StickerSelectSearchBar
                activeDescendantId={activeDescendantId}
                inputRef={searchInputRef}
                listboxId={listboxId}
                onClear={() => {
                  setQuery("");
                  setHighlightedIndex(0);
                  searchInputRef.current?.focus();
                }}
                onKeyDown={handleMenuKeyDown}
                onQueryChange={(next) => {
                  setQuery(next);
                  setHighlightedIndex(0);
                }}
                query={query}
              />
            ) : null}

            <div
              aria-activedescendant={activeDescendantId}
              aria-label={label ?? placeholder}
              className="space-y-1 overflow-y-auto overscroll-contain p-1.5 outline-none"
              id={listboxId}
              onKeyDown={handleMenuKeyDown}
              ref={listboxRef}
              role="listbox"
              style={{ maxHeight: menuGeometry.listMaxHeight }}
              tabIndex={showSearch ? -1 : 0}
            >
              {filteredOptions.length === 0 ? (
                <p className="px-3 py-4 text-center text-xs font-semibold text-[#A8A4B3]">
                  {emptyText}
                </p>
              ) : (
                filteredOptions.map((opt, idx) => (
                  <StickerSelectOptionRow
                    index={idx}
                    isHighlighted={idx === highlightedIndex}
                    isSelected={opt.value === value}
                    key={opt.value}
                    listboxId={listboxId}
                    onHover={setHighlightedIndex}
                    onSelect={handleSelectOption}
                    option={opt}
                    registerRef={registerOptionRef}
                    triggerTestId={triggerTestId}
                  />
                ))
              )}
            </div>
          </div>,
          document.body
        )
      : null;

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
        aria-controls={listboxId}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        className={`t-focus flex min-h-[44px] w-full items-center justify-between gap-2 rounded-2xl border-[2.5px] border-[#111111] bg-[#FAF8F4] px-3.5 py-2 text-left text-base font-bold text-[#111111] shadow-[2px_2px_0_#111111] transition-[background-color,border-color,color,box-shadow] duration-150 ease-out sm:text-sm ${
          disabled ? "opacity-55" : "hover:bg-white"
        }`}
        data-testid={triggerTestId}
        disabled={disabled}
        id={triggerId}
        onClick={() => (isOpen ? closeMenu(false) : openMenu())}
        onKeyDown={handleTriggerKeyDown}
        ref={triggerRef}
        type="button"
      >
        <span className="flex min-w-0 flex-1 items-center gap-2.5">
          <OptionLeadingVisual
            colorDot={selectedOption?.colorDot}
            icon={selectedOption?.icon}
          />
          <StickerSelectTriggerValue
            placeholder={placeholder}
            selectedOption={selectedOption}
          />
        </span>

        <span className="flex shrink-0 items-center gap-1.5">
          {selectedOption?.badge ? (
            <span className="rounded-full border border-[#111111] bg-[#FFD54F] px-2 py-0.5 text-[10px] font-extrabold text-[#111111]">
              {selectedOption.badge}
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

      {dropdownContent}
    </div>
  );
}
