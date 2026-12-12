import React, { useMemo, useState } from 'react';
import { CalendarClock, CalendarCheck, Clock3, AlertTriangle } from 'lucide-react';
import { formatMoney } from '../../utils/formatters';
import { formatBRDate } from '../../utils/dateHelpers';
import { addCivilDays, comparePaymentDates } from './dateProjection';

type Props = {
  principal: number;
  monthlyRate: number;
  startDate: string;
  finePercent: number;
  dailyInterestPercent: number;
  onFineChange: (value: number) => void;
  onDailyInterestChange: (value: number) => void;
  stealth?: boolean;
  onUseNegotiated: (date:string, days:number, capital:number, interest:number) => void;
};

export function PaymentDateComparison(props: Props) {
  const [paymentDate, setPaymentDate] = useState('');
  const [additionalDailyRate,setAdditionalDailyRate] = useState(0);
  const effectiveDate = paymentDate || (() => { try { return addCivilDays(props.startDate,40); } catch { return ''; } })();
  const result = useMemo(() => {
    try { return comparePaymentDates({ principal:props.principal, monthlyRate:props.monthlyRate,
      startDate:props.startDate, paymentDate:effectiveDate, finePercent:props.finePercent,
      dailyInterestPercent:props.dailyInterestPercent, additionalDailyRate }); } catch { return null; }
  }, [props.principal, props.monthlyRate, props.startDate, effectiveDate, props.finePercent, props.dailyInterestPercent, additionalDailyRate]);
  const money = (value: number) => formatMoney(value,props.stealth);
  const field = 'min-h-11 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 text-sm text-white';
  return <section className="mt-4 rounded-2xl border border-slate-800 bg-slate-900/40 p-4 sm:p-5" aria-label="Comparação por data de pagamento">
    <h2 className="flex items-center gap-2 text-sm font-bold text-blue-400"><CalendarClock size={18}/> Comparar pagamento por data</h2>
    <p className="mt-1 text-xs text-slate-400">Simulação de parcela única com base de 30 dias. Escolha uma condição negociada para preencher o contrato; nenhum recebimento será registrado.</p>
    <div className="mt-4 grid gap-3 sm:grid-cols-2">
      <label className="grid gap-1 text-xs text-slate-300">Data pretendida<input type="date" value={effectiveDate} onChange={e=>setPaymentDate(e.target.value)} className={field}/></label>
      <label className="grid gap-1 text-xs text-slate-300">Multa contratual (%)<input type="number" min="0" max="1000" step="0.01" value={props.finePercent} onChange={e=>props.onFineChange(e.target.value===''?0:Number(e.target.value))} className={field}/></label>
      <label className="grid gap-1 text-xs text-slate-300">Mora diária (%)<input type="number" min="0" max="1000" step="0.01" value={props.dailyInterestPercent} onChange={e=>props.onDailyInterestChange(e.target.value===''?0:Number(e.target.value))} className={field}/></label>
      <label className="grid gap-1 text-xs text-slate-300">Taxa diária adicional acordada (%)<input type="number" min="0" max="1000" step="0.01" value={additionalDailyRate} onChange={e=>setAdditionalDailyRate(e.target.value===''?0:Number(e.target.value))} className={field}/></label>
    </div>
    {!result ? <p role="alert" className="mt-3 text-xs text-amber-300">Informe capital, taxas e uma data posterior à liberação.</p> : <>
      <div className="my-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-300">
        <span>Prazo: <strong>{result.days} dias</strong></span><span>Dia 30: <strong>{formatBRDate(result.dueDate)}</strong></span><span>Excedentes: <strong>{result.extraDays}</strong></span>
      </div>
      <div className="grid gap-2 md:grid-cols-2">
        <article className="rounded-xl border border-slate-700 bg-slate-950 p-3">
          <h3 className="flex items-center gap-2 text-xs font-semibold text-slate-200"><CalendarCheck size={17} className="text-emerald-400"/> Prazo negociado</h3>
          <p className="mt-1 text-[11px] text-slate-400">Taxa fixa para todo o prazo; vencimento na data escolhida.</p>
          <p className="mt-3 text-lg font-bold text-white">{money(result.fixed.total)}</p>
          <p className="text-xs text-slate-400">Juros {money(result.fixed.interest)} · sem atraso</p>
          <button type="button" className="mt-3 min-h-10 rounded-lg border border-blue-500/50 px-3 text-xs font-semibold text-blue-300" onClick={()=>props.onUseNegotiated(effectiveDate,result.days,result.principal,result.fixed.interest)}>Usar no contrato</button>
        </article>
        <article className="rounded-xl border border-slate-700 bg-slate-950 p-3">
          <h3 className="flex items-center gap-2 text-xs font-semibold text-slate-200"><Clock3 size={17} className="text-blue-400"/> Juros proporcionais</h3>
          <p className="mt-1 text-[11px] text-slate-400">Taxa de 30 dias proporcional ao prazo total, sem encargos de atraso.</p>
          <p className="mt-3 text-lg font-bold text-white">{money(result.proportional.total)}</p>
          <p className="text-xs text-slate-400">Juros {money(result.proportional.interest)} · sem atraso</p>
          <button type="button" className="mt-3 min-h-10 rounded-lg border border-blue-500/50 px-3 text-xs font-semibold text-blue-300" onClick={()=>props.onUseNegotiated(effectiveDate,result.days,result.principal,result.proportional.interest)}>Usar no contrato</button>
        </article>
        <article className="rounded-xl border border-slate-700 bg-slate-950 p-3">
          <h3 className="flex items-center gap-2 text-xs font-semibold text-slate-200"><CalendarCheck size={17} className="text-emerald-400"/> Acerto com taxa adicional</h3>
          <p className="mt-1 text-[11px] text-slate-400">Juros proporcionais até 30 dias e taxa diária acordada sobre o capital nos dias seguintes.</p>
          <p className="mt-3 text-lg font-bold text-white">{money(result.agreed.total)}</p>
          <p className="text-xs text-slate-400">Juros {money(result.agreed.interest)} · sem atraso</p>
          <button type="button" className="mt-3 min-h-10 rounded-lg border border-blue-500/50 px-3 text-xs font-semibold text-blue-300" onClick={()=>props.onUseNegotiated(effectiveDate,result.days,result.principal,result.agreed.interest)}>Usar no contrato</button>
        </article>
        <article className="rounded-xl border border-slate-700 bg-slate-950 p-3">
          <h3 className="flex items-center gap-2 text-xs font-semibold text-slate-200"><AlertTriangle size={17} className="text-amber-400"/> Vencimento em 30 dias</h3>
          <p className="mt-1 text-[11px] text-slate-400">Quitação no vencimento ou depois, pela regra mensal vigente; sem desconto de antecipação.</p>
          <p className="mt-3 text-lg font-bold text-white">{money(result.overdue.total)}</p>
          <p className="text-xs text-slate-400">Juros {money(result.overdue.interest)} · multa {money(result.overdue.finePart)} · mora {money(result.overdue.moraPart)}</p>
        </article>
      </div>
      <p className="mt-3 text-[11px] text-slate-500">Projeções matemáticas, sem validação jurídica das taxas. A multa e a mora só são aplicáveis quando houver atraso efetivo e previsão válida.</p>
    </>}
  </section>;
}
