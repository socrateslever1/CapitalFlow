import React, { forwardRef, type ReactNode } from 'react';
import { Pencil, Trash2, History, Settings2 } from 'lucide-react';
import { CreditorLogo } from './ServiceLogo';

export type CommitmentCardAction = {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  title?: string;
  describedBy?: string;
};

type Props = {
  creditor: string;
  description: string;
  creditorType?: 'PERSON' | 'COMPANY';
  amount: ReactNode;
  amountClass: string;
  detail?: ReactNode;
  secondary?: ReactNode;
  highlighted?: boolean;
  help?: { id: string; text: string };
  edit?: CommitmentCardAction;
  remove?: CommitmentCardAction;
  history?: CommitmentCardAction;
  primary?: CommitmentCardAction & { kind: 'pay' | 'manage' };
};

const iconActionClass =
  'flex min-h-11 min-w-11 items-center justify-center rounded-lg hover:bg-slate-800/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:opacity-50';

function IconAction({ action, icon, tone }: { action: CommitmentCardAction; icon: ReactNode; tone: string }) {
  return (
    <button
      type="button"
      aria-label={action.label}
      title={action.title || action.label}
      aria-describedby={action.describedBy}
      disabled={action.disabled}
      onClick={action.onClick}
      className={`${iconActionClass} ${tone}`}
    >
      {icon}
    </button>
  );
}

/** Estrutura visual compartilhada de compromissos; cada painel fornece os callbacks de domínio. */
export const CommitmentCard = forwardRef<HTMLElement, Props>(function CommitmentCard(
  {
    creditor,
    description,
    creditorType,
    amount,
    amountClass,
    detail,
    secondary,
    highlighted,
    help,
    edit,
    remove,
    history,
    primary,
  },
  ref,
) {
  return (
    <article
      ref={ref}
      className={`rounded-xl border bg-slate-900/85 px-3 py-2.5 transition-colors ${
        highlighted ? 'border-blue-400 ring-2 ring-blue-500/40' : 'border-slate-800/90 hover:border-slate-700/80'
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <CreditorLogo size="sm" name={creditor} description={description} type={creditorType} />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <strong className="truncate text-sm font-semibold text-white">{creditor}</strong>
              {secondary}
            </div>
            <span className="block truncate text-xs text-slate-400">{description}</span>
          </div>
        </div>
        <div className="max-w-[50%] shrink-0 text-right">
          <strong className={`block whitespace-nowrap text-sm font-bold tabular-nums sm:text-base ${amountClass}`}>
            {amount}
          </strong>
          {detail && <div className="text-[11px] text-slate-400">{detail}</div>}
        </div>
      </div>
      {(edit || remove || history || primary) && (
        <div className="mt-2 flex flex-wrap items-center gap-1 border-t border-slate-800 pt-1">
          {edit && <IconAction action={edit} tone="text-blue-300" icon={<Pencil size={17} aria-hidden="true" />} />}
          {remove && <IconAction action={remove} tone="text-rose-300" icon={<Trash2 size={17} aria-hidden="true" />} />}
          {history && (
            <IconAction action={history} tone="text-slate-300" icon={<History size={17} aria-hidden="true" />} />
          )}
          {primary && (
            <button
              type="button"
              aria-label={primary.label}
              title={primary.title || primary.label}
              disabled={primary.disabled}
              onClick={primary.onClick}
              className={
                primary.kind === 'pay'
                  ? 'ml-auto min-h-11 rounded-lg bg-emerald-700 px-4 text-xs font-bold text-white hover:bg-emerald-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 disabled:opacity-50'
                  : 'ml-auto flex min-h-11 min-w-11 items-center gap-1.5 rounded-lg border border-slate-700/80 px-3 text-xs font-semibold text-slate-200 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:opacity-50'
              }
            >
              {primary.kind === 'pay' ? 'Pagar' : <><Settings2 size={15} aria-hidden="true" />Gerenciar</>}
            </button>
          )}
        </div>
      )}
      {help && (
        <p id={help.id} className="mt-1 text-xs text-slate-400">
          {help.text}
        </p>
      )}
    </article>
  );
});
