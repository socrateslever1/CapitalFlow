import React, { useId } from 'react';
import { SeasonalLogoBadge, useSeasonalTheme } from '../icons/seasonal';

interface LogoCFProps {
  className?: string;
}

export const LogoCF: React.FC<LogoCFProps> = ({
  className = 'w-12 h-12',
}) => {
  // Instance-local gradient identifiers prevent collisions between mounted logos.
  const id = useId();
  // Tema sazonal só aqui (logo interno) e no ícone de lançamento — nunca nos
  // ícones de categoria/gerais. Mesmas datas do alias nativo (Manaus).
  const seasonalTheme = useSeasonalTheme();
  const base = id + '-cfLeafBase';
  const highlight = id + '-cfLeafHighlight';
  return (
    <svg viewBox="0 0 240 240" fill="none" xmlns="http://www.w3.org/2000/svg"
      className={className} role="img" aria-label="CapitalFlow">
      <defs>
        <linearGradient id={base} x1="118" y1="108" x2="205" y2="68" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0E5A38" />
          <stop offset="50%" stopColor="#1B8A5A" />
          <stop offset="100%" stopColor="#26A96C" />
        </linearGradient>
        <linearGradient id={highlight} x1="125" y1="68" x2="205" y2="92" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#34D399" stopOpacity="0.45" />
          <stop offset="65%" stopColor="#1B8A5A" stopOpacity="0.1" />
          <stop offset="100%" stopColor="#0B462B" stopOpacity="0.35" />
        </linearGradient>
      </defs>
      <path d="M134.4 66.88 C124.16 60.16 112.64 56.64 100.16 56.64 C65.168 56.64 36.8 85.008 36.8 120 C36.8 154.992 65.168 183.36 100.16 183.36 C102.4 183.36 104.64 183.264 106.88 182.944 L106.88 159.68 C104.64 160.096 102.4 160.32 100.16 160.32 C77.888 160.32 59.84 142.272 59.84 120 C59.84 97.728 77.888 79.68 100.16 79.68 C105.92 79.68 111.68 80.96 116.8 83.2 C121.28 76.16 127.68 70.72 134.4 66.88 Z" fill="#FFFFFF" />
      <path d="M116.8 183.36 L116.8 136.96 C116.8 120.96 129.28 108.16 145.92 108.16 L187.52 108.16 C187.52 120.32 178.24 129.92 166.08 129.92 L146.88 129.92 C142.72 129.92 139.52 133.12 139.52 137.28 L139.52 160 C139.52 172.8 129.28 183.36 116.8 183.36 Z" fill="#FFFFFF" />
      <path d="M116.8 116.16 C117.12 90.56 134.08 71.36 156.48 71.36 L203.2 71.36 C199.36 86.08 189.76 95.04 176.96 95.04 L154.24 95.04 C135.36 95.04 123.52 102.72 116.8 116.16 Z" fill={`url(#${base})`} />
      <path d="M116.8 116.16 C121.92 96.64 136 83.52 156.48 83.52 L177.28 83.52 C188.8 83.52 197.44 78.4 203.2 71.36 L156.48 71.36 C134.4 71.36 117.12 91.84 116.8 116.16 Z" fill={`url(#${highlight})`} />
      <SeasonalLogoBadge theme={seasonalTheme} />
    </svg>
  );
};
