import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, BellRing, ShieldAlert, Trash2 } from 'lucide-react';
import { WalletPageFrame } from '../components/WalletPageFrame';
import { useWalletSnapshot } from '../hooks/useWalletSnapshot';
import {
  BankNoticeReview, BankNoticeSuggestionCard, useBankNoticeVerdicts,
} from '../components/BankNoticeSuggestion';
import {
  bankNotificationsSupported, bindBankNotificationsProfile, clearBankNotices, dismissBankNotice,
  getBankNoticeStatus, listBankNotices, listenBankNotices, openBankNoticeSettings,
  setBankNoticeEnabled, setBankNoticePackages,
  type BankNoticeStatus, type CapturedBankNotice,
} from '../bankNotificationsBridge';

export const WalletBankNotificationsPage: React.FC<{
  userId: string; onNavigate: (path: string) => void;
}> = ({ userId, onNavigate }) => {
  const supported = bankNotificationsSupported();
  const [status, setStatus] = useState<BankNoticeStatus | null>(null);
  const [items, setItems] = useState<CapturedBankNotice[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(supported);
  const [error, setError] = useState('');
  const [review, setReview] = useState<CapturedBankNotice | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  // Fonte comum (Supabase): lançamento confirmado no SimpleCapital aparece
  // aqui e marca a sugestão como já lançada. Se a leitura falhar, as
  // sugestões seguem sem selo (nunca bloqueia conferir/lançar).
  const { data: snapshot, refresh: refreshSnapshot } = useWalletSnapshot();
  const verdicts = useBankNoticeVerdicts(items, snapshot);
  const lastSnapshotRefresh = useRef(0);
  const refresh = useCallback(async () => {
    if (!supported || !userId) return;
    const [current, pending] = await Promise.all([getBankNoticeStatus(), listBankNotices()]);
    setStatus(current); setItems(pending); setError('');
    // Frescor para enxergar lançamento do outro app, sem recarregar a
    // carteira inteira a cada foco da janela.
    if (Date.now() - lastSnapshotRefresh.current > 15_000) {
      lastSnapshotRefresh.current = Date.now();
      void refreshSnapshot().catch(() => undefined);
    }
  }, [supported, userId, refreshSnapshot]);

  useEffect(() => {
    if (!supported || !userId) { setLoading(false); return; }
    let active = true;
    void bindBankNotificationsProfile(userId)
      .then(() => refresh())
      .catch(() => { if (active) setError('Não foi possível iniciar o leitor de notificações.'); })
      .finally(() => { if (active) setLoading(false); });
    const update = () => { if (active) void refresh().catch(() => setError('Não foi possível consultar as notificações.')); };
    const onVisibility = () => { if (!document.hidden) update(); };
    window.addEventListener('focus', update);
    document.addEventListener('visibilitychange', onVisibility);
    let removeListener: (() => Promise<void>) | undefined;
    void listenBankNotices(update).then(remove => { if (active) removeListener = remove; else void remove(); });
    return () => {
      active = false;
      window.removeEventListener('focus', update);
      document.removeEventListener('visibilitychange', onVisibility);
      if (removeListener) void removeListener();
    };
  }, [supported, userId, refresh]);

  const operate = async (operation: () => Promise<void>) => {
    if (busy) return;
    setBusy(true); setError('');
    try { await operation(); await refresh(); }
    catch { setError('Não foi possível concluir esta ação. Verifique a permissão do Android.'); }
    finally { setBusy(false); }
  };
  const selected = useMemo(() => new Set(status?.packages || []), [status?.packages]);

  return <WalletPageFrame title="Notificações bancárias"
    description="Tudo que as fontes marcadas notificam cai neste radar como sugestão — nada lança sozinho. Na conferência, cada sugestão mostra se já existe lançamento igual, se é provável duplicidade de outra fonte ou se é nova."
    loading={loading} error={error}
    actions={<button type="button" onClick={() => onNavigate('visao-geral')}
      className="flex min-h-11 items-center gap-2 rounded-lg border border-slate-700 px-3 text-xs text-white">
      <ArrowLeft size={16}/> Voltar
    </button>}
    onRefresh={supported ? () => void operate(refresh) : undefined}>
    {!supported ? <section className="rounded-xl border border-slate-700 bg-slate-900 p-4 text-sm text-slate-300">
      A leitura de notificações de outros aplicativos está disponível somente no APK Android atualizado.
    </section> : <>
      {status && !status.permissionGranted && <section role="alert" className="rounded-xl border-2 border-amber-400 bg-amber-950/60 p-4">
        <p className="text-sm font-bold text-amber-100">⚠ Falta autorizar no Android</p>
        <p className="mt-1 text-xs leading-relaxed text-amber-200">Sem o acesso às notificações, o CapitalFlow não lê gasto nem recebimento. Toque no botão, escolha <strong>CapitalFlow</strong> na lista e ative <strong>Permitir acesso às notificações</strong>.</p>
        <button type="button" onClick={() => void operate(openBankNoticeSettings)}
          className="mt-3 min-h-12 w-full rounded-lg bg-amber-400 px-4 text-sm font-bold text-slate-950">
          Autorizar no Android agora
        </button>
      </section>}
      {status?.permissionGranted && !status.enabled && <section role="alert" className="rounded-xl border-2 border-amber-400 bg-amber-950/60 p-4">
        <p className="text-sm font-bold text-amber-100">⚠ Captura desligada</p>
        <p className="mt-1 text-xs leading-relaxed text-amber-200">O acesso está autorizado, mas a captura está desligada — por isso nada é detectado. Ligue aqui:</p>
        <button type="button" disabled={busy || !selected.size}
          onClick={() => void operate(() => setBankNoticeEnabled(true))}
          className="mt-3 min-h-12 w-full rounded-lg bg-amber-400 px-4 text-sm font-bold text-slate-950 disabled:opacity-50">
          Ligar captura de gastos e recebimentos
        </button>
        {!selected.size && <p className="mt-2 text-xs text-amber-200">Antes, marque pelo menos um banco abaixo.</p>}
      </section>}
      {status?.enabled && status.availableBanks.some(bank => !selected.has(bank.id)) && <section className="rounded-xl border border-blue-500/60 bg-blue-950/40 p-4">
        <p className="text-xs leading-relaxed text-blue-100">Bancos ainda <strong>não marcados</strong> não são lidos: {[...new Set(status.availableBanks.filter(bank => !selected.has(bank.id)).map(bank => bank.label))].join(', ')}. Marque abaixo os que você usa (ex.: Samsung Pay, RecargaPay).</p>
      </section>}
      <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900 p-4">
        <h3 className="flex items-center gap-2 font-semibold text-white"><ShieldAlert size={18} className="text-blue-400"/> Controle de acesso</h3>
        <p className="text-xs leading-relaxed text-slate-300">
          O Android solicita acesso às notificações do aparelho, mas o CapitalFlow processa somente
          aplicativos autorizados abaixo. A captura fica desativada até você habilitar.
          Mensagens de autenticação, senhas e notificações completas não são armazenadas.
        </p>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm text-slate-200">
            Acesso do Android: <strong>{status?.permissionGranted ? 'autorizado' : 'não autorizado'}</strong>
          </span>
          <button type="button" onClick={() => void operate(openBankNoticeSettings)}
            className="min-h-11 rounded-lg border border-blue-500 px-3 text-xs font-semibold text-blue-300">
            Configurar no Android
          </button>
        </div>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-slate-700 p-3 text-sm">
          <input type="checkbox" checked={status?.enabled || false} disabled={busy || !status || !selected.size}
            onChange={e => void operate(() => setBankNoticeEnabled(e.target.checked))}
            className="size-5 accent-blue-500"/>
          <span>Capturar gastos e recebimentos</span>
        </label>
        <fieldset className="space-y-2">
          <legend className="mb-2 text-xs font-semibold text-slate-300">Bancos autorizados</legend>
          {[...new Map((status?.availableBanks || []).map(bank => [bank.label,
            (status?.availableBanks || []).filter(item => item.label === bank.label).map(item => item.id)])).entries()]
            .map(([label, ids]) => <label key={label}
            className="flex min-h-11 items-center gap-3 rounded-lg border border-slate-800 px-3 text-sm text-white">
            <input type="checkbox" checked={ids.some(id => selected.has(id))} disabled={busy}
              onChange={event => void operate(() => setBankNoticePackages(event.target.checked
                ? [...new Set([...selected, ...ids])] : [...selected].filter(pkg => !ids.includes(pkg))))}
              className="size-5 accent-blue-500"/>
            {label}
          </label>)}
        </fieldset>
        {status?.permissionGranted && selected.size > 0 && !status.enabled && <p className="text-xs font-semibold text-amber-200">
          Bancos marcados, mas a captura está desligada — ative “Capturar gastos e recebimentos” acima para detectar.
        </p>}
        {!status?.permissionGranted && <p className="text-xs text-amber-200">
          O leitor só poderá funcionar após a autorização manual nas configurações do Android.
        </p>}
      </section>

      <section className="space-y-3 rounded-xl border border-slate-800 bg-slate-900 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 font-semibold text-white">
            <BellRing size={18} className="text-blue-400"/> No radar — para conferir ({items.length})
          </h3>
          <button type="button" disabled={!items.length || busy}
            onClick={() => {
              if (!confirmClear) { setConfirmClear(true); return; }
              void operate(clearBankNotices).then(() => setConfirmClear(false));
            }}
            className="flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-xs text-slate-400 disabled:opacity-40">
            <Trash2 size={14}/>{confirmClear ? 'Confirmar limpeza' : 'Limpar sugestões'}
          </button>
        </div>
        {!items.length && <p className="rounded-lg bg-slate-950/70 px-3 py-5 text-center text-sm text-slate-400">
          Nenhum gasto ou recebimento identificado ainda. Novas notificações dos bancos marcados aparecerão aqui.
        </p>}
        {items.map(item => <BankNoticeSuggestionCard key={item.id} item={item}
          verdict={verdicts.get(item.id) || { duplicate: null, cross: null }}
          busy={busy} onReview={setReview}
          onDismiss={entry => void operate(() => dismissBankNotice(entry.id))}/>)}
        <p className="text-[11px] leading-relaxed text-slate-400">
          O conteúdo completo das notificações não é enviado à IA nem ao servidor.
          Só valor, banco, horário e, quando a notificação traz, final do cartão e
          estabelecimento ficam cifrados no aparelho por até 72 horas, com limite de 40.
        </p>
      </section>
      {review && <BankNoticeReview key={review.id} item={review} onClose={() => setReview(null)}
        onRecorded={async () => { await refresh(); setReview(null); }}/>}
    </>}
  </WalletPageFrame>;
};
