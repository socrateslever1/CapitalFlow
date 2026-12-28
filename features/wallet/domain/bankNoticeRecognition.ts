import type { BankNoticeKind, CapturedBankNotice } from '../bankNotificationsBridge';
import { suggestWalletAccountCategory } from './suggestWalletAccountCategory';
import { categoryFitsDirection } from './walletCategories';

/**
 * Reconhecimento determinístico da notificação (item 37, 26/12/2026):
 * regras locais primeiro — tipo do aviso (gasto × recebimento ×
 * pagamento de fatura × aviso de fatura), quem mandou/recebeu, conta ×
 * cartão (explícito ou chute sinalizado) e categoria provável pelo
 * estabelecimento/tipo, sempre com o motivo escrito. Nada aqui lança
 * sozinho: é sugestão pré-preenchida para ele confirmar/corrigir na
 * conferência. IA externa não participa (plano em
 * docs/PLANO_IA_NOTIFICACOES.md, aguardando aprovação dele).
 */

export const BANK_NOTICE_KIND_LABEL: Record<BankNoticeKind, string> = {
  CARD_PURCHASE: 'Compra no cartão',
  ACCOUNT_PAYMENT: 'Pagamento em conta',
  PIX_OUT: 'Pix enviado',
  PIX_IN: 'Pix recebido',
  TRANSFER_OUT: 'Transferência enviada',
  TRANSFER_IN: 'Transferência recebida',
  INVOICE_PAYMENT: 'Pagamento de fatura',
  INVOICE_NOTICE: 'Aviso de fatura',
  REFUND: 'Estorno/reembolso',
  SALARY: 'Salário/benefício',
  BOLETO: 'Boleto pago',
  WITHDRAWAL: 'Saque',
  FEE: 'Tarifa/encargo',
  TOP_UP: 'Recarga',
  RIDE: 'Corrida',
  SALE: 'Venda recebida',
  OTHER_IN: 'Recebimento',
  OTHER_OUT: 'Pagamento',
};

/** Tipo do aviso; fila antiga sem `kind` deriva dos sinais que já tinha. */
export function bankNoticeKind(item: CapturedBankNotice): BankNoticeKind {
  if (item.kind) return item.kind;
  if (item.invoiceNotice) return 'INVOICE_NOTICE';
  if (item.invoiceHint) return 'INVOICE_PAYMENT';
  if (item.direction === 'IN') return 'OTHER_IN';
  return item.mode === 'CARD' ? 'CARD_PURCHASE' : 'ACCOUNT_PAYMENT';
}

export const bankNoticeKindLabel = (item: CapturedBankNotice): string =>
  BANK_NOTICE_KIND_LABEL[bankNoticeKind(item)];

/**
 * Direção reconhecida pelo tipo do aviso (28/12/2026, paridade
 * SimpleCapital): tipo específico (Pix recebido, Compra, Boleto pago…)
 * ou sinal explícito de fatura dispensa o alternador
 * Pagamento/Recebimento — trocar continua pelo caminho discreto.
 * Tipo genérico (OTHER_IN/OTHER_OUT) ou fila antiga sem tipo mantém o
 * alternador: ali a direção é chute, não reconhecimento.
 */
export function bankNoticeDirectionRecognized(item: CapturedBankNotice): boolean {
  if (item.invoiceNotice || item.invoiceHint) return true;
  return Boolean(item.kind) && item.kind !== 'OTHER_IN' && item.kind !== 'OTHER_OUT';
}

/** Carteira intermediária: o banco do cartão não vem no aviso. */
export const bankNoticeIsWallet = (item: CapturedBankNotice): boolean =>
  ['Samsung Pay', 'Google Carteira'].includes(item.institution);

export type ProbableCategory = { category: string; reason: string };

const normalize = (value: string): string => value
  .normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Categoria provável determinística: primeiro o tipo do aviso
 * (salário/estorno/venda/tarifa/corrida/recarga), depois palavras do
 * estabelecimento que têm categoria canônica própria (supermercado,
 * farmácia e combustível não viram "Alimentação/Transporte" genérico),
 * por fim o classificador local já usado nos extratos. Sem pista,
 * devolve null — a folha abre em "Outros" sem fingir certeza.
 */
