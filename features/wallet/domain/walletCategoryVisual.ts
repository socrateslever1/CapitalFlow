import {
  ArrowLeftRight, Baby, BanknoteArrowDown, Beer, BookOpen, Briefcase, Brush, CalendarCheck, CalendarSync, Car, ChartNoAxesCombined, CircleDollarSign, Coffee, CreditCard, Drama, Droplet, Dumbbell, Fuel, Gamepad2, Hammer, HandCoins, HandHeart, Handshake, HeartHandshake, HeartPulse, House, KeyRound, Landmark, Music, ParkingCircle, PawPrint, Percent, PiggyBank, Pizza, Plane,
  Receipt, Scissors, ShieldCheck, Shirt, Smartphone, Sofa, Store, Tag, TrendingUp, Undo2, Wallet, Wifi, Wrench, Zap,
  type LucideIcon,
} from 'lucide-react';
import {
  CatBag, CatBus, CatCart, CatFamily, CatGift, CatHome, CatLoanIn, CatLoanOut, CatMedication, CatMovie, CatOther,
  CatPayments, CatReceipt, CatRestaurant, CatSchool, type CategoryIconComponent,
} from '../../../components/icons/CategoryIcons';

/**
 * Identidade visual das categorias: um ícone temático DISTINTO por
 * categoria canônica de despesa e de receita (revisão 25/12/2026 —
 * nada genérico nem duplicado: Venda≠Compras, Doações≠Presentes,
 * Filhos≠Família, Pensão≠Recebimentos, Outras receitas≠Outros; só
 * sinônimos do mesmo conceito repetem, ex. Presente/Presentes).
 * Ícone próprio em silhueta cheia
 * (mesmo desenho do SimpleCapital; lucide-react, licença ISC, só nas demais)
 * e cor própria do CapitalFlow. Somente apresentação; não altera a categoria salva.
 */
export type WalletCategoryVisual = {
  icon: LucideIcon | CategoryIconComponent;
  /** Cor do ícone e do anel medidor (hex, legível no tema escuro). */
  color: string;
  /** Fundo do círculo do ícone. */
  background: string;
};

const tone = (color: string): Pick<WalletCategoryVisual, 'color' | 'background'> =>
  ({ color, background: color + '26' });

