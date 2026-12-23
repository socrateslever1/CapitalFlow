import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, BellRing, CheckCircle2, ShieldAlert, Trash2, X } from 'lucide-react';
import { PrivateMoney } from '../../../contexts/FinancialPrivacyContext';
import { formatMoney } from '../../../utils/formatters';
import QuickExpenseModal from '../components/QuickExpenseModal';
import { QuickIncomeModal } from '../components/QuickIncomeModal';
import { BANK_NOTICE_ACCOUNT_SUFFIX } from '../domain/bankNoticeDuplicates';
import { useWalletSnapshot } from '../hooks/useWalletSnapshot';
import { WalletPageFrame } from '../components/WalletPageFrame';
import { businessDateInManaus } from '../../../utils/businessDate';
import {
  bankNotificationsSupported, bindBankNotificationsProfile, clearBankNotices, dismissBankNotice,
  getBankNoticeStatus, listBankNotices, listenBankNotices, openBankNoticeSettings,
  setBankNoticeEnabled, setBankNoticePackages,
  type BankNoticeStatus, type CapturedBankNotice,
} from '../bankNotificationsBridge';
import {
  bankNoticeOriginNote, collectExistingWalletEntries, findBankNoticeDuplicate, findCrossSourceDuplicate,
} from '../domain/bankNoticeDuplicates';

const notificationRequestId = (id: string) => {
  const hex = id.slice(0, 32);
  return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-4' + hex.slice(13, 16) +
    '-a' + hex.slice(17, 20) + '-' + hex.slice(20, 32);
};

const localIsoDate = (timestamp: number): string => businessDateInManaus(new Date(timestamp));

