import React, { useCallback, useEffect, useRef, useState } from 'react';
import { PiggyBank, Plus } from 'lucide-react';
import { PrivateMoney, useFinancialPrivacy } from '../../../contexts/FinancialPrivacyContext';
import { formatMoney } from '../../../utils/formatters';
import { generateUUID } from '../../../utils/generators';
import { parseAgreementMoney } from '../../agreements/logic/agreementInputs';
import { savingsGoalsService, savingsProgress, type SavingsGoal } from '../services/savingsGoalsService';
import type { PersonalWalletAccount } from '../../../services/personalWallet.service';
import { serverErrorMessage } from '../../../i18n';

const fieldClass = 'h-10 w-full min-w-0 rounded-lg border border-slate-700/70 bg-slate-950/60 px-2.5 text-sm font-semibold text-slate-100 outline-none transition-colors focus:border-blue-400';

/** Cofrinho: metas de poupança. Guardar/retirar move conta ↔ meta, sem virar gasto/receita. */
export function SavingsGoalsSection({ accounts }: { accounts: PersonalWalletAccount[] }) {
  const [goals, setGoals] = useState<SavingsGoal[] | null | undefined>(undefined);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const [moveGoalId, setMoveGoalId] = useState<string | null>(null);
  const [moveKind, setMoveKind] = useState<'DEPOSIT' | 'WITHDRAW'>('DEPOSIT');
  const [moveAmount, setMoveAmount] = useState('');
  const [moveAccountId, setMoveAccountId] = useState('');
  const requestRef = useRef<string | null>(null);
  const hidden = useFinancialPrivacy();

  const load = useCallback(async () => {
    try { setGoals(await savingsGoalsService.list()); }
    catch (reason) { setError(serverErrorMessage(reason, 'Não foi possível carregar o cofrinho.')); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!moveAccountId && accounts.length) setMoveAccountId(accounts[0].id);
  }, [accounts, moveAccountId]);

  if (goals === null) {
    return <section aria-label="Cofrinho" className="min-w-0 rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
      <h3 className="flex items-center gap-2 text-sm sm:text-base font-bold text-white">
        <PiggyBank size={17} className="text-emerald-300" aria-hidden="true" /> Cofrinho
      </h3>
      <p className="mt-2 text-xs text-slate-400">As metas de poupança ainda não estão disponíveis nesta versão. A carteira segue normal.</p>
    </section>;
  }

  const totalSaved = (goals || []).reduce((sum, goal) => sum + Number(goal.saved_amount || 0), 0);
  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true); setError('');
    try {
      await action();
      requestRef.current = null;
      await load();
      window.dispatchEvent(new Event('capitalflow:wallet-updated'));
    } catch (reason) {
      setError(serverErrorMessage(reason, 'Não foi possível concluir. Confira antes de tentar de novo.'));
    } finally { setBusy(false); }
  };
  const create = () => {
    const amount = parseAgreementMoney(target);
    if (!name.trim() || amount === null || amount <= 0) { setError('Informe o nome da meta e o alvo, por exemplo 1.000,00.'); return; }
    if (!requestRef.current) requestRef.current = generateUUID();
    void run(async () => {
      await savingsGoalsService.create(name, amount, requestRef.current!);
      setName(''); setTarget(''); setCreating(false);
    });
  };
  const move = (goal: SavingsGoal) => {
    const amount = parseAgreementMoney(moveAmount);
    if (amount === null || amount <= 0 || !moveAccountId) { setError('Informe o valor e a conta, por exemplo 100,00.'); return; }
    if (!requestRef.current) requestRef.current = generateUUID();
    void run(async () => {
      await savingsGoalsService.move(goal.id, moveAccountId, moveKind, amount, requestRef.current!);
      setMoveAmount(''); setMoveGoalId(null);
    });
  };

  return <section aria-label="Cofrinho" className="min-w-0 rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
      <h3 className="flex items-center gap-2 text-sm sm:text-base font-bold text-white">
        <PiggyBank size={17} className="text-emerald-300" aria-hidden="true" /> Cofrinho
      </h3>
      <button type="button" disabled={busy} onClick={() => { setCreating(value => !value); setError(''); }}
        className="flex min-h-9 items-center gap-1 rounded-lg border border-slate-700 px-2.5 text-xs font-semibold text-blue-200 transition-colors hover:bg-slate-800 disabled:opacity-50">
        <Plus size={14} aria-hidden="true" /> Nova meta
      </button>
    </div>
    <p className="mt-1 text-xs text-slate-400">
      Guardado nas metas: <strong className="tabular-nums text-emerald-300"><PrivateMoney value={formatMoney(totalSaved)} /></strong>.
      Guardar não é gasto e retirar não é receita — o total da carteira não muda.
    </p>
    {error && <p role="alert" className="mt-2 rounded-lg border border-rose-800/60 bg-rose-950/30 px-3 py-2 text-xs text-rose-100">{error}</p>}
    {creating && <div className="mt-3 grid min-w-0 gap-2 sm:grid-cols-[minmax(0,1fr)_8rem_auto]">
      <input aria-label="Nome da meta" placeholder="Nome da meta (ex.: Viagem)" value={name}
        onChange={event => setName(event.target.value)} className={fieldClass} maxLength={120} />
      <input aria-label="Valor alvo" placeholder="Alvo: 1.000,00" inputMode="decimal" value={target}
        onChange={event => setTarget(event.target.value)} className={fieldClass} />
      <button type="button" disabled={busy} onClick={create}
        className="min-h-10 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-blue-500 disabled:opacity-50">
        {busy ? 'Salvando…' : 'Criar meta'}
      </button>
    </div>}
    {goals === undefined ? <p role="status" className="mt-3 text-xs text-slate-400">Carregando metas…</p>
      : goals.length === 0 ? <p className="mt-3 rounded-lg border border-dashed border-slate-700 p-3 text-center text-xs text-slate-300">
          Nenhuma meta ainda. Crie a primeira e guarde um pouco de cada conta.
        </p>
      : <ul className="mt-3 space-y-3">
          {goals.map(goal => {
            const progress = savingsProgress(goal);
            const open = moveGoalId === goal.id;
            return <li key={goal.id} className="min-w-0 rounded-lg border border-slate-800 bg-slate-950/50 p-3">
              <div className="flex min-w-0 items-baseline justify-between gap-2">
                <strong className="min-w-0 truncate text-sm text-slate-100">{goal.name}</strong>
                <span className="shrink-0 text-xs tabular-nums text-slate-300">
                  <PrivateMoney value={formatMoney(progress.saved)} /> de <PrivateMoney value={formatMoney(progress.target)} />
                </span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-800" role="progressbar"
                aria-valuenow={hidden ? undefined : progress.percent} aria-valuemin={0} aria-valuemax={100}
                aria-label={`Progresso de ${goal.name}`}>
                <div className={`h-full rounded-full ${progress.reached ? 'bg-emerald-400' : 'bg-blue-500'}`}
                  style={{ width: `${hidden ? 0 : progress.percent}%` }} />
              </div>
              <div className="mt-1.5 flex min-w-0 flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                <span>{progress.reached ? 'Meta alcançada' : <>Faltam <PrivateMoney value={formatMoney(progress.remaining)} />{hidden ? '' : ` · ${progress.percent}%`}</>}</span>
                <span className="flex gap-1.5">
                  <button type="button" disabled={busy || !accounts.length}
                    onClick={() => { setMoveGoalId(open && moveKind === 'DEPOSIT' ? null : goal.id); setMoveKind('DEPOSIT'); setError(''); requestRef.current = null; }}
                    className="min-h-9 rounded-md border border-emerald-700/60 px-2.5 font-semibold text-emerald-200 transition-colors hover:bg-emerald-900/30 disabled:opacity-50">Guardar</button>
                  <button type="button" disabled={busy || !accounts.length || progress.saved <= 0}
                    onClick={() => { setMoveGoalId(open && moveKind === 'WITHDRAW' ? null : goal.id); setMoveKind('WITHDRAW'); setError(''); requestRef.current = null; }}
                    className="min-h-9 rounded-md border border-slate-700 px-2.5 font-semibold text-slate-200 transition-colors hover:bg-slate-800 disabled:opacity-50">Retirar</button>
                  {progress.saved <= 0 && <button type="button" disabled={busy}
                    onClick={() => void run(() => savingsGoalsService.archive(goal.id))}
                    className="min-h-9 rounded-md px-2 font-semibold text-slate-400 transition-colors hover:text-rose-300 disabled:opacity-50">Arquivar</button>}
                </span>
              </div>
              {open && <div className="mt-2 grid min-w-0 gap-2 sm:grid-cols-[8rem_minmax(0,1fr)_auto]">
                <input aria-label={moveKind === 'DEPOSIT' ? 'Valor a guardar' : 'Valor a retirar'} placeholder="100,00"
                  inputMode="decimal" value={moveAmount} onChange={event => setMoveAmount(event.target.value)} className={fieldClass} />
                <select aria-label="Conta" value={moveAccountId} onChange={event => setMoveAccountId(event.target.value)} className={fieldClass}>
                  {accounts.map(account => <option key={account.id} value={account.id}>
                    {account.nickname} · {formatMoney(Number(account.balance || 0))}
                  </option>)}
                </select>
                <button type="button" disabled={busy} onClick={() => move(goal)}
                  className="min-h-10 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-blue-500 disabled:opacity-50">
                  {busy ? 'Salvando…' : moveKind === 'DEPOSIT' ? 'Guardar agora' : 'Retirar agora'}
                </button>
              </div>}
            </li>;
          })}
        </ul>}
    {!accounts.length && goals && goals.length > 0 && <p className="mt-2 text-xs text-amber-200">Crie uma conta na carteira para guardar ou retirar.</p>}
  </section>;
}
