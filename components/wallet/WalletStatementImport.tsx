import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { businessDateInManaus } from '../../utils/businessDate';
import {
  FileText,
  UploadCloud,
  AlertTriangle,
  CheckCircle2,
  X,
  Sparkles,
  Zap,
  Check,
  Receipt,
  CreditCard,
  Building2,
} from 'lucide-react';
import { formatMoney } from '../../utils/formatters';
import { FinancialCalculatorInput } from '../forms/FinancialCalculatorInput';
import { SelectOptionList } from '../ui/SelectOptionList';
import { WalletOptionGlyph } from './WalletAccountLogo';
import { CategoryGaugeIcon } from './CategoryGaugeIcon';
import { parseWalletSignedMoney } from '../../features/wallet/utils/parseWalletMoney';
import { CardInvoiceSummaryPreview } from './CardInvoiceSummaryPreview';
import { issuerMatchesBank, type CardInvoiceSummary } from '../../utils/cardInvoiceSummary';
import { detectPreviouslyImported, detectRecoverableStatementRows } from '../../utils/walletStatementDuplicates';
import type { WalletStatementRow } from '../../services/personalWallet.service';
import { personalWalletService } from '../../services/personalWallet.service';
import type { WalletIssuerInvoiceCommit } from '../../services/personalWallet.service';
import { isCardInvoicePaymentDescription, parseStatementPdf, ParsedStatementRow } from '../../utils/walletStatementPdf';
import { generateUUID } from '../../utils/generators';
import {
  parseSmartFinancialDocument,
  SmartStatementParseResult,
} from '../../utils/statementSmartReader';

type Props = {
  kind: 'ACCOUNT' | 'CARD';
  targetId: string;
  targetName: string;
  targetIssuer?: string | null;
  targetLastFour?: string | null;
  targetCreditLimit?: number | null;
  targetEstimatedUsedLimit?: number | null;
  targetEstimatedFutureCommitments?: number | null;
  targetEstimatedAvailableLimit?: number | null;
  targetEstimateDueMonth?: string | null;
  existingRows?: WalletStatementRow[];
  initialDueMonth?: string | null;
  hasOpening?: boolean;
  onClose: () => void;
  onImported: () => Promise<void>;
  onSummarySaved?: (dueMonth: string) => Promise<void>;
};

const extraCategories = ['Compras'];
const categories = [
  'Outros',
  'Alimentação',
  'Transporte',
  'Saúde',
  'Contas da casa',
  'Salário',
  'Transferências',
  'Lazer',
  'Educação',
  'Serviços',
];

