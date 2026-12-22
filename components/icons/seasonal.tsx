import React, { useEffect, useState } from 'react';

/**
 * Tema sazonal (correção de 22/12/2026): gorro de Natal e estrela de Ano Novo
 * SOMENTE no ícone de lançamento (activity-alias nativo) e no logo interno CF
 * (LogoCF) — nunca nos ícones de categoria nem nos demais ícones do app.
 * Natal de 01/12 até 26/12 às 12h, Ano Novo de 28/12 até 02/01 às 12h, sempre
 * no fuso America/Manaus, voltando ao normal sozinho fora dessas janelas
 * (todo ano). Um único relógio de 1 min avisa o logo montado quando a janela
 * vira com o app aberto. O desenho (grade 240 do logo) é o mesmo injetado no
 * ícone Android por scripts/android/install_launcher_icon.py — o teste de
 * arquitetura trava os dois lados com os mesmos caminhos vetoriais.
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

/**
 * Gorro/estrela assentados sobre o F do logo (grade 240): cone cheio com
 * dobra sombreada e luz, faixa branca fina, pompom com sombra própria e
 * sombra suave sob a faixa separando do branco do F. A folha verde continua
 * aparecendo sob a faixa. Conferido renderizado em 220/96/48/32 px.
 */
export const SeasonalLogoBadge: React.FC<{ theme: SeasonalTheme }> = ({ theme }) => {
  if (theme === 'natal') {
    return (
      <g data-seasonal="natal" aria-hidden="true">
        <path fill="#D92323" d="M118 72 C121 34 148 10 179 13 C205 16 221 36 224 58 C225 66 220 72 212 72 C183 62 149 62 118 72 Z" />
        <path fill="#B91C1C" d="M203 70 C204 46 195 29 179 20 C202 24 219 40 224 58 C225 66 220 72 212 72 Z" />
        <path fill="#F87171" opacity="0.9" d="M132 64 C135 36 151 18 172 14 C153 24 143 42 141 64 Z" />
        <path fill="#FFFFFF" d="M111 68 C149 56 193 55 215 64 C224 68 223 81 213 84 C175 92 137 91 117 85 C108 82 105 71 111 68 Z" />
        <path fill="#E2E8F0" d="M117 85 C137 91 175 92 213 84 C208 90 196 94 180 95 C151 97 127 93 120 89 C116 87 115 86 117 85 Z" />
        <path fill="#041E3D" opacity="0.22" d="M122 94 C154 100 190 99 208 93 C204 99 192 103 174 104 C148 105 128 101 122 94 Z" />
        <circle cx="219" cy="74" r="15" fill="#FFFFFF" />
        <path fill="#E2E8F0" d="M207 82 C212 88 222 90 229 85 C226 92 217 95 211 91 C206 88 205 85 207 82 Z" />
        <circle cx="211" cy="65" r="5.5" fill="#F1F5F9" />
      </g>
    );
  }
  if (theme === 'ano-novo') {
    return (
      <g data-seasonal="ano-novo" aria-hidden="true">
        <path fill="#041E3D" opacity="0.25" d="M168 78 L176 62 L184 78 L200 80 L188 90 L192 106 L176 97 L160 106 L164 90 L152 80 Z" />
        <path fill="#FBBF24" d="M176 30 L184.5 52 L208 54 L189.5 68.5 L196 91 L176 78 L156 91 L162.5 68.5 L144 54 L167.5 52 Z" />
        <path fill="#FDE68A" d="M176 30 L184.5 52 L208 54 L189.5 68.5 L176 60 Z" />
        <circle cx="128" cy="34" r="6" fill="#22D3EE" />
        <circle cx="216" cy="104" r="5.5" fill="#F472B6" />
        <circle cx="104" cy="58" r="5" fill="#FBBF24" />
        <rect x="52" y="40" width="18" height="6" rx="3" fill="#34D399" transform="rotate(-28 61 43)" />
        <rect x="196" y="118" width="18" height="6" rx="3" fill="#22D3EE" transform="rotate(24 205 121)" />
        <rect x="120" y="16" width="16" height="6" rx="3" fill="#F472B6" transform="rotate(18 128 19)" />
        <path fill="#FDE68A" d="M66 78 L69 86 L77 89 L69 92 L66 100 L63 92 L55 89 L63 86 Z" />
      </g>
    );
  }
  return null;
};
