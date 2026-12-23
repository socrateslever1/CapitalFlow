import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BellRing, Trash2, X } from 'lucide-react';
import { businessDateInManaus } from '../../../utils/businessDate';
import {
  bankNotificationsSupported, bindBankNotificationsProfile, dismissBankNotice,
  listBankNotices, listenBankNotices, type CapturedBankNotice,
} from '../bankNotificationsBridge';
import {
  BANK_NOTICE_MOBILE_MAX_WIDTH, bankNoticeShownStorageKey, ignoreAllBankNotices,
  markBankNoticesShown, parseBankNoticeShownRecord, shouldOpenBankNoticeSheet,
  type BankNoticeShownRecord,
} from '../domain/bankNoticeAutoSheet';
import { useWalletSnapshot } from '../hooks/useWalletSnapshot';
import {
  BankNoticeReview, BankNoticeSuggestionCard, useBankNoticeVerdicts,
} from './BankNoticeSuggestion';

/**
 * Folha suspensa automática do radar (pedido 23/12/2026, estilo
 * "Conferir saldos"): ao abrir o app, se houver sugestões novas pendentes,
 * elas aparecem sozinhas — somente na versão mobile (< lg) com a bridge
 * nativa de notificações. Desktop/web sem bridge nunca abre; não abre
 * sobre outro modal/folha (`blocked`); nada lança sozinho.
 *
 * Dispensar sem tratar não importuna de novo no mesmo dia
 * (America/Manaus) para os mesmos itens: os ids mostrados ficam em
 * localStorage por usuário. Item novo depois pode aparecer. Ignorar /
 * vincular usa o dismiss existente: sai da fila e não reaparece.
 */

const readShownRecord = (userId: string, today: string): BankNoticeShownRecord => {
  try {
    return parseBankNoticeShownRecord(
      window.localStorage.getItem(bankNoticeShownStorageKey(userId)), today);
  } catch {
    return { date: today, ids: [] };
  }
};

const persistShownRecord = (userId: string, record: BankNoticeShownRecord) => {
  try {
    window.localStorage.setItem(bankNoticeShownStorageKey(userId), JSON.stringify(record));
  } catch {
    // Sem persistência a folha pode reaparecer; nunca bloqueia o app.
  }
};

const SheetBody: React.FC<{
  items: CapturedBankNotice[];
  busy: boolean;
  error: string;
  confirmIgnoreAll: boolean;
  onReview: (item: CapturedBankNotice) => void;
  onDismissItem: (item: CapturedBankNotice) => void;
  onIgnoreAll: () => void;
  onClose: () => void;
}> = ({ items, busy, error, confirmIgnoreAll, onReview, onDismissItem, onIgnoreAll, onClose }) => {
  // Snapshot só é lido com a folha aberta (veredito de duplicidade).
  const { data: snapshot } = useWalletSnapshot();
  const verdicts = useBankNoticeVerdicts(items, snapshot);
  return <div className="fixed inset-0 z-[300] lg:hidden" role="dialog" aria-modal="true"
    aria-label="Conferir possíveis gastos e ganhos">
    <button type="button" aria-label="Fechar" onClick={onClose}
      className="absolute inset-0 h-full w-full bg-slate-950/70"/>
    <section className="absolute inset-x-0 bottom-0 flex max-h-[88dvh] flex-col rounded-t-3xl border-t border-slate-700 bg-slate-900 pb-[env(safe-area-inset-bottom)] shadow-2xl">
      <div className="mx-auto mt-2 h-1.5 w-12 shrink-0 rounded-full bg-slate-600" aria-hidden="true"/>
      <header className="flex items-start justify-between gap-3 px-4 pb-2 pt-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-base font-bold text-white">
            <BellRing size={18} className="shrink-0 text-blue-400"/>
            Conferir possíveis gastos e ganhos ({items.length})
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-300">
            Sugestões das notificações dos bancos marcados — nada lança sozinho.
            Confira, vincule ao que já existe ou ignore.
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label="Fechar sem tratar"
          className="grid size-11 shrink-0 place-items-center rounded-lg border border-slate-700 text-slate-300">
          <X size={18}/>
        </button>
      </header>
      {error && <p role="alert" className="mx-4 mb-2 rounded-lg bg-rose-950/60 px-3 py-2 text-xs text-rose-200">{error}</p>}
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-2">
        {items.map(item => <BankNoticeSuggestionCard key={item.id} item={item}
          verdict={verdicts.get(item.id) || { duplicate: null, cross: null }}
          busy={busy} onReview={onReview} onDismiss={onDismissItem}/>)}
      </div>
      <footer className="flex shrink-0 gap-2 border-t border-slate-800 px-4 py-3">
        <button type="button" disabled={busy || !items.length} onClick={onIgnoreAll}
          className="flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-700 px-3 text-xs font-semibold text-slate-200 disabled:opacity-50">
          <Trash2 size={14}/>{confirmIgnoreAll ? 'Confirmar ignorar tudo' : 'Ignorar tudo'}
        </button>
        <button type="button" onClick={onClose}
          className="min-h-12 flex-1 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white">
          Agora não
        </button>
      </footer>
    </section>
  </div>;
};

