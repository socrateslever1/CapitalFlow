import React from 'react';
import { formatMoney } from '../utils/formatters';
import { ChevronRight } from 'lucide-react';

interface StatCardProps {
  title: string;
  value: string;
  rawValue?: number;
  icon: React.ReactNode;
  trend?: string;
  trendColor?: string;
  onClick?: () => void;
  target?: number;
  current?: number;
  isStealthMode?: boolean;
  footer?: React.ReactNode;
  indicatorColor?: string;
  variant?: 'default' | 'compact';
}

const COLOR_MAP: Record<string, { text: string; border: string; iconBg: string; hoverBorder: string; compactBg: string }> = {
  blue: {
    text: 'text-blue-400',
    border: 'border-blue-500/20',
    iconBg: 'bg-blue-500/10',
    hoverBorder: 'hover:border-blue-500/35',
    compactBg: 'bg-slate-900/90',
  },
  emerald: {
    text: 'text-emerald-400',
    border: 'border-emerald-500/20',
    iconBg: 'bg-emerald-500/10',
    hoverBorder: 'hover:border-emerald-500/35',
    compactBg: 'bg-slate-900/90',
  },
  amber: {
    text: 'text-amber-400',
    border: 'border-amber-500/20',
    iconBg: 'bg-amber-500/10',
    hoverBorder: 'hover:border-amber-500/35',
    compactBg: 'bg-slate-900/90',
  },
  rose: {
    text: 'text-rose-400',
    border: 'border-rose-500/20',
    iconBg: 'bg-rose-500/10',
    hoverBorder: 'hover:border-rose-500/35',
    compactBg: 'bg-slate-900/90',
  },
  red: {
    text: 'text-rose-400',
    border: 'border-rose-500/20',
    iconBg: 'bg-rose-500/10',
    hoverBorder: 'hover:border-rose-500/35',
    compactBg: 'bg-slate-900/90',
  },
  indigo: {
    text: 'text-indigo-400',
    border: 'border-indigo-500/20',
    iconBg: 'bg-indigo-500/10',
    hoverBorder: 'hover:border-indigo-500/35',
    compactBg: 'bg-slate-900/90',
  },
  cyan: {
    text: 'text-cyan-400',
    border: 'border-cyan-500/20',
    iconBg: 'bg-cyan-500/10',
    hoverBorder: 'hover:border-cyan-500/35',
    compactBg: 'bg-slate-900/90',
  },
  purple: {
    text: 'text-purple-400',
    border: 'border-purple-500/20',
    iconBg: 'bg-purple-500/10',
    hoverBorder: 'hover:border-purple-500/35',
    compactBg: 'bg-slate-900/90',
  },
  slate: {
    text: 'text-slate-300',
    border: 'border-slate-700',
    iconBg: 'bg-slate-800/80',
    hoverBorder: 'hover:border-slate-600',
    compactBg: 'bg-slate-900/90',
  },
};

export const StatCard: React.FC<StatCardProps> = ({
  title,
  value,
  rawValue,
  icon,
  onClick,
  target,
  current,
  isStealthMode,
  footer,
  indicatorColor = 'bg-blue-500',
  variant = 'default',
}) => {
  const progress = target && target > 0 && current !== undefined ? Math.min(100, (current / target) * 100) : 0;

  const displayValue =
    isStealthMode && rawValue !== undefined
      ? formatMoney(rawValue, true)
      : isStealthMode
        ? 'R$ ••••'
        : value;

  const colorBase = indicatorColor.split('-')[1] || 'blue';
  const palette = COLOR_MAP[colorBase] || COLOR_MAP.blue;
  const isCompact = variant === 'compact';

  return (
    <div
      className={`relative overflow-hidden ${isCompact ? palette.compactBg : 'bg-slate-900'} border border-slate-800 rounded-xl ${palette.hoverBorder} transition-colors duration-200 group ${onClick ? 'cursor-pointer' : 'cursor-default'} flex flex-col justify-between ${isCompact ? 'p-3' : 'p-4 sm:p-5'}`}
      onClick={onClick}
    >
      {/* Accent bar discreto */}
      <div className={`absolute top-0 left-0 w-1 h-full ${indicatorColor} opacity-60`} />

      <div className={isCompact ? 'flex items-center gap-3' : ''}>
        <div className={`flex justify-between items-start ${isCompact ? 'mb-0' : 'mb-2'}`}>
          <div className="flex items-center gap-2.5">
            <div className={`${isCompact ? 'p-1.5' : 'p-2'} rounded-lg ${palette.iconBg} border ${palette.border} ${palette.text}`}>
              {React.cloneElement(icon as React.ReactElement<any>, { size: isCompact ? 15 : 18 })}
            </div>
            {!isCompact && (
              <p className="text-xs font-medium text-slate-400 group-hover:text-slate-300 transition-colors">
                {title}
              </p>
            )}
          </div>
          {onClick && !isCompact && (
            <ChevronRight size={16} className="text-slate-500 group-hover:text-white transition-colors" />
          )}
        </div>

        <div className={isCompact ? 'flex flex-col min-w-0' : ''}>
          {isCompact && (
            <p className="text-[11px] font-medium text-slate-400 truncate">{title}</p>
          )}
          <h3 className={`${isCompact ? 'text-base mt-0.5' : 'stat-value my-2'} font-bold tabular-nums tracking-tight text-white`}>
            {displayValue}
          </h3>
        </div>
      </div>

      {!isCompact && (
        <div className="mt-auto space-y-2.5">
          {target !== undefined && target > 0 && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-[11px] font-medium tabular-nums">
                <span className={palette.text}>Meta: {Math.round(progress)}%</span>
                <span className="text-slate-400">{isStealthMode ? 'Alvo: •••' : `Alvo: ${formatMoney(target)}`}</span>
              </div>
              <div className="h-1.5 w-full bg-slate-950 rounded-full overflow-hidden border border-slate-800/70">
                <div
                  className={`h-full rounded-full transition-[width] duration-300 ${indicatorColor}`}
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {footer && (
            <div className="bg-slate-950/60 border border-slate-800/70 rounded-lg px-3 py-2.5 flex items-center justify-between gap-3">
              {footer}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
