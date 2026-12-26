import React from 'react';
import { ARCHIVE_REASONS, creditImpactFromArchive, type ArchiveReason } from '../../domain/credit/archivePolicy';
import { SelectOptionList } from '../ui/SelectOptionList';

interface Props {
  reason: ArchiveReason | '';
  note: string;
  onReasonChange: (reason: ArchiveReason | '') => void;
  onNoteChange: (note: string) => void;
  /** Validação atual: aparece junto ao campo faltante, nunca só no botão apagado. */
  error?: string | null;
}
export const ArchiveReasonFields: React.FC<Props> = ({ reason, note, onReasonChange, onNoteChange, error }) => {
  const selected = ARCHIVE_REASONS.find(item => item.code === reason);
  const impact = creditImpactFromArchive(reason || null);
  return (
    <section className="space-y-3 rounded-xl border border-slate-700 bg-slate-950/60 p-4 text-left">
      <div>
        <span className="text-sm font-semibold text-slate-100">Motivo do arquivamento</span>
        <p className="mt-1 text-xs leading-relaxed text-slate-400">A classificação orienta a concessão de novos créditos. Não altera saldos, pagamentos ou parcelas.</p>
      </div>
      <SelectOptionList
        ariaLabel="Motivo do arquivamento"
        name="archive-reason"
        required
        value={reason}
        placeholder="Selecione um motivo"
        options={ARCHIVE_REASONS.map(item => ({
          value: item.code,
          label: item.label,
          subtitle: item.description,
        }))}
        onChange={value => onReasonChange(value as ArchiveReason | '')}
        error={!reason && error ? error : undefined}
      />
      {selected && <p className={`text-xs leading-relaxed ${impact === 'BLOCK' ? 'text-rose-300' : impact === 'REVIEW' ? 'text-amber-300' : 'text-emerald-300'}`}>{selected.description}</p>}
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor="archive-note" className="block text-xs font-semibold text-slate-200">
          Justificativa {reason === 'ADMINISTRATIVE' ? '(opcional)' : '(obrigatória, mínimo 10 caracteres)'}
        </label>
        <span aria-hidden="true" className="shrink-0 text-[11px] tabular-nums text-slate-500">{note.trim().length}/500</span>
      </div>
      <textarea id="archive-note" rows={3} maxLength={500} value={note}
        onChange={e => onNoteChange(e.target.value)}
        aria-invalid={Boolean(reason && error)}
        aria-describedby={reason && error ? 'archive-note-error' : undefined}
        placeholder="Descreva objetivamente os fatos que justificam o encerramento."
        className={`block min-h-24 w-full resize-y rounded-lg border bg-slate-900 p-3 text-sm text-white focus:outline-none ${reason && error ? 'border-rose-500 ring-1 ring-rose-500/50 focus:border-rose-400' : 'border-slate-600 focus:border-blue-400'}`} />
      {reason && error && <p id="archive-note-error" role="alert" className="text-xs font-medium leading-relaxed text-rose-300">{error}</p>}
    </section>
  );
};