export const WalletStatementImport: React.FC<Props> = ({
  kind,
  targetId,
  targetName,
  targetIssuer,
  targetLastFour,
  targetCreditLimit,
  targetEstimatedUsedLimit,
  targetEstimatedFutureCommitments,
  targetEstimatedAvailableLimit,
  targetEstimateDueMonth,
  existingRows = [],
  initialDueMonth,
  hasOpening = false,
  onClose,
  onImported,
  onSummarySaved,
}) => {
  const [mode, setMode] = useState<'NEW' | 'INCLUDED' | 'DOCUMENT' | 'REVIEW'>(
    hasOpening ? 'REVIEW' : 'NEW'
  );
  const [dueMonth, setDueMonth] = useState(
    (initialDueMonth || businessDateInManaus()).slice(0, 7)
  );
  const [source, setSource] = useState<File | null>(null);
  const [cloudConsent, setCloudConsent] = useState(false);
  const isImage = Boolean(source && (source.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(source.name)));
  const [result, setResult] = useState<SmartStatementParseResult | null>(null);
  const [rows, setRows] = useState<ParsedStatementRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [finished, setFinished] = useState<number | null>(null);
  const [allowDuplicates, setAllowDuplicates] = useState(false);
  const [pdfPassword, setPdfPassword] = useState('');
  const [pdfPasswordRequired, setPdfPasswordRequired] = useState(false);
  const [reviewedRows, setReviewedRows] = useState<WalletStatementRow[]>([]);
  const [confirmedOpening, setConfirmedOpening] = useState<{ cardId: string; month: string } | null>(null);
  const confirmationAttempt = useRef<{ signature: string; requestId: string } | null>(null);
  const previousTarget = useRef(kind + ':' + targetId);
  useEffect(() => {
    const nextTarget = kind + ':' + targetId;
    if (previousTarget.current === nextTarget) return;
    previousTarget.current = nextTarget;
    setSource(null);
    setCloudConsent(false);
    setResult(null);
    setRows([]);
    setReviewedRows([]);
    setAllowDuplicates(false);
    setConfirmedOpening(null);
    confirmationAttempt.current = null;
    setMode(hasOpening ? 'REVIEW' : 'NEW');
  }, [kind, targetId]);
  const changeDueMonth = (month: string) => {
    if (month !== dueMonth) setMode(confirmedOpening?.month === month ? 'INCLUDED'
      : confirmedOpening ? 'NEW' : hasOpening ? 'REVIEW' : 'NEW');
    setDueMonth(month);
  };

  const declaredBank = result?.invoiceSummary?.institution;
  const bankMismatch = kind === 'CARD' && !issuerMatchesBank(targetIssuer, declaredBank || null);
  const duplicateKeys = detectPreviouslyImported(rows, [...existingRows, ...reviewedRows], kind, targetId, result?.hash);
  const recoverableKeys = result && kind === 'CARD' && mode !== 'DOCUMENT'
    ? detectRecoverableStatementRows(rows, [...existingRows, ...reviewedRows], kind, targetId, result.hash)
    : new Set<string>();
  const selectedDuplicates = rows.filter(row => row.selected && duplicateKeys.has(row.rowKey) && !recoverableKeys.has(row.rowKey));
  const cardMismatch = Boolean(kind === 'CARD' && targetLastFour
    && result?.invoiceSummary?.cardLastFour
    && result.invoiceSummary.cardLastFour !== targetLastFour);
  const destinationMismatch = bankMismatch || cardMismatch;
  const saveSummary = async (summary: CardInvoiceSummary): Promise<WalletIssuerInvoiceCommit> => {
    if (!result || kind !== 'CARD') throw new Error('Fatura não carregada.');
    if (!issuerMatchesBank(targetIssuer, summary.institution) ||
      (targetLastFour && summary.cardLastFour && targetLastFour !== summary.cardLastFour))
      throw new Error('A fatura não corresponde à instituição ou ao cartão selecionado.');
    const referenceMonth = (summary.dueDate || dueMonth + '-01').slice(0,7);
    const payload = {
      cardId:targetId, dueMonth:referenceMonth+'-01', dueDate:summary.dueDate,
      issuer:summary.institution, invoiceTotal:summary.invoiceTotal,
      minimumPayment:summary.minimumPayment, creditLimit:summary.creditLimit,
      usedLimit:summary.usedLimit, availableLimit:summary.availableLimit,
      futureInstallments:summary.futureInstallments, sourceHash:result.hash,
      sourceType:result.sourceType === 'OFX' ? 'OFX' :
        result.sourceType === 'PDF_NATIVE' || result.sourceType === 'PDF_AI' ? 'PDF' : 'MANUAL',
    } as const;
    const signature = JSON.stringify(payload);
    if (confirmationAttempt.current?.signature !== signature)
      confirmationAttempt.current = { signature, requestId: generateUUID() };
    const confirmation = await personalWalletService.saveCardInvoiceFacts(payload, confirmationAttempt.current.requestId);
    setDueMonth(referenceMonth);
    if (confirmation.financial_applied) {
      setConfirmedOpening({ cardId: targetId, month: referenceMonth });
      if (mode !== 'DOCUMENT') setMode('INCLUDED');
    } else if (referenceMonth !== dueMonth) {
      setMode(hasOpening ? 'REVIEW' : 'NEW');
    }
    await onSummarySaved?.(referenceMonth+'-01');
    return confirmation;
  };

  const selectedCount = rows.filter((row) => row.selected).length;
  const selectedSum = rows
    .filter((row) => row.selected)
    .reduce((sum, row) => sum + row.amount, 0);

  const selectedInvalid = rows.some(
    (row) =>
      row.selected &&
      (!Number.isFinite(row.amount) ||
        row.amount === 0 ||
        Math.abs(row.amount * 100 - Math.round(row.amount * 100)) > 0.0001 ||
        !row.date ||
        !row.description.trim())
  );

  const parse = async (forceAi = false, password?: string) => {
    if (!source) return;
    if ((isImage && kind === 'CARD') || forceAi) {
      setError('A leitura de faturas por imagem/IA foi desativada. Envie o arquivo PDF original do banco ou OFX.');
      return;
    }
    if (isImage && !cloudConsent) {
      setError('Autorize o envio da imagem para análise antes de continuar.');
      return;
    }
    setBusy(true);
    setError('');
    setPdfPasswordRequired(false);
    setFinished(null);
    try {
      const parsed = await parseSmartFinancialDocument(source, kind, {
        pdfPassword: password,
        cloudConsent: kind === 'ACCOUNT' && isImage && cloudConsent,
      });
      setPdfPassword('');
      if (kind === 'CARD' && parsed.invoiceSummary?.dueDate) changeDueMonth(parsed.invoiceSummary.dueDate.slice(0,7));
      setResult(parsed);
      const recoverable = detectRecoverableStatementRows(parsed.rows, existingRows, kind, targetId, parsed.hash);
      setRows(parsed.rows.map(row => recoverable.has(row.rowKey)
        ? { ...row, selected: kind === 'CARD' && mode !== 'DOCUMENT' }
        : detectPreviouslyImported([row], existingRows, kind, targetId, parsed.hash).has(row.rowKey)
          ? { ...row, selected: false }
          : { ...row, selected: kind === 'CARD' ? !isCardInvoicePaymentDescription(row.description) : parsed.sourceType !== 'IMAGE_AI' && row.confidence !== 'REVIEW' }));
      setAllowDuplicates(false);

      if (!parsed.rows.length) {
        setError(
          source.name.toLowerCase().endsWith('.pdf')
            ? 'A leitura local não encontrou compras neste PDF. Use o PDF original com texto exportado pelo banco ou o arquivo OFX.'
            : 'Nenhuma transação válida encontrada. Confira se o documento mostra data, valor e direção da movimentação.'
        );
      }
    } catch (reason: any) {
      setResult(null);
      setRows([]);
      if (reason?.code === 'PDF_PASSWORD_REQUIRED' || reason?.code === 'PDF_PASSWORD_INCORRECT') setPdfPasswordRequired(true);
      setError(reason?.message || 'Não foi possível ler o documento.');
    } finally {
      setBusy(false);
    }
  };

  const revise = (index: number, change: Partial<ParsedStatementRow>) =>
    setRows((current) =>
      current.map((row, i) => (i === index ? { ...row, ...change } : row))
    );

  const save = async () => {
    if (destinationMismatch) { setError('Esta fatura pertence a outra instituição ou final de cartão. Selecione o cartão correto.'); return; }
    if (selectedDuplicates.length && !allowDuplicates) {
      setError('Há lançamentos já importados de outro arquivo. Desmarque-os ou autorize explicitamente a repetição após conferir no banco.');
      return;
    }
    if (!result || !selectedCount || selectedInvalid || mode === 'REVIEW') {
      setError('Revise os valores, as datas e as descrições selecionadas.');
      return;
    }
    setBusy(true);
    setError('');
    let recorded = 0;
    try {
      const selected = rows.filter(row => row.selected);
      const latestRows = await personalWalletService.getStatementRowsForReview(
        kind, targetId, selected.map(row => row.date),
      );
      setReviewedRows(latestRows);
      const freshDuplicates = detectPreviouslyImported(selected, latestRows, kind, targetId, result.hash);
      const recoverable = kind === 'CARD' && mode !== 'DOCUMENT'
        ? detectRecoverableStatementRows(selected, latestRows, kind, targetId, result.hash)
        : new Set<string>();
      // Defesa independente: mesmo se o detector flexível falhar, data, cartão,
      // centavos e estabelecimento idênticos exigem confirmação de duplicidade.
      const directDuplicates = selected.filter(row => latestRows.some(previous =>
        previous.target_kind === kind && previous.target_id === targetId
        && previous.document_hash !== result.hash
        && previous.entry_date === row.date
        && Math.round(Number(previous.amount) * 100) === Math.round(row.amount * 100)
        && String(previous.description).localeCompare(row.description, 'pt-BR', { sensitivity: 'base' }) === 0
      )).map(row => row.rowKey);
      const blockedDuplicates = new Set([...freshDuplicates, ...directDuplicates]);
      if ([...blockedDuplicates].some(key => !recoverable.has(key)) && !allowDuplicates) {
        setError('Há lançamentos já importados de outro arquivo. Desmarque-os ou autorize explicitamente a repetição após conferir no banco.');
        return;
      }
      for (const row of selected) {
        if (kind === 'CARD' && mode !== 'DOCUMENT') {
          if (row.amount <= 0 && isCardInvoicePaymentDescription(row.description)) {
            throw new Error('Desmarque pagamentos de fatura anterior. Créditos e estornos de compras podem ser importados normalmente.');
          }
          // Uma única transação no banco: linha, compra (ou crédito/estorno) e parcelas futuras são gravadas atomicamente.
          await personalWalletService.recordAndImportCardStatementPurchase({
            cardId: targetId, documentHash: result.hash, rowKey: row.rowKey,
            date: row.date, description: row.description, amount: row.amount,
            category: row.category, dueMonth: dueMonth + '-01',
            included: mode === 'INCLUDED', allowDuplicates,
            installmentNumber: row.installmentNumber,
            installmentTotal: row.installmentTotal,
          });
        } else {
          await personalWalletService.recordStatementRow({
            targetKind: kind, targetId, documentHash: result.hash, rowKey: row.rowKey,
            date: row.date, description: row.description, amount: row.amount,
            category: row.category, installmentNumber: row.installmentNumber,
            installmentTotal: row.installmentTotal,
          });
        }
        recorded++;
      }
      await onImported();
      setFinished(recorded);
      setRows((current) => current.map((row) => ({ ...row, selected: false })));
    } catch (reason: any) {
      if (recorded > 0) await onImported().catch(() => {});
      setError(
        `${recorded} lançamento(s) processados. ${
          reason?.message || 'Falha no registro.'
        } Repita a seleção para retomar sem duplicar.`
      );
    } finally {
      setBusy(false);
    }
  };

  const isOfx = source?.name?.toLowerCase().endsWith('.ofx') || source?.name?.toLowerCase().endsWith('.qfx');

  const dialog = (
    <div
      role="dialog"
      aria-modal="true"
      data-modal-open="true"
      className="fixed inset-0 z-[2100] flex items-center justify-center bg-slate-950/90 p-2 sm:p-5 backdrop-blur-sm"
    >
      <section className="flex max-h-[96dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 text-white shadow-2xl">
        {/* Header */}
        <header className="flex shrink-0 items-center justify-between border-b border-slate-700 px-4 py-3.5 bg-slate-950/50">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-tr from-cyan-600 to-blue-600 text-white shadow-md">
              <Sparkles size={20} className="animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-slate-100">
                  Leitor Inteligente de Faturas e Extratos
                </h2>
                <span className="rounded-full bg-cyan-950 px-2 py-0.5 text-[10px] font-semibold text-cyan-300 border border-cyan-800">
                  {kind === 'ACCOUNT' ? 'Documentos' : 'OFX / PDF Local'}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Destino: <strong className="text-slate-200">{targetName}</strong> ({kind === 'CARD' ? 'Fatura do Cartão' : 'Conta Bancária'})
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Fechar"
            disabled={busy}
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition"
          >
            <X size={19} />
          </button>
        </header>

        {/* Content */}
        <div className="space-y-4 overflow-y-auto p-4 sm:p-5">
          {/* Banner de Custo & Inteligência */}
          <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3 text-xs text-emerald-200">
            <Zap size={18} className="shrink-0 text-emerald-400 mt-0.5" />
            <div>
              <strong className="block font-semibold text-emerald-300">
                Leitura local de documentos
              </strong>
              PDF com texto, OFX e planilhas são lidos no aparelho, sem envio para análise externa. {kind === 'ACCOUNT' && 'Imagens exigem autorização específica e conferência antes de salvar.'}
            </div>
          </div>

          {/* Configuração de Destino do Cartão */}
          {kind === 'CARD' && (
            <div className="grid gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3 sm:grid-cols-2">
              <div className="text-xs text-slate-300 font-medium">
                <span className="mb-1 block">Como registrar na Carteira</span>
                <SelectOptionList
                  disabled={busy}
                  ariaLabel="Como registrar na Carteira"
                  value={mode}
                  placeholder="Escolha como esta fatura afeta o saldo"
                  onChange={(next) => setMode(next as typeof mode)}
                  options={[
                    { value: 'NEW', label: 'Novos gastos', subtitle: 'Somar ao limite usado da fatura', icon: <WalletOptionGlyph name="expense" /> },
                    { value: 'INCLUDED', label: 'Já incluídos', subtitle: 'Fazem parte da situação inicial da fatura', icon: <WalletOptionGlyph name="paid" /> },
                    { value: 'DOCUMENT', label: 'Somente conferência', subtitle: 'Não altera limites nem saldos', icon: <WalletOptionGlyph name="details" /> },
                  ]}
                />
              </div>

              <label className="text-xs text-slate-300 font-medium">
                Mês de vencimento da fatura
                <input
                  required
                  type="month"
                  value={dueMonth}
                  disabled={busy}
                  onChange={(event) => changeDueMonth(event.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 p-2.5 text-xs text-white focus:border-cyan-500 focus:outline-none"
                />
              </label>
            </div>
          )}

      {kind === 'CARD' && result?.invoiceSummary && <CardInvoiceSummaryPreview key={result.hash} summary={result.invoiceSummary}
        suggestedCreditLimit={targetCreditLimit} estimatedUsedLimit={targetEstimatedUsedLimit}
        estimatedFutureCommitments={targetEstimatedFutureCommitments}
        estimatedAvailableLimit={targetEstimatedAvailableLimit} estimatedDueMonth={targetEstimateDueMonth}
        dueMonth={dueMonth + '-01'} onSave={saveSummary} />}
          {destinationMismatch && <p role="alert" className="text-xs text-rose-300">Banco da fatura diferente do cartão selecionado. Não é seguro alocar automaticamente.</p>}

          {duplicateKeys.size > 0 && <label className="flex items-start gap-2 text-xs text-amber-200">
            <input type="checkbox" checked={allowDuplicates} onChange={event => setAllowDuplicates(event.target.checked)}/>
            {duplicateKeys.size} possível(is) repetição(ões) já importada(s). Permitir novamente somente após conferir.
          </label>}
          {pdfPasswordRequired && source && <form className="space-y-2 rounded-xl border border-amber-600/30 bg-slate-950 p-3"
            onSubmit={event => { event.preventDefault(); if (pdfPassword && !busy) void parse(false, pdfPassword); }}>
            <p role="status" className="text-sm font-semibold text-amber-200">{error || 'Este PDF tem senha.'}</p>
            <label className="block text-xs text-slate-200" htmlFor="modal-wallet-pdf-password">Senha do PDF (leitura local)</label>
            <div className="flex gap-2">
              <input id="modal-wallet-pdf-password" type="password" autoComplete="off" maxLength={256} autoFocus
                value={pdfPassword} onChange={event => setPdfPassword(event.target.value)}
                className="min-w-0 flex-1 rounded-lg border border-slate-600 bg-slate-900 px-3 py-2 text-sm text-white"
                placeholder="Senha do arquivo"/>
              <button type="submit" disabled={busy || !pdfPassword} className="rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white disabled:opacity-40">Desbloquear e ler</button>
            </div>
            <p className="text-[11px] text-slate-400">A senha não é salva nem transmitida ao servidor.</p>
          </form>}
          {/* Upload Area */}
          <div className="space-y-2">
            <label className="flex cursor-pointer flex-col items-center justify-center gap-2.5 rounded-xl border-2 border-dashed border-slate-700 bg-slate-950/80 p-6 text-center hover:border-cyan-500/70 hover:bg-slate-950 transition">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-800 text-cyan-400">
                <UploadCloud size={26} />
              </div>
              <div className="space-y-1">
                <span className="text-sm font-semibold text-slate-200">
                  {source?.name || 'Clique ou arraste a fatura ou extrato aqui'}
                </span>
                <p className="text-xs text-slate-400">
                  PDF com texto, OFX, QFX, CSV e XLSX até 10 MB. {kind === 'ACCOUNT' && 'PNG, JPEG e WebP até 5 MB.'}
                </p>
              </div>

              {source && (
                <div className="mt-1 flex items-center gap-2 rounded-full bg-slate-800 px-3 py-1 text-xs text-cyan-300 border border-slate-700">
                  {isOfx ? <Building2 size={14} /> : <FileText size={14} />}
                  <span>{source.name}</span>
                  <span className="text-slate-400 text-[10px]">({(source.size / 1024).toFixed(1)} KB)</span>
                </div>
              )}

              <input
                type="file"
                accept={'.ofx,.qfx,.pdf,.csv,.xlsx,application/pdf,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' + (kind === 'ACCOUNT' ? ',.png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp' : '')}
                className="sr-only"
                disabled={busy}
                onChange={(e) => {
                  const f = e.target.files?.[0] || null;
                  setSource(f);
                  setCloudConsent(false);
                  setPdfPassword('');
                  setPdfPasswordRequired(false);
                  setResult(null);
                  setRows([]);
                  setError('');
                  setFinished(null);
                }}
              />
            </label>

            {kind === 'ACCOUNT' && isImage && <label className="flex items-start gap-2 rounded-xl border border-amber-700/50 p-3 text-xs text-amber-200">
              <input type="checkbox" aria-label="Autorizar análise externa da imagem" checked={cloudConsent} disabled={busy}
                onChange={event => setCloudConsent(event.target.checked)} />
              Autorizo o envio desta imagem ao serviço Google Gemini para identificar lançamentos. Pode haver custo de análise; confira data, valor e direção antes de confirmar.
            </label>}
            {kind === 'ACCOUNT' && <p className="text-xs text-slate-400">A importação registra linhas do extrato para conferência; não altera automaticamente o saldo bancário.</p>}
            <div className="flex items-center justify-between gap-3">
              <button
                disabled={!source || busy || (kind === 'ACCOUNT' && isImage && !cloudConsent)}
                onClick={() => void parse()}
                type="button"
                className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-600 px-5 py-2.5 text-xs font-bold text-white shadow-lg shadow-blue-500/20 hover:from-blue-500 hover:to-cyan-500 disabled:opacity-40 transition"
              >
                {busy ? (
                  <>
                    <Sparkles size={16} className="animate-spin" />
                    Processando arquivo...
                  </>
                ) : (
                  <>
                    <Sparkles size={16} />
                    Dissecar Fatura ou Extrato
                  </>
                )}
              </button>
            </div>
          </div>

          {error && !pdfPasswordRequired && (
            <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-950/20 p-3.5 text-xs text-rose-300">
              <AlertTriangle size={18} className="shrink-0 text-rose-400 mt-0.5" />
              <div>{error}</div>
            </div>
          )}

          {finished !== null && (
            <div role="status" className="flex items-center gap-2.5 rounded-xl border border-emerald-500/40 bg-emerald-950/30 p-3.5 text-sm text-emerald-300">
              <CheckCircle2 size={18} className="text-emerald-400" />
              <span><strong>{finished} lançamento(s)</strong> registrados com sucesso no sistema!</span>
            </div>
          )}

          {/* Resultados Identificados */}
          {result && result.rows.length > 0 && (
            <div className="space-y-3 pt-2">
              {/* Header do Resultado */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/80 px-4 py-3 text-xs">
                <div className="flex items-center gap-2">
                  <span className="rounded-md bg-emerald-950 px-2 py-0.5 text-[10px] font-bold text-emerald-400 border border-emerald-800">
                    {result.costLabel}
                  </span>
                  {result.institutionDetected && (
                    <span className="font-semibold text-slate-200">
                      Banco: {result.institutionDetected}
                    </span>
                  )}
                  <span className="text-slate-400">
                    · {result.rows.length} lançamento(s) encontrados
                  </span>
                  {result.skipped > 0 && <span role="status" className="text-amber-300">{result.skipped} linha(s) não identificadas com segurança. Confira o documento original.</span>}
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    className="text-cyan-400 hover:text-cyan-300 text-xs font-semibold underline"
                    disabled={busy}
                    onClick={() =>
                      setRows((current) =>
                        current.map((x) => ({ ...x, selected: true }))
                      )
                    }
                  >
                    Marcar todos
                  </button>
                  <button
                    type="button"
                    className="text-slate-400 hover:text-slate-200 text-xs underline"
                    disabled={busy}
                    onClick={() =>
                      setRows((current) =>
                        current.map((x) => ({ ...x, selected: false }))
                      )
                    }
                  >
                    Desmarcar
                  </button>
                </div>
              </div>

              {/* Tabela de Lançamentos */}
              <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                {rows.map((row, i) => (
                  <div
                    key={row.rowKey}
                    className={`grid grid-cols-[auto_1fr] gap-3 rounded-xl border p-3 transition ${
                      row.selected
                        ? 'border-cyan-700/60 bg-slate-950/90'
                        : 'border-slate-800 bg-slate-950/40 opacity-70'
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="mt-1.5 h-4 w-4 rounded accent-cyan-500 cursor-pointer"
                      checked={row.selected}
                      disabled={busy}
                      onChange={(e) => revise(i, { selected: e.target.checked })}
                      aria-label={`Incluir linha ${i + 1}`}
                    />

                    <div className="grid min-w-0 gap-2 sm:grid-cols-[115px_1fr_135px]">
                      {/* Data */}
                      <input
                        type="date"
                        aria-label="Data do lançamento"
                        value={row.date}
                        disabled={busy}
                        onChange={(e) => revise(i, { date: e.target.value })}
                        className="min-w-0 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-white focus:border-cyan-500 focus:outline-none"
                      />

                      {/* Descrição & Parcelas */}
                      <div className="flex flex-col gap-1 min-w-0">
                        <input
                          aria-label="Descrição do lançamento"
                          value={row.description}
                          disabled={busy}
                          maxLength={240}
                          onChange={(e) => revise(i, { description: e.target.value })}
                          className="min-w-0 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-white focus:border-cyan-500 focus:outline-none"
                        />
                        {row.installmentNumber && row.installmentTotal && (
                          <span className="text-[10px] text-cyan-400 font-medium">
                            Parcela {row.installmentNumber}/{row.installmentTotal} detectada
                          </span>
                        )}
                      </div>

                      {/* Valor */}
                      <div className="text-right">
                        <FinancialCalculatorInput signed centsEntry
                    aria-label="Valor do lançamento; positivo entrada, negativo saída"
                    className="w-full min-w-0 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-right text-xs font-mono font-bold text-white focus:border-cyan-500 focus:outline-none"
                    disabled={busy} value={row.amount}
                    onCommit={raw => revise(i, { amount: raw ? parseWalletSignedMoney(raw, 'valor do lançamento') : 0 })}
                  />
                        {kind === 'ACCOUNT' && <div className="mt-1 flex gap-1" role="group" aria-label="Tipo de lançamento">
                          {([['Receita', 1], ['Despesa', -1]] as const).map(([label, sign]) => <button key={label} type="button" disabled={busy}
                            aria-pressed={Math.sign(row.amount) === sign} onClick={() => revise(i, { amount: sign * Math.abs(row.amount) })}
                            className={`flex-1 rounded px-1 py-1 text-[10px] font-semibold ${Math.sign(row.amount) === sign ? sign > 0 ? 'bg-emerald-950 text-emerald-300' : 'bg-rose-950 text-rose-300' : 'bg-slate-800 text-slate-400'}`}>{label}</button>)}
                        </div>}
                        <p className="text-[10px] text-slate-400 mt-0.5">
                          {formatMoney(row.amount)}
                        </p>
                      </div>

                      {/* Categoria */}
                      <div className="sm:col-span-3 flex items-center gap-2">
                        <span className="text-[10px] text-slate-400 shrink-0">Categoria:</span>
                        <div className="w-full min-w-0 sm:max-w-64">
                          <SelectOptionList
                            disabled={busy}
                            ariaLabel="Categoria"
                            value={row.category}
                            onChange={(next) => revise(i, { category: next })}
                            options={[...new Set([...categories, ...extraCategories])].map((c) => ({ value: c, label: c, icon: <CategoryGaugeIcon category={c} size={26} /> }))}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <footer className="flex shrink-0 items-center justify-between gap-3 border-t border-slate-700 p-4 bg-slate-950/70">
          <div className="flex flex-col sm:flex-row sm:items-center sm:gap-3">
            <span className="text-xs text-slate-400">
              <strong>{selectedCount}</strong> selecionado(s)
            </span>
            {selectedCount > 0 && (
              <span className="text-xs font-mono font-semibold text-cyan-300">
                Total: {formatMoney(selectedSum)}
              </span>
            )}
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 transition"
            >
              Fechar
            </button>
            <button
              type="button"
              disabled={busy || !result || selectedCount === 0 || selectedInvalid || mode === 'REVIEW'}
              onClick={save}
              className="rounded-xl bg-emerald-600 hover:bg-emerald-500 px-5 py-2 text-xs font-bold text-white shadow-lg shadow-emerald-600/20 disabled:opacity-40 transition"
            >
              {busy ? 'Registrando...' : 'Confirmar'}
            </button>
          </div>
        </footer>
      </section>
    </div>
  );
  return typeof document === 'undefined' ? dialog : createPortal(dialog, document.body);
};
