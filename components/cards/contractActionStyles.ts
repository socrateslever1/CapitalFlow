/** Shared action rhythm for loan cards in mobile WebView and web. */
export const contractActionGrid = 'grid w-full min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,8.5rem),1fr))] gap-2';
export const contractActionButton = 'inline-flex min-h-11 min-w-0 items-center justify-center gap-2 rounded-lg border px-2 py-2 text-center text-xs font-semibold leading-tight touch-manipulation transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:opacity-50';
export const contractActionNeutral = contractActionButton + ' border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 active:bg-slate-700';
export const contractActionReceive = contractActionButton + ' border-emerald-700 bg-emerald-700 text-white hover:bg-emerald-600 active:bg-emerald-800';
