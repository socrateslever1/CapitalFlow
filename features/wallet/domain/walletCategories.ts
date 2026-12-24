import { DEFAULT_EXPENSE_CATEGORIES } from '../utils/walletCustomCategories';

/**
 * Categorias por direção da operação (correção de 23/12/2026).
 *
 * Receita só oferece categoria de receita e despesa só de despesa:
 * "Contas da casa" nunca aparece num recebimento e "Empréstimo
 * concedido" é saída (despesa), enquanto recebimento de cliente é
 * entrada. Fonte única para conferência do radar, despesa/receita
 * rápidas e janela de movimentação da conta — nenhuma lista local
 * misturada nem categoria repetida (dedupe sem acento/caixa).
 */
export type CategoryDirection = 'IN' | 'OUT';

export const INCOME_CATEGORIES = [
  'Salário',
  'Recebimento de cliente',
  'Pensão',
  'Aluguel recebido',
  'Serviços',
  'Venda',
  'Presente',
  'Reembolso',
  'Rendimentos',
  'Investimentos',
  'Outras receitas',
] as const;

export const EXPENSE_CATEGORIES: readonly string[] = DEFAULT_EXPENSE_CATEGORIES;

/** Nomes reconhecidos fora da grade canônica (histórico/importação). */
const INCOME_ONLY = [
  ...INCOME_CATEGORIES,
  'Recebimento', 'Parcela recebida', 'Receitas', 'Receita', 'Renda extra',
  'Benefício', 'Aposentadoria', 'Dividendos', 'Pró-labore', 'Décimo terceiro',
  'Empréstimo recebido', 'Pagamento de contrato', 'Recebimento de contrato',
];
const EXPENSE_ONLY = [
  ...EXPENSE_CATEGORIES,
  'Empréstimos', 'Juros e encargos', 'Parcelamento de fatura',
  'Pagamento de fatura', 'Despesas', 'Despesa', 'Gastos', 'Gasto',
  'Família', 'Pensão familiar', 'Aluguel', 'Condomínio',
];
/** Faz sentido nos dois lados (pagar serviço × receber por serviço). */
const BOTH_DIRECTIONS = ['Serviços', 'Outros', 'Sem categoria'];

export const normalizeCategoryNameKey = (name: string | null | undefined): string =>
  String(name || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLocaleLowerCase('pt-BR').replace(/\s+/g, ' ').trim();

const INCOME_KEYS = new Set(INCOME_ONLY.map(normalizeCategoryNameKey));
const EXPENSE_KEYS = new Set(EXPENSE_ONLY.map(normalizeCategoryNameKey));
const BOTH_KEYS = new Set(BOTH_DIRECTIONS.map(normalizeCategoryNameKey));

/**
 * A categoria cabe nesta direção? Categoria conhecida do lado oposto
 * não cabe; nome livre criado pelo usuário (desconhecido) continua
 * disponível no contexto em que foi criado.
 */
export function categoryFitsDirection(
  name: string | null | undefined, direction: CategoryDirection,
): boolean {
  const key = normalizeCategoryNameKey(name);
  if (!key) return false;
  if (BOTH_KEYS.has(key)) return true;
  if (direction === 'IN') return !EXPENSE_KEYS.has(key) || INCOME_KEYS.has(key);
  return !INCOME_KEYS.has(key) || EXPENSE_KEYS.has(key);
}

const FALLBACK: Record<CategoryDirection, string> = {
  IN: 'Outras receitas',
  OUT: 'Outros',
};
const isFallback = (name: string): boolean =>
  ['outros', 'outras receitas', 'sem categoria'].includes(normalizeCategoryNameKey(name));

/**
 * Grade da direção: canônicas primeiro, extras (histórico, próprias do
 * usuário, sugerida) filtrados pelo lado certo e sem repetição —
 * "Alimentação" e "alimentacao" são a mesma categoria. A opção de
 * reserva ("Outros"/"Outras receitas") fecha a grade.
 */
export function categoriesForDirection(
  direction: CategoryDirection,
  extras: readonly (string | null | undefined)[] = [],
): string[] {
  const canonical = direction === 'IN' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of [...canonical, ...extras]) {
    const name = String(raw || '').trim().replace(/\s+/g, ' ');
    if (!name || !categoryFitsDirection(name, direction)) continue;
    // Reserva do outro lado não entra: receita fecha em "Outras
    // receitas", despesa em "Outros" — nunca as duas na mesma grade.
    if (isFallback(name)
      && normalizeCategoryNameKey(name) !== normalizeCategoryNameKey(FALLBACK[direction])) continue;
    const key = normalizeCategoryNameKey(name);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(name);
  }
  if (!seen.has(normalizeCategoryNameKey(FALLBACK[direction]))) {
    result.push(FALLBACK[direction]);
  }
  return [...result.filter(name => !isFallback(name)), ...result.filter(isFallback)];
}

/** Valor inicial seguro ao trocar de direção: mantém se couber, senão reserva. */
export function categoryForDirection(
  current: string | null | undefined, direction: CategoryDirection,
): string {
  const name = String(current || '').trim();
  return name && categoryFitsDirection(name, direction) ? name : FALLBACK[direction];
}
