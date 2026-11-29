"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search } from "lucide-react";

export interface CustomSelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface CustomSelectProps {
  value: string;
  onValueChange: (value: string) => void;
  options: CustomSelectOption[];
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  name?: string;
  id?: string;
  "aria-label"?: string;
  className?: string;
  size?: "sm" | "md";
  error?: string | boolean;
  searchable?: boolean;
  searchPlaceholder?: string;
}

interface MenuPosition {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
}

export function CustomSelect({
  value,
  onValueChange,
  options,
  placeholder = "Select...",
  disabled = false,
  required = false,
  name,
  id,
  "aria-label": ariaLabel,
  className = "",
  size = "md",
  error,
  searchable = false,
  searchPlaceholder = "Search options...",
}: CustomSelectProps) {
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [menuPos, setMenuPos] = useState<MenuPosition | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const listboxId = useId();

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value),
    [options, value]
  );

  const filteredOptions = useMemo(() => {
    if (!searchable || !searchQuery.trim()) return options;
    const q = searchQuery.trim().toLowerCase();
    return options.filter((opt) => opt.label.toLowerCase().includes(q));
  }, [options, searchable, searchQuery]);

  const findNextEnabledIndex = useCallback(
    (start: number, step: 1 | -1) => {
      if (filteredOptions.length === 0) return -1;
      let idx = start;
      for (let i = 0; i < filteredOptions.length; i++) {
        idx = (idx + step + filteredOptions.length) % filteredOptions.length;
        if (!filteredOptions[idx]?.disabled) return idx;
      }
      return -1;
    },
    [filteredOptions]
  );

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const gap = 8;
    const margin = 12;
    const spaceBelow = window.innerHeight - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    const preferredMax = searchable ? 310 : 256;

    const flipUp = spaceBelow < 180 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(
      140,
      Math.min(preferredMax, (flipUp ? spaceAbove : spaceBelow) - gap)
    );

    const width = Math.min(
      Math.max(rect.width, 192),
      window.innerWidth - margin * 2
    );
    const left = Math.min(
      Math.max(margin, rect.left),
      window.innerWidth - width - margin
    );

    if (flipUp) {
      setMenuPos({
        left,
        width,
        bottom: window.innerHeight - rect.top + gap,
        maxHeight,
      });
    } else {
      setMenuPos({
        left,
        width,
        top: rect.bottom + gap,
        maxHeight,
      });
    }
  }, [searchable]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      } else if (e.key === "Tab") {
        setOpen(false);
      }
    }

    function handleClickOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        (!panelRef.current || !panelRef.current.contains(target))
      ) {
        setOpen(false);
      }
    }

    function handleViewportChange() {
      updatePosition();
    }

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleViewportChange);
    window.addEventListener("scroll", handleViewportChange, true);
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleViewportChange);
      window.removeEventListener("scroll", handleViewportChange, true);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open || !listRef.current || highlightedIndex < 0) return;
    const item = listRef.current.children[highlightedIndex] as HTMLElement | undefined;
    item?.scrollIntoView({ block: "nearest" });
  }, [open, highlightedIndex]);

  useEffect(() => {
    if (open && searchable) {
      requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  }, [open, searchable]);

  function openMenu() {
    setSearchQuery("");
    const currentIdx = options.findIndex((opt) => opt.value === value && !opt.disabled);
    const initialIdx =
      currentIdx >= 0 ? currentIdx : options.findIndex((opt) => !opt.disabled);
    setHighlightedIndex(initialIdx);
    setOpen(true);
  }

  function selectOption(opt: CustomSelectOption) {
    if (opt.disabled) return;
    onValueChange(opt.value);
    setOpen(false);
    triggerRef.current?.focus();
  }

  function handleNavigationKey(e: React.KeyboardEvent) {
    if (disabled) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) {
        openMenu();
      } else {
        setHighlightedIndex((i) => findNextEnabledIndex(i, 1));
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        openMenu();
      } else {
        setHighlightedIndex((i) =>
          findNextEnabledIndex(i < 0 ? 0 : i, -1)
        );
      }
    } else if (e.key === "Home" && open) {
      e.preventDefault();
      const first = filteredOptions.findIndex((opt) => !opt.disabled);
      setHighlightedIndex(first);
    } else if (e.key === "End" && open) {
      e.preventDefault();
      for (let i = filteredOptions.length - 1; i >= 0; i--) {
        if (!filteredOptions[i]?.disabled) {
          setHighlightedIndex(i);
          break;
        }
      }
    } else if (
      (e.key === "Enter" || (e.key === " " && e.currentTarget === triggerRef.current)) &&
      open
    ) {
      e.preventDefault();
      const opt = filteredOptions[highlightedIndex];
      if (opt && !opt.disabled) selectOption(opt);
    }
  }

  const sizeClasses = size === "sm" ? "h-10 px-4 text-sm" : "h-11 px-5 text-sm";
  const hasError = Boolean(error);

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      {name && <input type="hidden" name={name} value={value} />}
      <button
        id={id}
        ref={triggerRef}
        type="button"
        role="combobox"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-required={required || undefined}
        aria-invalid={hasError || undefined}
        onClick={() => {
          if (disabled) return;
          if (open) setOpen(false);
          else openMenu();
        }}
        onKeyDown={handleNavigationKey}
        className={`inline-flex w-full items-center justify-between gap-3 rounded-full border bg-white font-medium transition-colors focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:opacity-60 ${sizeClasses} ${
          hasError
            ? "border-red-600/60 text-[#172E23] focus:border-red-700 focus:ring-red-700/20"
            : "border-[#172E23]/20 text-[#172E23] hover:bg-[#F5F4EE]/60 focus:border-[#172E23] focus:ring-[#172E23]/20"
        }`}
      >
        <span
          className={`truncate ${
            selectedOption ? "text-[#172E23]" : "text-[#202520]/50"
          }`}
        >
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-[#172E23]/70 transition-transform duration-150 ${
            open ? "rotate-180" : ""
          }`}
          aria-hidden="true"
        />
      </button>

      {typeof error === "string" && error.trim() && (
        <p className="mt-1 text-xs text-red-700">{error}</p>
      )}

      {open &&
        menuPos &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={panelRef}
            style={{
              position: "fixed",
              left: `${menuPos.left}px`,
              width: `${menuPos.width}px`,
              top: menuPos.top !== undefined ? `${menuPos.top}px` : undefined,
              bottom: menuPos.bottom !== undefined ? `${menuPos.bottom}px` : undefined,
              maxHeight: `${menuPos.maxHeight}px`,
            }}
            className="z-[9999] flex flex-col overflow-hidden rounded-2xl border border-[#172E23]/12 bg-white shadow-lg"
          >
            {searchable && (
              <div className="border-b border-[#172E23]/10 p-2">
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#828D6C]"
                    aria-hidden="true"
                  />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setHighlightedIndex(0);
                    }}
                    onKeyDown={handleNavigationKey}
                    placeholder={searchPlaceholder}
                    aria-label={searchPlaceholder}
                    className="h-9 w-full rounded-full border border-[#172E23]/15 bg-[#F5F4EE]/60 pr-3 pl-8 text-xs text-[#202520] placeholder:text-[#202520]/45 focus:border-[#172E23] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
            )}

            <ul
              ref={listRef}
              id={listboxId}
              role="listbox"
              aria-label={ariaLabel || placeholder}
              className="overflow-y-auto p-2"
            >
              {filteredOptions.length === 0 ? (
                <li className="px-3.5 py-2.5 text-center text-xs text-[#828D6C]">
                  No matching options
                </li>
              ) : (
                filteredOptions.map((opt, idx) => {
                  const isSelected = opt.value === value;
                  const isHighlighted = idx === highlightedIndex;
                  return (
                    <li
                      key={opt.value}
                      role="option"
                      aria-selected={isSelected}
                      aria-disabled={opt.disabled || undefined}
                    >
                      <button
                        type="button"
                        tabIndex={-1}
                        disabled={opt.disabled}
                        onMouseEnter={() => {
                          if (!opt.disabled) setHighlightedIndex(idx);
                        }}
                        onClick={() => selectOption(opt)}
                        className={`flex w-full items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-left text-sm transition-colors ${
                          opt.disabled
                            ? "cursor-not-allowed text-[#202520]/35"
                            : isSelected
                              ? "bg-[#172E23] font-semibold text-white"
                              : isHighlighted
                                ? "bg-[#F5F4EE] font-medium text-[#172E23]"
                                : "font-medium text-[#172E23]/85 hover:bg-[#F5F4EE]"
                        }`}
                      >
                        <span className="truncate">{opt.label}</span>
                        {isSelected && (
                          <Check
                            className="h-3.5 w-3.5 shrink-0 text-[#DCEB97]"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    </li>
                  );
                })
              )}
            </ul>
          </div>,
          document.body
        )}
    </div>
  );
}
