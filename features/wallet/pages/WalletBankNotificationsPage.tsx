import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { History, Settings2, ShieldAlert, Trash2 } from 'lucide-react';
import { WalletPageFrame } from '../components/WalletPageFrame';
import { useWalletSnapshot } from '../hooks/useWalletSnapshot';
import {
  BankNoticeList, BankNoticeReview, useBankNoticeVerdicts,
} from '../components/BankNoticeSuggestion';
import {
  acknowledgeBankNoticeNewSources,
  bankNotificationsSupported, bindBankNotificationsProfile, clearBankNotices,
  discardBankNotice, getBankNoticeStatus, listBankNoticeHistory, listBankNotices,
  listenBankNotices, openBankNoticeSettings, resolveBankNotice,
  setBankNoticeEnabled, setBankNoticePackages,
  type BankNoticeStatus, type CapturedBankNotice,
} from '../bankNotificationsBridge';
import {
  bankNoticeAutoSheetEnabledKey,
  normalizeBankNoticeStatus, parseBankNoticeAutoSheetEnabled,
  type BankNoticeStatus as NoticeState,
} from '../domain/bankNoticeReview';

/**
 * Radar de notificações (redesenho denso 25/12/2026): pendentes primeiro,
 * em linhas compactas agrupadas por dia (Hoje/Ontem/data, com total do
 * dia) — tocar na linha abre a conferência, ignorar/vincular são ações
 * secundárias de 48px; histórico recolhido só com tratados (confirmada/
 * ignorada/vinculada — pendente não se repete embaixo) no mesmo padrão;
 * configuração da seção por último (fontes monitoradas, captura e folha
 * automática). Persistência e ações intactas.
 */
