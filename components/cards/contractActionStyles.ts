/** Shared action rhythm for loan cards in mobile WebView and web.
 * Grade simétrica por quantidade real de ações: cada botão cresce para
 * preencher a linha (flex-1), então 1 ocupa a linha, 2 dividem metade,
 * 3 fazem 2 + 1 inteiro e 4 fazem 2x2 — nunca sobra vão vazio ao lado
 * de um botão órfão, em qualquer largura ou tamanho de fonte. A base em
 * porcentagem (não em rem) mantém 2 por linha no celular mesmo com a
 * fonte do sistema em 200%. */
export const contractActionGrid = 'flex w-full min-w-0 flex-wrap gap-2';
export const contractActionButton = 'inline-flex min-h-[48px] min-w-0 flex-1 basis-[calc(50%-0.25rem)] sm:basis-[calc(25%-0.375rem)] items-center justify-center gap-[8px] rounded-lg border px-[8px] py-[8px] text-center text-[clamp(12px,0.75rem,16px)] font-semibold [overflow-wrap:anywhere] leading-tight touch-manipulation transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:opacity-50';
export const contractActionNeutral = contractActionButton + ' border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 active:bg-slate-700';
export const contractActionReceive = contractActionButton + ' border-emerald-700 bg-emerald-700 text-white hover:bg-emerald-600 active:bg-emerald-800';
export const contractActionArchive = contractActionButton + ' border-amber-400/25 bg-amber-500/10 text-amber-100 hover:border-amber-400/50 hover:bg-amber-500/20 active:bg-amber-500/20 focus-visible:ring-amber-300';
export const contractActionRestore = contractActionButton + ' border-emerald-400/30 bg-emerald-500/10 text-emerald-100 hover:bg-emerald-500/20 active:bg-emerald-500/20 focus-visible:ring-emerald-300';
export const contractActionDelete = contractActionButton + ' border-rose-500/30 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20 active:bg-rose-500/20 focus-visible:ring-rose-300';
