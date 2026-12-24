import React, { useId } from 'react';

/**
 * Ícones de categoria do CapitalFlow: silhuetas cheias próprias, grade 24,
 * detalhe recortado (evenodd) — legíveis em círculo pequeno, mesmo desenho
 * do SimpleCapital. Família são duas pessoas adultas e uma criança à frente.
 */
export type CategoryIconProps = { size?: number; color?: string; strokeWidth?: number; className?: string };
export type CategoryIconComponent = React.FC<CategoryIconProps>;

const make = (d: string): CategoryIconComponent => ({ size = 24, color = 'currentColor', className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path fill={color} fillRule="evenodd" d={d} />
  </svg>
);

export const CatCart = make('M2.6 3.2h2.9l.9 3.1h14.2a1.7 1.7 0 0 1 1.6 2.1l-1.7 6.4a2.6 2.6 0 0 1-2.5 1.9H9.4a2.6 2.6 0 0 1-2.5-1.9L4.6 5.9H2.6a1.35 1.35 0 0 1 0-2.7Zm7.2 11.1 1-5.6h2.2l-.7 5.6Zm5.4 0 .9-5.6h2.3l-1.2 5.6ZM9.2 18.6a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm8.6 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z');
export const CatRestaurant = make('M4.4 2.8h2.2v5h1.5v-5h2.2v5h1.5v-5H14v6.2c0 1.9-1.2 3.2-2.9 3.6v7.1a1.5 1.5 0 0 1-3 0v-7.1C6.4 12.2 5.2 10.9 5.2 9V7.8h-.8Zm12.3 0c2 1.6 3 4.3 3 7.4 0 2.3-.8 3.9-2.2 4.6v4.9a1.5 1.5 0 0 1-3 0V2.8Z');
export const CatBus = make('M5.2 3h13.6A2.7 2.7 0 0 1 21.5 5.7v11a2.7 2.7 0 0 1-2.7 2.7h-.6v1.4a1.4 1.4 0 0 1-2.8 0v-1.4H8.6v1.4a1.4 1.4 0 0 1-2.8 0v-1.4h-.6A2.7 2.7 0 0 1 2.5 16.7v-11A2.7 2.7 0 0 1 5.2 3Zm.3 2.8v5.4h13V5.8Zm2.6 8.1a1.55 1.55 0 1 0 0 3.1 1.55 1.55 0 0 0 0-3.1Zm7.8 0a1.55 1.55 0 1 0 0 3.1 1.55 1.55 0 0 0 0-3.1ZM10 14.2h4v2.2h-4Z');
export const CatHome = make('M12 2.6 22 11h-2.7v9.2a1.6 1.6 0 0 1-1.6 1.6H6.3a1.6 1.6 0 0 1-1.6-1.6V11H2Zm-2.3 19.2v-5.4a2.3 2.3 0 0 1 4.6 0v5.4Z');
export const CatReceipt = make('M6.2 2.8h11.6A1.7 1.7 0 0 1 19.5 4.5v16.7l-2.4-1.7-2.35 1.7-2.35-1.7-2.4 1.7-2.35-1.7-2.35 1.7V4.5A1.7 1.7 0 0 1 6.2 2.8ZM8.6 6.4v2.3h6.8V6.4Zm0 4.4v2.3h6.8v-2.3Zm0 4.4v2.3h4.2v-2.3Z');
export const CatBag = make('M8.6 8V6.6a3.4 3.4 0 0 1 6.8 0V8h4.4l1 11.6a2.1 2.1 0 0 1-2.1 2.3H5.3a2.1 2.1 0 0 1-2.1-2.3L4.2 8Zm2.6 0h1.6V6.6a.8.8 0 0 0-1.6 0Z');
export const CatSchool = make('M12 4.2 23 9.4 12 14.6 1 9.4Zm-5.8 7.9 5.8 2.7 5.8-2.7v4.1c0 1.9-2.6 3.4-5.8 3.4s-5.8-1.5-5.8-3.4Zm14.6-1.6 1.9-.9v5.2a1.35 1.35 0 0 1-2.7 0Z');
export const CatMedication = make('M8.8 2.8h6.4a1.5 1.5 0 0 1 1.5 1.5v2.2h.6a2.7 2.7 0 0 1 2.7 2.7v10.1A2.7 2.7 0 0 1 17.3 22H6.7A2.7 2.7 0 0 1 4 19.3V9.2A2.7 2.7 0 0 1 6.7 6.5h.6V4.3a1.5 1.5 0 0 1 1.5-1.5Zm1.9 7v3h-3v2.9h3v3h2.6v-3h3V12.8h-3v-3Z');
export const CatMovie = make('M3.2 5h17.6a1.7 1.7 0 0 1 1.7 1.7v3.6a2.9 2.9 0 0 0 0 5.4v3.6a1.7 1.7 0 0 1-1.7 1.7H3.2a1.7 1.7 0 0 1-1.7-1.7v-3.6a2.9 2.9 0 0 0 0-5.4V6.7A1.7 1.7 0 0 1 3.2 5Zm6.9 4.3v7.4l6.3-3.7Z');
export const CatFamily = make('M6.7 2.9a2.75 2.75 0 1 1 0 5.5 2.75 2.75 0 0 1 0-5.5Zm10.6 0a2.75 2.75 0 1 1 0 5.5 2.75 2.75 0 0 1 0-5.5ZM12 9.6a2.45 2.45 0 1 1 0 4.9 2.45 2.45 0 0 1 0-4.9ZM6.7 9.6c-2.9 0-5.2 2.1-5.2 4.7v6.5h6.1v-5.4c0-1.5.5-2.8 1.4-3.8-.7-.7-1.5-2-2.3-2Zm10.6 0c-.8 0-1.6 1.3-2.3 2 .9 1 1.4 2.3 1.4 3.8v5.4h6.1v-6.5c0-2.6-2.3-4.7-5.2-4.7ZM12 15.7c-2.5 0-4.5 1.9-4.5 4.2v.9h9v-.9c0-2.3-2-4.2-4.5-4.2Z');
// "Outros": caixa organizadora com tampa e etiqueta — o lugar das
// categorias que não têm gaveta própria (não formas soltas sem sentido).
export const CatOther = make('M2.8 4.6h18.4a1.4 1.4 0 0 1 1.4 1.4v2.8H1.4V6a1.4 1.4 0 0 1 1.4-1.4Zm6.9 1.6h4.6a.7.7 0 0 1 0 1.4H9.7a.7.7 0 0 1 0-1.4ZM3.2 9.9h17.6v8.6a2 2 0 0 1-2 2H5.2a2 2 0 0 1-2-2Zm5.6 3h6.4a1 1 0 0 1 1 1v2.4a1 1 0 0 1-1 1H8.8a1 1 0 0 1-1-1v-2.4a1 1 0 0 1 1-1Zm1.2 1.5v1.4h4v-1.4Z');

/**
 * Empréstimo: contrato (folha com dobra e linhas) com a moeda sobreposta
 * no canto — seta para fora quando concedido (saída), para dentro quando
 * o cliente paga (entrada). A moeda recorta o contrato com um respiro,
 * para as duas silhuetas não virarem uma mancha só no círculo pequeno.
 */
const loanIcon = (outgoing: boolean): CategoryIconComponent =>
  ({ size = 24, color = 'currentColor', className }) => {
    const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
    const docMask = `cf-loan-doc-${uid}`;
    const coinMask = `cf-loan-coin-${uid}`;
    const arrow = outgoing
      ? 'M14.7 19.1 18.9 14.9M16.3 14.7h2.8v2.8'
      : 'M19.1 14.7 14.9 18.9M17.5 19.1h-2.8v-2.8';
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true">
        <defs>
          <mask id={docMask}>
            <rect width="24" height="24" fill="#fff" />
            <circle cx="16.9" cy="16.9" r="5.6" fill="#000" />
          </mask>
          <mask id={coinMask}>
            <rect width="24" height="24" fill="#fff" />
            <path d={arrow} fill="none" stroke="#000" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </mask>
        </defs>
        <path fill={color} fillRule="evenodd" mask={`url(#${docMask})`}
          d="M5.7 2.6h5.3l4.4 4.4v13.7H5.7a1.5 1.5 0 0 1-1.5-1.5V4.1a1.5 1.5 0 0 1 1.5-1.5Zm1 7.6h5.6v2.1H6.7Zm0 3.7h3.8v2.1H6.7Z" />
        <circle cx="16.9" cy="16.9" r="4.9" fill={color} mask={`url(#${coinMask})`} />
      </svg>
    );
  };
