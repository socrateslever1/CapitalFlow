/**
 * Gerador de QR Code e Código Pix Copia e Cola padrão Banco Central do Brasil (EMV BRCode).
 * Gera códigos Pix válidos para qualquer aplicativo bancário brasileiro (Nubank, Itaú, Bradesco, etc.)
 */

export type PixKeyKind = 'CPF' | 'CNPJ' | 'PHONE' | 'EMAIL' | 'RANDOM' | 'UNKNOWN';

export interface PixPayloadParams {
  pixKey: string;
  pixKeyType?: Exclude<PixKeyKind, 'UNKNOWN'>;
  merchantName?: string;
  merchantCity?: string;
  amount?: number;
  txid?: string;
  description?: string;
}

const textEncoder = new TextEncoder();

/**
 * Validação oficial dos dígitos verificadores do CPF (módulo 11)
 */
export function isValidBrazilianCPF(digits: string): boolean {
  if (!/^\d{11}$/.test(digits)) return false;
  if (/^(\d)\1{10}$/.test(digits)) return false;

  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += Number(digits[i]) * (10 - i);
  }
  let check1 = (sum * 10) % 11;
  if (check1 === 10) check1 = 0;
  if (check1 !== Number(digits[9])) return false;

  sum = 0;
  for (let i = 0; i < 10; i++) {
    sum += Number(digits[i]) * (11 - i);
  }
  let check2 = (sum * 10) % 11;
  if (check2 === 10) check2 = 0;
  return check2 === Number(digits[10]);
}

function isBrazilianPhoneDigits(digits: string): boolean {
  // 10 dígitos (fixo com DDD) ou 11 dígitos (celular brasileiro: DDD 11-99 + 9 + 8 dígitos)
  if (/^[1-9]{2}9\d{8}$/.test(digits)) return true;
  if (/^[1-9]{2}[2-5]\d{7}$/.test(digits)) return true;
  return false;
}

/**
 * Detecta o tipo da chave Pix para exibição e normalização no padrão Bacen (EMVCo).
 */
export function detectPixKeyKind(rawKey: string, forcedType?: Exclude<PixKeyKind, 'UNKNOWN'>): PixKeyKind {
  if (forcedType) return forcedType;
  if (!rawKey) return 'UNKNOWN';
  const trimmed = rawKey.trim();
  if (!trimmed) return 'UNKNOWN';
  if (trimmed.includes('@')) return 'EMAIL';
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmed)) return 'RANDOM';

  const numbersOnly = trimmed.replace(/\D/g, '');
  if (trimmed.startsWith('+')) return 'PHONE';
  if (/[()]/.test(trimmed) && (numbersOnly.length === 10 || numbersOnly.length === 11 || numbersOnly.length === 12 || numbersOnly.length === 13)) {
    return 'PHONE';
  }
  if (numbersOnly.length === 14) return 'CNPJ';
  if (numbersOnly.length === 12 || numbersOnly.length === 13) return 'PHONE';
  if (numbersOnly.length === 10) return 'PHONE';
  if (numbersOnly.length === 11) {
    // Se tiver formatação explícita de CPF (pontos), respeita como CPF.
    if (trimmed.includes('.')) return 'CPF';
    // Se não passa no dígito verificador de CPF e bate com celular brasileiro, é telefone (+55).
    if (!isValidBrazilianCPF(numbersOnly) && isBrazilianPhoneDigits(numbersOnly)) {
      return 'PHONE';
    }
    return isValidBrazilianCPF(numbersOnly) ? 'CPF' : 'PHONE';
  }
  return 'UNKNOWN';
}

/**
 * Remove acentuação e caracteres especiais para conformidade com a especificação EMV
 */
export function sanitizeEMVText(text: string, maxLength: number): string {
  if (!text) return '';
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // remove acentos
    .replace(/[^a-zA-Z0-9 ]/g, '') // apenas alfanuméricos e espaço
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase()
    .slice(0, maxLength);
}

/**
 * Normaliza a chave Pix conforme especificação do Banco Central (EMVCo BR Code):
 * - Telefone sempre em formato internacional E.164 (+55DDDNUMERO)
 * - CPF/CNPJ somente dígitos
 * - E-mail e EVP em minúsculas
 */
export function normalizePixKey(rawKey: string, forcedType?: Exclude<PixKeyKind, 'UNKNOWN'>): string {
  if (!rawKey) return '';
  const trimmed = rawKey.trim();
  if (!trimmed) return '';

  const kind = detectPixKeyKind(trimmed, forcedType);
  if (kind === 'EMAIL' || kind === 'RANDOM') {
    return trimmed.toLowerCase();
  }

  const numbersOnly = trimmed.replace(/\D/g, '');
  if (kind === 'CPF' && numbersOnly.length === 11) {
    return numbersOnly;
  }
  if (kind === 'CNPJ' && numbersOnly.length === 14) {
    return numbersOnly;
  }
  if (kind === 'PHONE') {
    if (!numbersOnly) return trimmed;
    if (trimmed.startsWith('+')) return `+${numbersOnly}`;
    if (numbersOnly.length === 10 || numbersOnly.length === 11) {
      return `+55${numbersOnly}`;
    }
    if (numbersOnly.length === 12 || numbersOnly.length === 13) {
      return `+${numbersOnly}`;
    }
    return `+55${numbersOnly}`;
  }

  return trimmed;
}

