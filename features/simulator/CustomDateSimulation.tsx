import React, {useState} from 'react';
import { CalendarClock } from 'lucide-react';
import { formatMoney } from '../../utils/formatters';
const day = (s:string) => { const t=Date.parse(s+'T00:00:00Z'); return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===s?t:NaN; };
export function projectCustomDate(capital:number,monthly:number,start:string,end:string,extra:number,fine:number,mora:number){
 const days=(day(end)-day(start))/86400000;
 if(!Number.isInteger(days)||days<1||days>36500||capital<=0||[capital,monthly,extra,fine,mora].some(v=>!Number.isFinite(v)||v<0||v>1e9))return null;
 const round=(v:number)=>Math.round((v+Number.EPSILON)*100)/100;
 const base=round(capital*monthly/100*Math.min(days,30)/30);
 const additional=Math.max(0,days-30);
 const agreed=round(capital*extra/100*additional);
 const penalty=additional?round((capital+base)*fine/100):0;
 const late=round((capital+base)*mora/100*additional);
 return {days,additional,base,agreed,penalty,late,proportional:round(capital+capital*monthly/100*days/30),custom:round(capital+base+agreed),overdue:round(capital+base+penalty+late)};
}
export function CustomDateSimulation({start,capital,monthly,stealth}:{start:string;capital:number;monthly:number;stealth?:boolean}){
 const [end,setEnd]=useState('');
 const [extra,setExtra]=useState(0);
 const [fine,setFine]=useState(2);
 const [mora,setMora]=useState(0.1);
 const r=projectCustomDate(capital,monthly,start,end,extra,fine,mora);
 const money=(v:number)=>formatMoney(v,stealth);
 const input='w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-white';
 return <section className="my-4 rounded-2xl border border-slate-800 p-4">
 <h2 className="flex items-center gap-2 font-bold text-blue-400"><CalendarClock size={20}/> Comparar vencimento personalizado</h2>
 <p className="my-2 text-xs text-slate-400">Projeção de pagamento único, sem criar contrato. Prazo-base de 30 dias corridos; juros simples.</p>
 <label className="block text-xs">Data pretendida de pagamento<input className={input} type="date" value={end} min={start} onChange={e=>setEnd(e.target.value)}/></label>
 <div className="my-3 grid grid-cols-3 gap-2">
 {([{label:'Taxa extra (% ao dia)',value:extra,set:setExtra},{label:'Multa (%)',value:fine,set:setFine},{label:'Mora (% ao dia)',value:mora,set:setMora}]).map(x=><label key={x.label} className="text-xs">{x.label}<input className={input} type="number" min="0" step="0.01" value={x.value} onChange={e=>x.set(e.target.valueAsNumber)}/></label>)}
 </div>
 {r?<div className="space-y-2 text-sm"><p>{r.days} dias corridos · {r.additional} dias além do prazo-base</p>
 <p>Juros proporcionais: <strong>{money(r.proportional)}</strong></p>
 <p>Prazo acordado com taxa extra sobre o capital: <strong>{money(r.custom)}</strong> (adicional {money(r.agreed)})</p>
 <p>Atraso após vencimento de 30 dias: <strong>{money(r.overdue)}</strong> (multa {money(r.penalty)}; mora {money(r.late)})</p>
 <p className="text-xs text-slate-400">Multa e mora calculadas sobre capital mais juros do prazo-base, apenas no cenário de atraso. Taxas ilustrativas; valide os limites legais e contratuais.</p></div>:<p className="text-xs text-slate-400">Informe uma data posterior à contratação e valores válidos.</p>}
 </section>;
}
