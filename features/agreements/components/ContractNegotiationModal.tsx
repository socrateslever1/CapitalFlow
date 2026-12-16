import React from 'react';
import { ArrowRight, BadgePercent, CalendarClock, HandCoins, ShieldAlert } from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import type { Loan } from '../../../types';

interface ContractNegotiationModalProps {
  loan: Loan;
  onClose: () => void;
  onRenegotiate?: () => void;
  onExtraTerm?: () => void;
  onPaymentOffer?: () => void;
  onToggleCapitalOnly?: () => void;
  isCapitalOnlyRecovery?: boolean;
  extraTermActive?: boolean;
}

const optionClass = 'group flex min-h-[76px] w-full items-center gap-3 rounded-xl border border-slate-700/80 bg-slate-950/70 p-3 text-left transition-colors hover:border-blue-500/60 hover:bg-slate-800/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400';

export const ContractNegotiationModal: React.FC<ContractNegotiationModalProps> = ({
  loan,
  onClose,
  onRenegotiate,
  onExtraTerm,
  onPaymentOffer,
  onToggleCapitalOnly,
  isCapitalOnlyRecovery = false,
  extraTermActive = false,
}) => {
  const choose = (action?: () => void) => {
    if (!action) return;
    onClose();
    action();
  };

  return (
    <Modal
      onClose={onClose}
      title="Negociação do contrato"
      subtitle={`Escolha uma modalidade para ${loan.debtorName || 'este contrato'}.`}
      icon={<HandCoins size={21} />}
      size="md"
      variant="wallet"
      footerMode="custom"
      footer={<p className="text-center text-[11px] leading-relaxed text-slate-500">Cada opção abre o fluxo próprio e mantém as validações e confirmações existentes.</p>}
    >
      <div className="space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Modalidades disponíveis</p>
        {onRenegotiate && (
          <button type="button" className={optionClass} onClick={() => choose(onRenegotiate)}>
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-300"><HandCoins size={19} aria-hidden="true" /></span>
            <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-slate-100">Renegociar dívida</span><span className="mt-0.5 block text-xs leading-relaxed text-slate-400">Parcelar, somar contratos, manter juros ou trabalhar só o capital.</span></span>
            <ArrowRight size={16} className="shrink-0 text-slate-500 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-300" aria-hidden="true" />
          </button>
        )}
        {onExtraTerm && (
          <button type="button" className={optionClass} onClick={() => choose(onExtraTerm)}>
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-sky-500/15 text-sky-300"><CalendarClock size={19} aria-hidden="true" /></span>
            <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-slate-100">{extraTermActive ? 'Alterar prazo extra' : 'Dar prazo extra'}</span><span className="mt-0.5 block text-xs leading-relaxed text-slate-400">Adiar a régua de cobrança até uma data combinada, com congelamento opcional.</span></span>
            <ArrowRight size={16} className="shrink-0 text-slate-500 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-300" aria-hidden="true" />
          </button>
        )}
        {onPaymentOffer && (
          <button type="button" className={optionClass} onClick={() => choose(onPaymentOffer)}>
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-300"><BadgePercent size={19} aria-hidden="true" /></span>
            <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-slate-100">Condição de recebimento</span><span className="mt-0.5 block text-xs leading-relaxed text-slate-400">Definir valor, desconto, encargos e validade para a próxima parcela em aberto.</span></span>
            <ArrowRight size={16} className="shrink-0 text-slate-500 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-300" aria-hidden="true" />
          </button>
        )}
        {onToggleCapitalOnly && (
          <button type="button" className={optionClass} onClick={() => choose(onToggleCapitalOnly)}>
            <span className={`flex size-10 shrink-0 items-center justify-center rounded-lg ${isCapitalOnlyRecovery ? 'bg-rose-500/15 text-rose-300' : 'bg-amber-500/15 text-amber-300'}`}><ShieldAlert size={19} aria-hidden="true" /></span>
            <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-slate-100">{isCapitalOnlyRecovery ? 'Restaurar cobrança normal' : 'Receber só o capital'}</span><span className="mt-0.5 block text-xs leading-relaxed text-slate-400">{isCapitalOnlyRecovery ? 'Retomar juros e encargos preservados no contrato.' : 'Receber apenas o principal restante, sem novos juros ou encargos.'}</span></span>
            <ArrowRight size={16} className="shrink-0 text-slate-500 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-300" aria-hidden="true" />
          </button>
        )}
      </div>
    </Modal>
  );
};