const VISUALS: Array<{ keys: string[]; icon: LucideIcon | CategoryIconComponent; color: string }> = [
  { keys: ['alimentacao', 'comida', 'restaurante', 'refeicao', 'lanche', 'delivery', 'ifood'], icon: CatRestaurant, color: '#F97316' },
  { keys: ['supermercado', 'mercado', 'feira', 'hortifruti'], icon: CatCart, color: '#F59E0B' },
  { keys: ['padaria', 'cafe', 'cafeteria'], icon: Coffee, color: '#D97706' },
  { keys: ['transporte', 'uber', '99', 'taxi', 'corrida', 'aplicativo de transporte'], icon: Car, color: '#38BDF8' },
  { keys: ['onibus', 'transporte publico', 'metro'], icon: CatBus, color: '#0EA5E9' },
  { keys: ['combustivel', 'gasolina', 'posto'], icon: Fuel, color: '#06B6D4' },
  { keys: ['moradia', 'casa', 'aluguel', 'condominio'], icon: CatHome, color: '#84CC16' },
  { keys: ['aluguel recebido'], icon: KeyRound, color: '#4ADE80' },
  { keys: ['energia', 'luz', 'contas de consumo'], icon: Zap, color: '#FACC15' },
  { keys: ['agua', 'saneamento'], icon: Droplet, color: '#60A5FA' },
  { keys: ['internet', 'telefone', 'celular', 'telefonia'], icon: Wifi, color: '#818CF8' },
  { keys: ['saude', 'medico', 'hospital', 'clinica', 'plano de saude'], icon: HeartPulse, color: '#F43F5E' },
  { keys: ['farmacia', 'drogaria', 'remedio', 'medicamento'], icon: CatMedication, color: '#FB7185' },
  { keys: ['academia', 'esporte', 'fitness'], icon: Dumbbell, color: '#10B981' },
  { keys: ['lazer', 'entretenimento', 'diversao', 'passeio'], icon: Drama, color: '#14B8A6' },
  { keys: ['cinema', 'streaming', 'filmes'], icon: CatMovie, color: '#A855F7' },
  { keys: ['viagem', 'viagens', 'passagem', 'hotel'], icon: Plane, color: '#EC4899' },
  { keys: ['servicos'], icon: Handshake, color: '#94A3B8' },
  { keys: ['manutencao', 'reparo', 'conserto'], icon: Wrench, color: '#A8A29E' },
  { keys: ['assinaturas', 'assinatura', 'mensalidade'], icon: CalendarCheck, color: '#8B5CF6' },
  { keys: ['eletronicos', 'tecnologia', 'aplicativos'], icon: Smartphone, color: '#6366F1' },
  { keys: ['compras', 'shopping', 'loja'], icon: CatBag, color: '#E879F9' },
  { keys: ['vestuario', 'roupas', 'roupa', 'calcados'], icon: Shirt, color: '#F472B6' },
  { keys: ['beleza', 'cuidados pessoais', 'salao'], icon: Brush, color: '#FDA4AF' },
  { keys: ['presentes', 'presente'], icon: CatGift, color: '#EF4444' },
  { keys: ['doacoes', 'doacao'], icon: HandHeart, color: '#F87171' },
  { keys: ['educacao', 'escola', 'curso', 'faculdade', 'livros'], icon: CatSchool, color: '#3B82F6' },
  { keys: ['familia', 'family', 'parentes', 'pensao familiar'], icon: CatFamily, color: '#DF5F2B' },
  { keys: ['filhos', 'bebe', 'criancas', 'brinquedos'], icon: Baby, color: '#FBBF24' },
  { keys: ['pets', 'pet', 'animais', 'veterinario'], icon: PawPrint, color: '#A3E635' },
  { keys: ['trabalho', 'negocios', 'escritorio'], icon: Briefcase, color: '#64748B' },
  { keys: ['emprestimo concedido', 'emprestimos', 'emprestimo'], icon: CatLoanOut, color: '#A78BFA' },
  { keys: ['financiamento', 'banco', 'tarifas', 'tarifa'], icon: Landmark, color: '#7C3AED' },
  { keys: ['juros e encargos', 'juros', 'encargos'], icon: Percent, color: '#DC2626' },
  { keys: ['parcelamento de fatura', 'parcelamento'], icon: CalendarSync, color: '#C2410C' },
  { keys: ['impostos e taxas', 'impostos', 'imposto', 'taxas'], icon: CatReceipt, color: '#F87171' },
  { keys: ['contas da casa', 'conta da casa', 'contas'], icon: House, color: '#FBBF24' },
  { keys: ['pizza', 'pizzaria', 'hamburguer', 'fast food'], icon: Pizza, color: '#FB923C' },
  { keys: ['bar', 'bebidas', 'cerveja', 'balada'], icon: Beer, color: '#EAB308' },
  { keys: ['seguros', 'seguro'], icon: ShieldCheck, color: '#2DD4BF' },
  { keys: ['jogos', 'games', 'game'], icon: Gamepad2, color: '#22C55E' },
  { keys: ['musica', 'shows', 'show', 'festas', 'festa'], icon: Music, color: '#D946EF' },
  { keys: ['estacionamento', 'pedagio', 'multas'], icon: ParkingCircle, color: '#38BDF8' },
  { keys: ['cabeleireiro', 'barbearia', 'barbeiro'], icon: Scissors, color: '#F9A8D4' },
  { keys: ['reformas', 'reforma', 'obra', 'construcao'], icon: Hammer, color: '#F59E0B' },
  { keys: ['moveis', 'decoracao', 'utensilios'], icon: Sofa, color: '#A16207' },
  { keys: ['dizimo', 'caridade', 'ofertas'], icon: HeartHandshake, color: '#FB7185' },
  { keys: ['leitura', 'revistas', 'papelaria'], icon: BookOpen, color: '#60A5FA' },
  { keys: ['salario', 'ordenado', 'remuneracao', 'pro-labore', 'pro labore', 'decimo terceiro', '13o salario'], icon: CatPayments, color: '#22C55E' },
  { keys: ['pensao', 'pensao alimenticia', 'beneficio', 'aposentadoria'], icon: BanknoteArrowDown, color: '#2DD4BF' },
  { keys: ['investimentos', 'investimento'], icon: TrendingUp, color: '#10B981' },
  { keys: ['rendimentos', 'rendimento', 'dividendos'], icon: ChartNoAxesCombined, color: '#34D399' },
  { keys: ['venda', 'vendas'], icon: Store, color: '#E879F9' },
  { keys: ['reembolso', 'estorno recebido', 'devolucao'], icon: Undo2, color: '#38BDF8' },
  { keys: ['reserva', 'poupanca', 'guardado'], icon: PiggyBank, color: '#F472B6' },
  { keys: ['cartao de credito', 'cartao', 'fatura', 'pagamento de fatura'], icon: CreditCard, color: '#60A5FA' },
  { keys: ['saldo inicial', 'saldo', 'saldo anterior', 'saldo de abertura', 'ajuste de saldo'], icon: Wallet, color: '#38BDF8' },
  { keys: ['transferencia interna', 'transferencia', 'transferencias', 'movimentacao interna de capital', 'movimentacao interna'], icon: ArrowLeftRight, color: '#A78BFA' },
  { keys: ['recebimento de cliente', 'parcela recebida', 'pagamento de contrato', 'recebimento de contrato', 'contrato', 'contratos'], icon: CatLoanIn, color: '#FBBF24' },
  { keys: ['recebimentos', 'recebimento'], icon: HandCoins, color: '#FBBF24' },
  { keys: ['outras receitas', 'receitas', 'receita', 'renda extra'], icon: CircleDollarSign, color: '#34D399' },
  { keys: ['despesas', 'despesa', 'gastos', 'gasto'], icon: Receipt, color: '#FB7185' },
  { keys: ['auditoria', 'conferencia', 'ajuste'], icon: ShieldCheck, color: '#94A3B8' },
  { keys: ['outros', 'sem categoria', 'diversos', 'demais categorias', 'demais'], icon: CatOther, color: '#9CA3AF' },
];

