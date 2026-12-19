import { PrivateMoney, useFinancialPrivacy } from '../../contexts/FinancialPrivacyContext';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowRight, Check, Copy, CreditCard, FileUp, Pencil, Plus, RotateCcw } from 'lucide-react';
import { copyCardFieldToClipboard, copyCardLastFourToClipboard } from '../../utils/cardClipboard';
import type { PersonalWalletAccount, PersonalWalletCard } from '../../services/personalWallet.service';
import { formatMoney } from '../../utils/formatters';
import { getCardAvailablePresentation, formatCardAvailableOrigin, type CardAvailableMovements, type CardBankAvailableReference } from '../../features/wallet/domain/cardAvailablePresentation';
import { classifyCardSwipe, CARD_GESTURE_SLOP } from '../../features/wallet/domain/cardSwipe';
import { getNextCarouselCardId } from '../../features/wallet/cardSummaryNavigation';
import { sortCardsByAvailableDesc } from '../../features/wallet/domain/walletOrdering';
import { BankLogo } from './BankLogo';
import { getWalletCardVisual } from './walletPresentation';

type Props = {
  accounts: PersonalWalletAccount[];
  cards: PersonalWalletCard[];
  onAccount: (id: string) => void;
  onCard: (card: PersonalWalletCard) => void;
  onEditCard: (card: PersonalWalletCard) => void;
  onCreateCard?: () => void;
  onImportStatement?: () => void;
  onSelectionChange?: (card: PersonalWalletCard | null) => void;
  onNewExpense?: (card: PersonalWalletCard) => void;
  onPayInvoice?: (card: PersonalWalletCard) => void;
  bankLimitReference?: { cardId: string; amount: number; updatedAt: string; usageSinceReference?: number } | null;
  /** Decisão estimada já resolvida pelo detalhe: não recuperar referência antiga do cache. */
  bankLimitEstimateCardId?: string | null;
  bankAvailableReferences?: readonly CardBankAvailableReference[];
  bankLimitStatusCardId?: string | null;
  bankLimitStatus?: 'LOADING' | 'READY' | 'ERROR';
  /** Compras/pagamentos registrados, para atualizar o disponível de todos os cartões da fileira (web). */
  cardMovements?: CardAvailableMovements;
  initialCardId?: string | null;
  preferenceKey?: string | null;
};

/** Computador com mouse e tela larga: fileira de cartões em vez da pilha do celular. */
const DESKTOP_QUERY = '(min-width: 1024px) and (hover: hover) and (pointer: fine)';
const useDesktopPointer = (): boolean => {
  const [matches, setMatches] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(DESKTOP_QUERY).matches);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia(DESKTOP_QUERY);
    const update = () => setMatches(query.matches);
    update();
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, []);
  return matches;
};

/** Percentual comprometido pelos lançamentos (0–100), independente do disponível bancário. */
export const cardLimitUsagePercent = (creditLimit: number, usedLimit: number): number | null => {
  const limit = Number(creditLimit);
  if (!Number.isFinite(limit) || limit <= 0 || !Number.isFinite(usedLimit)) return null;
  return Math.min(100, Math.max(0, Math.round(usedLimit / limit * 100)));
};

