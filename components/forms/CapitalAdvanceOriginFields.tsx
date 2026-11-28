import React, { useEffect, useRef, useState } from 'react';
import { Landmark, Wallet } from 'lucide-react';
import { SelectOptionList } from '../ui/SelectOptionList';
import { BankLogo } from '../wallet/BankLogo';
import { LoanFundingCostFields } from './LoanFundingCostFields';
import { contractsService } from '../../services/contracts.service';
import {
  advanceOriginKey, chooseAdvanceOrigin, validateAdvanceOrigin,
  type CapitalAdvanceDraft, type CapitalAdvanceOrigin,
} from '../../domain/finance/capitalAdvanceOrigins';
import { formatMoney, parseCurrency } from '../../utils/formatters';
import { useFinancialPrivacy } from '../../contexts/FinancialPrivacyContext';

type Props = {
  profileId: string;
  loanSourceId?: string;
  fundingPaymentMethod?: string;
  /** Valor do aporte: a diferença entre o capital novo e o atual. */
  amount: number;
  draft: CapitalAdvanceDraft;
  onDraft: (next: CapitalAdvanceDraft) => void;
  disabled?: boolean;
};

/**
 * Origem e custo do aporte feito ao aumentar o capital na edição do contrato.
 * Mesma lista de origens e mesma RPC do Novo Aporte; o contrato recebe só o valor do aporte
 * e, no cartão, a compra registra o valor com o custo informado.
 */