/** Nome comparável: minúsculo, sem acentos e sem espaços extras. */
export const normalizeCategoryKey = (name: string | null | undefined): string =>
  String(name || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLocaleLowerCase('pt-BR').replace(/\s+/g, ' ').trim();

const BY_KEY = new Map<string, WalletCategoryVisual>();
for (const entry of VISUALS) {
  for (const key of entry.keys) BY_KEY.set(key, { icon: entry.icon, ...tone(entry.color) });
}

/** Cores estáveis para categorias criadas pelo usuário (mesmo nome, mesma cor). */
const CUSTOM_COLORS = ['#22D3EE', '#F59E0B', '#A78BFA', '#34D399', '#F472B6', '#60A5FA', '#FB923C', '#4ADE80'];
const stableIndex = (key: string, size: number): number => {
  let hash = 0;
  for (const char of key) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash % size;
};

export function getWalletCategoryVisual(name: string | null | undefined): WalletCategoryVisual {
  const key = normalizeCategoryKey(name);
  const exact = BY_KEY.get(key);
  if (exact) return exact;
  // Categoria composta ("Alimentação fora de casa"): usa a primeira palavra conhecida.
  for (const word of key.split(/[^a-z0-9]+/)) {
    const partial = word && BY_KEY.get(word);
    if (partial) return partial;
  }
  if (!key) return BY_KEY.get('outros')!;
  return { icon: Tag, ...tone(CUSTOM_COLORS[stableIndex(key, CUSTOM_COLORS.length)]) };
}