export const CatLoanOut = loanIcon(true);
export const CatLoanIn = loanIcon(false);
export const CatPayments = make('M3.4 5.2h17.2a1.9 1.9 0 0 1 1.9 1.9v9.8a1.9 1.9 0 0 1-1.9 1.9H3.4a1.9 1.9 0 0 1-1.9-1.9V7.1a1.9 1.9 0 0 1 1.9-1.9ZM12 8.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6ZM5 8.2a1.25 1.25 0 1 0 0 2.5 1.25 1.25 0 0 0 0-2.5Zm14 5.3a1.25 1.25 0 1 0 0 2.5 1.25 1.25 0 0 0 0-2.5Z');
export const CatGift = make('M12 8.6C9.8 8.6 8.4 7.5 8.4 5.9c0-1.4 1-2.4 2.3-2.4 1.5 0 2.4 1.4 1.3 5.1Zm0 0c2.2 0 3.6-1.1 3.6-2.7 0-1.4-1-2.4-2.3-2.4-1.5 0-2.4 1.4-1.3 5.1ZM3 8.6h18v3.9H3Zm1.3 5.7h6.4v7.5H5.9a1.6 1.6 0 0 1-1.6-1.6Zm9 0h6.4v5.9a1.6 1.6 0 0 1-1.6 1.6h-4.8Z');
export const CatAdd = make('M12 2.5a9.5 9.5 0 1 1 0 19 9.5 9.5 0 0 1 0-19Zm-1.4 5.4v2.9H7.7v2.8h2.9v2.9h2.8v-2.9h2.9v-2.8h-2.9V7.9Z');
export const CatBook = make('M6.4 2.8h11.9a2.2 2.2 0 0 1 2.2 2.2v16.2H6.4a2.2 2.2 0 0 1-2.2-2.2V5a2.2 2.2 0 0 1 2.2-2.2Zm7.4 4.6a3.3 3.3 0 1 0 0 6.6 3.3 3.3 0 0 0 0-6.6ZM9.6 16.4v2.3h7.6v-2.3Z');