/** Medidor de limite dentro do cartão: quanto foi gasto e a fatia do limite. Âmbar a partir de 85%. */
const LimitMeter: React.FC<{ percent: number | null; spent: number; className?: string }> = ({ percent, spent, className = '' }) => percent === null ? null : (
  <span className={`block ${className}`} role="meter" aria-label={`Limite usado nos lançamentos: ${formatMoney(spent)}, ${percent}% do limite`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
    <span className="flex items-baseline justify-between gap-2 text-[10px] font-bold text-white/90">
      <span className="shrink-0 tabular-nums">{percent}% do limite</span>
    </span>
    <span className="mt-0.5 block h-1.5 overflow-hidden rounded-full bg-white/25">
      <span className={`block h-full rounded-full ${percent >= 85 ? 'bg-amber-300' : 'bg-white'}`} style={{ width: `${percent}%` }} />
    </span>
  </span>
);

/** Valor comprometido calculado no snapshot canônico, sem inferir gasto pelo banco. */
const registeredUsedLimit = (usedLimit: number): number =>
  Number.isFinite(Number(usedLimit)) ? Math.max(0, Math.round(Number(usedLimit) * 100) / 100) : 0;

const CardLimitValues: React.FC<{ limit: number; used: number; remaining: number | null; origin: string; fromBank: boolean }> = ({ limit, used, remaining, origin, fromBank }) => (
  <span className="@container grid w-full min-w-0 grid-cols-3 rounded-lg bg-black/20 py-1.5 text-center tabular-nums" title={origin}>
    <span className="min-w-0 px-1">
      <small className="block text-[10px] font-bold uppercase text-white/80">Limite</small>
      <strong className="mt-0.5 block text-[clamp(0.625rem,4.3cqi,0.875rem)] leading-tight font-bold [overflow-wrap:anywhere]"><PrivateMoney value={formatMoney(limit)} /></strong>
    </span>
    <span className="min-w-0 border-l border-white/15 px-1">
      <small className="block text-[10px] font-bold uppercase text-white/80" title="Limite comprometido pelos lançamentos">Usado</small>
      <strong className="mt-0.5 block text-[clamp(0.625rem,4.3cqi,0.875rem)] leading-tight font-bold [overflow-wrap:anywhere]"><PrivateMoney value={formatMoney(used)} /></strong>
    </span>
    <span className="min-w-0 border-l border-white/15 px-1">
      <small className="block text-[10px] font-bold uppercase text-white/80" aria-label={origin}>{remaining !== null && !fromBank ? 'Estimado' : 'Restante'}</small>
      <strong className="mt-0.5 block text-[clamp(0.625rem,4.3cqi,0.875rem)] leading-tight font-bold [overflow-wrap:anywhere]"><PrivateMoney value={remaining === null ? '—' : formatMoney(remaining)} /></strong>
    </span>
  </span>
);


const Network = ({ brand }: { brand: string | null }) => {
  const value = (brand || '').toLowerCase();
  if (value.includes('master')) return <span aria-label="Mastercard" className="relative h-6 w-9"><span className="absolute left-0 top-0 h-6 w-6 rounded-full bg-red-500"/><span className="absolute right-0 top-0 h-6 w-6 rounded-full bg-yellow-400/90"/></span>;
  if (value.includes('visa')) return <span className="rounded bg-white px-1.5 py-0.5 text-xs font-black italic text-blue-900">VISA</span>;
  return brand ? <span className="text-xs font-bold">{brand}</span> : null;
};

type PickerIdentity = (card: PersonalWalletCard) => { issuer: string; visual: ReturnType<typeof getWalletCardVisual>; accent: string };

/**
 * Seleção rápida: cartões reais empilhados na vertical, cada um mostrando só a faixa de cima,
 * como a carteira do celular. Um toque traz o cartão para a frente.
 */
export const CardPickerStack: React.FC<{
  cards: PersonalWalletCard[];
  selectedId: string;
  identity: PickerIdentity;
  availabilityFor: (card: PersonalWalletCard) => { amount: number; ready: boolean };
  onPick: (card: PersonalWalletCard) => void;
  onClose: () => void;
}> = ({ cards, selectedId, identity, availabilityFor, onPick, onClose }) => {
  const [entered, setEntered] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setEntered(true));
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('keydown', onKey); };
  }, [onClose]);
  const CARD_HEIGHT = 168;
  const STRIP = 84;
  return <div role="listbox" aria-label="Cartões"
    className="fixed inset-0 z-[2500] overflow-y-auto overscroll-contain bg-black/90 backdrop-blur-md touch-pan-y"
    onClick={onClose}>
    <div className="mx-auto flex min-h-full w-full max-w-sm flex-col px-6 pb-10 pt-[max(2.5rem,calc(env(safe-area-inset-top)+1rem))]"><div className="my-auto" onClick={event => event.stopPropagation()}>
      <div className="relative" style={{ height: STRIP * (cards.length - 1) + CARD_HEIGHT }}>
        {cards.map((card, position) => {
          const cardIdentity = identity(card);
          const availability = availabilityFor(card);
          const isSelected = card.id === selectedId;
          const isLast = position === cards.length - 1;
          return <button key={card.id} type="button" role="option" aria-selected={isSelected}
            aria-label={`${card.nickname}${card.last_four ? ' final ' + card.last_four : ''}`}
            onClick={() => onPick(card)}
            className={`absolute inset-x-0 flex flex-col items-stretch justify-start overflow-hidden rounded-2xl border text-left text-white shadow-[0_-6px_18px_rgba(0,0,0,0.45)] transition-[transform,opacity] duration-300 ease-out motion-reduce:transition-none ${isSelected ? 'border-white/70' : 'border-white/20'}`}
            style={{
              top: position * STRIP, height: CARD_HEIGHT, zIndex: position + 1,
              background: cardIdentity.visual.background,
              transform: entered ? 'translateY(0)' : `translateY(${-(position * STRIP + CARD_HEIGHT)}px)`,
              opacity: entered ? 1 : 0,
              transitionDelay: entered ? `${position * 35}ms` : '0ms',
            }}>
            <span className="flex items-start justify-between gap-3 px-4 pt-3.5">
              <span className="flex min-w-0 items-center gap-2">
                <BankLogo variant="emblem" size="xs" name={cardIdentity.issuer} alternateName={card.nickname} />
                <strong className="truncate text-sm">{card.nickname}</strong>
              </span>
              <span className="shrink-0 text-right text-[11px] font-semibold text-white/85">
                {card.last_four ? `•••• ${card.last_four}` : ''}
              </span>
            </span>
            {isLast && <span className="absolute inset-x-4 bottom-3 flex items-end justify-between text-xs">
              <span className="text-white/75">Disponível</span>
              <span className="text-base font-bold tabular-nums"><PrivateMoney value={availability.ready ? formatMoney(availability.amount) : '—'} /></span>
            </span>}
          </button>;
        })}
      </div>
    </div></div>
  </div>;
};