export const CapitalAdvanceOriginFields: React.FC<Props> = ({
  profileId, loanSourceId, fundingPaymentMethod, amount, draft, onDraft, disabled = false,
}) => {
  const privacyHidden = useFinancialPrivacy();
  const [origins, setOrigins] = useState<CapitalAdvanceOrigin[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let active = true, sequence = 0;
    const refresh = async () => {
      const request = ++sequence;
      setState('loading');
      try {
        const rows = await contractsService.listAporteOrigins(profileId);
        if (!active || request !== sequence) return;
        setOrigins(rows);
        setState('ready');
      } catch {
        if (active && request === sequence) { setOrigins([]); setState('error'); }
      }
    };
    void refresh();
    window.addEventListener('capitalflow:wallet-updated', refresh);
    window.addEventListener('capitalflow:source-origins-updated', refresh);
    return () => {
      active = false;
      window.removeEventListener('capitalflow:wallet-updated', refresh);
      window.removeEventListener('capitalflow:source-origins-updated', refresh);
    };
  }, [profileId, version]);

  // Sugere a origem do contrato; mantém a escolha enquanto ela continuar disponível.
  useEffect(() => {
    if (state !== 'ready') return;
    const current = origins.find(origin => advanceOriginKey(origin) === draft.originKey && origin.selectable) || null;
    if (current) { if (current !== draft.origin) onDraft({ ...draft, origin: current }); return; }
    const suggested = chooseAdvanceOrigin(origins, loanSourceId, fundingPaymentMethod);
    const origin = origins.find(item => advanceOriginKey(item) === suggested) || null;
    onDraft({ originKey: suggested, origin, total: '', fee: '' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, origins, loanSourceId, fundingPaymentMethod]);

  // O total do cartão foi calculado para um valor de aporte; se o valor muda, o custo digitado deixa de valer.
  const lastAmount = useRef(amount);
  useEffect(() => {
    if (lastAmount.current === amount) return;
    lastAmount.current = amount;
    if (draft.total || draft.fee) onDraft({ ...draft, total: '', fee: '' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [amount]);

  const origin = draft.origin;
  const isCard = origin?.kind === 'CARD';
  const cardTotal = isCard && draft.total.trim() ? parseCurrency(draft.total) : amount;
  const problem = amount > 0 && state === 'ready' ? validateAdvanceOrigin(origin ?? undefined, amount, cardTotal) : null;
  const projected = origin?.available == null ? null : Math.round((origin.available - (isCard ? cardTotal : amount)) * 100) / 100;

  const options = [...origins]
    .sort((a, b) => ['ACCOUNT', 'CARD', 'SOURCE'].indexOf(a.kind) - ['ACCOUNT', 'CARD', 'SOURCE'].indexOf(b.kind) || a.label.localeCompare(b.label, 'pt-BR'))
    .map(item => ({
      value: advanceOriginKey(item), label: item.label, subtitle: item.detail,
      group: item.kind === 'ACCOUNT' ? 'Contas da Carteira' : item.kind === 'CARD' ? 'Cartões de crédito' : 'Fontes independentes',
      disabled: !item.selectable,
      rightValue: item.available == null ? 'Indisponível' : formatMoney(item.available, privacyHidden),
      rightTone: item.available == null || privacyHidden || item.available === 0 ? 'slate' as const : item.available < 0 ? 'rose' as const : 'emerald' as const,
      icon: item.kind === 'SOURCE' && /^(caixa|carteira)/i.test(item.label)
        ? <Wallet size={19} className="shrink-0 text-amber-300" />
        : <BankLogo name={item.institution || item.label} alternateName={item.label} customImage={item.logo_url} size="sm" variant={item.kind === 'CARD' ? 'card' : 'default'} />,
    }));

  return (
    <div className="space-y-3 rounded-lg border border-blue-500/20 bg-blue-950/10 p-3" aria-label="Origem do aporte">
      <p className="text-[9px] font-black uppercase tracking-widest text-blue-300">Origem do aporte de {formatMoney(amount, privacyHidden)}</p>
      <SelectOptionList
        ariaLabel="Origem do aporte"
        value={draft.originKey}
        placeholder={state === 'loading' ? 'Consultando origens…' : 'Selecione uma origem'}
        options={options}
        disabled={disabled || state !== 'ready'}
        triggerIcon={<Landmark size={17} className="shrink-0 text-blue-300" />}
        onChange={value => onDraft({ originKey: value, origin: origins.find(item => advanceOriginKey(item) === value) || null, total: '', fee: '' })}
      />
      {state === 'error' && <p role="alert" className="text-xs text-rose-300">Não foi possível consultar as origens. <button type="button" className="font-semibold underline" onClick={() => setVersion(v => v + 1)}>Tentar novamente</button></p>}
      {state === 'ready' && !origins.length && <p className="text-xs text-slate-400">Nenhuma origem disponível para este perfil.</p>}
      {isCard && amount > 0 && (
        <div className="space-y-2">
          <LoanFundingCostFields
            principal={amount}
            totalPayable={draft.total}
            feePercent={draft.fee}
            disabled={disabled}
            onChange={(total, fee) => onDraft({ ...draft, total, fee })}
          />
          <p className="text-[11px] text-slate-300">
            No contrato: <strong className="tabular-nums">+{formatMoney(amount, privacyHidden)}</strong>
            {' · '}No cartão: <strong className="tabular-nums">{formatMoney(cardTotal, privacyHidden)}</strong>
            {cardTotal > amount ? <> (custo {formatMoney(Math.round((cardTotal - amount) * 100) / 100, privacyHidden)})</> : null}
          </p>
        </div>
      )}
      {origin && amount > 0 && projected != null && (
        <p className={`text-xs font-medium ${!privacyHidden && projected < 0 ? 'text-amber-300' : 'text-slate-400'}`}>
          {isCard ? 'Limite após o aporte: ' : origin.kind === 'ACCOUNT' ? 'Saldo em conta após o aporte: ' : 'Saldo da fonte após o aporte: '}
          {formatMoney(projected, privacyHidden)}
          {!privacyHidden && origin.kind === 'SOURCE' && projected < 0 ? ' — ficará negativo' : ''}
        </p>
      )}
      {problem && <p role="alert" className="text-xs text-rose-300">{problem}</p>}
    </div>
  );
};
