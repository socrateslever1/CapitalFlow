import React, { useMemo, useState } from 'react';
import { CalendarClock, Check, ArrowRight, AlertTriangle } from 'lucide-react';
import { formatMoney } from '../../utils/formatters';
import { formatBRDate } from '../../utils/dateHelpers';
import { addCivilDays, comparePaymentDates } from './dateProjection';
import { useNumericDraft } from './useNumericDraft';
import { numericDraftValue } from './numericDraft';

type Props = {
  principal: number;
  monthlyRate: number;
  startDate: string;
  initialPaymentDate?: string;
  finePercent: string;
  dailyInterestPercent: string;
  onFineChange: (value: string) => void;
  onDailyInterestChange: (value: string) => void;
  onUseNegotiated: (date: string, days: number, capital: number, interest: number) => void;
  stealth?: boolean;
};
type Scenario = 'fixed' | 'proportional' | 'agreed';

export function PaymentDateComparison(props: Props) {
  const [paymentDate, setPaymentDate] = useState('');
  const [additionalDailyRate, , additionalDailyRateDraft, changeAdditionalDailyRateDraft] = useNumericDraft();
  const [scenario, setScenario] = useState<Scenario>('proportional');
  const effectiveDate = paymentDate || props.initialPaymentDate || (() => {
    try { return addCivilDays(props.startDate, 40); } catch { return ''; }
  })();
  const result = useMemo(() => {
    try {
      return comparePaymentDates({
        principal: props.principal, monthlyRate: props.monthlyRate,
        startDate: props.startDate, paymentDate: effectiveDate,
        finePercent: numericDraftValue(props.finePercent), dailyInterestPercent: numericDraftValue(props.dailyInterestPercent),
        additionalDailyRate,
      });
    } catch { return null; }
  }, [props.principal, props.monthlyRate, props.startDate, effectiveDate, props.finePercent, props.dailyInterestPercent, additionalDailyRate]);
  const money = (value: number) => formatMoney(value, props.stealth);
  const field = 'min-h-11 min-w-0 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 text-base text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-400';
  const choices: { key: Scenario; label: string; description: string }[] = [
    {key:'fixed',label:'Taxa fixa',description:'Mesmos juros para todo o prazo'},
    {key:'proportional',label:'Juros proporcionais',description:'Taxa de 30 dias proporcional ao período'},
    {key:'agreed',label:'Acerto com taxa adicional',description:'Até 30 dias + taxa diária combinada'},
  ];
  return <section className="mt-4 min-w-0 rounded-xl border border-slate-800 bg-slate-900/40 p-3 sm:p-5" aria-label="Comparação por data de pagamento">
    <h2 className="flex items-center gap-2 text-base font-semibold text-slate-100"><CalendarClock size={18} className="text-blue-400"/> Vencimento personalizado</h2>
    <p className="mt-1 text-xs leading-relaxed text-slate-400">Compare o prazo negociado com o pagamento após o vencimento original.</p>
    <div className="mt-4 grid gap-3 sm:grid-cols-2">
      <label className="grid min-w-0 gap-1.5 text-xs font-medium text-slate-300">Data de pagamento<input type="date" value={effectiveDate} onChange={e=>setPaymentDate(e.target.value)} className={field}/></label>
      <label className="grid min-w-0 gap-1.5 text-xs font-medium text-slate-300">Taxa adicional (% ao dia)<input type="text" inputMode="decimal" value={additionalDailyRateDraft} onChange={e=>changeAdditionalDailyRateDraft(e.target.value)} className={field}/></label>
      <label className="grid min-w-0 gap-1.5 text-xs font-medium text-slate-300">Multa (%)<input type="text" inputMode="decimal" value={props.finePercent} onChange={e=>props.onFineChange(e.target.value)} className={field}/></label>
      <label className="grid min-w-0 gap-1.5 text-xs font-medium text-slate-300">Mora (% ao dia)<input type="text" inputMode="decimal" value={props.dailyInterestPercent} onChange={e=>props.onDailyInterestChange(e.target.value)} className={field}/></label>
    </div>
    {!result ? <p role="alert" className="mt-3 text-sm text-amber-300">Confira o capital, as taxas e a data de pagamento.</p> : <>
      <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 border-y border-slate-800 py-3 text-xs text-slate-400">
        <span>Prazo <strong className="text-slate-100">{result.days} dias</strong></span><span>Dia 30 <strong className="text-slate-100">{formatBRDate(result.dueDate)}</strong></span><span>Excedentes <strong className="text-slate-100">{result.extraDays}</strong></span>
      </div>
      <fieldset className="mt-4 min-w-0">
        <legend className="mb-1 text-sm font-semibold text-slate-100">Condições negociadas</legend>
        <div className="divide-y divide-slate-800">
          {choices.map(choice=>{
            const selected = scenario===choice.key;
            return <label key={choice.key} className="flex min-h-16 cursor-pointer touch-manipulation items-center gap-3 py-2.5 active:bg-slate-800/40">
              <input type="radio" name="payment-date-scenario" value={choice.key} checked={selected} onChange={()=>setScenario(choice.key)} className="peer sr-only"/>
              <span aria-hidden="true" className={'grid size-5 shrink-0 place-items-center rounded-full border peer-focus-visible:ring-2 peer-focus-visible:ring-blue-400 '+(selected?'border-blue-400 bg-blue-500/20 text-blue-300':'border-slate-600')}>{selected&&<Check size={13}/>}</span>
              <span className="min-w-0 flex-1"><span className="block text-sm font-medium text-slate-100">{choice.label}</span><span className="block text-xs leading-relaxed text-slate-400">{choice.description}</span></span>
              <span className="shrink-0 text-right text-sm font-semibold tabular-nums text-slate-100">{money(result[choice.key].total)}<span className="mt-0.5 block text-xs font-normal text-slate-400">Juros {money(result[choice.key].interest)}</span></span>
            </label>;
          })}
        </div>
      </fieldset>
      <div className="mt-3 border-t border-slate-800 pt-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2"><h3 className="flex items-center gap-2 text-sm font-medium text-slate-200"><AlertTriangle size={16} className="text-amber-400"/> {result.extraDays > 0 ? 'Após o vencimento original' : 'No vencimento original'}</h3><strong className="text-sm tabular-nums text-slate-100">{money(result.overdue.total)}</strong></div>
        <p className="mt-1 text-xs leading-relaxed text-slate-400">Juros {money(result.overdue.interest)} · multa {money(result.overdue.finePart)} · mora {money(result.overdue.moraPart)}</p>
        <p className="mt-1 text-xs leading-relaxed text-slate-400">{result.extraDays > 0 ? 'Atraso é apenas uma projeção comparativa, não uma condição contratual nova.' : 'Esta referência mantém os juros do ciclo original de 30 dias.'}</p>
      </div>
      <button type="button" onClick={()=>props.onUseNegotiated(effectiveDate,result.days,result.principal,result[scenario].interest)} className="mt-4 flex min-h-11 w-full touch-manipulation items-center justify-center gap-2 rounded-lg bg-blue-600 px-3 text-sm font-semibold text-white active:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-400">Aplicar condição ao contrato <ArrowRight size={16}/></button>
      <p className="mt-2 text-xs leading-relaxed text-slate-400">A multa e a mora dependem de atraso efetivo e previsão válida. Os cálculos não validam juridicamente as taxas.</p>
    </>}
  </section>;
}