export const BankStack: React.FC<Props> = ({ accounts, cards, onCard, onEditCard, onCreateCard, onImportStatement, onSelectionChange, onNewExpense, onPayInvoice,
  bankLimitReference, bankLimitEstimateCardId, bankAvailableReferences = [], bankLimitStatusCardId, bankLimitStatus = 'READY', cardMovements, initialCardId, preferenceKey }) => {
  const isDesktop = useDesktopPointer();
  const privacyHidden = useFinancialPrivacy();
  const availableCards = useMemo(() => cards.filter(card => card.status !== 'CANCELED'), [cards]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Âncora da ordem: o cartão preferido ao abrir. Não muda ao trocar de cartão; antes a escolha virava a nova âncora,
  // a lista girava a cada troca e o deslize alternava só entre os dois primeiros cartões.
  const [anchorCardId, setAnchorCardId] = useState<string | null>(null);
  const [isFlipped, setIsFlipped] = useState(false);
  const drag = useRef<{ pointerId: number; x: number; y: number; moved: boolean } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [dragOffset, setDragOffset] = useState(0);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);
  const [showHint, setShowHint] = useState(false);
  const preferenceStorageKey = `capitalflow.wallet.preferred-card:${preferenceKey || 'current'}`;

  useEffect(() => {
    setSelectedId(null);
    try { setAnchorCardId(window.localStorage.getItem(preferenceStorageKey)); }
    catch { setAnchorCardId(null); }
  }, [preferenceStorageKey]);

  // Apenas campos efetivamente disponíveis; nunca copiar um resumo ou fingir número/CVC completos.
  const handleCopyField = async (field: 'number' | 'holder' | 'expiry', event: React.MouseEvent) => {
    event.stopPropagation();
    if (!selected) return;
    const expiry = selected.expiry_month && selected.expiry_year
      ? `${String(selected.expiry_month).padStart(2, '0')}/${String(selected.expiry_year).slice(-2)}`
      : '';
    const res = field === 'number'
      ? await copyCardLastFourToClipboard(selected.last_four)
      : field === 'holder'
        ? await copyCardFieldToClipboard('Titular', selected.cardholder_name || '')
        : await copyCardFieldToClipboard('Validade', expiry);
    setCopyFeedback(res.message);
    window.setTimeout(() => setCopyFeedback(null), 2500);
  };

  const preventOpen = useRef(false);
  const mostUsedCard = useMemo(() => [...availableCards].sort((first, second) =>
    Number(second.used_limit || second.current_bill || 0) - Number(first.used_limit || first.current_bill || 0)
    || first.nickname.localeCompare(second.nickname, 'pt-BR'))[0] || null, [availableCards]);
  useEffect(() => {
    if (!initialCardId && !anchorCardId && mostUsedCard) setAnchorCardId(mostUsedCard.id);
  }, [initialCardId, anchorCardId, mostUsedCard]);
  const preferredCardId = initialCardId || anchorCardId || mostUsedCard?.id || null;
  // Lista completa do maior para o menor crédito disponível exibido (mesmo
  // número do cartão: referência do banco ou limite estimado). A ordem não
  // gira com a seleção; o cartão aberto por padrão continua sendo o pedido/
  // preferido/mais usado, onde quer que ele esteja na lista.
  const displayCards = useMemo(
    () => sortCardsByAvailableDesc(availableCards, bankAvailableReferences, cardMovements),
    [availableCards, bankAvailableReferences, cardMovements]);
  const selected = displayCards.find(card => card.id === selectedId)
    || displayCards.find(card => card.id === preferredCardId)
    || displayCards[0]
    || null;
  const index = selected ? displayCards.findIndex(card => card.id === selected.id) : 0;
  const rear = [...displayCards.slice(index + 1), ...displayCards.slice(0, index)].slice(0, 3).reverse();

  useEffect(() => { onSelectionChange?.(selected); }, [selected, onSelectionChange]);
  useEffect(() => { setIsFlipped(false); setCopyFeedback(null); }, [selected?.id]);

  const selectCard = (cardId: string) => {
    setSelectedId(cardId);
    try { window.localStorage.setItem(preferenceStorageKey, cardId); } catch { /* preferência visual é opcional */ }
  };
  const cycle = (step: number) => {
    const next = getNextCarouselCardId(displayCards, selected?.id || null, step);
    if (next && displayCards.length > 1) selectCard(next);
  };
  const identity = (card: PersonalWalletCard) => {
    const account = accounts.find(item => item.id === card.account_id);
    const issuer = account?.bank_name || card.issuer || card.nickname;
    const visual = getWalletCardVisual(card, account?.institution_key || account?.bank_name);
    return { issuer, visual, accent: visual.accent };
  };
  const front = selected ? identity(selected) : null;
  // Selection in this carousel precedes the parent's update by one render.
  const currentCardIsResolved = !bankLimitStatusCardId || selected?.id === bankLimitStatusCardId;
  const cachedPresentation = selected
    ? getCardAvailablePresentation(selected, bankAvailableReferences, cardMovements) : null;
  const explicitReference = currentCardIsResolved && bankLimitReference?.cardId === selected?.id
    ? bankLimitReference : null;
  const explicitEstimate = currentCardIsResolved && Boolean(selected && bankLimitEstimateCardId === selected.id);
  const selectedReference: CardBankAvailableReference | null = explicitEstimate ? null : explicitReference
    ? { card_id: explicitReference.cardId, available_limit: explicitReference.amount,
        updated_at: explicitReference.updatedAt }
    : cachedPresentation?.bankReference || null;
  const hasBankLimit = Boolean(selectedReference &&
    Number.isFinite(Number(selectedReference.available_limit)) && Number(selectedReference.available_limit) >= 0);
  const limitState = hasBankLimit ? 'READY' : currentCardIsResolved ? bankLimitStatus : 'LOADING';
  const available = explicitEstimate ? cachedPresentation?.estimatedAmount ?? 0
    : explicitReference ? explicitReference.amount : cachedPresentation?.amount ?? 0;
  const availableLabel = limitState === 'LOADING' ? 'Conferindo limite'
    : limitState === 'ERROR' ? 'Referência indisponível'
      : formatCardAvailableOrigin(selectedReference,
        explicitReference?.usageSinceReference ?? cachedPresentation?.usageSinceReference ?? 0);
  const maskedNumber = selected?.last_four
    ? `•••• •••• •••• ${selected.last_four}`
    : '•••• •••• •••• ----';
  const selectedSpent = selected ? registeredUsedLimit(selected.used_limit) : 0;
  const selectedUsage = selected && !privacyHidden ? cardLimitUsagePercent(Number(selected.credit_limit), selectedSpent) : null;
  // Disponível de cada cartão da fileira (web): o selecionado usa a mesma leitura da página.
  const availabilityFor = (card: PersonalWalletCard) => {
    if (card.id === selected?.id) return { amount: available, label: availableLabel, ready: limitState === 'READY', fromBank: hasBankLimit };
    const presentation = getCardAvailablePresentation(card, bankAvailableReferences, cardMovements);
    return { amount: presentation.amount, label: formatCardAvailableOrigin(presentation.bankReference, presentation.usageSinceReference), ready: true, fromBank: presentation.origin === 'BANK' };
  };
  const tilt = (event: React.PointerEvent<HTMLElement>) => {
    if (event.pointerType !== 'mouse') return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width - 0.5;
    const y = (event.clientY - rect.top) / rect.height - 0.5;
    event.currentTarget.style.setProperty('--tilt-x', `${(-y * 8).toFixed(2)}deg`);
    event.currentTarget.style.setProperty('--tilt-y', `${(x * 10).toFixed(2)}deg`);
  };
  const resetTilt = (event: React.PointerEvent<HTMLElement>) => {
    event.currentTarget.style.setProperty('--tilt-x', '0deg');
    event.currentTarget.style.setProperty('--tilt-y', '0deg');
  };
  const holderLabel = selected?.cardholder_name || selected?.nickname || 'NÃO INFORMADO';
  const expiryLabel = selected?.expiry_month && selected?.expiry_year
    ? `${String(selected.expiry_month).padStart(2, '0')}/${String(selected.expiry_year).slice(-2)}`
    : '—';

  return <section aria-label="Carteira de cartões" className="w-full min-w-0">
    <header className="mb-2 flex flex-wrap items-center justify-between gap-1.5">
      <div className="min-w-0">
        <button
          type="button"
          aria-pressed={showHint}
          onClick={() => setShowHint(current => !current)}
          className="text-left text-sm font-bold text-white transition-colors hover:text-blue-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 rounded sm:text-base"
        >
          Cartões de crédito
        </button>
        {showHint && <p className="mt-0.5 text-xs text-slate-300">Acompanhe o limite, confira cada ciclo e organize seus pagamentos.</p>}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {onImportStatement && <button onClick={onImportStatement} type="button" disabled={!selected}
          className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-700 px-2 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-40">
          <FileUp size={13}/> Importar fatura
        </button>}
        {onCreateCard && <button onClick={onCreateCard} type="button" className="min-h-8 rounded-lg border border-blue-500/50 px-2 py-1 text-[11px] font-semibold text-blue-300 hover:bg-blue-950/30">+ Cartão</button>}
      </div>
    </header>
    {!selected ? <div className="rounded-2xl border border-dashed border-slate-700 p-5 text-center text-sm text-slate-400">Nenhum cartão cadastrado.</div> : isDesktop ? <>
      {/* Web: todos os cartões lado a lado; clique seleciona, setas trocam, o cartão inclina com o mouse. */}
      <div role="radiogroup" aria-label="Escolher cartão" className="flex gap-4 overflow-x-auto px-1 pb-3 pt-2 [scrollbar-width:thin]"
        onKeyDown={event => {
          if (event.key === 'ArrowDown' && displayCards.length > 1) { event.preventDefault(); setPickerOpen(true); }
                if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); cycle(event.key === 'ArrowRight' ? 1 : -1); }
        }}>
        {displayCards.map(card => {
          const cardIdentity = identity(card);
          const isSelected = card.id === selected.id;
          const availability = availabilityFor(card);
          const spent = registeredUsedLimit(card.used_limit);
          const usage = privacyHidden ? null : cardLimitUsagePercent(Number(card.credit_limit), spent);
          const showBack = isSelected && isFlipped;
          return <div key={card.id} className="shrink-0" style={{ perspective: '900px' }}>
            <button type="button" role="radio" aria-checked={isSelected} tabIndex={isSelected ? 0 : -1}
              aria-label={privacyHidden ? `${card.nickname}: valores protegidos` : `${card.nickname}: disponível ${availability.ready ? formatMoney(availability.amount) : 'indisponível'}${usage !== null ? `, ${usage}% do limite usado` : ''}`}
              onClick={() => selectCard(card.id)} onPointerMove={tilt} onPointerLeave={resetTilt}
              className={`relative block aspect-[1.586/1] w-[270px] rounded-2xl text-left text-white outline-none transition-[transform,opacity,box-shadow] duration-200 ease-out focus-visible:ring-2 focus-visible:ring-blue-300 motion-reduce:transition-none motion-reduce:[transform:none] ${
                isSelected ? 'opacity-100 shadow-2xl ring-2 ring-white/60' : 'opacity-60 shadow-lg hover:opacity-90'}`}
              style={{ transformStyle: 'preserve-3d', transform: `rotateX(var(--tilt-x, 0deg)) rotateY(var(--tilt-y, 0deg)) scale(${isSelected ? 1.03 : 1})` }}>
              {isSelected && card.id === preferredCardId && <span className="absolute right-2 top-2 z-10 rounded-full bg-slate-950/75 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-emerald-200 ring-1 ring-emerald-300/40">Padrão</span>}
              {/* Camada interna gira para mostrar o verso (o botão só inclina com o mouse). */}
              <span className="absolute inset-0 block transition-transform duration-500 ease-out motion-reduce:transition-none" style={{ transformStyle: 'preserve-3d', transform: `rotateY(${showBack ? 180 : 0}deg)` }}>
              <span className="absolute inset-0 overflow-hidden rounded-2xl border border-white/25" style={{ backfaceVisibility: 'hidden', background: cardIdentity.visual.background }}>
                <span aria-hidden className="pointer-events-none absolute -right-8 -top-10 h-32 w-32 rounded-full border border-white/10" />
                <span className="relative flex h-full flex-col gap-2 p-4">
                  <span className="flex min-w-0 items-start justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-2"><BankLogo variant="emblem" size="xs" name={cardIdentity.issuer} alternateName={card.nickname}/><strong className="truncate text-sm">{cardIdentity.issuer}</strong></span>
                    <Network brand={card.brand}/>
                  </span>
                  <span className="flex items-center justify-between gap-2">
                    <CardLimitValues limit={Number(card.credit_limit)} used={spent} remaining={availability.ready ? availability.amount : null} origin={availability.label} fromBank={availability.fromBank} />
                  </span>
                  <span className="font-mono text-sm font-bold tracking-[0.11em]">{card.last_four ? `•••• •••• •••• ${card.last_four}` : '•••• •••• •••• ----'}</span>
                  <LimitMeter percent={usage} spent={spent} className="mt-auto" />
                </span>
              </span>
              <span className="absolute inset-0 overflow-hidden rounded-2xl border border-white/20" style={{ backfaceVisibility: 'hidden', transform: 'rotateY(180deg)', background: cardIdentity.visual.background }}>
                <span className="absolute inset-x-0 top-4 h-9 bg-black/90" aria-hidden />
                <span className="relative flex h-full flex-col px-4 pb-3 pt-16">
                  <span className="mb-1 flex justify-between text-[10px] font-bold uppercase tracking-wider text-white/80"><span>Assinatura autorizada</span><span>Código</span></span>
                  <span className="flex h-8 overflow-hidden rounded-sm border border-slate-400 bg-white"><span className="flex min-w-0 flex-1 items-center px-2.5 font-serif text-xs italic text-slate-700">{card.cardholder_name || card.nickname}</span><span className="flex w-12 items-center justify-center border-l border-slate-400 font-mono text-xs font-black text-slate-900">•••</span></span>
                  <span className="mt-auto text-[10px] leading-tight text-white/80">Uso pessoal. Em caso de perda ou roubo, contate o emissor.</span>
                </span>
              </span>
              </span>
            </button>
          </div>;
        })}
      </div>
      <div aria-label="Ações de informação do cartão" className="mx-auto mt-1 flex w-full max-w-2xl flex-wrap items-center justify-center gap-1.5 text-[11px]">
        <button type="button" disabled={!selected.last_four} onClick={event => { void handleCopyField('number', event); }} className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1 font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-40"><Copy size={12}/>Final do cartão</button>
        <button type="button" disabled={!selected.cardholder_name} onClick={event => { void handleCopyField('holder', event); }} className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1 font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-40"><Copy size={12}/>Titular</button>
        <button type="button" disabled={expiryLabel === '—'} onClick={event => { void handleCopyField('expiry', event); }} className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1 font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-40"><Copy size={12}/>Validade</button>
        <button type="button" aria-pressed={isFlipped} onClick={() => setIsFlipped(value => !value)} className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1 font-semibold text-slate-200 hover:bg-slate-800"><RotateCcw size={12}/>{isFlipped ? 'Ver frente' : 'Ver verso'}</button>
        <button type="button" onClick={() => onCard(selected)} className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-blue-500/50 px-2.5 py-1 font-semibold text-blue-300 hover:bg-blue-950/30">Detalhes</button>
      </div>
    </> : <>
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-0.5 sm:gap-2">
        <button type="button" disabled={displayCards.length < 2} onClick={() => cycle(-1)} aria-label="Cartão anterior" className="flex min-h-9 min-w-9 items-center justify-center rounded-full p-1 text-slate-200 transition-colors hover:bg-slate-800/70 disabled:opacity-30"><ArrowLeft size={17}/></button>
        <div className="mx-auto w-full min-w-0 max-w-[265px] sm:max-w-[340px]">
          <div className="relative w-full touch-none select-none" style={{ paddingTop: rear.length * 14 }}
            onPointerDownCapture={event => {
              if (!event.isPrimary || event.button !== 0 || drag.current) return;
              preventOpen.current = false;
              drag.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
            }}
            onPointerMoveCapture={event => {
              const gesture = drag.current;
              if (!gesture || gesture.pointerId !== event.pointerId) return;
              const dx = event.clientX - gesture.x;
              const dy = event.clientY - gesture.y;
              if (!gesture.moved && Math.hypot(dx, dy) >= CARD_GESTURE_SLOP) {
                gesture.moved = true;
                preventOpen.current = true;
                setDragging(true);
                try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* pointer ended */ }
              }
              if (!gesture.moved) return;
              const horizontal = Math.abs(dx) >= Math.abs(dy);
              setDragOffset(horizontal ? Math.max(-65, Math.min(65, dx)) : 0);
              setDragOffsetY(horizontal ? 0 : Math.max(0, Math.min(70, dy * 0.6)));
            }}
            onPointerUpCapture={event => {
              const gesture = drag.current;
              if (!gesture || gesture.pointerId !== event.pointerId) return;
              // Use release coordinates even if WebView coalesced pointermove.
              const result = classifyCardSwipe(event.clientX - gesture.x, event.clientY - gesture.y);
              preventOpen.current = gesture.moved || result !== 'tap';
              drag.current = null;
              setDragging(false);
              setDragOffset(0);
              setDragOffsetY(0);
              if (result === 'next') cycle(1);
              else if (result === 'previous') cycle(-1);
              else if (result === 'picker' && displayCards.length > 1) setPickerOpen(true);
            }}
            onPointerCancelCapture={event => {
              if (drag.current?.pointerId !== event.pointerId) return;
              drag.current = null;
              preventOpen.current = true;
              setDragging(false);
              setDragOffset(0);
              setDragOffsetY(0);
            }}
            onLostPointerCapture={event => {
              if (event.target !== event.currentTarget || drag.current?.pointerId !== event.pointerId) return;
              drag.current = null;
              preventOpen.current = true;
              setDragging(false);
              setDragOffset(0);
              setDragOffsetY(0);
            }}
            onPointerLeave={event => {
              if (event.pointerType !== 'mouse' || drag.current?.pointerId !== event.pointerId || drag.current.moved) return;
              drag.current = null;
            }}
            onClickCapture={event => {
              if (!preventOpen.current || event.detail === 0) return;
              preventOpen.current = false;
              event.preventDefault();
              event.stopPropagation();
            }}>
            {rear.map((card, rearIndex) => {
              const cardIdentity = identity(card);
              return <button type="button" key={card.id} onClick={() => selectCard(card.id)} aria-label={`Selecionar ${card.nickname}`} className="absolute inset-x-0 top-0 mx-auto h-14 rounded-t-2xl border border-white/20 shadow-xl transition-all duration-300 ease-out" style={{ zIndex: rearIndex + 1, width: `${92 + rearIndex * 3}%`, transform: `translateY(${rearIndex * 14}px)`, background: cardIdentity.visual.background }} />;
            })}
            <div
              className={`relative z-30 aspect-[1.586/1] w-full touch-none select-none motion-reduce:transition-none ${dragging ? "transition-none" : "transition-transform duration-200"}`}
              style={{ perspective: '1000px', transform: `translate(${dragOffset}px, ${dragOffsetY}px)` }}
              onClick={() => setIsFlipped(value => !value)}
               role="button"
              tabIndex={0}
              aria-label={isFlipped ? 'Mostrar frente do cartão' : 'Mostrar verso do cartão'}
              aria-pressed={isFlipped}
              onKeyDown={event => {
                if (event.target !== event.currentTarget) return;
                if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); cycle(event.key === 'ArrowRight' ? 1 : -1); }
                if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setIsFlipped(value => !value); }
              }}
            >
              <div className="absolute inset-0 transition-transform duration-500 ease-out motion-reduce:transition-none" style={{ transformStyle: 'preserve-3d', transform: `rotateY(${isFlipped ? 180 : 0}deg)` }}>
                <div className="absolute inset-0 overflow-hidden rounded-2xl border border-white/25 shadow-2xl" style={{ backfaceVisibility: 'hidden', background: front!.visual.background }}>
                  <div aria-hidden className="pointer-events-none absolute -right-8 -top-10 h-36 w-36 rounded-full border border-white/10" />
                  <div className="relative grid h-full grid-rows-[auto_auto_auto_1fr] gap-1.5 p-3 text-white sm:gap-2 sm:p-4">
                    <div className="flex min-w-0 items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-2"><BankLogo variant="emblem" size="xs" name={front!.issuer} alternateName={selected.nickname}/><strong className="truncate text-sm">{front!.issuer}</strong></div>
                      <Network brand={selected.brand}/>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <CardLimitValues limit={Number(selected.credit_limit)} used={selectedSpent} remaining={limitState === 'READY' ? available : null} origin={availableLabel} fromBank={hasBankLimit} />
                    </div>
                    <button type="button" data-card-section="number" onClick={event => { void handleCopyField('number', event); }} disabled={!selected.last_four} aria-label="Copiar apenas os quatro últimos dígitos do cartão" title="Copiar final do cartão" className="flex min-h-8 min-w-0 items-center justify-between gap-2 rounded-lg border border-white/15 bg-black/20 px-2.5 py-1.5 text-left transition hover:bg-black/30 disabled:pointer-events-none">
                      <span className="min-w-0 whitespace-nowrap font-mono text-[clamp(0.68rem,3.1vw,0.95rem)] font-bold tracking-[0.11em] text-white">{maskedNumber}</span>
                      <Copy size={12} className="shrink-0 text-white/80" aria-hidden/>
                    </button>
                    <LimitMeter percent={selectedUsage} spent={selectedSpent} className="self-end" />
                  </div>
                </div>
                <div className="absolute inset-0 overflow-hidden rounded-2xl border border-white/20 text-white shadow-2xl" style={{ backfaceVisibility: 'hidden', transform: 'rotateY(180deg)', background: front!.visual.background }}>
                  <div className="absolute inset-x-0 top-4 h-9 bg-black/90 shadow-inner sm:top-5 sm:h-10" aria-label="Faixa magnética"/>
                  <div className="relative flex h-full flex-col px-3.5 pb-2.5 pt-[3.75rem] sm:px-5 sm:pb-3 sm:pt-[4.35rem]">
                    <div>
                      <div className="mb-1 flex items-end justify-between gap-2 text-[10px] font-bold uppercase tracking-wider text-white/80">
                        <span>Assinatura autorizada</span>
                        <span>Código de segurança</span>
                      </div>
                      <div className="flex h-8 overflow-hidden rounded-sm border border-slate-400 bg-white shadow-inner sm:h-10">
                        <div className="flex min-w-0 flex-1 items-center bg-[repeating-linear-gradient(0deg,#f8fafc_0px,#f8fafc_3px,#e2e8f0_4px)] px-2.5 font-serif text-xs italic text-slate-700 sm:px-3 sm:text-sm">{selected.cardholder_name || selected.nickname}</div>
                        <div className="flex w-12 shrink-0 items-center justify-center border-l border-slate-400 bg-white font-mono text-xs font-black tracking-widest text-slate-900 sm:w-16">•••</div>
                      </div>
                    </div>
                    <p className="mt-1 line-clamp-2 text-[10px] leading-tight text-white/80">Este cartão é de uso pessoal. Em caso de perda ou roubo, contate imediatamente a instituição emissora.</p>
                    <div className="mt-auto flex items-end justify-between gap-2 border-t border-white/15 pt-1.5">
                      <div className="min-w-0">
                        <strong className="block truncate text-[10px] sm:text-xs">{front!.issuer}</strong>
                        <span className="block truncate font-mono text-[10px] text-white/80">{maskedNumber}</span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button type="button" data-card-section="holder" aria-label="Copiar titular do cartão" title="Copiar titular" disabled={!selected.cardholder_name} onClick={event => { void handleCopyField('holder', event); }} className="flex min-h-7 items-center gap-1 rounded-md border border-white/25 bg-black/35 px-2 py-1 text-[10px] font-bold text-white disabled:opacity-50 disabled:pointer-events-none"><Copy size={11}/>Titular</button>
                        <button type="button" data-card-section="expiry" aria-label="Copiar validade do cartão" title="Copiar validade" disabled={expiryLabel === '—'} onClick={event => { void handleCopyField('expiry', event); }} className="flex min-h-7 items-center gap-1 rounded-md border border-white/25 bg-black/35 px-2 py-1 text-[10px] font-bold text-white disabled:opacity-50 disabled:pointer-events-none"><Copy size={11}/>Validade</button>
                        <button type="button" onClick={event => { event.stopPropagation(); onCard(selected); }} className="min-h-7 rounded-md border border-white/25 bg-white/15 px-2.5 py-1 text-[10px] font-bold text-white">Detalhes</button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
        <button type="button" disabled={displayCards.length < 2} onClick={() => cycle(1)} aria-label="Próximo cartão" className="flex min-h-9 min-w-9 items-center justify-center rounded-full p-1 text-slate-200 transition-colors hover:bg-slate-800/70 disabled:opacity-30"><ArrowRight size={17}/></button>
      </div>
    </>}
    {/* Ações, confirmação de cópia e dica valem para celular e web. */}
    {selected && <>
      <div className={`mt-2 grid grid-cols-3 gap-1.5 ${isDesktop ? 'mx-auto max-w-xl' : ''}`}>
        <button type="button" onClick={() => onNewExpense?.(selected)} className="flex min-h-8 min-w-0 items-center justify-center gap-1 rounded-lg bg-blue-600 px-1.5 py-1.5 text-[10px] font-bold text-white sm:text-xs"><Plus size={13} className="shrink-0"/><span className="truncate">Despesa</span></button>
        <button type="button" onClick={() => onPayInvoice?.(selected)} className="flex min-h-8 min-w-0 items-center justify-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/12 px-1.5 py-1.5 text-[10px] font-bold text-emerald-200 sm:text-xs"><CreditCard size={13} className="shrink-0"/><span className="truncate">Pagar fatura</span></button>
        <button type="button" onClick={() => onEditCard(selected)} className="flex min-h-8 min-w-0 items-center justify-center gap-1 rounded-lg border border-slate-700 px-1.5 py-1.5 text-[10px] font-bold text-slate-200 sm:text-xs"><Pencil size={13} className="shrink-0"/><span className="truncate">Editar cartão</span></button>
      </div>
      {copyFeedback && <p role="status" className="mt-1.5 flex items-center justify-center gap-1 text-center text-[10px] text-emerald-300"><Check size={12}/>{copyFeedback}</p>}
      <p className="mt-1.5 flex items-center justify-center gap-1 text-center text-[10px] text-slate-400"><RotateCcw size={11}/>{isDesktop ? `${index + 1} de ${displayCards.length} · Clique para selecionar · ← → para trocar` : `${index + 1} de ${displayCards.length} · Toque para virar · Deslize para trocar`}</p>
      {pickerOpen && createPortal(
        <CardPickerStack
          cards={displayCards}
          selectedId={selected.id}
          identity={identity}
          availabilityFor={availabilityFor}
          onPick={card => { selectCard(card.id); setPickerOpen(false); }}
          onClose={() => setPickerOpen(false)}
        />, document.body)}
    </>}
  </section>;
};
