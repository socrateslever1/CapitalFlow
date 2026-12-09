import React from 'react';
import { formatMoney } from '../../../../utils/formatters';

export const ExtratoCompositionSection = ({ dre }: { dre: any }) => (
  <div className="bg-slate-900 border border-slate-800 p-4 rounded-xl">
    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-4">
      Composição do resultado
    </h3>
    <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
      <div>
        <p className="text-xs text-slate-400">Juros recebidos</p>
        <p className="text-sm font-semibold tabular-nums text-white mt-0.5">{formatMoney(dre.interestReceived)}</p>
      </div>
      <div>
        <p className="text-xs text-slate-400">Multas recebidas</p>
        <p className="text-sm font-semibold tabular-nums text-white mt-0.5">{formatMoney(dre.lateFeeReceived)}</p>
      </div>
      <div>
        <p className="text-xs text-slate-400">Principal recuperado</p>
        <p className="text-sm font-semibold tabular-nums text-white mt-0.5">{formatMoney(dre.principalRecovered)}</p>
      </div>
      <div>
        <p className="text-xs text-slate-400">Aportes</p>
        <p className="text-sm font-semibold tabular-nums text-rose-400 mt-0.5">{formatMoney(dre.investment)}</p>
      </div>
      <div className="border-t border-slate-800 pt-2.5">
        <p className="text-xs text-slate-400">Resultado operacional</p>
        <p className="text-sm font-semibold tabular-nums text-emerald-400 mt-0.5">{formatMoney(dre.netResult)}</p>
      </div>
      <div className="border-t border-slate-800 pt-2.5">
        <p className="text-xs text-slate-400">Caixa líquido</p>
        <p className="text-sm font-semibold tabular-nums text-white mt-0.5">{formatMoney(dre.cashFlow)}</p>
      </div>
    </div>
  </div>
);