export const WalletBankNotificationsPage: React.FC<{
  userId: string; onNavigate: (path: string) => void;
}> = ({ userId, onNavigate }) => {
  const supported = bankNotificationsSupported();
  const [status, setStatus] = useState<BankNoticeStatus | null>(null);
  const [items, setItems] = useState<CapturedBankNotice[]>([]);
  const [history, setHistory] = useState<CapturedBankNotice[]>([]);
  const [historyFilter, setHistoryFilter] = useState<NoticeState | 'ALL'>('ALL');
  const [configOpen, setConfigOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [autoSheetEnabled, setAutoSheetEnabled] = useState(true);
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
  const historyVerdicts = useBankNoticeVerdicts(history, snapshot);
  const lastSnapshotRefresh = useRef(0);
  const refresh = useCallback(async () => {
    if (!supported || !userId) return;
    const [current, pending, all] = await Promise.all([
      getBankNoticeStatus(), listBankNotices(), listBankNoticeHistory(),
    ]);
    setStatus(current); setItems(pending); setHistory(all); setError('');
    // Frescor para enxergar lançamento do outro app, sem recarregar a
    // carteira inteira a cada foco da janela.
    if (Date.now() - lastSnapshotRefresh.current > 15_000) {
      lastSnapshotRefresh.current = Date.now();
      void refreshSnapshot().catch(() => undefined);
    }
  }, [supported, userId, refreshSnapshot]);

  useEffect(() => {
    try {
      setAutoSheetEnabled(parseBankNoticeAutoSheetEnabled(
        window.localStorage.getItem(bankNoticeAutoSheetEnabledKey(userId))));
    } catch { setAutoSheetEnabled(true); }
  }, [userId]);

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
  // Histórico é só do que já foi tratado (confirmada/ignorada/vinculada):
  // pendente já aparece no radar acima e não se repete aqui embaixo.
  const treatedHistory = useMemo(() => history.filter(
    item => normalizeBankNoticeStatus(item.status) !== 'PENDING'), [history]);
  const visibleHistory = useMemo(() => historyFilter === 'ALL'
    ? treatedHistory
    : treatedHistory.filter(item => normalizeBankNoticeStatus(item.status) === historyFilter),
  [treatedHistory, historyFilter]);

  const toggleAutoSheet = (enabled: boolean) => {
    setAutoSheetEnabled(enabled);
    try {
      window.localStorage.setItem(bankNoticeAutoSheetEnabledKey(userId), enabled ? '1' : '0');
    } catch { /* sem persistência, vale nesta sessão */ }
  };

  return <WalletPageFrame title="Notificações bancárias"
    description="Sugestões das fontes marcadas — nada lança sozinho."
    loading={loading} error={error}
    onBack={() => onNavigate('visao-geral')}
    onRefresh={supported ? () => void operate(refresh) : undefined}>
    {!supported ? <section className="rounded-xl border border-slate-700 bg-slate-900 p-4 text-sm text-slate-300">
      A leitura de notificações de outros aplicativos está disponível somente no APK Android atualizado.
    </section> : <>
      {status && !status.permissionGranted && <section role="alert" className="rounded-xl border-2 border-amber-400 bg-amber-950/60 p-3">
        <p className="text-sm font-bold text-amber-100">⚠ Falta autorizar no Android</p>
        <p className="mt-1 text-xs leading-relaxed text-amber-200">Escolha <strong>CapitalFlow</strong> na lista e ative <strong>Permitir acesso às notificações</strong>.</p>
        <button type="button" onClick={() => void operate(openBankNoticeSettings)}
          className="mt-2.5 min-h-11 w-full rounded-lg bg-amber-400 px-4 text-sm font-bold text-slate-950">
          Autorizar no Android
        </button>
      </section>}
      {status?.permissionGranted && !status.enabled && <section role="alert" className="rounded-xl border-2 border-amber-400 bg-amber-950/60 p-3">
        <p className="text-sm font-bold text-amber-100">⚠ Captura desligada</p>
        <p className="mt-1 text-xs leading-relaxed text-amber-200">Autorizado no Android, mas a captura está desligada — nada é detectado.</p>
        <button type="button" disabled={busy || !selected.size}
          onClick={() => void operate(() => setBankNoticeEnabled(true))}
          className="mt-2.5 min-h-11 w-full rounded-lg bg-amber-400 px-4 text-sm font-bold text-slate-950 disabled:opacity-50">
          Ligar captura
        </button>
        {!selected.size && <p className="mt-2 text-xs text-amber-200">Antes, marque pelo menos um banco na configuração da seção, no fim desta tela.</p>}
      </section>}
      {status?.enabled && status.availableBanks.some(bank => bank.installed && !selected.has(bank.id))
        && !(status.newSources?.length) && <section className="rounded-xl border border-blue-500/60 bg-blue-950/40 px-3 py-2.5">
        <p className="break-words text-xs leading-relaxed text-blue-100">Instaladas e não lidas (não marcadas): {[...new Set(status.availableBanks.filter(bank => bank.installed && !selected.has(bank.id)).map(bank => bank.label))].join(', ')}. Marque na configuração abaixo ou ligue todas de uma vez lá.</p>
      </section>}

      {status && (status.newSources?.length || 0) > 0 && <section role="alert" className="rounded-xl border-2 border-blue-400 bg-blue-950/50 p-3">
        <p className="text-sm font-bold text-blue-100">Novo app financeiro detectado neste aparelho</p>
        <p className="mt-1 text-xs leading-relaxed text-blue-200">
          {[...new Set((status.newSources || []).map(bank => bank.label))].join(', ')} está
          instalado e ainda não é lido. Ligar a leitura dele também? Nada é lido sem você ligar.
        </p>
        <div className="mt-2.5 grid grid-cols-2 gap-2">
          <button type="button" disabled={busy}
            onClick={() => void operate(async () => {
              const ids = (status.newSources || []).map(bank => bank.id);
              await setBankNoticePackages([...new Set([...selected, ...ids])]);
              if (status.permissionGranted) await setBankNoticeEnabled(true);
              else await openBankNoticeSettings();
            })}
            className="min-h-11 rounded-lg bg-blue-500 px-3 text-sm font-bold text-white disabled:opacity-50">
            Ligar leitura
          </button>
          <button type="button" disabled={busy}
            onClick={() => void operate(() => acknowledgeBankNoticeNewSources(
              (status.newSources || []).map(bank => bank.id)))}
            className="min-h-11 rounded-lg border border-blue-400/60 px-3 text-sm font-semibold text-blue-100 disabled:opacity-50">
            Agora não
          </button>
        </div>
        {!status.permissionGranted && <p className="mt-2 text-xs text-blue-200">
          Falta também autorizar o acesso a notificações no Android — o botão abre essa tela.
        </p>}
      </section>}

      <section className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
        <div className="flex min-w-0 items-center justify-between gap-2 px-3 pt-1">
          <h3 className="flex min-w-0 items-baseline gap-1.5 text-[15px] font-semibold text-white">
            <span className="truncate">No radar — para conferir</span><span className="shrink-0">({items.length})</span>
          </h3>
          <button type="button" disabled={!items.length || busy}
            onClick={() => {
              if (!confirmClear) { setConfirmClear(true); return; }
              void operate(clearBankNotices).then(() => setConfirmClear(false));
            }}
            className="flex min-h-12 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-1 text-[11px] text-slate-400 disabled:opacity-40">
            <Trash2 size={14}/>{confirmClear ? 'Confirmar ignorar todas' : 'Ignorar todas'}
          </button>
        </div>
        {!items.length && <p className="mx-3 mb-3 rounded-lg bg-slate-950/70 px-3 py-4 text-center text-sm text-slate-400">
          Nada para conferir. Novas notificações das fontes marcadas aparecem aqui e ficam guardadas mesmo saindo do app.
        </p>}
        {items.length > 0 && <BankNoticeList items={items} verdicts={verdicts}
          busy={busy} onReview={setReview}
          onIgnore={entry => void operate(() => resolveBankNotice(entry.id, 'IGNORED'))}
          onLink={entry => void operate(() => resolveBankNotice(entry.id, 'LINKED'))}/>}
      </section>

      <section className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
        <button type="button" aria-expanded={historyOpen} onClick={() => setHistoryOpen(open => !open)}
          className="flex min-h-12 w-full min-w-0 items-center justify-between gap-2 px-3 text-left">
          <h3 className="flex min-w-0 items-center gap-2 font-semibold text-white">
            <History size={18} className="shrink-0 text-blue-400"/>
            <span className="truncate">Histórico de notificações ({treatedHistory.length})</span>
          </h3>
          <span className="shrink-0 text-xs text-slate-400">{historyOpen ? 'Fechar' : 'Abrir'}</span>
        </button>
        {historyOpen && <>
          <p className="px-3 text-[11px] leading-relaxed text-slate-400">
            Só o que já foi tratado — pendente fica no radar acima. Ignorada pode
            lançar ou vincular depois; confirmada e vinculada não voltam a ser oferecidas.
          </p>
          <div className="flex flex-wrap gap-1.5 px-3 pt-2" role="tablist" aria-label="Filtrar histórico por estado">
            {([['ALL', 'Todas'], ['CONFIRMED', 'Confirmadas'],
              ['IGNORED', 'Ignoradas'], ['LINKED', 'Vinculadas']] as const).map(([value, label]) =>
              <button key={value} type="button" role="tab" aria-selected={historyFilter === value}
                onClick={() => setHistoryFilter(value)}
                className={'min-h-11 rounded-lg px-2.5 text-xs font-semibold '
                  + (historyFilter === value ? 'bg-blue-600 text-white' : 'border border-slate-700 text-slate-300')}>
                {label}
              </button>)}
          </div>
          {!visibleHistory.length && <p className="mx-3 mb-3 mt-2 rounded-lg bg-slate-950/70 px-3 py-4 text-center text-sm text-slate-400">
            Nada tratado ainda.
          </p>}
          {visibleHistory.length > 0 && <div className="pt-1">
            <BankNoticeList items={visibleHistory} verdicts={historyVerdicts}
              busy={busy} showStatus onReview={setReview}
              onIgnore={entry => void operate(() => resolveBankNotice(entry.id, 'IGNORED'))}
              onLink={entry => void operate(() => resolveBankNotice(entry.id, 'LINKED'))}
              onDiscard={entry => void operate(() => discardBankNotice(entry.id))}/>
          </div>}
        </>}
      </section>

      <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900 p-4">
        <button type="button" aria-expanded={configOpen} onClick={() => setConfigOpen(open => !open)}
          className="flex min-h-11 w-full items-center justify-between gap-2 text-left">
          <h3 className="flex items-center gap-2 font-semibold text-white">
            <Settings2 size={18} className="text-blue-400"/> Configuração da seção
          </h3>
          <span className="text-xs text-slate-400">{configOpen ? 'Fechar' : 'Abrir'}</span>
        </button>
        {configOpen && <>
          <p className="flex items-start gap-2 text-xs leading-relaxed text-slate-300">
            <ShieldAlert size={16} className="mt-px shrink-0 text-blue-400"/>
            <span>
              Só os aplicativos marcados abaixo são processados — app financeiro
              instalado e não marcado é sinalizado aqui, nunca lido em silêncio.
              O conteúdo completo não sai do aparelho: valor, fonte, horário, tipo
              do aviso, final do cartão, estabelecimento e quem mandou/recebeu
              ficam cifrados por até 90 dias.
            </span>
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
          <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-slate-700 p-3 text-sm">
            <input type="checkbox" checked={autoSheetEnabled}
              onChange={e => toggleAutoSheet(e.target.checked)}
              className="size-5 accent-blue-500"/>
            <span>
              Folha automática “Possíveis gastos e ganhos” ao abrir o app
              <span className="block text-[11px] text-slate-400">Só no celular e só itens dos últimos 7 dias. Desligar não apaga o radar.</span>
            </span>
          </label>
          <fieldset className="space-y-2">
            <legend className="mb-2 text-xs font-semibold text-slate-300">
              Bancos e aplicativos monitorados — instalados neste aparelho primeiro
            </legend>
            {(() => {
              const groups = [...new Map((status?.availableBanks || []).map(bank => [bank.label, {
                ids: (status?.availableBanks || []).filter(item => item.label === bank.label).map(item => item.id),
                installed: (status?.availableBanks || []).some(item => item.label === bank.label && item.installed),
              }])).entries()]
                .sort((a, b) => Number(b[1].installed) - Number(a[1].installed));
              const installedIds = groups.filter(([, group]) => group.installed)
                .flatMap(([, group]) => group.ids);
              const unmarkedInstalled = installedIds.filter(id => !selected.has(id));
              return <>
                {unmarkedInstalled.length > 0 && <button type="button" disabled={busy}
                  onClick={() => void operate(async () => {
                    await setBankNoticePackages([...new Set([...selected, ...installedIds])]);
                    if (status?.permissionGranted) await setBankNoticeEnabled(true);
                  })}
                  className="min-h-11 w-full rounded-lg bg-blue-600 px-3 text-sm font-bold text-white disabled:opacity-50">
                  Ligar leitura de todos os instalados ({groups.filter(([, g]) => g.installed).length})
                </button>}
                {groups.map(([label, group]) => <label key={label}
                  className={'flex min-h-11 items-center gap-3 rounded-lg border px-3 text-sm '
                    + (group.installed
                      ? 'border-slate-700 text-white'
                      : 'border-slate-800 text-slate-400')}>
                  <input type="checkbox" checked={group.ids.some(id => selected.has(id))} disabled={busy}
                    onChange={event => void operate(() => setBankNoticePackages(event.target.checked
                      ? [...new Set([...selected, ...group.ids])]
                      : [...selected].filter(pkg => !group.ids.includes(pkg))))}
                    className="size-5 accent-blue-500"/>
                  <span className="min-w-0 flex-1 truncate">{label}</span>
                  <span className={'shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold '
                    + (group.installed
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : 'bg-slate-800 text-slate-500')}>
                    {group.installed ? 'instalado' : 'não instalado'}
                  </span>
                </label>)}
              </>;
            })()}
          </fieldset>
          {status?.permissionGranted && selected.size > 0 && !status.enabled && <p className="text-xs font-semibold text-amber-200">
            Bancos marcados, mas a captura está desligada — ative “Capturar gastos e recebimentos” acima para detectar.
          </p>}
          {!status?.permissionGranted && <p className="text-xs text-amber-200">
            O leitor só poderá funcionar após a autorização manual nas configurações do Android.
          </p>}
        </>}
      </section>
      {review && <BankNoticeReview key={review.id} item={review} onClose={() => setReview(null)}
        onRecorded={async () => { await refresh(); setReview(null); }}/>}
    </>}
  </WalletPageFrame>;
};