/**
 * Formata um campo no padrão EMV: ID (2 dígitos) + Tamanho em bytes UTF-8 (2 dígitos) + Valor
 */
function formatEMV(id: string, value: string): string {
  const byteLength = textEncoder.encode(value).length;
  const len = String(byteLength).padStart(2, '0');
  return `${id}${len}${value}`;
}

/**
 * Cálculo do Checksum CRC16-CCITT (Polinômio 0x1021, Inicial 0xFFFF) sobre bytes UTF-8
 */
export function calculateCRC16(payload: string): string {
  const bytes = textEncoder.encode(payload);
  let crc = 0xFFFF;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i] << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xFFFF;
      } else {
        crc = (crc << 1) & 0xFFFF;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/**
 * Gera a string do Pix Copia e Cola (BRCode estático com valor)
 */
export function generatePixCopiaECola(params: PixPayloadParams): string {
  const cleanKey = normalizePixKey(params.pixKey, params.pixKeyType);
  if (!cleanKey) {
    throw new Error('Chave Pix não fornecida ou inválida.');
  }

  const name = sanitizeEMVText(params.merchantName || 'CAPITALFLOW', 25) || 'CAPITALFLOW';
  const city = sanitizeEMVText(params.merchantCity || 'BRASIL', 15) || 'BRASIL';

  // Subcampos da conta do comerciante (ID 26)
  // 00 = GUI (br.gov.bcb.pix)
  // 01 = Chave Pix
  // 02 = Descrição opcional (respeitando limite máximo de 99 bytes do campo 26)
  let merchantAccountInfo = formatEMV('00', 'br.gov.bcb.pix') + formatEMV('01', cleanKey);
  if (params.description) {
    const remainingBytes = 99 - textEncoder.encode(merchantAccountInfo).length - 4;
    if (remainingBytes > 0) {
      const cleanDesc = sanitizeEMVText(params.description, Math.min(20, remainingBytes));
      if (cleanDesc) {
        merchantAccountInfo += formatEMV('02', cleanDesc);
      }
    }
  }

  // Montagem do payload EMV
  let payload = '';
  payload += formatEMV('00', '01'); // Payload Format Indicator
  payload += formatEMV('26', merchantAccountInfo); // Merchant Account Information
  payload += formatEMV('52', '0000'); // Merchant Category Code (padrão 0000)
  payload += formatEMV('53', '986'); // Moeda BRL (986)

  // Valor (se fornecido)
  if (params.amount !== undefined && params.amount > 0) {
    const formattedAmount = params.amount.toFixed(2);
    payload += formatEMV('54', formattedAmount);
  }

  payload += formatEMV('58', 'BR'); // Código do País
  payload += formatEMV('59', name); // Nome do Beneficiário
  payload += formatEMV('60', city); // Cidade do Beneficiário

  // Campo adicional (ID 62): txid / Identificador da transação
  const rawTxid = (params.txid || '***').replace(/[^a-zA-Z0-9]/g, '').slice(0, 25);
  const txid = rawTxid.length > 0 ? rawTxid : '***';
  const additionalData = formatEMV('05', txid);
  payload += formatEMV('62', additionalData);

  // CRC16 inicializador (ID 63, tamanho 04)
  payload += '6304';

  // Calcula e anexa o CRC16 final
  const crc = calculateCRC16(payload);
  return `${payload}${crc}`;
}

export interface PixShareMessageParams {
  debtorName: string;
  amount: number;
  dueDateStr: string;
  installmentNumber?: number;
  totalInstallments?: number;
  contractId?: string;
  pixCopiaECola: string;
  pixKey: string;
  beneficiaryName?: string;
}

/**
 * Cria mensagem amigável e profissional para envio via WhatsApp
 */
export function buildPixWhatsAppMessage(params: PixShareMessageParams): string {
  const formattedAmount = new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(params.amount);

  const installmentInfo = params.installmentNumber
    ? `Parcela: *${params.installmentNumber}${params.totalInstallments ? ` de ${params.totalInstallments}` : ''}*\n`
    : '';

  return `Olá, *${params.debtorName}*! 👋

Segue o código Pix para pagamento do seu contrato no CapitalFlow:

${installmentInfo}💰 *Valor:* ${formattedAmount}
📅 *Vencimento:* ${params.dueDateStr}${params.beneficiaryName ? `\n👤 *Beneficiário:* ${params.beneficiaryName}` : ''}

🔑 *Chave Pix:* \`${params.pixKey}\`

📲 *Código Pix Copia e Cola:*
\`\`\`${params.pixCopiaECola}\`\`\`

*Como pagar:*
1. Copie o código Pix acima
2. Abra o app do seu banco
3. Escolha *Pix* > *Pix Copia e Cola*
4. Cole o código e confirme o pagamento.

Obrigado!`;
}
