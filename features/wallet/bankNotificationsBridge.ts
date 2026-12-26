import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export type BankNoticeResolution = 'CONFIRMED' | 'IGNORED' | 'LINKED';
export type CapturedBankNotice = {
  id: string;
  packageName: string;
  institution: string;
  cents: number;
  mode: 'CARD' | 'ACCOUNT';
  /** IN = recebimento (Pix recebido etc.); OUT = gasto. Ausente = OUT (fila antiga). */
  direction?: 'IN' | 'OUT';
  at: number;
  /** Final do cartão quando a notificação o traz (só 4 dígitos). */
  cardLastFour?: string;
  /** Estabelecimento curto quando a notificação o traz. */
  merchant?: string;
  /** Nome curto do pagador no recebimento, quando a notificação o traz. */
  payer?: string;
  /** Texto indica pagamento de fatura de cartão. */
  invoiceHint?: boolean;
  /** Aviso de fatura (fechou/vence): não é gasto nem pagamento. */
  invoiceNotice?: boolean;
  /** Tipo determinístico do aviso (item 37); ausente = fila antiga. */
  kind?: BankNoticeKind;
  /** Quem mandou (entrada) ou quem recebeu (saída), nome curto. */
  counterparty?: string;
  /** Conta × cartão veio explícito no texto; false = chute a conferir. */
  modeKnown?: boolean;
  /** Parcela reconhecida no texto (item 32): número atual e total. */
  installmentNumber?: number;
  installmentTotal?: number;
  /** O valor do aviso é a parcela, o total, ou ambíguo (conferir). */
  installmentAmountKind?: 'PER_INSTALLMENT' | 'TOTAL' | 'AMBIGUOUS';
  installmentAmbiguous?: boolean;
  /** Estado no histórico persistido; ausente = pendente (fila antiga). */
  status?: 'PENDING' | BankNoticeResolution;
  handledAt?: number;
};
export type BankNoticeKind =
  | 'CARD_PURCHASE' | 'ACCOUNT_PAYMENT' | 'PIX_OUT' | 'PIX_IN'
  | 'TRANSFER_OUT' | 'TRANSFER_IN' | 'INVOICE_PAYMENT' | 'INVOICE_NOTICE'
  | 'REFUND' | 'SALARY' | 'BOLETO' | 'WITHDRAWAL' | 'FEE' | 'TOP_UP'
  | 'RIDE' | 'SALE' | 'OTHER_IN' | 'OTHER_OUT';
export type BankNoticeBank = { id: string; label: string; installed?: boolean };
export type BankNoticeStatus = {
  permissionGranted: boolean;
  enabled: boolean;
  packages: string[];
  availableBanks: BankNoticeBank[];
  /** Instaladas, não marcadas e ainda não apresentadas: sinalizar. */
  newSources?: BankNoticeBank[];
};
type NativeBankPlugin = {
  setSession(args: { profileId: string | null }): Promise<{ active: boolean }>;
  getStatus(): Promise<BankNoticeStatus>;
  openAccessSettings(): Promise<void>;
  setEnabled(args: { enabled: boolean }): Promise<{ enabled: boolean }>;
  setAllowedBanks(args: { packages: string[] }): Promise<void>;
  acknowledgeNewSources(args: { packages: string[] }): Promise<void>;
  listPending(): Promise<{ items: CapturedBankNotice[] }>;
  listHistory(): Promise<{ items: CapturedBankNotice[] }>;
  resolveNotice(args: { id: string; status: BankNoticeResolution }): Promise<void>;
  discardNotice(args: { id: string }): Promise<void>;
  dismiss(args: { id: string }): Promise<void>;
  clearPending(): Promise<void>;
  addListener(name: 'pendingChanged', cb: () => void): Promise<PluginListenerHandle>;
};
const native = registerPlugin<NativeBankPlugin>('WalletBankNotifications');

const BANK_NOTICE_KINDS = new Set<string>([
  'CARD_PURCHASE', 'ACCOUNT_PAYMENT', 'PIX_OUT', 'PIX_IN', 'TRANSFER_OUT',
  'TRANSFER_IN', 'INVOICE_PAYMENT', 'INVOICE_NOTICE', 'REFUND', 'SALARY',
  'BOLETO', 'WITHDRAWAL', 'FEE', 'TOP_UP', 'RIDE', 'SALE', 'OTHER_IN', 'OTHER_OUT',
]);

export const bankNotificationsSupported = (): boolean =>
  Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';

