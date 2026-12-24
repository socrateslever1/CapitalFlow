import React from 'react';
import { BankLogo } from './BankLogo';

/**
 * Ícone temático da fonte da notificação bancária. Bancos e carteiras com
 * logotipo no registro local usam o BankLogo de sempre (Bradesco Cartões
 * resolve para o Bradesco). Samsung Pay, Uber e 99 (corridas) não são
 * bancos e não têm logotipo no registro — em vez do selo genérico de
 * iniciais ("SP"), ganham desenho vetorial próprio e reconhecível:
 * carteira azul com sinal de aproximação, faixa preta da corrida e
 * amarelo da corrida com carrinho (distinto do 99Pay). Nada é baixado
 * da rede no aparelho.
 */
const sizes = { sm: 'h-8 w-8', md: 'h-10 w-10' } as const;

const tile = 'relative flex shrink-0 items-center justify-center overflow-hidden rounded-xl shadow-sm ring-1 ring-black/10';

const SamsungPayTile: React.FC<{ className: string }> = ({ className }) => (
  <span role="img" aria-label="Samsung Pay" className={`${tile} ${className}`}
    style={{ background: 'linear-gradient(135deg,#1b4bff 0%,#0a1e8f 100%)' }}>
    <svg viewBox="0 0 40 40" className="h-full w-full" aria-hidden="true">
      <rect x="6" y="13" width="19" height="14" rx="2.5" fill="none" stroke="#fff" strokeWidth="2.4" />
      <rect x="6" y="17.5" width="19" height="3" fill="#fff" />
      <path d="M28.5 15.5a6.5 6.5 0 0 1 0 9" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M31.8 12.8a10.5 10.5 0 0 1 0 14.4" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" opacity="0.65" />
    </svg>
  </span>
);

const UberTile: React.FC<{ className: string }> = ({ className }) => (
  <span role="img" aria-label="Uber" className={`${tile} bg-black ${className}`}>
    <svg viewBox="0 0 40 40" className="h-full w-full" aria-hidden="true">
      <text x="20" y="25.5" textAnchor="middle" fontFamily="system-ui,sans-serif"
        fontSize="12.5" fontWeight="700" fill="#fff">Uber</text>
    </svg>
  </span>
);

const Ride99Tile: React.FC<{ className: string }> = ({ className }) => (
  <span role="img" aria-label="99 (corridas)" className={`${tile} ${className}`}
    style={{ backgroundColor: '#ffdc00' }}>
    <svg viewBox="0 0 40 40" className="h-full w-full" aria-hidden="true">
      <text x="20" y="21" textAnchor="middle" fontFamily="system-ui,sans-serif"
        fontSize="16" fontWeight="900" fontStyle="italic" fill="#111">99</text>
      <path d="M9 31.5l2.2-5.2A2.4 2.4 0 0 1 13.4 24.8h13.2a2.4 2.4 0 0 1 2.2 1.5L31 31.5H9Z" fill="#111" />
      <circle cx="14" cy="32.4" r="2.1" fill="#111" />
      <circle cx="26" cy="32.4" r="2.1" fill="#111" />
      <circle cx="14" cy="32.4" r="0.9" fill="#ffdc00" />
      <circle cx="26" cy="32.4" r="0.9" fill="#ffdc00" />
    </svg>
  </span>
);

export const BankNoticeSourceIcon: React.FC<{
  institution: string;
  size?: keyof typeof sizes;
}> = ({ institution, size = 'md' }) => {
  const className = sizes[size];
  if (institution === 'Samsung Pay') return <SamsungPayTile className={className} />;
  if (institution === 'Uber') return <UberTile className={className} />;
  if (institution === '99 (corridas)') return <Ride99Tile className={className} />;
  // "Bradesco Cartões" é o app de cartões do mesmo banco: logo do Bradesco.
  const bankName = institution.replace(/\s+Cartões$/i, '');
  return <BankLogo name={bankName} size={size} />;
};
