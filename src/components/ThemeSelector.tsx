import { Contrast, Moon, Sun } from 'lucide-react';
import { AppTheme } from '../types/invoice';

interface ThemeSelectorProps {
  value: AppTheme;
  onChange: (theme: AppTheme) => void;
  id?: string;
  compact?: boolean;
}

export const THEME_OPTIONS: {
  value: AppTheme;
  label: string;
  description: string;
}[] = [
  {
    value: 'light',
    label: 'Light',
    description: 'Clean white cards on a soft daylight canvas.',
  },
  {
    value: 'dark',
    label: 'Dark',
    description: 'Deep slate workspace for low-light focus.',
  },
  {
    value: 'gray',
    label: 'Light Gray',
    description: 'Soft light-gray workspace surfaces with crisp dark ink.',
  },
];

export function ThemeSelector({
  value,
  onChange,
  id = 'workspace-theme-select',
  compact = false,
}: ThemeSelectorProps) {
  const Icon = value === 'dark' ? Moon : value === 'gray' ? Contrast : Sun;

  return (
    <div className="inline-flex items-center gap-1.5">
      <Icon className="w-3.5 h-3.5 text-ink-muted shrink-0" aria-hidden="true" />
      <select
        id={id}
        aria-label="Select theme"
        value={value}
        onChange={(e) => onChange(e.target.value as AppTheme)}
        className={`rounded-md border border-line bg-input text-ink font-medium focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          compact ? 'px-2 py-1 text-xs' : 'px-3 py-2 text-sm'
        }`}
      >
        {THEME_OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {compact ? `Theme: ${opt.label}` : opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}
