import { AppIcon } from '../components/icons/AppIcons';
import React, { useEffect, useRef, useState } from 'react';
import { MarqueeText } from '../components/ui/MarqueeText';
import {
  LayoutDashboard, Users, Wallet, LayoutGrid, Calculator, ArrowRightLeft,
  Gavel, MessageSquare, CreditCard, GripVertical, Check, X,
} from 'lucide-react';
import type { AppTab } from '../types';
import { DEFAULT_MOBILE_NAV, moveMobileTab, normalizeMobileNavOrder } from './navigationPreferences';
import { navLabel } from '../i18n';
import { useI18n } from '../i18n/useI18n';

interface BottomNavProps {
  activeTab: string;
  setActiveTab: (tab: AppTab) => void;
  onOpenNav: () => void;
  onNewLoan: () => void;
  navOrder: string[];
  mobileNavOrder: AppTab[];
  saveMobileNavOrder: (tabs: AppTab[]) => Promise<void>;
  primaryColor?: string;
  isStaff?: boolean;
  onGoBack?: () => void;
  availableTabs?: AppTab[];
}

const iconFor = (tab: AppTab, active: boolean): React.ReactNode => {
  const cls = active ? 'text-blue-400' : '';
  const size = 20;
  const muted = !active;
  switch (tab) {
    case 'DASHBOARD': return <AppIcon name="dashboard" size={25} muted={muted} />;
    case 'DOSSIER': return <AppIcon name="statement" size={25} muted={muted} />;
    case 'CLIENTS': return <AppIcon name="clients" size={25} muted={muted} />;
    case 'SOURCES': return <AppIcon name="capital" size={25} muted={muted} />;
    case 'MY_WALLET': return <AppIcon name="wallet" size={25} muted={muted} />;
    case 'SIMULATOR': return <AppIcon name="simulator" size={25} muted={muted} />;
    case 'LEGAL': return <AppIcon name="legal" size={25} muted={muted} />;
    case 'SUPPORT': return <AppIcon name="assistant" size={25} muted={muted} />;
    default: return <LayoutGrid size={size} className={cls}/>;
  }
};
// Nomes curtos das abas vêm do sistema de idiomas (i18n/locales).
const labelFor = (tab: AppTab): string => navLabel(tab, { short: true });