let sessionTail: Promise<void> = Promise.resolve();
export function bindBankNotificationsProfile(profileId: string | null): Promise<void> {
  if (!bankNotificationsSupported()) return Promise.resolve();
  const next = sessionTail.catch(() => {}).then(async () => {
    await native.setSession({ profileId });
  });
  sessionTail = next;
  return next;
}
export async function getBankNoticeStatus(): Promise<BankNoticeStatus> {
  if (!bankNotificationsSupported()) throw new Error('Disponível somente no aplicativo Android.');
  return native.getStatus();
}
export async function openBankNoticeSettings(): Promise<void> {
  if (!bankNotificationsSupported()) return;
  return native.openAccessSettings();
}
export async function setBankNoticeEnabled(enabled: boolean): Promise<void> {
  if (!bankNotificationsSupported()) return;
  await native.setEnabled({ enabled });
}
export async function setBankNoticePackages(packages: string[]): Promise<void> {
  if (!bankNotificationsSupported()) return;
  await native.setAllowedBanks({ packages });
}
/** "Agora não" no aviso de fonte nova: ele viu, não repetir. */
export async function acknowledgeBankNoticeNewSources(packages: string[]): Promise<void> {
  if (!bankNotificationsSupported() || !packages.length) return;
  await native.acknowledgeNewSources({ packages });
}
const cleanShortLabel = (value: unknown): string | undefined =>
  typeof value === 'string'
  && value.trim().length >= 3 && value.trim().length <= 48
  && !/[<>\u0000-\u001f]/.test(value)
    ? value.trim() : undefined;

function sanitizeBankNotices(items: CapturedBankNotice[] | undefined): CapturedBankNotice[] {
  if (!Array.isArray(items)) return [];
  return items.filter(item =>
    /^[a-f0-9]{64}$/.test(item.id) &&
    Number.isSafeInteger(item.cents) && item.cents > 0 && item.cents <= 100_000_000_000 &&
    Number.isFinite(item.at) && (item.mode === 'CARD' || item.mode === 'ACCOUNT') &&
    typeof item.institution === 'string' &&
    (item.direction === undefined || item.direction === 'IN' || item.direction === 'OUT'))
    .map(item => ({
      ...item,
      cardLastFour: /^\d{4}$/.test(String(item.cardLastFour || '')) ? String(item.cardLastFour) : undefined,
      merchant: cleanShortLabel(item.merchant),
      payer: cleanShortLabel(item.payer),
      counterparty: cleanShortLabel(item.counterparty) || cleanShortLabel(item.payer),
      invoiceHint: item.invoiceHint === true ? true : undefined,
      invoiceNotice: item.invoiceNotice === true ? true : undefined,
      kind: BANK_NOTICE_KINDS.has(String(item.kind)) ? item.kind : undefined,
      modeKnown: typeof item.modeKnown === 'boolean' ? item.modeKnown : undefined,
      installmentNumber: Number.isInteger(item.installmentNumber)
        && Number.isInteger(item.installmentTotal)
        && (item.installmentNumber as number) >= 1
        && (item.installmentTotal as number) >= 2
        && (item.installmentTotal as number) <= 48
        && (item.installmentNumber as number) <= (item.installmentTotal as number)
        ? item.installmentNumber : undefined,
      installmentTotal: Number.isInteger(item.installmentNumber)
        && Number.isInteger(item.installmentTotal)
        && (item.installmentNumber as number) >= 1
        && (item.installmentTotal as number) >= 2
        && (item.installmentTotal as number) <= 48
        && (item.installmentNumber as number) <= (item.installmentTotal as number)
        ? item.installmentTotal : undefined,
      installmentAmountKind: item.installmentAmountKind === 'PER_INSTALLMENT'
        || item.installmentAmountKind === 'TOTAL' || item.installmentAmountKind === 'AMBIGUOUS'
        ? item.installmentAmountKind : undefined,
      installmentAmbiguous: item.installmentAmbiguous === true
        || item.installmentAmountKind === 'AMBIGUOUS' ? true : undefined,
      status: item.status === 'CONFIRMED' || item.status === 'IGNORED' || item.status === 'LINKED'
        ? item.status : 'PENDING',
      handledAt: Number.isFinite(item.handledAt) ? item.handledAt : undefined,
    }));
}

export async function listBankNotices(): Promise<CapturedBankNotice[]> {
  if (!bankNotificationsSupported()) return [];
  const result = await native.listPending();
  return sanitizeBankNotices(result.items)
    .filter(item => item.status === 'PENDING');
}

/** Histórico completo persistido no aparelho (todos os estados). */
export async function listBankNoticeHistory(): Promise<CapturedBankNotice[]> {
  if (!bankNotificationsSupported()) return [];
  const result = await native.listHistory();
  return sanitizeBankNotices(result.items);
}

/** Registra o desfecho sem apagar: sai dos pendentes, fica no histórico. */
export async function resolveBankNotice(id: string, status: BankNoticeResolution): Promise<void> {
  if (!bankNotificationsSupported()) return;
  await native.resolveNotice({ id, status });
}

/** Descartar remove só o registro do histórico, sem falsificar estado. */
export async function discardBankNotice(id: string): Promise<void> {
  if (!bankNotificationsSupported()) return;
  await native.discardNotice({ id });
}
export async function dismissBankNotice(id: string): Promise<void> {
  if (!bankNotificationsSupported()) return;
  await native.dismiss({ id });
}
export async function clearBankNotices(): Promise<void> {
  if (!bankNotificationsSupported()) return;
  await native.clearPending();
}
export async function listenBankNotices(callback: () => void): Promise<() => Promise<void>> {
  if (!bankNotificationsSupported()) return async () => {};
  const handler = await native.addListener('pendingChanged', callback);
  return () => handler.remove();
}
