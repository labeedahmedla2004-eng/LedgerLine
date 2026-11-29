import { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { formatDateDisplay, getTodayIsoDate } from '../utils/calculations';

export interface IssueDateRange {
  from: string;
  to: string;
}

type PresetKey = 'all' | 'this_month' | 'last_month' | 'ytd' | 'custom';

interface IssueDateRangePickerProps {
  value: IssueDateRange;
  onChange: (next: IssueDateRange) => void;
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'] as const;

function toIsoDate(year: number, monthIndex: number, day: number): string {
  const d = new Date(Date.UTC(year, monthIndex, day));
  return d.toISOString().slice(0, 10);
}

function getMonthBounds(year: number, monthIndex: number): IssueDateRange {
  const from = toIsoDate(year, monthIndex, 1);
  const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const to = toIsoDate(year, monthIndex, lastDay);
  return { from, to };
}

function parseIsoYearMonth(iso: string): { year: number; month: number } | null {
  const parts = iso.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  return { year: parts[0], month: parts[1] - 1 };
}

function buildPresetRanges(todayIso: string): {
  key: Exclude<PresetKey, 'all' | 'custom'>;
  label: string;
  range: IssueDateRange;
}[] {
  const parsed = parseIsoYearMonth(todayIso);
  const now = new Date();
  const year = parsed?.year ?? now.getFullYear();
  const month = parsed?.month ?? now.getMonth();

  const prevMonthYear = month === 0 ? year - 1 : year;
  const prevMonth = month === 0 ? 11 : month - 1;

  return [
    {
      key: 'this_month',
      label: 'This month',
      range: getMonthBounds(year, month),
    },
    {
      key: 'last_month',
      label: 'Last month',
      range: getMonthBounds(prevMonthYear, prevMonth),
    },
    {
      key: 'ytd',
      label: 'Year to date',
      range: { from: `${year}-01-01`, to: todayIso },
    },
  ];
}

function formatCompactBound(iso: string): string {
  if (!iso) return '';
  const parts = iso.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return iso;
  const [y, m, d] = parts;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

export function IssueDateRangePicker({ value, onChange }: IssueDateRangePickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [pendingStart, setPendingStart] = useState<string | null>(null);
  const [hoveredDay, setHoveredDay] = useState<string | null>(null);

  const todayIso = getTodayIsoDate();
  const presets = useMemo(() => buildPresetRanges(todayIso), [todayIso]);

  const initialView = useMemo(() => {
    const parsed = parseIsoYearMonth(value.from || value.to || todayIso);
    if (parsed) return parsed;
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  }, [value.from, value.to, todayIso]);

  const [viewMonth, setViewMonth] = useState<{ year: number; month: number }>(initialView);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const target = parseIsoYearMonth(value.from || value.to || todayIso);
    if (target) {
      setViewMonth(target);
    }
    setPendingStart(null);
    setHoveredDay(null);
  }, [isOpen, value.from, value.to, todayIso]);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const activePreset: PresetKey = useMemo(() => {
    if (!value.from && !value.to) return 'all';
    const matched = presets.find(
      (p) => p.range.from === value.from && p.range.to === value.to
    );
    return matched ? matched.key : 'custom';
  }, [presets, value.from, value.to]);

  const triggerLabel = useMemo(() => {
    if (!value.from && !value.to) return 'Issue Date: All';
    const matched = presets.find((p) => p.key === activePreset);
    if (matched) return `Issue Date: ${matched.label}`;
    if (value.from && value.to) {
      if (value.from === value.to) return formatCompactBound(value.from);
      return `${formatCompactBound(value.from)} – ${formatCompactBound(value.to)}`;
    }
    if (value.from) return `From ${formatCompactBound(value.from)}`;
    return `Until ${formatCompactBound(value.to)}`;
  }, [activePreset, presets, value.from, value.to]);

  const calendarDays = useMemo(() => {
    const firstOfMonth = new Date(Date.UTC(viewMonth.year, viewMonth.month, 1));
    const startOffset = firstOfMonth.getUTCDay();
    const gridStart = new Date(Date.UTC(viewMonth.year, viewMonth.month, 1 - startOffset));
    const days: { iso: string; dayNumber: number; inCurrentMonth: boolean }[] = [];

    for (let i = 0; i < 42; i++) {
      const cell = new Date(gridStart.getTime() + i * 86400000);
      days.push({
        iso: cell.toISOString().slice(0, 10),
        dayNumber: cell.getUTCDate(),
        inCurrentMonth: cell.getUTCMonth() === viewMonth.month,
      });
    }
    return days;
  }, [viewMonth.year, viewMonth.month]);

  const monthHeaderLabel = useMemo(() => {
    return new Intl.DateTimeFormat('en-US', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(Date.UTC(viewMonth.year, viewMonth.month, 1)));
  }, [viewMonth.year, viewMonth.month]);

  const stepMonth = (delta: number) => {
    setViewMonth((prev) => {
      const nextDate = new Date(Date.UTC(prev.year, prev.month + delta, 1));
      return { year: nextDate.getUTCFullYear(), month: nextDate.getUTCMonth() };
    });
  };

  const handleDayClick = (iso: string) => {
    if (!pendingStart) {
      setPendingStart(iso);
      onChange({ from: iso, to: '' });
      return;
    }

    const from = iso < pendingStart ? iso : pendingStart;
    const to = iso < pendingStart ? pendingStart : iso;
    setPendingStart(null);
    setHoveredDay(null);
    onChange({ from, to });
  };

  const handleManualDateChange = (field: 'from' | 'to', raw: string) => {
    setPendingStart(null);
    const next: IssueDateRange = {
      from: field === 'from' ? raw : value.from,
      to: field === 'to' ? raw : value.to,
    };
    if (next.from && next.to && next.from > next.to) {
      onChange({ from: next.to, to: next.from });
      return;
    }
    onChange(next);
  };

  const handlePresetClick = (range: IssueDateRange) => {
    setPendingStart(null);
    setHoveredDay(null);
    onChange(range);
    const target = parseIsoYearMonth(range.from || todayIso);
    if (target) setViewMonth(target);
  };

  const handleClear = () => {
    setPendingStart(null);
    setHoveredDay(null);
    onChange({ from: '', to: '' });
  };

  const isFiltered = Boolean(value.from || value.to);

  // Preview span while selecting second date
  const previewStart = useMemo(() => {
    if (pendingStart && hoveredDay) {
      return hoveredDay < pendingStart ? hoveredDay : pendingStart;
    }
    return value.from;
  }, [pendingStart, hoveredDay, value.from]);

  const previewEnd = useMemo(() => {
    if (pendingStart && hoveredDay) {
      return hoveredDay < pendingStart ? pendingStart : hoveredDay;
    }
    return value.to;
  }, [pendingStart, hoveredDay, value.to]);

  return (
    <div ref={containerRef} className="relative">
      <div className="inline-flex items-center">
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          aria-label="Filter invoices by issue date range"
          className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
            isFiltered
              ? `border-brand-border bg-brand-soft text-brand-ink ${
                  isFiltered ? 'rounded-r-none border-r-0' : ''
                }`
              : 'border-line bg-input text-ink-secondary hover:bg-surface-hover'
          }`}
        >
          <Calendar
            className={`w-3.5 h-3.5 shrink-0 ${isFiltered ? 'text-brand-ink' : 'text-ink-faint'}`}
            aria-hidden="true"
          />
          <span className="tabular-nums">{triggerLabel}</span>
        </button>

        {isFiltered && (
          <button
            type="button"
            onClick={handleClear}
            aria-label="Clear issue date filter"
            title="Clear date filter"
            className="inline-flex items-center justify-center rounded-r-md border border-brand-border bg-brand-soft px-1.5 py-1.5 text-brand-ink hover:bg-brand-soft-hover hover:text-ink transition-colors shrink-0"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {isOpen && (
        <div
          role="dialog"
          aria-label="Issue date range picker"
          className="fixed inset-x-3 top-1/2 -translate-y-1/2 sm:translate-y-0 sm:inset-auto sm:absolute sm:right-0 sm:top-full sm:mt-2 z-50 sm:w-[468px] max-h-[85vh] overflow-y-auto rounded-lg border border-line bg-card shadow-lg"
        >
          <div className="flex flex-col sm:flex-row divide-y sm:divide-y-0 sm:divide-x divide-line">
            {/* Presets Column */}
            <div className="p-3 sm:w-40 shrink-0 flex flex-row sm:flex-col gap-1 overflow-x-auto">
              <div className="hidden sm:block px-2 py-1 text-[11px] font-semibold text-ink-faint uppercase tracking-wider">
                Quick Ranges
              </div>
              <button
                type="button"
                onClick={() => handlePresetClick({ from: '', to: '' })}
                className={`px-2.5 py-1.5 rounded text-left text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activePreset === 'all'
                    ? 'bg-brand-soft text-brand-ink font-semibold'
                    : 'text-ink-secondary hover:bg-surface-hover hover:text-ink'
                }`}
              >
                All dates
              </button>
              {presets.map((preset) => {
                const active = activePreset === preset.key;
                return (
                  <button
                    key={preset.key}
                    type="button"
                    onClick={() => handlePresetClick(preset.range)}
                    className={`px-2.5 py-1.5 rounded text-left text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-brand-soft text-brand-ink font-semibold'
                        : 'text-ink-secondary hover:bg-surface-hover hover:text-ink'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            {/* Interactive Calendar + Exact Inputs */}
            <div className="p-4 flex-1">
              <div className="flex items-center justify-between mb-3">
                <button
                  type="button"
                  onClick={() => stepMonth(-1)}
                  aria-label="Previous month"
                  className="p-1.5 rounded border border-line text-ink-secondary hover:bg-surface-hover hover:text-ink transition-colors"
                >
                  <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <div className="font-display text-xs font-semibold text-ink">
                  {monthHeaderLabel}
                </div>
                <button
                  type="button"
                  onClick={() => stepMonth(1)}
                  aria-label="Next month"
                  className="p-1.5 rounded border border-line text-ink-secondary hover:bg-surface-hover hover:text-ink transition-colors"
                >
                  <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>

              <div className="grid grid-cols-7 gap-y-1 text-center mb-1">
                {WEEKDAYS.map((day) => (
                  <div
                    key={day}
                    className="py-1 text-[11px] font-medium text-ink-faint select-none"
                  >
                    {day}
                  </div>
                ))}
              </div>

              <div
                className="grid grid-cols-7 gap-y-1"
                onMouseLeave={() => setHoveredDay(null)}
              >
                {calendarDays.map((cell) => {
                  const isStart = Boolean(previewStart && cell.iso === previewStart);
                  const isEnd = Boolean(previewEnd && cell.iso === previewEnd);
                  const isEndpoint = isStart || isEnd;
                  const isInSpan = Boolean(
                    previewStart &&
                      previewEnd &&
                      cell.iso > previewStart &&
                      cell.iso < previewEnd
                  );
                  const isToday = cell.iso === todayIso;

                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      onClick={() => handleDayClick(cell.iso)}
                      onMouseEnter={() => {
                        if (pendingStart) setHoveredDay(cell.iso);
                      }}
                      aria-label={`Select ${formatDateDisplay(cell.iso)}`}
                      aria-pressed={isEndpoint}
                      className={`h-8 w-full flex items-center justify-center font-mono text-xs tabular-nums transition-colors ${
                        isEndpoint
                          ? 'bg-blue-700 text-white font-semibold rounded'
                          : isInSpan
                            ? 'bg-brand-soft text-brand-ink font-medium'
                            : cell.inCurrentMonth
                              ? 'text-ink-secondary hover:bg-surface-hover rounded'
                              : 'text-ink-faint/60 hover:bg-subtle rounded'
                      } ${isToday && !isEndpoint ? 'ring-1 ring-inset ring-blue-500/50 font-semibold' : ''}`}
                    >
                      {cell.dayNumber}
                    </button>
                  );
                })}
              </div>

              {/* Synchronized From / To Date Inputs */}
              <div className="mt-3 pt-3 border-t border-line grid grid-cols-1 sm:grid-cols-2 gap-2">
                <label className="block min-w-0">
                  <span className="block text-[11px] font-medium text-ink-muted mb-1">
                    From
                  </span>
                  <input
                    type="date"
                    value={value.from}
                    onChange={(e) => handleManualDateChange('from', e.target.value)}
                    aria-label="Issue date from"
                    className="w-full rounded border border-line bg-subtle px-2 py-1 font-mono text-[11px] text-ink focus:border-blue-600 focus:bg-input focus:outline-none tabular-nums"
                  />
                </label>

                <label className="block min-w-0">
                  <span className="block text-[11px] font-medium text-ink-muted mb-1">
                    To
                  </span>
                  <input
                    type="date"
                    value={value.to}
                    onChange={(e) => handleManualDateChange('to', e.target.value)}
                    aria-label="Issue date to"
                    className="w-full rounded border border-line bg-subtle px-2 py-1 font-mono text-[11px] text-ink focus:border-blue-600 focus:bg-input focus:outline-none tabular-nums"
                  />
                </label>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted">
                <span>
                  {pendingStart
                    ? `Pick end date (${formatCompactBound(pendingStart)})`
                    : isFiltered
                      ? 'Filtering table by issue date'
                      : 'Click two dates to set a range'}
                </span>
                <div className="flex items-center gap-2">
                  {isFiltered && (
                    <button
                      type="button"
                      onClick={handleClear}
                      className="font-medium text-ink-secondary hover:text-ink underline underline-offset-2"
                    >
                      Clear
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    className="px-2.5 py-1 rounded bg-inverted text-inverted-ink font-medium hover:opacity-90 transition-opacity"
                  >
                    Done
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
