import React from 'react';
import { Tag } from 'lucide-react';
import { CategoryGaugeIcon } from './CategoryGaugeIcon';
import { normalizeCategoryKey } from '../../features/wallet/domain/walletCategoryVisual';
import { categoriesForDirection } from '../../features/wallet/domain/walletCategories';

const isFallbackCategory = (category: string): boolean =>
  ['outros', 'sem categoria'].includes(normalizeCategoryKey(category))
  || normalizeCategoryKey(category) === 'outras receitas';

type Props = {
  categories: readonly string[];
  value: string;
  onChange: (category: string) => void;
  ariaLabel?: string;
};

/**
 * Escolha de categoria por ícones temáticos, em grade responsiva que
 * quebra de linha: nenhum rótulo cortado nem categoria escondida atrás
 * de rolagem horizontal (correção de 23/12/2026). Quem chama entrega a
 * lista já filtrada pela direção (receita × despesa) e sem repetição —
 * ver `categoriesForDirection`.
 */
export const CategoryIconPicker: React.FC<Props> = ({ categories, value, onChange, ariaLabel = 'Categoria' }) => {
  // "Outros" (e "Sem categoria") sempre por último: é a opção de reserva.
  const ordered = [...categories.filter(category => !isFallbackCategory(category)), ...categories.filter(isFallbackCategory)];
  return (
    <div role="radiogroup" aria-label={ariaLabel}
      className="grid grid-cols-4 gap-1.5 min-[430px]:grid-cols-5">
      {ordered.map(category => {
        const selected = normalizeCategoryKey(category) === normalizeCategoryKey(value);
        return (
          <button key={category} type="button" role="radio" aria-checked={selected}
            onClick={() => onChange(category)}
            className={`flex min-w-0 flex-col items-center gap-1 rounded-xl border px-1 py-2 text-center transition ${
              selected ? 'border-blue-500/80 bg-blue-500/10' : 'border-transparent hover:bg-slate-800/60'}`}>
            <CategoryGaugeIcon category={category} size={38} />
            <span className={`w-full break-words text-[10px] font-semibold leading-[1.2] [overflow-wrap:anywhere] ${selected ? 'text-white' : 'text-slate-300'}`}>
              {category}
            </span>
          </button>
        );
      })}
    </div>
  );
};

/**
 * Campo de categoria completo. A grade é sempre a da direção da
 * operação (`income` = receita): categorias do histórico/próprias
 * passadas em `categories` só entram se couberem no lado certo, sem
 * repetir — receita nunca mostra "Contas da casa" e despesa nunca
 * mostra "Salário".
 */
export function CategoryPickerField({ value, onChange, categories, income = false, className = '' }: {
  value: string;
  onChange: (category: string) => void;
  categories?: readonly string[];
  income?: boolean;
  className?: string;
}) {
  const [creating, setCreating] = React.useState(false);
  const [draft, setDraft] = React.useState('');
  const [previous, setPrevious] = React.useState('');
  const options = categoriesForDirection(
    income ? 'IN' : 'OUT',
    [...(categories ?? []), creating ? previous : value],
  );
  const canonical = (name: string) =>
    options.find(option => normalizeCategoryKey(option) === normalizeCategoryKey(name)) ?? name;
  const confirm = () => {
    const name = draft.trim();
    if (!name) return;
    onChange(canonical(name));
    setCreating(false);
    setDraft('');
  };
  return <div className={`min-w-0 space-y-2 ${className}`}>
    <div className="flex items-center justify-between gap-2">
      <span className="flex items-center gap-1 text-xs font-semibold uppercase text-slate-300">
        <Tag size={12} aria-hidden="true" /> Categoria
      </span>
      <button type="button" aria-expanded={creating} onClick={() => {
        if (creating) onChange(previous);
        else setPrevious(value);
        setDraft('');
        setCreating(!creating);
      }}
        className="min-h-8 rounded-md border border-slate-700 px-2 text-xs font-semibold text-slate-200">
        {creating ? 'Cancelar nova categoria' : '+ Nova'}
      </button>
    </div>
    {creating && <div className="flex min-w-0 gap-2">
      <input aria-label="Nome da categoria" maxLength={100} value={draft} onChange={event => {
        const name = event.target.value;
        setDraft(name);
        onChange(name.trim() ? canonical(name.trim()) : previous);
      }}
        onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); confirm(); } }}
        className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950 p-2.5 text-sm text-white" />
      <button type="button" disabled={!draft.trim()} onClick={confirm} className="rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white disabled:opacity-50">Usar</button>
    </div>}
    <CategoryIconPicker categories={options} value={value} onChange={category => {
      setCreating(false);
      setDraft('');
      onChange(category);
    }} />
  </div>;
}