export function probableBankNoticeCategory(
  item: CapturedBankNotice,
): ProbableCategory | null {
  const kind = bankNoticeKind(item);
  const byKind: Partial<Record<BankNoticeKind, ProbableCategory>> = {
    SALARY: { category: 'Salário', reason: 'o aviso é de salário/benefício' },
    REFUND: { category: 'Reembolso', reason: 'o aviso é de estorno/reembolso' },
    SALE: { category: 'Venda', reason: 'o aviso é de venda recebida' },
    FEE: { category: 'Juros e encargos', reason: 'o aviso é de tarifa/encargo do banco' },
    RIDE: { category: 'Transporte', reason: 'o aviso é de corrida' },
    TOP_UP: { category: 'Contas da casa', reason: 'o aviso é de recarga' },
  };
  const fromKind = byKind[kind];
  const direction = item.direction === 'IN' ? 'IN' : 'OUT';
  if (fromKind && categoryFitsDirection(fromKind.category, direction)) return fromKind;

  const merchant = item.merchant || '';
  const text = normalize(merchant);
  const rules: Array<[RegExp, string]> = [
    [/supermerc|atacad|hipermerc|mercearia|hortifruti|acougue/, 'Supermercado'],
    [/farmac|drogaria/, 'Farmácia'],
    [/\bposto\b|combust|gasolina|diesel|etanol|shell|ipiranga|petrobras/, 'Combustível'],
    [/ifood|rappi|99\s*food|uber\s*eats|restaurante|pizzaria|lanchonete|hamburguer|churrasc|padaria|cafeteria|sorveteria|acai/, 'Alimentação'],
    [/netflix|spotify|disney|prime video|globoplay|deezer|youtube|hbo|paramount|assinatura/, 'Assinaturas'],
    [/uber|\b99\b|taxi|onibus|metro|estacionamento|pedagio/, 'Transporte'],
    [/hospital|clinica|laborat|odont|unimed|hapvida|amil|plano de saude/, 'Saúde'],
    [/escola|faculdade|universidade|curso|udemy|livraria/, 'Educação'],
    [/cinema|teatro|steam|playstation|xbox|ingresso|hotel|viagem/, 'Lazer'],
    [/amazon|mercado\s*livre|shopee|shein|aliexpress|magalu|americanas|casas\s*bahia|kabum|shopping/, 'Compras'],
    [/energia|internet|saneamento|telefone|\bvivo\b|\bclaro\b|\btim\b|aluguel|condomin/, 'Contas da casa'],
  ];
  for (const [pattern, category] of rules) {
    if (text && pattern.test(text) && categoryFitsDirection(category, direction)) {
      return { category, reason: `pelo estabelecimento "${merchant}"` };
    }
  }
  const suggested = suggestWalletAccountCategory(merchant, false);
  if (suggested && categoryFitsDirection(suggested, direction)) {
    return { category: suggested, reason: `pelo estabelecimento "${merchant}"` };
  }
  return null;
}

/**
 * Resumo curto do reconhecimento para a linha do radar: tipo, de/para
 * quem e categoria provável — só o que foi reconhecido, sem inventar.
 */
export function bankNoticeRecognitionParts(item: CapturedBankNotice): string[] {
  const parts: string[] = [bankNoticeKindLabel(item)];
  const counterparty = item.counterparty || item.payer;
  if (counterparty) {
    parts.push(`${item.direction === 'IN' ? 'de' : 'para'} ${counterparty}`);
  }
  if (item.modeKnown === false && !item.invoiceNotice) {
    parts.push(bankNoticeIsWallet(item)
      ? 'cartão da carteira — banco a conferir'
      : 'conta ou cartão a conferir');
  }
  const probable = probableBankNoticeCategory(item);
  if (probable) parts.push(`provável: ${probable.category}`);
  return parts;
}
