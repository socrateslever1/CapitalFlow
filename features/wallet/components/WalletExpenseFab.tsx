import React, { useEffect, useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { AppIcon } from '../../../components/icons/AppIcons';
import { AccountMovementModal } from '../../../components/wallet/AccountMovementModal';
import { Modal } from '../../../components/ui/Modal';
import { useLocation, useNavigate } from 'react-router-dom';
import { useWalletSnapshot } from '../hooks/useWalletSnapshot';
import { restoreQuickActionFocusAfterDialog } from './walletQuickActionFocus';
import QuickExpenseModal from './QuickExpenseModal';

const menuItemClass = 'flex min-h-12 min-w-0 items-center justify-start gap-2 rounded-lg border border-slate-700/80 bg-slate-900 px-3 py-2.5 text-left text-xs font-semibold leading-snug text-slate-100 transition-colors hover:border-blue-500/60 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400';
const QuickIncomeModal = React.lazy(() => import('./QuickIncomeModal').then(module => ({ default: module.QuickIncomeModal })));

/** Financial data is not fetched until the user actually opens the expense form. */
const ExpenseModalOnDemand: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { data, loading, error, refresh } = useWalletSnapshot();
  if (loading) return <div role="status" aria-label="Preparando lançamento de despesa"
    className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 text-sm text-slate-100">
    Preparando lançamento...
  </div>;
  if (error || !data) return <div role="alert" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4">
    <div className="w-full max-w-sm rounded-xl border border-rose-700/40 bg-slate-900 p-4 text-sm text-rose-200">
      {error || 'Não foi possível carregar contas e cartões.'}
      <button type="button" onClick={onClose} className="mt-3 block min-h-11 rounded-lg bg-slate-800 px-4 text-white">Fechar</button>
    </div>
  </div>;
  return <QuickExpenseModal accounts={data.accounts} cards={data.cards} onClose={onClose}
    onSaved={async () => { await refresh(); window.dispatchEvent(new Event('capitalflow:wallet-updated')); }}/>;
};

/** Loads the personal wallet only after the user opens the movement flow. */
const MovementModalOnDemand: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { data, loading, error, refresh } = useWalletSnapshot();
  if (loading) return <Modal onClose={onClose} title="Preparando movimentação"
    subtitle="Carregando suas contas, cartões e faturas." size="sm" compact variant="wallet"
    footerMode="custom" footer={<button type="button" onClick={onClose} className="min-h-11 w-full rounded-lg border border-slate-700 bg-slate-950 px-4 text-sm font-semibold text-slate-200">Cancelar</button>}>
    <p role="status" className="text-sm text-slate-300">Aguarde enquanto a Carteira é carregada.</p>
  </Modal>;
  if (error || !data) return <Modal onClose={onClose} title="Movimentação indisponível"
    subtitle="Não foi possível carregar os dados da Carteira." size="sm" compact variant="wallet"
    footerMode="custom" footer={<button type="button" onClick={onClose} className="min-h-11 w-full rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white">Fechar</button>}>
    <p role="alert" className="text-sm text-rose-200">{error || 'Não foi possível carregar contas, cartões e faturas.'}</p>
  </Modal>;
  return <AccountMovementModal accounts={data.accounts} cards={data.cards} expenses={data.expenses} installments={data.installments}
    onClose={onClose} onSaved={async () => { await refresh(); window.dispatchEvent(new Event('capitalflow:wallet-updated')); }} />;
};

