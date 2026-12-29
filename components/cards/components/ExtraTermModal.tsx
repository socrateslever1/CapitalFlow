import React from 'react';
import { Calendar, CalendarClock, Check, Snowflake } from 'lucide-react';
import { Modal, modalPrimaryActionClass, ModalDisabledReason } from '../../ui/Modal';
import type { Loan } from '../../../types';
import { formatMoney } from '../../../utils/formatters';
import { businessDateInManaus } from '../../../utils/businessDate';
import { getExtraTerm } from '../../../domain/finance/extraTerm';
import {
  calculateExtraTermFreezePreview,
  extraTermFreezeBlocker,
  extraTermService,
} from '../../../services/extraTerm.service';
import { addEventToSystemCalendar } from '../../../utils/systemCalendar';
import { serverErrorMessage } from '../../../i18n';

interface ExtraTermModalProps {
  loan: Loan;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}

/**
 * Prazo extra do contrato. Padrão: não congela nada — juros, multa e mora
 * continuam correndo; só alertas e cobrança pausam até a data. "Congelar
 * tudo" é opcional e nasce desligado.
 */
export const ExtraTermModal: React.FC<ExtraTermModalProps> = ({ loan, onClose, onSaved }) => {
  const today = businessDateInManaus();
  const current = getExtraTerm(loan, today);
  const [until, setUntil] = React.useState(current.active && current.until ? current.until : today);
  const [freeze, setFreeze] = React.useState(current.active ? current.freeze : false);
  const [note, setNote] = React.useState(current.active ? current.note || '' : '');
  const [isSaving, setIsSaving] = React.useState(false);
  const [error, setError] = React.useState('');
  // Depois de salvar/cancelar, a janela mostra o passo da agenda do sistema
  // em vez de fechar direto: salvar oferece criar o evento; cancelar avisa
  // que um evento já criado continua na agenda (o app não apaga eventos).
  const [doneStep, setDoneStep] = React.useState<null | { kind: 'saved'; until: string } | { kind: 'cancelled' }>(null);
  const [isAddingToCalendar, setIsAddingToCalendar] = React.useState(false);

  const freezeBlocker = extraTermFreezeBlocker(loan);
  const freezePreview = calculateExtraTermFreezePreview(loan);
  // Já congelado e mantendo o congelamento: o valor fotografado não muda ao
  // só trocar a data; a prévia de hoje só vale para um congelamento novo.
  const keepingFreeze = current.active && current.freeze && freeze;
  const shownFrozenAmount = keepingFreeze && current.frozenAmount != null
    ? current.frozenAmount
    : freezePreview;

  const submit = async () => {
    setError('');
    if (!until || until < today) {
      setError('Escolha uma data de hoje em diante.');
      return;
    }
    if (freeze && freezeBlocker) {
      setError(freezeBlocker);
      return;
    }
    setIsSaving(true);
    try {
      await extraTermService.set(loan, { until, freeze, note });
      await onSaved();
      setDoneStep({ kind: 'saved', until });
    } catch (reason: any) {
      setError(serverErrorMessage(reason, 'Não foi possível salvar o prazo extra. Tente novamente.'));
    } finally {
      setIsSaving(false);
    }
  };

  const cancelTerm = async () => {
    setIsSaving(true);
    setError('');
    try {
      await extraTermService.cancel(loan, 'Cancelado pelo operador');
      await onSaved();
      setDoneStep({ kind: 'cancelled' });
    } catch (reason: any) {
      setError(serverErrorMessage(reason, 'Não foi possível cancelar o prazo extra.'));
    } finally {
      setIsSaving(false);
    }
  };

  const addToCalendar = async () => {
    if (!doneStep || doneStep.kind !== 'saved') return;
    setIsAddingToCalendar(true);
    setError('');
    try {
      const amount = freeze ? shownFrozenAmount : Number((loan as any).totalDebt || 0);
      await addEventToSystemCalendar({
        title: `CapitalFlow: prazo extra vence — ${loan.debtorName}`,
        description: [
          `Fim do prazo extra do contrato #${String(loan.id).substring(0, 6)} de ${loan.debtorName}.`,
          amount > 0 ? `Valor em aberto: ${formatMoney(amount)}.` : '',
          freeze ? 'Valor congelado durante o prazo.' : 'Juros, multa e mora correram normalmente durante o prazo.',
          note ? `Observação: ${note}` : '',
        ].filter(Boolean).join('\n'),
        date: doneStep.until,
      });
      onClose();
    } catch (reason: any) {
      setError(serverErrorMessage(reason, 'Não foi possível abrir a agenda do sistema.'));
    } finally {
      setIsAddingToCalendar(false);
    }
  };

  if (doneStep) {
    const saved = doneStep.kind === 'saved';
    return (
      <Modal
        onClose={onClose}
        title="Prazo extra"
        icon={<CalendarClock size={22} />}
        size="lg"
        busy={isAddingToCalendar}
        variant="wallet"
        footerMode="custom"
        footer={(
          <div className="grid w-full min-w-0 gap-2">
            {saved && (
              <button
                type="button"
                onClick={addToCalendar}
                disabled={isAddingToCalendar}
                className={modalPrimaryActionClass}
              >
                {isAddingToCalendar ? 'Abrindo agenda…' : 'Adicionar à agenda do celular'}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              disabled={isAddingToCalendar}
              className="min-h-11 rounded-lg border border-slate-700 px-3 text-xs font-semibold text-slate-200 disabled:opacity-50"
            >
              {saved ? 'Agora não' : 'Fechar'}
            </button>
          </div>
        )}
      >
        <div className="space-y-3">
          <p className="text-sm text-slate-300">
            {saved
              ? `Prazo extra salvo até ${doneStep.until.split('-').reverse().join('/')}. Quer criar o lembrete na agenda do sistema para o dia do vencimento, às 9h?`
              : 'Prazo extra cancelado. Se você criou um evento na agenda do celular para este prazo, ele continua lá — apague manualmente se não quiser mais o lembrete.'}
          </p>
          {error && (
            <p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
              {error}
            </p>
          )}
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      onClose={onClose}
      guardUnsavedChanges
      title="Prazo extra"
      icon={<CalendarClock size={22} />}
      size="lg"
      busy={isSaving}
      variant="wallet"
      footerMode="custom"
      footer={(
        <div className="grid w-full min-w-0 gap-2">
          <ModalDisabledReason reason={!until ? 'Informe a data do prazo extra para salvar.' : until < today ? 'A data do prazo extra não pode ser anterior a hoje.' : freeze && freezeBlocker ? freezeBlocker : null} />
          <button
            type="button"
            onClick={submit}
            disabled={isSaving || !until || until < today || (freeze && !!freezeBlocker)}
            className={modalPrimaryActionClass}
          >
            {isSaving ? 'Salvando…' : current.active ? 'Salvar prazo extra' : 'Dar prazo extra'}
          </button>
          {current.active && (
            <button
              type="button"
              onClick={cancelTerm}
              disabled={isSaving}
              className="min-h-11 rounded-lg border border-rose-500/30 px-3 text-xs font-semibold text-rose-300 disabled:opacity-50"
            >
              Cancelar prazo extra
            </button>
          )}
        </div>
      )}
    >
      <div className="space-y-3">
        <p className="text-sm text-slate-300">
          O cliente ganha até a data combinada sem alertas nem cobrança.
          {current.active && current.until
            ? ` Prazo atual: até ${current.until.split('-').reverse().join('/')}${current.freeze ? ', com valor congelado' : ''}.`
            : ''}
        </p>

        <label className="block text-xs font-semibold text-slate-400">
          Prazo até
          <span className="relative mt-1 block">
            <input
              type="date"
              min={today}
              value={until}
              onChange={(event) => setUntil(event.target.value)}
              className="h-12 w-full min-w-0 appearance-none rounded-md border border-slate-700 bg-slate-950 px-3 pr-10 text-sm font-bold text-white outline-none [color-scheme:dark] focus:border-blue-500 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-0"
            />
            <Calendar size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-blue-400" />
          </span>
        </label>

        <button
          type="button"
          role="switch"
          aria-checked={freeze}
          disabled={!!freezeBlocker && !freeze}
          onClick={() => setFreeze((value) => !value)}
          className={`flex min-h-14 w-full items-center gap-3 rounded-xl border px-3 py-2 text-left transition-colors disabled:opacity-50 ${
            freeze ? 'border-sky-500/60 bg-sky-500/10' : 'border-slate-700 bg-slate-950 hover:border-slate-600'
          }`}
        >
          <span className={`grid h-5 w-5 shrink-0 place-items-center rounded border ${
            freeze ? 'border-sky-500 bg-sky-500 text-slate-950' : 'border-slate-600'
          }`}>
            {freeze && <Check size={13} strokeWidth={3} />}
          </span>
          <span className="min-w-0">
            <span className="flex items-center gap-1.5 text-sm font-black text-white">
              <Snowflake size={14} className="shrink-0 text-sky-400" /> Congelar tudo
            </span>
            <span className="block text-[11px] font-semibold text-slate-400">
              {freeze
                ? `Valor da concessão travado em ${formatMoney(shownFrozenAmount)} até a data.`
                : 'Desligado: juros, multa e mora continuam correndo normalmente.'}
            </span>
          </span>
        </button>

        {freeze && !freezeBlocker && (
          <section className="rounded-2xl border border-sky-500/30 bg-slate-950/65 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>{keepingFreeze ? 'Valor congelado na concessão' : 'Estimativa do valor a congelar'}</span>
              <strong className="text-base text-sky-300">{formatMoney(shownFrozenAmount)}</strong>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-400">
              É o total devido de hoje de todas as parcelas abertas, incluindo as futuras
              com juros integrais — não é quitação antecipada com desconto. O valor exato é
              confirmado ao salvar. Pagando até a data, o cliente quita por esse valor, sem
              novos encargos. Se o prazo vencer sem pagamento, juros, multa e mora são
              recalculados desde o vencimento original, como na condição de recebimento.
              Atenção: pagamento parcial durante o congelamento seguido de vencimento do
              prazo pode fazer parte dos encargos já pagos voltar no recálculo — confira o
              saldo antes de cobrar.
            </p>
          </section>
        )}
        {freezeBlocker && (
          <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
            {freezeBlocker}
          </p>
        )}
        {!freeze && (
          <p className="text-xs leading-relaxed text-slate-400">
            Sem congelar, nada muda no cálculo: o contrato só sai das listas de atraso e
            cobrança até a data. Vencido o prazo sem pagamento, ele volta a aparecer como
            atrasado automaticamente.
          </p>
        )}

        <textarea
          aria-label="Observação"
          placeholder="Observação (opcional)"
          maxLength={500}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          className="min-h-16 w-full rounded-lg border border-slate-700 bg-slate-950 p-2 text-sm text-white"
        />

        {error && (
          <p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
};