const ReviewNotification: React.FC<{
  item: CapturedBankNotice; onClose: () => void; onRecorded: () => Promise<void>;
}> = ({ item, onClose, onRecorded }) => {
  const { data, loading, error, refresh } = useWalletSnapshot();
  if (loading) return <div role="status" className="fixed inset-0 z-[2200] grid place-items-center bg-slate-950/85 text-white">
    Preparando conferência...
  </div>;
  if (!data || error) return <div role="alert" className="fixed inset-0 z-[2200] grid place-items-center bg-slate-950/90 p-4">
    <div className="w-full max-w-sm rounded-xl bg-slate-900 p-4 text-sm text-rose-200">
      Não foi possível carregar as contas e cartões.
      <div className="mt-3 flex gap-2">
        <button type="button" className="rounded-lg border border-slate-600 px-4 py-2" onClick={onClose}>Fechar</button>
        <button type="button" className="rounded-lg bg-blue-600 px-4 py-2 text-white" onClick={() => void refresh()}>Tentar novamente</button>
      </div>
    </div>
  </div>;
  if (item.direction === 'IN') return <QuickIncomeModal
    key={item.id}
    notificationPrefill={{
      amountCents: item.cents,
      description: (item.merchant || 'Recebimento identificado por notificação do ' + item.institution)
        + ' ' + BANK_NOTICE_ACCOUNT_SUFFIX,
      date: localIsoDate(item.at),
      requestId: notificationRequestId(item.id),
      institution: item.institution,
      cardLastFour: item.cardLastFour,
    }}
    onClose={onClose}
    onSaved={async () => { await dismissBankNotice(item.id); await onRecorded(); }}
  />;
  return <QuickExpenseModal
    key={item.id} accounts={data.accounts} cards={data.cards}
    initialMode={item.mode} requireExplicitDestination
    notificationPrefill={{
      amountCents: item.cents,
      description: item.merchant
        || 'Despesa identificada por notificação do ' + item.institution,
      date: localIsoDate(item.at),
      requestId: notificationRequestId(item.id),
      originNote: bankNoticeOriginNote(item.institution),
      category: ['Uber', '99 (corridas)'].includes(item.institution) ? 'Transporte' : undefined,
    }}
    onClose={onClose}
    onSaved={async () => {
      // The existing form alone is responsible for a confirmed, idempotent financial write.
      await dismissBankNotice(item.id);
      await onRecorded();
    }}
  />;
};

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
  const existingEntries = useMemo(
    () => (snapshot ? collectExistingWalletEntries(snapshot) : []), [snapshot]);
  const duplicates = useMemo(() => new Map(items.map(item => [
    item.id, findBankNoticeDuplicate(item, existingEntries),
  ])), [items, existingEntries]);
  // Mesma compra notificada por duas fontes (ex.: Bradesco + Samsung Pay).
  const crossDuplicates = useMemo(() => new Map(items.map(item => [
    item.id, findCrossSourceDuplicate(item, items),
  ])), [items]);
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
  const datetime = (timestamp: number) => new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
  }).format(new Date(timestamp));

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
        {items.map(item => {
          const duplicate = duplicates.get(item.id);
          const cross = !duplicate ? crossDuplicates.get(item.id) : null;
          return <article key={item.id} className="rounded-xl border border-slate-700 bg-slate-950 p-3">
          <div className="flex min-w-0 items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-white">
                {item.merchant || item.institution}
                {duplicate && <span className="ml-2 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-300">Já existe lançamento igual</span>}
                {cross && <span className="ml-2 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-300">Provável duplicidade</span>}
                {!duplicate && !cross && <span className="ml-2 rounded-full bg-blue-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-blue-300">Novo</span>}
              </p>
              <p className="text-xs text-slate-400">{item.institution} · {datetime(item.at)} · {item.direction === 'IN' ? 'Possível recebimento' : item.mode === 'CARD' ? 'Possível compra no cartão' : 'Possível débito ou Pix'}{item.cardLastFour ? ` final ${item.cardLastFour}` : ''}</p>
            </div>
            <strong className="shrink-0 text-sm text-white"><PrivateMoney value={formatMoney(item.cents / 100)}/></strong>
          </div>
          {duplicate ? <>
            <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-relaxed text-emerald-200">
              <CheckCircle2 size={14} className="mt-px shrink-0"/>
              <span>
                Parece já lançado: <strong>{duplicate.entry.description}</strong>
                {' · '}<PrivateMoney value={formatMoney(duplicate.entry.amountCents / 100)}/>
                {' · '}{duplicate.entry.dateIso.split('-').reverse().join('/')}
                {' '}({duplicate.reasons.join(', ')}). Se foi outra compra igual, lance mesmo assim.
              </span>
            </p>
            <div className="mt-3 flex gap-2">
              <button type="button" disabled={busy}
                onClick={() => void operate(() => dismissBankNotice(item.id))}
                className="min-h-11 flex-1 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white">
                Vincular ao existente
              </button>
              <button type="button" onClick={() => setReview(item)}
                className="min-h-11 flex-1 rounded-lg border border-slate-600 px-3 text-xs font-semibold text-slate-200">
                Lançar mesmo assim
              </button>
            </div>
          </> : <>
            {cross
              ? <p className="mt-2 text-[11px] leading-relaxed text-amber-200">
                  Provável duplicidade: a mesma compra também foi notificada pelo <strong>{cross.institution}</strong> e está no radar. Confirme uma só — vincule esta à outra sugestão para não lançar duas vezes.
                </p>
              : <p className="mt-2 text-[11px] text-slate-300">Novo: nenhum lançamento igual encontrado. Confira no banco antes de registrar — a notificação não comprova o lançamento.</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={() => setReview(item)}
                className="min-h-11 flex-1 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white">
                Conferir e confirmar lançamento
              </button>
              {cross && <button type="button" disabled={busy}
                onClick={() => void operate(() => dismissBankNotice(item.id))}
                className="min-h-11 flex-1 rounded-lg border border-amber-500/60 px-3 text-xs font-semibold text-amber-200">
                Vincular à sugestão do {cross.institution}
              </button>}
              <button type="button" disabled={busy}
                onClick={() => void operate(() => dismissBankNotice(item.id))}
                className="min-h-11 rounded-lg border border-slate-700 px-3 text-xs text-slate-300">Ignorar</button>
            </div>
          </>}
        </article>;
        })}
        <p className="text-[11px] leading-relaxed text-slate-400">
          O conteúdo completo das notificações não é enviado à IA nem ao servidor.
          Só valor, banco, horário e, quando a notificação traz, final do cartão e
          estabelecimento ficam cifrados no aparelho por até 72 horas, com limite de 40.
        </p>
      </section>
      {review && <ReviewNotification key={review.id} item={review} onClose={() => setReview(null)}
        onRecorded={async () => { await refresh(); setReview(null); }}/>}
    </>}
  </WalletPageFrame>;
};