export const BankNoticeAutoSheet: React.FC<{
  userId: string | null | undefined;
  /** Outro modal/folha aberto: activeModal, suporte, termos, lembretes, menu. */
  blocked: boolean;
  /** Já está na página do radar: marca como mostrado, sem abrir por cima. */
  suppressed?: boolean;
}> = ({ userId, blocked, suppressed = false }) => {
  const supported = bankNotificationsSupported();
  const [isMobile, setIsMobile] = useState(
    () => typeof window !== 'undefined' && window.innerWidth <= BANK_NOTICE_MOBILE_MAX_WIDTH);
  const [items, setItems] = useState<CapturedBankNotice[]>([]);
  const [open, setOpen] = useState(false);
  const [review, setReview] = useState<CapturedBankNotice | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmIgnoreAll, setConfirmIgnoreAll] = useState(false);
  const openRef = useRef(false);
  openRef.current = open;
  const reviewRef = useRef<CapturedBankNotice | null>(null);
  reviewRef.current = review;
  const blockedRef = useRef(blocked);
  blockedRef.current = blocked;
  const suppressedRef = useRef(suppressed);
  suppressedRef.current = suppressed;

  useEffect(() => {
    const query = window.matchMedia(`(max-width: ${BANK_NOTICE_MOBILE_MAX_WIDTH}px)`);
    const update = () => setIsMobile(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  const eligible = supported && !!userId && isMobile;

  const check = useCallback(async () => {
    if (!supported || !userId) return;
    if (window.innerWidth > BANK_NOTICE_MOBILE_MAX_WIDTH) return;
    await bindBankNotificationsProfile(userId);
    const pending = await listBankNotices();
    setItems(pending);
    if (!pending.length) { setOpen(false); return; }
    const today = businessDateInManaus();
    const record = readShownRecord(userId, today);
    if (suppressedRef.current || openRef.current) {
      // Na página do radar (ou já com a folha aberta) o usuário está vendo
      // as sugestões: marca como mostradas para não repetir hoje.
      persistShownRecord(userId, markBankNoticesShown(record, pending.map(i => i.id), today));
      return;
    }
    if (blockedRef.current || reviewRef.current) return;
    if (shouldOpenBankNoticeSheet({
      supported, userId, viewportWidth: window.innerWidth,
      blocked: blockedRef.current, pendingIds: pending.map(i => i.id),
      shownRecord: record, today,
    })) {
      persistShownRecord(userId, markBankNoticesShown(record, pending.map(i => i.id), today));
      setConfirmIgnoreAll(false);
      setError('');
      setOpen(true);
    }
  }, [supported, userId]);

  // Ao abrir o app (e quando um modal bloqueante fecha): pequena espera
  // para a tela assentar e termos/lembretes aparecerem antes, se houver.
  useEffect(() => {
    if (!eligible || blocked) return;
    const timer = window.setTimeout(() => { void check().catch(() => undefined); }, 900);
    return () => window.clearTimeout(timer);
  }, [eligible, blocked, suppressed, check]);

  // Item novo com o app aberto também pode aparecer.
  useEffect(() => {
    if (!eligible) return;
    let removeListener: (() => Promise<void>) | undefined;
    let active = true;
    const update = () => { void check().catch(() => undefined); };
    const onVisibility = () => { if (!document.hidden) update(); };
    window.addEventListener('focus', update);
    document.addEventListener('visibilitychange', onVisibility);
    void listenBankNotices(update)
      .then(remove => { if (active) removeListener = remove; else void remove(); })
      .catch(() => undefined);
    return () => {
      active = false;
      window.removeEventListener('focus', update);
      document.removeEventListener('visibilitychange', onVisibility);
      if (removeListener) void removeListener();
    };
  }, [eligible, check]);

  // Troca de usuário/largura: fecha e limpa (nada vaza entre perfis).
  useEffect(() => {
    setOpen(false);
    setReview(null);
    setItems([]);
    setConfirmIgnoreAll(false);
  }, [userId, isMobile]);

  const dismissItem = useCallback(async (item: CapturedBankNotice) => {
    if (busy) return;
    setBusy(true); setError('');
    try {
      await dismissBankNotice(item.id);
      setItems(current => {
        const next = current.filter(entry => entry.id !== item.id);
        if (!next.length) setOpen(false);
        return next;
      });
    } catch {
      setError('Não foi possível ignorar agora. Verifique a permissão do Android.');
    } finally {
      setBusy(false);
    }
  }, [busy]);

  const ignoreAll = useCallback(async () => {
    if (busy || !items.length) return;
    if (!confirmIgnoreAll) { setConfirmIgnoreAll(true); return; }
    setBusy(true); setError('');
    try {
      const dismissed = await ignoreAllBankNotices(items.map(i => i.id), dismissBankNotice);
      setItems(current => current.filter(entry => !dismissed.includes(entry.id)));
      setConfirmIgnoreAll(false);
      if (dismissed.length === items.length) setOpen(false);
      else setError('Algumas sugestões não saíram da fila e continuam no radar.');
    } finally {
      setBusy(false);
    }
  }, [busy, items, confirmIgnoreAll]);

  if (!eligible) return null;
  return <>
    {open && !blocked && !review && items.length > 0 && <SheetBody
      items={items} busy={busy} error={error} confirmIgnoreAll={confirmIgnoreAll}
      onReview={setReview}
      onDismissItem={item => void dismissItem(item)}
      onIgnoreAll={() => void ignoreAll()}
      onClose={() => { setOpen(false); setConfirmIgnoreAll(false); }}/>}
    {review && <BankNoticeReview key={review.id} item={review}
      onClose={() => setReview(null)}
      onRecorded={async () => {
        setReview(null);
        setItems(current => {
          const next = current.filter(entry => entry.id !== review.id);
          if (!next.length) setOpen(false);
          return next;
        });
        void check().catch(() => undefined);
      }}/>}
  </>;
};
