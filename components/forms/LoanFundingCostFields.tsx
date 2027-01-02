import React from 'react';
import { ArrowUpRight } from 'lucide-react';
import { formatMoney, parseCurrency } from '../../utils/formatters';
import { FinancialCalculatorInput } from './FinancialCalculatorInput';

type Props = {
  principal: number;
  totalPayable: string;
  feePercent: string;
  onChange: (totalPayable: string, feePercent: string) => void;
  disabled?: boolean;
  customerRate?: string;
  onAdjustCustomerRate?: (nextRate: string) => void;
};

/** O custo do financiamento nunca integra o principal devido pelo cliente. */
export const LoanFundingCostFields: React.FC<Props> = ({
  principal, totalPayable, feePercent, onChange, disabled = false,
  customerRate, onAdjustCustomerRate,
}) => {
  const [editing, setEditing] = React.useState<'COST' | 'RATE' | 'TOTAL' | null>(null);
  const [costDraft, setCostDraft] = React.useState('');
  const [rateDraft, setRateDraft] = React.useState('');
  const [totalDraft, setTotalDraft] = React.useState('');
  const total = parseCurrency(totalPayable);
  const hasTotal = String(totalPayable ?? '').trim() !== '';
  const cost = hasTotal && Number.isFinite(total) && Number.isFinite(principal)
    ? Math.max(0, Math.round((total - principal) * 100) / 100)
    : 0;
  const rounded = (value: number) => (Math.round((value + Number.EPSILON) * 100) / 100).toFixed(2);
  const effectiveRate = hasTotal && principal > 0
    ? Number((cost / principal * 100).toFixed(4))
    : 0;

  const changeCost = (raw: string) => {
    if (!/^(?:\d{0,12}(?:[.,]\d{0,2})?|\d{1,3}(?:\.\d{3})+(?:,\d{0,2})?)$/.test(raw)) return;
    if (raw === '') { onChange('', ''); return; }
    const value = parseCurrency(raw);
    if (!Number.isFinite(value) || value < 0 || !Number.isFinite(principal) || principal <= 0) return;
    const roundedCost = Number(rounded(value));
    onChange(rounded(principal + roundedCost),
      String(Number((roundedCost / principal * 100).toFixed(6))));
  };

  const changePercent = (raw: string) => {
    if (!/^\d{0,6}(?:[.,]\d{0,6})?$/.test(raw)) return;
    if (raw === '') { onChange('', ''); return; }
    const rate = parseCurrency(raw);
    if (!Number.isFinite(rate) || rate < 0 || !Number.isFinite(principal) || principal <= 0) return;
    const roundedCost = Number(rounded(principal * rate / 100));
    onChange(rounded(principal + roundedCost), raw);
  };

  const changeTotal = (raw: string) => {
    if (!/^(?:\d{0,12}(?:[.,]\d{0,2})?|\d{1,3}(?:\.\d{3})+(?:,\d{0,2})?)$/.test(raw)) return;
    if (raw === '') { onChange('', ''); return; }
    const nextTotal = parseCurrency(raw);
    if (!Number.isFinite(nextTotal) || !Number.isFinite(principal) || principal <= 0) return;
    if (nextTotal < principal) return;
    const roundedCost = Math.max(0, Number(rounded(nextTotal - principal)));
    onChange(rounded(principal + roundedCost),
      String(Number((roundedCost / principal * 100).toFixed(6))));
  };

  const handleAddFeeToRate = () => {
    if (!onAdjustCustomerRate || effectiveRate <= 0) return;
    const baseRate = parseCurrency(customerRate || '0');
    const safeBase = Number.isFinite(baseRate) && baseRate > 0 ? baseRate : 0;
    const nextRate = Number((safeBase + effectiveRate).toFixed(4));
    onAdjustCustomerRate(String(nextRate));
  };

  return (
    <div className="grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-3">
      <label className="flex min-w-0 flex-col gap-1.5 text-xs font-semibold text-slate-200">
        <span className="leading-snug" title="Custo da operação (R$) · opcional">Custo (R$)</span>
        <FinancialCalculatorInput
          disabled={disabled} aria-label="Custo da operação em reais"
          value={editing === 'COST' ? costDraft : hasTotal ? cost.toFixed(2).replace('.', ',') : ''}
          onFocus={() => { setEditing('COST'); setCostDraft(hasTotal ? cost.toFixed(2).replace('.', ',') : ''); }}
          onBlur={() => setEditing(null)}
          onChange={event => { if (!/^[0-9.,]*$/.test(event.target.value)) return; setCostDraft(event.target.value); changeCost(event.target.value); }}
          placeholder="Ex.: 9,98"
          centsEntry className="min-h-[44px] w-full min-w-0 rounded-lg border border-slate-700 bg-slate-950 px-[12px] py-[10px] text-[clamp(14px,1rem,20px)] font-semibold tabular-nums text-white outline-none focus:border-blue-400 disabled:opacity-50" />
      </label>
      <label className="flex min-w-0 flex-col gap-1.5 text-xs font-semibold text-slate-200">
        <span className="leading-snug" title="Taxa equivalente (%)">Taxa (%)</span>
        <FinancialCalculatorInput rate
          disabled={disabled} aria-label="Taxa da operação em porcentagem"
          value={editing === 'RATE' ? rateDraft : hasTotal ? (feePercent || String(Number((cost / Math.max(principal,1) * 100).toFixed(6)))).replace('.', ',') : ''}
          onFocus={() => { setEditing('RATE'); setRateDraft(hasTotal ? (feePercent || String(Number((cost / Math.max(principal,1) * 100).toFixed(6)))).replace('.', ',') : ''); }}
          onBlur={() => setEditing(null)}
          onChange={event => { if (!/^[0-9.,]*$/.test(event.target.value)) return; setRateDraft(event.target.value); changePercent(event.target.value); }}
          placeholder="Ex.: 4,99"
          centsEntry className="min-h-[44px] w-full min-w-0 rounded-lg border border-slate-700 bg-slate-950 px-[12px] py-[10px] text-[clamp(14px,1rem,20px)] font-semibold tabular-nums text-white outline-none focus:border-blue-400 disabled:opacity-50" />
      </label>
      <label className="col-span-2 sm:col-span-1 flex min-w-0 flex-col gap-1.5 text-xs font-semibold text-slate-200">
        <span className="leading-snug" title="Total cobrado no cartão (R$)">Total no cartão (R$)</span>
        <FinancialCalculatorInput
          disabled={disabled} aria-label="Total cobrado no cartão em reais"
          value={editing === 'TOTAL' ? totalDraft : hasTotal ? (principal + cost).toFixed(2).replace('.', ',') : ''}
          onFocus={() => { setEditing('TOTAL'); setTotalDraft(hasTotal ? (principal + cost).toFixed(2).replace('.', ',') : ''); }}
          onBlur={() => setEditing(null)}
          onChange={event => { if (!/^[0-9.,]*$/.test(event.target.value)) return; setTotalDraft(event.target.value); changeTotal(event.target.value); }}
          placeholder={principal > 0 ? `Ex.: ${(principal * 1.05).toFixed(2).replace('.', ',')}` : 'Ex.: 209,98'}
          centsEntry className="min-h-[44px] w-full min-w-0 rounded-lg border border-slate-700 bg-slate-950 px-[12px] py-[10px] text-[clamp(14px,1rem,20px)] font-semibold tabular-nums text-white outline-none focus:border-blue-400 disabled:opacity-50" />
      </label>
      <div className="min-w-0 rounded-lg border border-slate-700/70 bg-slate-900/70 p-[16px] text-[clamp(13px,0.8125rem,18px)] leading-relaxed text-slate-300 col-span-full">
        <dl className="space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5"><dt>Principal disponibilizado</dt><dd className="font-bold text-white tabular-nums">{formatMoney(principal)}</dd></div>
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 border-t border-slate-800 pt-2"><dt>Total da compra no cartão</dt><dd className="font-bold text-white tabular-nums">{formatMoney(principal + cost)}</dd></div>
        </dl>
        {!disabled && onAdjustCustomerRate && effectiveRate > 0 && (
          <div className="mt-3 space-y-2 border-t border-slate-800 pt-3">
            <p>
              Deseja embutir a taxa do cartão ({effectiveRate.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%) nos juros cobrados do cliente?
            </p>
            <button
              type="button"
              onClick={handleAddFeeToRate}
              className="inline-flex min-h-[44px] items-center gap-[4px] rounded-md border border-rose-500/30 bg-rose-500/15 px-[12px] py-[8px] text-[clamp(12px,0.75rem,16px)] font-bold text-rose-200 transition-colors hover:bg-rose-500/25"
            >
              <ArrowUpRight size={13} className="shrink-0" /> Somar +{effectiveRate.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}% aos juros
            </button>
          </div>
        )}
        <ul className="mt-3 space-y-2 border-t border-slate-800 pt-3">
          <li className="flex gap-2"><span aria-hidden="true" className="mt-[0.55em] h-1 w-1 shrink-0 rounded-full bg-slate-500" /><span>Sem juros ou tarifa do cartão? Deixe os campos vazios: o custo será R$ 0,00.</span></li>
          <li className="flex gap-2"><span aria-hidden="true" className="mt-[0.55em] h-1 w-1 shrink-0 rounded-full bg-slate-500" /><span className="text-slate-400">O principal entregue ao cliente permanece <strong className="font-semibold text-slate-200 tabular-nums">{formatMoney(principal)}</strong>. Quando não repassado aos juros, o custo do cartão reduz apenas a sua margem líquida.</span></li>
        </ul>
      </div>
    </div>
  );
};