export const BottomNav: React.FC<BottomNavProps> = ({
  activeTab, setActiveTab, mobileNavOrder, saveMobileNavOrder, navOrder, availableTabs = [...DEFAULT_MOBILE_NAV],
}) => {
  useI18n(); // re-renderiza os nomes das abas quando o idioma muda
  const scrollRef = useRef<HTMLDivElement>(null);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draftOrder, setDraftOrder] = useState<AppTab[]>(() => normalizeMobileNavOrder(mobileNavOrder));
  const [notice, setNotice] = useState('');
  const draggedRef = useRef<{ tab: AppTab; pointer: number } | null>(null);
  const scrollingRef = useRef<{ pointer: number; startX: number; startScroll: number; moved: boolean } | null>(null);

  useEffect(() => {
    if (!editing) setDraftOrder(normalizeMobileNavOrder(mobileNavOrder));
  }, [mobileNavOrder, editing]);

  useEffect(() => {
    if (editing || !scrollRef.current) return;
    const activeButton = scrollRef.current.querySelector<HTMLElement>(`[data-mobile-nav-tab="${activeTab}"]`);
    activeButton?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }, [activeTab, editing]);

  const enterEdit = () => {
    setDraftOrder(normalizeMobileNavOrder(mobileNavOrder));
    setNotice('');
    setEditing(true);
    draggedRef.current = null;
    scrollingRef.current = null;
  };
  const cancelEdit = () => {
    if (saving) return;
    setDraftOrder(normalizeMobileNavOrder(mobileNavOrder));
    setEditing(false);
    draggedRef.current = null;
  };
  const finishEdit = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await saveMobileNavOrder(draftOrder);
      setNotice('');
    } catch {
      // Parent saved the order on this device before trying the network.
      setNotice('Ordem salva neste aparelho. Sincronização pendente.');
    } finally {
      setSaving(false);
      setEditing(false);
    }
  };

  const onTabPointerDown = (event: React.PointerEvent<HTMLButtonElement>, tab: AppTab) => {
    if (!editing || saving) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    draggedRef.current = { tab, pointer: event.pointerId };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onTabPointerMove = (event: React.PointerEvent<HTMLButtonElement>) => {
    const dragged = draggedRef.current;
    if (!editing || !dragged || dragged.pointer !== event.pointerId) return;
    event.preventDefault();
    const scroll = scrollRef.current;
    if (scroll) {
      const rect = scroll.getBoundingClientRect();
      if (event.clientX < rect.left + 34) scroll.scrollLeft -= 17;
      if (event.clientX > rect.right - 34) scroll.scrollLeft += 17;
    }
    const target = document.elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLElement>('[data-mobile-nav-tab]')
      ?.dataset.mobileNavTab as AppTab | undefined;
    if (target && target !== dragged.tab) {
      setDraftOrder(previous => moveMobileTab(previous, dragged.tab, target));
    }
  };
  const onTabPointerEnd = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (draggedRef.current?.pointer !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    draggedRef.current = null;
  };

  const onScrollPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (editing || event.pointerType !== 'mouse' || event.button !== 0) return;
    const scroll = scrollRef.current;
    if (!scroll) return;
    scrollingRef.current = {
      pointer: event.pointerId, startX: event.clientX,
      startScroll: scroll.scrollLeft, moved: false,
    };
  };
  const onScrollPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const gesture = scrollingRef.current;
    if (editing || !gesture || gesture.pointer !== event.pointerId || !scrollRef.current) return;
    if (Math.abs(event.clientX - gesture.startX) <= 8 && !gesture.moved) return;
    gesture.moved = true;
    scrollRef.current.scrollLeft = gesture.startScroll - (event.clientX - gesture.startX);
    event.preventDefault();
  };
  const onScrollPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (scrollingRef.current?.pointer !== event.pointerId) return;
    // Click follows pointerup, so keep the scroll gesture until the click.
    if (!scrollingRef.current.moved) scrollingRef.current = null;
  };

  return (
    <div data-editing={editing ? 'true' : undefined} className="bottom-nav-mobile md:hidden fixed bottom-0 inset-x-0 z-[var(--z-nav,200)] border-t border-slate-800 bg-slate-950/95 backdrop-blur-xl pb-safe">
      {editing ? (
        <div className="flex min-h-10 items-center justify-between gap-2 border-b border-slate-800 px-3 py-1">
          <span className="text-[11px] font-semibold text-slate-300">Arraste os ícones para organizar</span>
          <div className="flex items-center gap-1">
            <button type="button" aria-label="Cancelar organização" disabled={saving}
              onClick={cancelEdit} className="flex min-h-9 items-center gap-1 rounded-md px-2 text-xs text-slate-300 disabled:opacity-50">
              <X size={15}/> Cancelar
            </button>
            <button type="button" aria-label="Salvar ordem dos botões" disabled={saving}
              onClick={() => void finishEdit()} className="flex min-h-9 items-center gap-1 rounded-md bg-blue-600 px-2.5 text-xs font-bold text-white disabled:opacity-50">
              <Check size={15}/> {saving ? 'Salvando' : 'Concluir'}
            </button>
          </div>
        </div>
      ) : (
        <button type="button" aria-label="Organizar ordem dos botões"
          title="Organizar barra" onClick={enterEdit}
          className="absolute right-1 top-1/2 z-10 flex h-11 w-8 -translate-y-1/2 items-center justify-center rounded-lg border border-slate-800 bg-slate-900/95 text-slate-400 shadow-sm">
          <GripVertical size={14}/>
        </button>
      )}
      <div
        ref={scrollRef}
        role="navigation" aria-label="Navegação principal"
        onPointerDown={onScrollPointerDown}
        onPointerMove={onScrollPointerMove}
        onPointerUp={onScrollPointerUp}
        onPointerCancel={() => { scrollingRef.current = null; }}
        className={'flex items-center gap-2.5 overflow-x-auto hide-scrollbar pl-3 pr-12 py-2.5 scroll-smooth ' +
          (editing ? 'select-none' : 'cursor-grab')}
        style={{ WebkitOverflowScrolling: 'touch', touchAction: editing ? 'none' : 'pan-x' }}
      >
        {draftOrder.filter(tab => availableTabs.includes(tab) && (tab !== 'MY_WALLET' || navOrder.includes('MY_WALLET'))).map(tab => (
          <button key={tab} type="button" data-mobile-nav-tab={tab}
            aria-label={editing ? 'Arrastar '+ labelFor(tab) : labelFor(tab)}
            aria-current={!editing && activeTab === tab ? 'page' : undefined}
            onPointerDown={event => onTabPointerDown(event, tab)}
            onPointerMove={onTabPointerMove}
            onPointerUp={onTabPointerEnd}
            onPointerCancel={onTabPointerEnd}
            onClick={event => {
              if (editing || scrollingRef.current?.moved) { event.preventDefault(); scrollingRef.current = null; return; }
              setActiveTab(tab);
            }}
            className={'flex min-h-16 min-w-[84px] shrink-0 flex-col items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 motion-safe:transition-transform motion-safe:duration-150 motion-safe:ease-[cubic-bezier(0.23,1,0.32,1)] motion-safe:active:scale-95 ' +
              (editing ? 'cursor-grab touch-none border border-dashed border-slate-600 active:bg-slate-800' :
                activeTab === tab ? 'bg-blue-600/20 ring-1 ring-inset ring-blue-500/50 text-blue-100' : 'text-slate-300 hover:bg-slate-800 hover:text-white')}
            style={editing ? { touchAction: 'none' } : undefined}
          >
            <span data-cf-icon-active={activeTab === tab} className={`inline-flex items-center justify-center ${activeTab === tab ? '' : 'cf-icon-interactive'}`}>
              {iconFor(tab, activeTab === tab)}
            </span>
            <MarqueeText text={labelFor(tab)} className={'w-full text-center text-[11.5px] font-semibold leading-tight transition-colors duration-200 ' +
              (activeTab === tab ? 'text-blue-100' : '')} />
          </button>
        ))}
      </div>
      {notice && !editing && (
        <div role="status" className="border-t border-amber-900/50 px-3 py-1 text-center text-[10px] text-amber-200">
          {notice}
        </div>
      )}
    </div>
  );
};
