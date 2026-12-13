/** The two-credential portal_get_parcels RPC returns installments for the entire client.
 * Never attach that array to the single header returned by portal_get_full_loan. */
type Row = Record<string, any>;
const asRows = (value: unknown): Row[] => Array.isArray(value) ? value : [];
const contractId = (row: Row) => String(row.id ?? row.loan_id ?? row.loanId ?? '');
const rowLoanId = (row: Row) => String(row.loan_id ?? row.loanId ?? '');
const rowDate = (row: Row) => String(row.data_vencimento ?? row.due_date ?? row.dueDate ?? '');
const paidStatus = (row: Row) => ['PAID','PAGO','QUITADO','QUITADA','FINALIZADO'].includes(String(row.status ?? '').toUpperCase());
const sorted = (rows: Row[]) => [...rows].sort((a,b) => rowDate(a).localeCompare(rowDate(b)) || Number(a.numero_parcela ?? a.number ?? a.numero ?? 0) - Number(b.numero_parcela ?? b.number ?? b.numero ?? 0));

export function assemblePortalContracts(headers: Row[], primary: Row | null, installments: Row[], signals: Row[], files: Row[]): Row[] {
  const source = headers.length ? headers : primary ? [primary] : [];
  const known = new Set(source.map(contractId));
  const groups = new Map<string, Row[]>();
  const ids = new Set<string>();
  for (const row of installments) {
    const owner = rowLoanId(row);
    const id = String(row.id ?? '');
    if (!owner || !id || !known.has(owner) || ids.has(id)) throw new Error('Não foi possível conferir as parcelas dos contratos. Atualize a página.');
    ids.add(id);
    const group = groups.get(owner) ?? [];
    group.push(row);
    groups.set(owner, group);
  }
  if (known.size !== source.length || known.has('')) throw new Error('Não foi possível conferir os contratos.');
  return source.map(header => {
    const id = contractId(header);
    const details = primary && contractId(primary) === id ? {...header, ...primary} : header;
    const agreement = details.acordo_ativo ?? details.activeAgreement;
    const agreementId = details.acordo_ativo_id;
    const agreementRows = asRows(details.parcelas_acordo ?? details.acordo_parcelas ?? agreement?.acordo_parcelas ?? agreement?.installments);
    if (agreementId && (!agreement || String(agreement.id) !== String(agreementId) || !agreementRows.length)) {
      throw new Error('Não foi possível conferir todas as parcelas do acordo. Atualize a página ou fale com o responsável.');
    }
    const own = sorted(groups.get(id) ?? []);
    if (!own.length && !paidStatus(details) && !agreementRows.length) {
      throw new Error('Não foi possível conferir o saldo de um dos contratos. Atualize a página.');
    }
    return { ...details, id, installments: own, paymentSignals: signals.filter(row => rowLoanId(row) === id),
      portalFiles: files.filter(row => rowLoanId(row) === id),
      parcelas_acordo: sorted(agreementRows) };
  });
}
