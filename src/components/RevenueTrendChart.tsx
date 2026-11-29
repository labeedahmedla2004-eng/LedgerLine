import { useEffect, useMemo, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CurrencyCode, Invoice } from '../types/invoice';
import { calculateInvoiceTotals, formatCurrency } from '../utils/calculations';

interface RevenueTrendChartProps {
  invoices: Invoice[];
  primaryCurrency: CurrencyCode;
}

interface MonthBucket {
  monthKey: string;
  label: string;
  fullLabel: string;
  paid: number;
  billed: number;
  paidCount: number;
  billedCount: number;
}

function getTrailingSixMonths(): { monthKey: string; label: string; fullLabel: string }[] {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth(); // 0-indexed

  const months: { monthKey: string; label: string; fullLabel: string }[] = [];
  const shortFmt = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' });
  const fullFmt = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });

  for (let offset = 5; offset >= 0; offset -= 1) {
    const date = new Date(Date.UTC(currentYear, currentMonth - offset, 1));
    const y = date.getUTCFullYear();
    const m = String(date.getUTCMonth() + 1).padStart(2, '0');
    months.push({
      monthKey: `${y}-${m}`,
      label: `${shortFmt.format(date)} '${String(y).slice(-2)}`,
      fullLabel: fullFmt.format(date),
    });
  }
  return months;
}

function formatCompactAxis(value: number, currency: CurrencyCode): string {
  const digits = value >= 1000 || currency === 'JPY' ? 0 : 0;
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      notation: value >= 1000 ? 'compact' : 'standard',
      maximumFractionDigits: value >= 1000 ? 1 : digits,
    }).format(value);
  } catch {
    return String(value);
  }
}

