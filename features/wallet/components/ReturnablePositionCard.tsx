import React from 'react';
import { PrivateMoney, useFinancialPrivacy } from '../../../contexts/FinancialPrivacyContext';
import { formatMoney } from '../../../utils/formatters';
import type { ReturnablePosition } from '../domain/walletSpendingPeriod';

/**
 * Posição retornável (somente leitura): quanto saiu emprestado, quanto já
 * voltou e a diferença entre os dois. A operação da carteira não separa
 * principal de juros no retorno, então a diferença NÃO é rotulada como
 * saldo a receber nem como juros — é só saiu menos voltou.
 */
export function ReturnablePositionCard({ position, unavailable }: {
  position: ReturnablePosition;
  unavailable?: boolean;
}) {
  const privacyHidden = useFinancialPrivacy();
  if (!unavailable && !position.outCount && !position.returnedCount) return null;
  return <section aria-label="Posição retornável de clientes"
    className="min-w-0 rounded-xl border border-violet-900/60 bg-slate-900 p-4 sm:p-5">
    <h3 className="text-sm font-bold text-white sm:text-base">Emprestado a clientes · retornável</h3>
    <p className="mt-1 text-xs leading-relaxed text-slate-400">
      Empréstimo e capital que saíram da carteira e voltam com juros. Não é gasto pessoal
      e não entra no consumo, na reflexão nem no teto.
    </p>
    {unavailable
      ? <p role="status" className="mt-3 text-xs text-amber-200">
          Posição retornável indisponível agora — o restante da carteira carregou normalmente.
        </p>
      : privacyHidden
        ? <p className="mt-3 text-xs text-slate-400">Valores ocultos pelo modo privacidade.</p>
        : <>
            <dl className="mt-3 grid min-w-0 grid-cols-3 gap-2 text-center">
              <div className="min-w-0 rounded-lg border border-slate-800 bg-slate-950/60 p-2.5">
                <dt className="whitespace-nowrap text-[11px] text-slate-400">Saiu</dt>
                <dd className="mt-1 whitespace-nowrap text-[clamp(11px,3.4vw,16px)] font-bold tabular-nums text-violet-200">
                  <PrivateMoney value={formatMoney(position.outAmount)} />
                </dd>
              </div>
              <div className="min-w-0 rounded-lg border border-slate-800 bg-slate-950/60 p-2.5">
                <dt className="whitespace-nowrap text-[11px] text-slate-400">Já voltou</dt>
                <dd className="mt-1 whitespace-nowrap text-[clamp(11px,3.4vw,16px)] font-bold tabular-nums text-emerald-200">
                  <PrivateMoney value={formatMoney(position.returnedAmount)} />
                </dd>
              </div>
              <div className="min-w-0 rounded-lg border border-slate-800 bg-slate-950/60 p-2.5">
                <dt className="whitespace-nowrap text-[11px] text-slate-400">Diferença</dt>
                <dd className="mt-1 whitespace-nowrap text-[clamp(11px,3.4vw,16px)] font-bold tabular-nums text-white">
                  <PrivateMoney value={formatMoney(position.netAmount)} />
                </dd>
              </div>
            </dl>
            <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
              Já voltou é principal + juros juntos. A diferença (saiu − voltou) mistura principal
              ainda fora com juros já recebidos — não é o saldo
              exato a receber de cada contrato; esse fica na tela de contratos.
            </p>
          </>}
  </section>;
}
