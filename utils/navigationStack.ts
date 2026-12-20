/**
 * Pilha local de abas sincronizada com o histórico de rotas.
 *
 * Voltar da Carteira desempilha a rota (/carteira/* -> /painel) e a aba
 * volta a ser DASHBOARD. Se a pilha apenas empilhasse a aba nova, ela
 * viraria [DASHBOARD, MY_WALLET, DASHBOARD] e o próximo Voltar no Painel
 * leria essa pilha e retornaria para a Carteira — ping-pong infinito
 * Painel <-> Carteira. Retornar a uma aba que já está logo abaixo do topo
 * é um retorno: desempilha em vez de empilhar.
 */
export function nextNavigationStack<T extends string>(stack: T[], activeTab: T): T[] {
  if (stack[stack.length - 1] === activeTab) return stack;
  if (stack.length > 1 && stack[stack.length - 2] === activeTab) {
    return stack.slice(0, -1);
  }
  return [...stack, activeTab];
}