export function RevenueTrendChart({ invoices, primaryCurrency }: RevenueTrendChartProps) {
  const availableCurrencies = useMemo(() => {
    const set = new Set<CurrencyCode>([primaryCurrency]);
    for (const inv of invoices) {
      set.add(inv.currency);
    }
    return Array.from(set);
  }, [invoices, primaryCurrency]);

  const [selectedCurrency, setSelectedCurrency] = useState<CurrencyCode>(primaryCurrency);
  const [showBilledSeries, setShowBilledSeries] = useState(true);

  useEffect(() => {
    setSelectedCurrency(primaryCurrency);
  }, [primaryCurrency]);

  const activeCurrency = availableCurrencies.includes(selectedCurrency)
    ? selectedCurrency
    : primaryCurrency;

  const { chartData, sixMonthPaidTotal, sixMonthBilledTotal } = useMemo(() => {
    const months = getTrailingSixMonths();
    const map = new Map<string, MonthBucket>();
    for (const m of months) {
      map.set(m.monthKey, {
        ...m,
        paid: 0,
        billed: 0,
        paidCount: 0,
        billedCount: 0,
      });
    }

    for (const inv of invoices) {
      if (inv.currency !== activeCurrency) continue;
      const { total } = calculateInvoiceTotals(inv);

      if (inv.status === 'paid') {
        const paidKey = (inv.paidDate || inv.issueDate || '').slice(0, 7);
        const paidBucket = map.get(paidKey);
        if (paidBucket) {
          paidBucket.paid += total;
          paidBucket.paidCount += 1;
        }
      }

      if (inv.status === 'sent' || inv.status === 'paid') {
        const issuedKey = (inv.issueDate || '').slice(0, 7);
        const issuedBucket = map.get(issuedKey);
        if (issuedBucket) {
          issuedBucket.billed += total;
          issuedBucket.billedCount += 1;
        }
      }
    }

    const data = Array.from(map.values());
    const paidSum = data.reduce((acc, d) => acc + d.paid, 0);
    const billedSum = data.reduce((acc, d) => acc + d.billed, 0);

    return {
      chartData: data,
      sixMonthPaidTotal: paidSum,
      sixMonthBilledTotal: billedSum,
    };
  }, [invoices, activeCurrency]);

  const rangeLabel =
    chartData.length >= 2
      ? `${chartData[0].fullLabel} – ${chartData[chartData.length - 1].fullLabel}`
      : '';

  return (
    <div className="bg-card border border-line rounded-lg overflow-hidden">
      <div className="px-4 sm:px-6 py-4 border-b border-line flex flex-wrap items-center justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <div className="flex items-baseline gap-2.5 flex-wrap">
            <h2 className="font-display text-sm font-semibold text-ink">
              Revenue Trend (Past 6 Months)
            </h2>
            <span className="text-xs text-ink-muted">{rangeLabel}</span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-secondary">
            <span>
              Collected:{' '}
              <strong className="font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                {formatCurrency(sixMonthPaidTotal, activeCurrency)}
              </strong>
            </span>
            <span aria-hidden="true" className="text-line-strong">
              ·
            </span>
            <span>
              Total Billed:{' '}
              <strong className="font-mono font-semibold text-brand-ink tabular-nums">
                {formatCurrency(sixMonthBilledTotal, activeCurrency)}
              </strong>
            </span>
          </div>
        </div>

        <div className="flex items-center gap-4 flex-wrap">
          {/* Interactive Legend & Series Toggle */}
          <div className="flex items-center gap-4 text-xs">
            <span className="inline-flex items-center gap-1.5 text-ink-secondary font-medium">
              <span className="w-3 h-0.5 bg-emerald-600 dark:bg-emerald-400 inline-block" aria-hidden="true" />
              <span>Collected (Paid)</span>
            </span>

            <button
              type="button"
              onClick={() => setShowBilledSeries((v) => !v)}
              aria-pressed={showBilledSeries}
              className={`inline-flex items-center gap-1.5 font-medium transition-opacity ${
                showBilledSeries ? 'text-ink-secondary' : 'text-ink-faint line-through'
              }`}
            >
              <span
                className="w-3 border-t-2 border-dashed border-blue-600 dark:border-blue-400 inline-block"
                aria-hidden="true"
              />
              <span>Issued (Sent + Paid)</span>
            </button>
          </div>

          {availableCurrencies.length > 1 && (
            <select
              aria-label="Chart currency"
              value={activeCurrency}
              onChange={(e) => setSelectedCurrency(e.target.value as CurrencyCode)}
              className="rounded-md border border-line bg-input px-2.5 py-1 text-xs font-medium text-ink-secondary focus:border-blue-600 focus:outline-none"
            >
              {availableCurrencies.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      <div className="px-2 sm:px-6 py-4 sm:py-5">
        <div className="h-[200px] sm:h-[230px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--theme-border)" />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 12, fill: 'var(--theme-ink-muted)' }}
                axisLine={{ stroke: 'var(--theme-border)' }}
                tickLine={false}
                dy={6}
              />
              <YAxis
                width={68}
                tick={{
                  fontSize: 11,
                  fill: 'var(--theme-ink-muted)',
                  fontFamily: 'IBM Plex Mono, monospace',
                }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(val: number) => formatCompactAxis(val, activeCurrency)}
              />
              <Tooltip
                cursor={{ stroke: 'var(--theme-border-strong)', strokeWidth: 1 }}
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const bucket = payload[0]?.payload as MonthBucket | undefined;
                  if (!bucket) return null;
                  return (
                    <div className="bg-card border border-line rounded-md shadow-sm px-3.5 py-2.5 text-xs space-y-1.5 min-w-[190px]">
                      <div className="font-display font-semibold text-ink border-b border-line-subtle pb-1">
                        {bucket.fullLabel}
                      </div>
                      <div className="flex items-center justify-between gap-4">
                        <span className="text-ink-secondary">Collected ({bucket.paidCount})</span>
                        <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                          {formatCurrency(bucket.paid, activeCurrency)}
                        </span>
                      </div>
                      {showBilledSeries && (
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-ink-secondary">Issued ({bucket.billedCount})</span>
                          <span className="font-mono font-semibold text-brand-ink tabular-nums">
                            {formatCurrency(bucket.billed, activeCurrency)}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                }}
              />
              {showBilledSeries && (
                <Line
                  type="monotone"
                  dataKey="billed"
                  name="Issued (Sent + Paid)"
                  stroke="#3B82F6"
                  strokeWidth={2}
                  strokeDasharray="5 4"
                  dot={{ r: 3.5, fill: '#3B82F6', strokeWidth: 0 }}
                  activeDot={{ r: 5, fill: '#3B82F6', stroke: 'var(--theme-card)', strokeWidth: 2 }}
                />
              )}
              <Line
                type="monotone"
                dataKey="paid"
                name="Collected (Paid)"
                stroke="#16A34A"
                strokeWidth={2.5}
                dot={{ r: 4, fill: '#16A34A', stroke: 'var(--theme-card)', strokeWidth: 2 }}
                activeDot={{ r: 6, fill: '#16A34A', stroke: 'var(--theme-card)', strokeWidth: 2 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
