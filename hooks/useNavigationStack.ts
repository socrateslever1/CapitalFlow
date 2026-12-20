import { useCallback, useState, useEffect } from 'react';
import { AppTab } from '../types';
import { nextNavigationStack } from '../utils/navigationStack';

const HUB_TABS: AppTab[] = ['DOSSIER', 'SOURCES', 'LEGAL', 'PROFILE', 'SETTINGS', 'CLIENTS'];

/**
 * Hook central de navegação com STACK REAL.
 * Gerencia o histórico de abas para permitir o retorno correto pelo caminho percorrido.
 */
export const useNavigationStack = (
  activeTab: AppTab,
  setActiveTab: (tab: AppTab) => void,
  _openNavHub: () => void,
) => {
  const [stack, setStack] = useState<AppTab[]>(['DASHBOARD']);

  // Sincroniza a stack quando a aba muda externamente. Retorno a uma aba
  // logo abaixo do topo (ex.: Voltar da Carteira pro Painel) desempilha;
  // empilhar criaria o loop Painel <-> Carteira (utils/navigationStack).
  useEffect(() => {
    setStack(prev => nextNavigationStack(prev, activeTab));
  }, [activeTab]);

  const goBack = useCallback(() => {
    // Volta sempre pelo caminho real percorrido na stack, sem desviar para outro menu (NavHub).
    if (stack.length > 1) {
      const newStack = stack.slice(0, -1);
      const prevTab = newStack[newStack.length - 1];
      setStack(newStack);
      setActiveTab(prevTab);
    } else if (activeTab !== 'DASHBOARD') {
      setActiveTab('DASHBOARD');
    }
  }, [activeTab, stack, setActiveTab]);

  const isInHub = HUB_TABS.includes(activeTab);

  const canGoBackPage = stack.length > 1;

  const goBackPage = useCallback(() => {
    if (stack.length <= 1) return;
    const previous = stack.slice(0, -1);
    setStack(previous);
    setActiveTab(previous[previous.length - 1]);
  }, [stack, setActiveTab]);

  return { goBack, goBackPage, canGoBackPage, isInHub };
};