export const WalletExpenseFab: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const onCards = location.pathname.startsWith('/carteira/cartoes');
  const [menuOpen, setMenuOpen] = useState(false);
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [incomeOpen, setIncomeOpen] = useState(false);
  const [movementOpen, setMovementOpen] = useState(false);
  const [visible, setVisible] = useState(true);
  const lastScrollY = useRef(0);
  const fabButtonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuWasOpenRef = useRef(false);
  const restoreFocusOnCloseRef = useRef(false);

  // Esconde o botão ao rolar para baixo e o mostra ao rolar para cima ou no topo.
  useEffect(() => {
    const readY = (target: EventTarget | null) =>
      target === document || target === null ? window.scrollY : (target as HTMLElement).scrollTop ?? 0;
    const onScroll = (event: Event) => {
      const y = readY(event.target);
      const delta = y - lastScrollY.current;
      lastScrollY.current = y;
      if (Math.abs(delta) < 6) return;
      setVisible(delta < 0 || y < 24);
    };
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => document.removeEventListener('scroll', onScroll, { capture: true });
  }, []);

  useEffect(() => {
    const searchParams = new URLSearchParams(location.search);
    const action = searchParams.get('lancamento');
    if (action !== 'expense' && action !== 'income') return;
    setMenuOpen(false);
    setExpenseOpen(action === 'expense');
    setIncomeOpen(action === 'income');
    searchParams.delete('lancamento');
    const search = searchParams.toString();
    navigate({ pathname: location.pathname, search: search ? `?${search}` : '' }, { replace: true });
  }, [location.pathname, location.search, navigate]);

  useEffect(() => {
    if (!menuOpen) return;
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        restoreFocusOnCloseRef.current = true;
        setMenuOpen(false);
      }
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [menuOpen]);

  useEffect(() => {
    if (menuOpen) {
      menuWasOpenRef.current = true;
      return;
    }
    if (menuWasOpenRef.current) {
      if (restoreFocusOnCloseRef.current) fabButtonRef.current?.focus();
      menuWasOpenRef.current = false;
      restoreFocusOnCloseRef.current = false;
    }
  }, [menuOpen]);

  const goToAction = (path: string) => {
    restoreFocusOnCloseRef.current = false;
    setMenuOpen(false);
    navigate(path);
  };

  const closeMenu = (restoreFocus: boolean) => {
    restoreFocusOnCloseRef.current = restoreFocus;
    setMenuOpen(false);
  };

  const closeMovement = () => {
    setMovementOpen(false);
    restoreQuickActionFocusAfterDialog(window.requestAnimationFrame.bind(window), () => fabButtonRef.current);
  };

  return <>
    {menuOpen && <button type="button" aria-label="Fechar ações rápidas" onClick={() => closeMenu(true)} className="fixed inset-0 z-30 cursor-default bg-slate-950/20 backdrop-blur-[1px]"/>}
    <div className={`fab-action-container fixed md:bottom-8 right-6 z-[var(--z-fab)] flex flex-col-reverse items-end gap-2 mb-safe transition-all duration-200 ${onCards ? 'bottom-28' : 'bottom-20'} ${visible || menuOpen ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-24 opacity-0'}`}>
      <button
        ref={fabButtonRef}
        type="button"
        aria-label={menuOpen ? 'Fechar ações rápidas' : 'Abrir ações rápidas'}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        aria-controls="wallet-quick-actions"
        onClick={() => {
          if (menuOpen) closeMenu(true);
          else {
            restoreFocusOnCloseRef.current = false;
            setMenuOpen(true);
          }
        }}
        className={`cf-motion-press flex h-12 w-12 items-center justify-center rounded-full border border-white/15 text-white shadow-lg transition-[transform,background-color] duration-150 ${menuOpen ? 'rotate-90 bg-slate-700' : 'bg-blue-600 hover:bg-blue-500'}`}
      >
        {menuOpen ? <X size={21}/> : <Plus size={22} strokeWidth={2.5}/>}
      </button>
      {menuOpen && <div id="wallet-quick-actions" ref={menuRef} role="menu" aria-label="Ações rápidas da Carteira"
        onKeyDown={event => {
          const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') || []);
          const currentIndex = items.indexOf(document.activeElement as HTMLElement);
          if (!items.length || currentIndex < 0) return;
          const nextIndex = event.key === 'ArrowDown' || event.key === 'ArrowRight'
            ? (currentIndex + 1) % items.length
            : event.key === 'ArrowUp' || event.key === 'ArrowLeft'
              ? (currentIndex - 1 + items.length) % items.length
              : event.key === 'Home' ? 0
                : event.key === 'End' ? items.length - 1
                  : -1;
          if (nextIndex < 0) return;
          event.preventDefault();
          items[nextIndex].focus();
        }}
        className="grid w-[min(19rem,calc(100vw-2rem))] max-h-[min(68dvh,26rem)] grid-cols-2 gap-2 overflow-y-auto rounded-xl border border-slate-700 bg-slate-950 p-2.5 shadow-xl shadow-black/40 animate-in fade-in duration-150">
        <button role="menuitem" type="button" onClick={() => { setMenuOpen(false); setExpenseOpen(true); }}
          className={menuItemClass + ' border-blue-500/40 bg-blue-600/15 text-white hover:bg-blue-600/25'}>
          <AppIcon name="expense" size={18} />Adicionar despesa
        </button>
        <button role="menuitem" type="button" onClick={() => { closeMenu(false); setMovementOpen(true); }} className={menuItemClass}>
          <AppIcon name="transfer" size={18} />Transferir / movimentar
        </button>
        <button role="menuitem" type="button" onClick={() => { setMenuOpen(false); setIncomeOpen(true); }}
          className={menuItemClass + ' border-emerald-700/50 bg-emerald-950/30 text-emerald-100 hover:bg-emerald-950/60'}>
          <AppIcon name="income" size={18} />Receber valor
        </button>
        <button role="menuitem" type="button" onClick={() => goToAction('/carteira/cartoes?acao=novo-cartao')} className={menuItemClass}>
          <AppIcon name="wallet" size={18} />Adicionar cartão
        </button>
        <button role="menuitem" type="button" onClick={() => goToAction('/carteira/contas?acao=nova-conta')} className={menuItemClass}>
          <AppIcon name="bank" size={18} />Adicionar conta
        </button>
        <button role="menuitem" type="button" onClick={() => goToAction('/carteira/dividas?acao=novo-compromisso')} className={menuItemClass}>
          <AppIcon name="calendar" size={18} />Compromisso
        </button>
        <button role="menuitem" type="button" onClick={() => goToAction('/carteira/notificacoes')} className={menuItemClass + ' col-span-2'}>
          <AppIcon name="bell" size={18} />Notificações bancárias
        </button>
      </div>}
    </div>
    {expenseOpen && <ExpenseModalOnDemand onClose={() => setExpenseOpen(false)}/>}
    {incomeOpen && <React.Suspense fallback={<div role="status" className="fixed inset-0 z-[2000] grid place-items-center bg-slate-950/80 text-sm text-slate-100">Preparando recebimento...</div>}>
      <QuickIncomeModal onClose={() => setIncomeOpen(false)}/>
    </React.Suspense>}
    {movementOpen && <MovementModalOnDemand onClose={closeMovement} />}
  </>;
};
