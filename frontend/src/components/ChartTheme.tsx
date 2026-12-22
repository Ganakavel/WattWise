import React from 'react';
import { useAuth } from '../context/AuthContext';

export interface ChartThemeColors {
  isDark: boolean;
  gridStroke: string;
  axisTickColor: string;
  refLineColor: string;
  barEfficientStart: string;
  barEfficientEnd: string;
  barNormalStart: string;
  barNormalEnd: string;
  barHighStart: string;
  barHighEnd: string;
  barTodayStart: string;
  barTodayEnd: string;
  linePrimary: string;
  lineSecondary: string;
  bandFill: string;
  peakDotFill: string;
  areaStart: string;
  areaEnd: string;
  cursorFill: string;
}

export function useChartTheme(): ChartThemeColors {
  const { user } = useAuth();
  const isDark = Boolean(user?.dark_mode);

  if (isDark) {
    return {
      isDark: true,
      gridStroke: 'rgba(148, 163, 184, 0.16)',
      axisTickColor: '#CBD5E1',
      refLineColor: '#FBBF24',
      barEfficientStart: '#34D399',
      barEfficientEnd: '#059669',
      barNormalStart: '#38BDF8',
      barNormalEnd: '#1D4ED8',
      barHighStart: '#FB7185',
      barHighEnd: '#E11D48',
      barTodayStart: '#FBBF24',
      barTodayEnd: '#D97706',
      linePrimary: '#38BDF8',
      lineSecondary: '#FBBF24',
      bandFill: 'rgba(251, 191, 36, 0.15)',
      peakDotFill: '#FBBF24',
      areaStart: 'rgba(56, 189, 248, 0.34)',
      areaEnd: 'rgba(56, 189, 248, 0.02)',
      cursorFill: 'rgba(251, 191, 36, 0.12)',
    };
  }

  return {
    isDark: false,
    gridStroke: '#E2E8F0',
    axisTickColor: '#475569',
    refLineColor: '#0F214D',
    barEfficientStart: '#34D399',
    barEfficientEnd: '#10B981',
    barNormalStart: '#93C5FD',
    barNormalEnd: '#3B82F6',
    barHighStart: '#FDA4AF',
    barHighEnd: '#F43F5E',
    barTodayStart: '#F59E0B',
    barTodayEnd: '#D97706',
    linePrimary: '#2558D9',
    lineSecondary: '#F59E0B',
    bandFill: 'rgba(245, 158, 11, 0.18)',
    peakDotFill: '#F59E0B',
    areaStart: 'rgba(37, 88, 217, 0.24)',
    areaEnd: 'rgba(37, 88, 217, 0.02)',
    cursorFill: 'rgba(37, 88, 217, 0.09)',
  };
}

export const ChartTooltip: React.FC<{
  active?: boolean;
  payload?: Array<{
    name?: string;
    value?: number | string | Array<number | string>;
    color?: string;
  }>;
  label?: string;
  unit?: string;
}> = ({ active, payload, label, unit = '' }) => {
  const { isDark } = useChartTheme();
  if (!active || !payload?.length) return null;

  return (
    <div
      className={`rounded-xl px-3.5 py-2.5 shadow-xl border text-xs ${
        isDark
          ? 'bg-[#09132C] border-amber-400/50 text-slate-100'
          : 'bg-[#0F214D] border-blue-900 text-white'
      }`}
    >
      <p className="font-bold text-sky-200 mb-1">{label}</p>
      {payload.map((entry, idx) => {
        const displayValue = Array.isArray(entry.value)
          ? `${entry.value[0]}–${entry.value[1]}`
          : entry.value;
        return (
          <div key={idx} className="flex items-center justify-between gap-4 py-0.5">
            <span className="text-slate-200 font-medium">{entry.name}</span>
            <span className="font-extrabold text-[#FFB020]">
              {displayValue}
              {unit ? ` ${unit}` : ''}
            </span>
          </div>
        );
      })}
    </div>
  );
};

export const GraphHighlightLegend: React.FC<{ showToday?: boolean }> = ({
  showToday = true,
}) => (
  <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-500">
    <span className="inline-flex items-center gap-1.5">
      <span className="w-2.5 h-2.5 rounded-sm bg-[#10B981]" />
      ≤ Bill Avg
    </span>
    <span className="inline-flex items-center gap-1.5">
      <span className="w-2.5 h-2.5 rounded-sm bg-[#3B82F6]" />
      Normal
    </span>
    <span className="inline-flex items-center gap-1.5">
      <span className="w-2.5 h-2.5 rounded-sm bg-[#F43F5E]" />
      +20% High
    </span>
    {showToday && (
      <span className="inline-flex items-center gap-1.5">
        <span className="w-2.5 h-2.5 rounded-sm bg-[#F59E0B]" />
        Today
      </span>
    )}
  </div>
);
