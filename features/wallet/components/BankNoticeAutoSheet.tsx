import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, modalPrimaryActionClass, modalSecondaryActionClass } from '../../../components/ui/Modal';
import { BellRing, Trash2 } from 'lucide-react';
import { businessDateInManaus } from '../../../utils/businessDate';
import {
  bankNotificationsSupported, bindBankNotificationsProfile, dismissBankNotice,
  listBankNotices, listenBankNotices, resolveBankNotice, type CapturedBankNotice,
} from '../bankNotificationsBridge';
import {
  bankNoticeAutoSheetEnabledKey, parseBankNoticeAutoSheetEnabled, recentBankNotices,
} from '../domain/bankNoticeReview';
import {
  BANK_NOTICE_MOBILE_MAX_WIDTH, bankNoticeShownStorageKey, ignoreAllBankNotices,
  markBankNoticesShown, parseBankNoticeShownRecord, shouldOpenBankNoticeSheet,
  type BankNoticeShownRecord,
} from '../domain/bankNoticeAutoSheet';
import { useWalletSnapshot } from '../hooks/useWalletSnapshot';
import {
  BankNoticeList, BankNoticeReview, useBankNoticeVerdicts,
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
 * vincular registra o estado no histórico persistido (não apaga).
 * Ligável nas configurações da seção (padrão ligada) e só itens dos
 * últimos 7 dias sobem sozinhos.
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
  onIgnoreItem: (item: CapturedBankNotice) => void;
  onLinkItem: (item: CapturedBankNotice) => void;
  onIgnoreAll: () => void;
  onClose: () => void;
}> = ({ items, busy, error, confirmIgnoreAll, onReview, onIgnoreItem, onLinkItem, onIgnoreAll, onClose }) => {
  // Snapshot só é lido com a folha aberta (veredito de duplicidade).
  const { data: snapshot } = useWalletSnapshot();
  const verdicts = useBankNoticeVerdicts(items, snapshot);
  return <Modal variant="wallet" compact size="md" panelClassName="lg:hidden"
    onClose={onClose} busy={busy} title="Possíveis gastos e ganhos"
    subtitle={items.length === 1 ? '1 sugestão pendente' : `${items.length} sugestões pendentes`}
    icon={<BellRing size={18}/>} footerMode="custom"
    footer={<div className="grid min-w-0 grid-cols-2 gap-2">
      <button type="button" disabled={busy || !items.length} onClick={onIgnoreAll}
        className={modalSecondaryActionClass + ' min-w-0 px-2'}>
        <Trash2 size={14} className="shrink-0"/>{confirmIgnoreAll ? 'Confirmar ignorar tudo' : 'Ignorar tudo'}
      </button>
      <button type="button" disabled={busy} onClick={onClose} className={modalPrimaryActionClass}>
        Agora não
      </button>
    </div>}>
    <div className="space-y-3">
      {error && <p role="alert" className="rounded-lg bg-rose-950/60 px-3 py-2 text-xs text-rose-200">{error}</p>}
      <BankNoticeList items={items} verdicts={verdicts} grouped={false}
        busy={busy} onReview={onReview} onIgnore={onIgnoreItem} onLink={onLinkItem}/>
    </div>
  </Modal>;
};

export const BankNoticeAutoSheet: React.FC<{
  userId: string | null | undefined;
  /** Outro modal/folha aberto: activeModal, suporte, termos, lembretes, menu. */
  blocked: boolean;
  /** Já está na página do radar: marca como mostrado, sem abrir por cima. */
  suppressed?: boolean;
  /** Reivindica a interrupção da abertura (uma só; lembrete espera). */
  onOpen?: () => void;
}> = ({ userId, blocked, suppressed = false, onOpen }) => {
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
    // Ligável nas configurações da seção (padrão ligada).
    let autoSheetEnabled = true;
    try {
      autoSheetEnabled = parseBankNoticeAutoSheetEnabled(
        window.localStorage.getItem(bankNoticeAutoSheetEnabledKey(userId)));
    } catch { autoSheetEnabled = true; }
    if (!autoSheetEnabled) { setItems([]); setOpen(false); return; }
    await bindBankNotificationsProfile(userId);
    // Só itens recentes (7 dias) sobem sozinhos; antigos ficam no radar.
    const pending = recentBankNotices(await listBankNotices());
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
      onOpen?.();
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

  const resolveItem = useCallback(async (item: CapturedBankNotice, status: 'IGNORED' | 'LINKED') => {
    if (busy) return;
    setBusy(true); setError('');
    try {
      await resolveBankNotice(item.id, status);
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
      onIgnoreItem={item => void resolveItem(item, 'IGNORED')}
      onLinkItem={item => void resolveItem(item, 'LINKED')}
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
