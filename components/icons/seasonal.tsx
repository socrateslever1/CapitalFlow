import React, { useEffect, useState } from 'react';

/**
 * Ícones sazonais (pedido de 22/12/2026): gorro de Natal sobre os ícones de categoria e do app
 * de 01/12 até 26/12 às 12h, estrela de Ano Novo de 28/12 até 02/01 às 12h, sempre no fuso
 * America/Manaus, voltando ao normal sozinho fora dessas janelas (todo ano). Desenho vetorial
 * próprio sobre o ícone de sempre — glifo e cores não mudam. Um único relógio de 1 min avisa
 * todos os ícones montados quando a janela vira com o app aberto.
 */
export type SeasonalTheme = 'natal' | 'ano-novo' | null;

export function seasonalThemeAt(now: Date = new Date()): SeasonalTheme {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Manaus',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(now);
  const v: Record<string, number> = {};
  for (const part of parts) v[part.type] = Number(part.value);
  if (v.month === 12 && v.day >= 1 && (v.day < 26 || (v.day === 26 && v.hour < 12))) return 'natal';
  if ((v.month === 12 && v.day >= 28) || (v.month === 1 && (v.day < 2 || (v.day === 2 && v.hour < 12)))) {
    return 'ano-novo';
  }
  return null;
}

const listeners = new Set<(theme: SeasonalTheme) => void>();
let current: SeasonalTheme = seasonalThemeAt();
let timer: ReturnType<typeof setInterval> | null = null;

export function useSeasonalTheme(): SeasonalTheme {
  const [theme, setTheme] = useState<SeasonalTheme>(() => seasonalThemeAt());
  useEffect(() => {
    listeners.add(setTheme);
    if (!timer) {
      timer = setInterval(() => {
        const next = seasonalThemeAt();
        if (next !== current) {
          current = next;
          listeners.forEach((notify) => notify(next));
        }
      }, 60000);
    }
    return () => {
      listeners.delete(setTheme);
    };
  }, []);
  return theme;
}

/** Selo desenhado no canto superior direito da grade 24 do ícone. */
export const SeasonalBadge: React.FC<{ theme: SeasonalTheme }> = ({ theme }) => {
  if (theme === 'natal') {
    return (
      <g data-seasonal="natal" aria-hidden="true">
        <path d="M13.2 8.6Q13.4 3.4 18.2 1.6Q22.4 0.2 23.4 3.2Q24 5.6 21.6 6.8L20.2 7.6Q16.6 7 13.2 8.6Z" fill="#dc2626" />
        <path
          d="M12.6 8.2Q17.8 6.2 22.8 7.2Q23.8 8.4 22.6 9.6Q17.6 8.8 13.8 10.4Q12.4 9.6 12.6 8.2Z"
          fill="#ffffff"
          stroke="#cbd5e1"
          strokeWidth="0.4"
        />
        <circle cx="23.2" cy="3.4" r="1.9" fill="#ffffff" />
      </g>
    );
  }
  if (theme === 'ano-novo') {
    return (
      <g data-seasonal="ano-novo" aria-hidden="true">
        <path
          d="M19 0.4 20.2 3.3 23.1 4.5 20.2 5.7 19 8.6 17.8 5.7 14.9 4.5 17.8 3.3Z"
          fill="#fbbf24"
          stroke="#ffffff"
          strokeWidth="0.7"
        />
        <circle cx="14.6" cy="8.6" r="1.05" fill="#22d3ee" />
        <circle cx="22.6" cy="9.4" r="0.95" fill="#f472b6" />
        <circle cx="16.2" cy="1.8" r="0.8" fill="#a78bfa" />
      </g>
    );
  }
  return null;
};
