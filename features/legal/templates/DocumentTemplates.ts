import { escapeTemplateData } from '../../../utils/safeDocument';

import { generateNotaPromissoriaHTML } from "./NotaPromissoriaTemplate";
import { generateConfissaoDividaV2HTML } from "./ConfissaoDividaV2Template";
import { formatBRDate } from "../../../utils/dateHelpers";
import { numberToWordsBRL } from "../../../utils/formatters";

const formatBRL = (value: unknown) =>
    (Number(value) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const formatWords = (value: unknown) => {
    const numeric = Number(value) || 0;
    return numeric > 0 ? numberToWordsBRL(numeric).trim() : 'zero reais';
};

export const DocumentTemplates = {
    /**
     * @deprecated Use confissaoDivida (unified V2) instead.
     */
    confissaoDividaParcelado: (data: any) => generateConfissaoDividaV2HTML(data),

    /**
     * @deprecated Use confissaoDivida (unified V2) instead.
     */
    confissaoDividaUnico: (data: any) => generateConfissaoDividaV2HTML(data),

    /**
     * Unified and Robust Legal Template (V2 "Winner Text")
     * Handles both single payment and installment scenarios automatically.
     */
    confissaoDivida: (data: any) => generateConfissaoDividaV2HTML(data),

    notificacao: (rawData: any) => {
        const data = escapeTemplateData(rawData);
        const totalDueNum = Number(rawData?.totalDue) || 0;
        const lateFeeNum = Number(rawData?.lateFeeAccrued) || 0;
        const principalNum = Math.max(0, totalDueNum - lateFeeNum);
        const daysLate = Number(rawData?.daysLate) || 0;
        const overdueCount = Number(rawData?.overdueCount) || 1;
        const contractRef = String(data.loanId || '').substring(0, 8).toUpperCase();
        const issuedDate = new Date().toLocaleDateString('pt-BR');
        const dueDateText = rawData?.dueDate ? formatBRDate(rawData.dueDate) : 'Não informada';
        const isAgreement = Boolean(rawData?.isAgreement);
        const cityLabel = String(data.city || '').trim() || 'Localidade do credor';
        const creditorDoc = String(data.creditorDoc || '').trim();
        const debtorDoc = String(data.debtorDoc || '').trim() || 'Não informado';
        const totalWords = formatWords(totalDueNum);

        return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8" />
<title>Notificação Extrajudicial — ${data.debtorName}</title>
<style>
  @page { size: A4; margin: 20mm 18mm; }
  * { box-sizing: border-box; }
  body { font-family: Georgia, "Times New Roman", serif; color: #111827; margin: 0; padding: 0; background: #fff; line-height: 1.6; font-size: 13px; }
  .sheet { max-width: 760px; margin: 0 auto; padding: 28px 32px; border: 1px solid #d1d5db; }
  .header { border-bottom: 2px solid #111827; padding-bottom: 14px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; }
  .title { margin: 0; font-size: 18px; letter-spacing: 0.08em; text-transform: uppercase; color: #111827; }
  .subtitle { margin: 4px 0 0; font-size: 11px; color: #4b5563; font-family: Arial, sans-serif; }
  .meta { text-align: right; font-family: Arial, sans-serif; font-size: 11px; color: #374151; }
  .box { background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 4px; padding: 12px 16px; margin: 16px 0; font-family: Arial, sans-serif; font-size: 12px; }
  .box-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .label { display: block; font-size: 10px; text-transform: uppercase; letter-spacing: 0.06em; color: #6b7280; margin-bottom: 2px; }
  .value { font-weight: 700; color: #111827; }
  table { width: 100%; border-collapse: collapse; margin: 18px 0; font-family: Arial, sans-serif; font-size: 12px; }
  th, td { border: 1px solid #d1d5db; padding: 8px 10px; text-align: left; }
  th { background: #f3f4f6; font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: #374151; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  .total-row td { background: #fef2f2; font-weight: 700; color: #991b1b; border-top: 2px solid #991b1b; }
  p { text-align: justify; margin: 12px 0; }
  .deadline { border-left: 3px solid #991b1b; padding: 10px 14px; background: #fef2f2; margin: 18px 0; font-size: 12.5px; }
  .sign { margin-top: 48px; text-align: center; }
  .sign-line { border-top: 1px solid #111827; width: 300px; margin: 0 auto 8px; }
  .footer { margin-top: 32px; padding-top: 10px; border-top: 1px solid #e5e7eb; font-family: Arial, sans-serif; font-size: 10px; color: #6b7280; display: flex; justify-content: space-between; }
  @media print { .sheet { border: none; padding: 0; } }
</style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div>
        <h1 class="title">Notificação Extrajudicial</h1>
        <p class="subtitle">Constituição em mora e intimação para regularização — Art. 397 do Código Civil</p>
      </div>
      <div class="meta">
        <div><strong>Ref.:</strong> ${contractRef}</div>
        <div><strong>Emissão:</strong> ${issuedDate}</div>
      </div>
    </div>

    <div class="box">
      <div class="box-grid">
        <div>
          <span class="label">Notificado (Devedor)</span>
          <span class="value">${data.debtorName}</span><br/>
          <span>CPF/CNPJ: ${debtorDoc}</span>
        </div>
        <div>
          <span class="label">Notificante (Credor)</span>
          <span class="value">${data.creditorName}</span><br/>
          ${creditorDoc ? `<span>CPF/CNPJ: ${creditorDoc}</span>` : '<span>Titular do crédito</span>'}
        </div>
      </div>
    </div>

    <p>Prezado(a) Sr(a). <strong>${data.debtorName}</strong>,</p>

    <p>Pela presente <strong>NOTIFICAÇÃO EXTRAJUDICIAL</strong>, comunicamos formalmente que consta em aberto o débito vinculado ao ${isAgreement ? 'acordo do contrato' : 'contrato'} nº <strong>${contractRef}</strong>, com vencimento mais antigo em <strong>${dueDateText}</strong>${daysLate > 0 ? ` (${daysLate} ${daysLate === 1 ? 'dia' : 'dias'} em atraso)` : ''}, totalizando <strong>${formatBRL(totalDueNum)}</strong> (<em>${totalWords}</em>), conforme demonstrativo atualizado abaixo:</p>

    <table>
      <thead>
        <tr>
          <th>Descrição</th>
          <th>Referência</th>
          <th class="num">Valor</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Saldo vencido (${overdueCount} ${overdueCount === 1 ? 'parcela' : 'parcelas'})</td>
          <td>Venc. ${dueDateText}</td>
          <td class="num">${formatBRL(principalNum)}</td>
        </tr>
        ${lateFeeNum > 0 ? `<tr>
          <td>Encargos contratuais e mora corrida</td>
          <td>${daysLate > 0 ? `${daysLate} dias` : 'Atualizado'}</td>
          <td class="num">${formatBRL(lateFeeNum)}</td>
        </tr>` : ''}
        <tr class="total-row">
          <td colspan="2">TOTAL ATUALIZADO PARA REGULARIZAÇÃO</td>
          <td class="num">${formatBRL(totalDueNum)}</td>
        </tr>
      </tbody>
    </table>

    <div class="deadline">
      <strong>Prazo para regularização:</strong> Fica concedido o prazo improrrogável de <strong>48 (quarenta e oito) horas</strong> a contar do recebimento desta notificação para quitação integral ou formalização de composição amigável, sob pena de adoção das medidas judiciais cabíveis (Art. 389 e Art. 395 do Código Civil), protesto de título e comunicação aos órgãos de proteção ao crédito.
    </div>

    <p>Caso o pagamento já tenha sido efetuado antes do recebimento desta notificação, solicitamos a gentileza de desconsiderar o aviso e encaminhar o comprovante para baixa imediata.</p>

    <p style="text-align: right; margin-top: 28px;">${cityLabel}, ${issuedDate}.</p>

    <div class="sign">
      <div class="sign-line"></div>
      <strong>${data.creditorName}</strong><br/>
      <span style="font-size: 11px; color: #4b5563;">Notificante / Credor${creditorDoc ? ` · CPF/CNPJ ${creditorDoc}` : ''}</span>
    </div>

    <div class="footer">
      <span>Documento emitido via CapitalFlow · Ref. ${contractRef}</span>
      <span>Emitido em ${issuedDate}</span>
    </div>
  </div>
</body>
</html>`;
    },

    quitacao: (rawData: any) => {
        const data = escapeTemplateData(rawData);
        const totalPaidNum = Number(rawData?.totalPaid) || 0;
        const totalWords = formatWords(totalPaidNum);
        const contractRef = String(data.loanId || '').substring(0, 8).toUpperCase();
        const issuedDate = new Date().toLocaleDateString('pt-BR');
        const settledDateText = rawData?.settledDate ? formatBRDate(rawData.settledDate) : issuedDate;
        const cityLabel = String(data.city || '').trim() || 'Localidade do credor';
        const creditorDoc = String(data.creditorDoc || '').trim() || 'Não informado';
        const debtorDoc = String(data.debtorDoc || '').trim() || 'Não informado';
        const settledViaAgreement = Boolean(rawData?.settledViaAgreement);

        return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8" />
<title>Termo de Quitação — ${data.debtorName}</title>
<style>
  @page { size: A4; margin: 20mm 18mm; }
  * { box-sizing: border-box; }
  body { font-family: Georgia, "Times New Roman", serif; color: #111827; margin: 0; padding: 0; background: #fff; line-height: 1.7; font-size: 13px; }
  .sheet { max-width: 760px; margin: 0 auto; padding: 30px 34px; border: 1px solid #d1d5db; }
  .header { border-bottom: 2px solid #065f46; padding-bottom: 14px; margin-bottom: 22px; display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; }
  .title { margin: 0; font-size: 18px; letter-spacing: 0.08em; text-transform: uppercase; color: #065f46; }
  .subtitle { margin: 4px 0 0; font-size: 11px; color: #4b5563; font-family: Arial, sans-serif; }
  .meta { text-align: right; font-family: Arial, sans-serif; font-size: 11px; color: #374151; }
  .summary { background: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 4px; padding: 14px 18px; margin: 18px 0; font-family: Arial, sans-serif; font-size: 12px; display: grid; grid-template-columns: 1fr 1fr; gap: 10px 18px; }
  .label { display: block; font-size: 10px; text-transform: uppercase; letter-spacing: 0.06em; color: #047857; margin-bottom: 2px; }
  .value { font-weight: 700; color: #111827; }
  p { text-align: justify; margin: 14px 0; }
  .sign { margin-top: 52px; text-align: center; }
  .sign-line { border-top: 1px solid #111827; width: 320px; margin: 0 auto 8px; }
  .footer { margin-top: 34px; padding-top: 10px; border-top: 1px solid #e5e7eb; font-family: Arial, sans-serif; font-size: 10px; color: #6b7280; display: flex; justify-content: space-between; }
  @media print { .sheet { border: none; padding: 0; } }
</style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div>
        <h1 class="title">Termo de Quitação</h1>
        <p class="subtitle">Instrumento particular de quitação plena — Art. 320 do Código Civil</p>
      </div>
      <div class="meta">
        <div><strong>Ref.:</strong> ${contractRef}</div>
        <div><strong>Emissão:</strong> ${issuedDate}</div>
      </div>
    </div>

    <div class="summary">
      <div>
        <span class="label">Credor (Outorgante)</span>
        <span class="value">${data.creditorName}</span><br/>
        <span>CPF/CNPJ: ${creditorDoc}</span>
      </div>
      <div>
        <span class="label">Devedor (Outorgado)</span>
        <span class="value">${data.debtorName}</span><br/>
        <span>CPF/CNPJ: ${debtorDoc}</span>
      </div>
      <div>
        <span class="label">Valor Total Quitado</span>
        <span class="value">${formatBRL(totalPaidNum)}</span>
      </div>
      <div>
        <span class="label">Data da Liquidação</span>
        <span class="value">${settledDateText}${settledViaAgreement ? ' (Acordo)' : ''}</span>
      </div>
    </div>

    <p>Pelo presente instrumento particular de quitação, eu, <strong>${data.creditorName}</strong>, inscrito(a) no CPF/CNPJ sob o nº <strong>${creditorDoc}</strong>, declaro para todos os fins de direito que recebi de <strong>${data.debtorName}</strong>, inscrito(a) no CPF/CNPJ sob o nº <strong>${debtorDoc}</strong>, a importância total de <strong>${formatBRL(totalPaidNum)}</strong> (<em>${totalWords}</em>), referente à liquidação integral do ${settledViaAgreement ? 'acordo vinculado ao contrato' : 'contrato'} nº <strong>${contractRef}</strong>, concluída em <strong>${settledDateText}</strong>.</p>

    <p>Em razão do recebimento integral da quantia acima declarada, outorgo ao(à) devedor(a) a mais ampla, plena, geral, rasa e irrevogável quitação de toda e qualquer obrigação principal e acessória decorrente do referido contrato, nada mais tendo a reclamar ou exigir em juízo ou fora dele, a qualquer título, em tempo algum, nos termos do Art. 320 do Código Civil Brasileiro.</p>

    <p style="text-align: right; margin-top: 28px;">${cityLabel}, ${issuedDate}.</p>

    <div class="sign">
      <div class="sign-line"></div>
      <strong>${data.creditorName}</strong><br/>
      <span style="font-size: 11px; color: #4b5563;">Credor · CPF/CNPJ ${creditorDoc}</span>
    </div>

    <div class="footer">
      <span>Recibo formal emitido via CapitalFlow · Ref. ${contractRef}</span>
      <span>Emitido em ${issuedDate}</span>
    </div>
  </div>
</body>
</html>`;
    },

    notaPromissoria: (data: any) => generateNotaPromissoriaHTML(data as any)
};
