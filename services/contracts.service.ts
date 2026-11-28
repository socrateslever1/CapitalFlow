// services/contracts.service.ts
import { supabase } from '../lib/supabase';
import { UserProfile, Loan, CapitalSource } from '../types';
import { generateUUID } from '../utils/generators';
import { isUUID, safeUUID } from '../utils/uuid';
import { clearStableFinancialRequestKey, getStableFinancialRequestKey } from './payments/paymentEngineV4';
import { validateFundingAllocations } from '../domain/finance/fundingAllocations';
import { calculateAdditionalCapital, isPrincipalReduction } from '../domain/finance/capitalAdvance';
import { adjustSourceBalanceSafe } from './payments/paymentWallets';
import { checkLinkedCardFunding, usesSingleCardSource } from '../features/loans/domain/cardFundingSource';
import type { CapitalAdvanceOrigin, CapitalAdvanceOriginKind } from '../domain/finance/capitalAdvanceOrigins';
import { notifyFinancialDataChanged } from '../utils/appSyncEvents';

/* =========================
   Helpers de Sanitização
========================= */
const ensureUUID = (v: any) => (isUUID(v) ? v : generateUUID());

const onlyDigits = (v: any) => String(v ?? '').replace(/\D/g, '');
const UNKNOWN_DOCUMENT = '00000000000';
const isUnknownDocument = (value: any) => onlyDigits(value) === UNKNOWN_DOCUMENT;

const safeFloat = (v: any): number => {
  if (typeof v === 'number') return v;
  if (!v) return 0;
  const str = String(v).trim();
  if (str.includes('.') && str.includes(',')) return parseFloat(str.replace(/\./g, '').replace(',', '.')) || 0;
  if (str.includes(',')) return parseFloat(str.replace(',', '.')) || 0;
  return parseFloat(str) || 0;
};

const stripUndefined = (payload: Record<string, any>) => (
  Object.fromEntries(Object.entries(payload).filter(([, value]) => value !== undefined))
);

const extractMissingColumn = (error: any): string | null => {
  const message = String(error?.message || error?.details || error || '');
  return (
    message.match(/column "([^"]+)"/i)?.[1] ||
    message.match(/'([^']+)' column/i)?.[1] ||
    null
  );
};

const OPTIONAL_CONTRACT_COLUMNS = new Set([
  'funding_total_payable', 'funding_cost', 'funding_provider',
  'funding_fee_percent', 'funding_calculation_mode', 'funding_installments_count',
  'funding_monthly_rate', 'funding_installment_value', 'funding_payment_method',
  'customer_margin_percent', 'customer_installment_value', 'customer_total_payable',
  'policies_snapshot', 'cliente_foto_url', 'skip_weekends', 'interest_free_installment',
  'original_principal',
]);

const isSchemaColumnError = (error: any) => {
  const message = String(error?.message || error?.details || error || '').toLowerCase();
  return message.includes('does not exist') || message.includes('schema cache') || message.includes('could not find');
};

const runContractMutationWithSchemaFallback = async (
  payload: Record<string, any>,
  mutate: (nextPayload: Record<string, any>) => any
) => {
  let nextPayload = stripUndefined(payload);
  const removedColumns = new Set<string>();

  for (let attempt = 0; attempt < 12; attempt++) {
    const { error } = await mutate(nextPayload);
    if (!error) return;

    const missingColumn = extractMissingColumn(error);
    if (!missingColumn || !OPTIONAL_CONTRACT_COLUMNS.has(missingColumn) || removedColumns.has(missingColumn) || !(missingColumn in nextPayload) || !isSchemaColumnError(error)) {
      throw new Error(error.message || String(error));
    }

    removedColumns.add(missingColumn);
    const { [missingColumn]: _removed, ...fallbackPayload } = nextPayload;
    nextPayload = fallbackPayload;
    console.warn(`[ContractsService] Coluna opcional ausente em contratos: ${missingColumn}. Tentando salvar sem ela.`);
  }

  throw new Error('Falha ao salvar contrato por incompatibilidade de schema.');
};

export const contractsService = {
  async saveLoan(loan: Loan & { capitalEditAllowNegative?: boolean }, activeUser: UserProfile, _sources: CapitalSource[], editingLoan: Loan | null, options?: { skipTransaction?: boolean }) {
    if (!activeUser?.id) throw new Error('Usuário não autenticado.');

    // ✅ ownerId = dono da conta (supervisor) ou o próprio usuário
    const ownerId = safeUUID((activeUser as any).supervisor_id) || safeUUID(activeUser.id);
    if (!ownerId) throw new Error('Perfil inválido.');

    if (!editingLoan && !safeUUID(loan.sourceId)) {
      throw new Error('Selecione uma fonte de capital para emitir o contrato.');
    }
    if (!editingLoan && !_sources.some(source => safeUUID(source.id) === safeUUID(loan.sourceId))) {
      throw new Error('A fonte de capital selecionada não está disponível. Atualize a lista e escolha uma fonte válida.');
    }

    // Capital changes are a separate financial operation. No client, contract or
    // installment write may precede the authoritative, idempotent RPC.
    if (editingLoan) {
      const requestedPrincipal = safeFloat(loan.principal);
      const currentPrincipal = safeFloat(editingLoan.principal);
      if (!Number.isFinite(requestedPrincipal) || requestedPrincipal <= 0 || Math.abs(requestedPrincipal * 100 - Math.round(requestedPrincipal * 100)) > 0.000001) throw new Error('Informe um capital maior que zero, com até duas casas decimais.');
      const additionalCapital = calculateAdditionalCapital(requestedPrincipal, currentPrincipal);
      const routedAdvance = (loan as Loan & { capitalAdvance?: { originKind: CapitalAdvanceOriginKind; originId: string; cardTotal?: number } }).capitalAdvance;
      if (additionalCapital > 0 && routedAdvance) {
        // Aumento de capital pela edição = novo aporte: mesma RPC, origem escolhida e custo do cartão no mesmo lançamento.
        await contractsService.addAporte({
          loanId: editingLoan.id, amount: additionalCapital, originKind: routedAdvance.originKind, originId: routedAdvance.originId,
          cardTotal: routedAdvance.cardTotal, notes: 'Aporte registrado na edição do contrato', activeUser,
        });
        notifyFinancialDataChanged({ wallet: true, capital: true });
        return true;
      }
      if (additionalCapital > 0 || isPrincipalReduction(requestedPrincipal, currentPrincipal)) {
        const loanId = safeUUID(editingLoan.id);
        const sourceId = safeUUID(editingLoan.sourceId);
        if (!loanId || !sourceId || safeUUID(loan.sourceId) !== sourceId) {
          throw new Error('Para ajustar o capital, mantenha a fonte atual do contrato.');
        }
        if (loan.fundingAllocations?.length && 'error' in validateFundingAllocations(requestedPrincipal, loan.fundingAllocations)) {
          throw new Error('A distribuição deve coincidir com o capital solicitado.');
        }
        const requestKey = ['EDIT_CONTRACT', loanId, sourceId, currentPrincipal.toFixed(2), requestedPrincipal.toFixed(2)].join(':');
        const stableRequest = getStableFinancialRequestKey(requestKey);
        const { data, error } = await supabase.rpc('process_contract_capital_edit_v1', {
          p_idempotency_key: stableRequest.idempotencyKey,
          p_loan_id: loanId,
          p_profile_id: ownerId,
          p_expected_principal: currentPrincipal,
          p_target_principal: requestedPrincipal,
          p_source_id: sourceId,
          p_allow_negative: loan.capitalEditAllowNegative === true,
        });
        if (error) throw error;
        if (!data?.success) throw new Error('Não foi possível confirmar o ajuste de capital. Atualize o contrato antes de tentar novamente.');
        clearStableFinancialRequestKey(stableRequest.storageKey);
        return true;
      }
    }

    let finalClientId = safeUUID(loan.clientId);

    // --- LÓGICA DE CLIENTE (Criação ou Busca Inteligente) ---
    if (!finalClientId && loan.debtorName) {
      const cleanName = loan.debtorName.trim();
      const cleanDoc = onlyDigits(loan.debtorDocument);
      const cleanPhone = onlyDigits(loan.debtorPhone);

      // 1) Busca por documento (se existir)
      if (cleanDoc && cleanDoc.length >= 11 && !isUnknownDocument(cleanDoc)) {
        const { data: existingByDoc, error: e1 } = await supabase
          .from('clientes')
          .select('id, document')
          .eq('owner_id', safeUUID(ownerId))
          // ✅ importante: compara no padrão do BD (somente dígitos)
          .eq('document', cleanDoc)
          .limit(1)
          .maybeSingle();

        if (e1) throw new Error(e1.message);
        if (existingByDoc?.id) finalClientId = existingByDoc.id;
      }

      // 2) Se não achou por doc, tenta por telefone (opcional)
      if (!finalClientId && cleanPhone && cleanPhone.length >= 10) {
        const { data: existingByPhone, error: ePhone } = await supabase
          .from('clientes')
          .select('id, phone')
          .eq('owner_id', safeUUID(ownerId))
          .eq('phone', cleanPhone)
          .limit(1)
          .maybeSingle();

        if (ePhone) throw new Error(ePhone.message);
        if (existingByPhone?.id) finalClientId = existingByPhone.id;
      }

      // 3) Busca por nome (case-insensitive)
      if (!finalClientId) {
        const { data: existingByName, error: e2 } = await supabase
          .from('clientes')
          .select('id')
          .eq('owner_id', safeUUID(ownerId))
          .ilike('name', cleanName)
          .limit(1)
          .maybeSingle();

        if (e2) throw new Error(e2.message);
        if (existingByName?.id) finalClientId = existingByName.id;
      }

      // 4) Cria cliente se não existir
      if (!finalClientId) {
        const newId = generateUUID();

        const { error: createError } = await supabase.from('clientes').insert({
          id: newId,
          owner_id: ownerId, // ✅ clientes = owner_id
          name: cleanName,
          phone: cleanPhone || null,
          document: cleanDoc || null,
          address: loan.debtorAddress || null,
          access_code: String(Math.floor(Math.random() * 10000)).padStart(4, '0'),
          client_number: String(Math.floor(100000 + Math.random() * 900000)),
          notes: 'Gerado automaticamente ao criar contrato',
          created_at: new Date().toISOString(),
        });

        if (createError) throw new Error('Erro ao criar ficha do cliente: ' + createError.message);
        finalClientId = newId;
      }
    }

    const loanId = editingLoan ? loan.id : ensureUUID(loan.id);
    const requestedPrincipal = safeFloat(loan.principal);
    const originalPrincipal = editingLoan
      ? safeFloat(editingLoan.originalPrincipal || editingLoan.principal)
      : requestedPrincipal;
    const principal = requestedPrincipal;
    const interestRate = safeFloat(loan.interestRate);
    const finePercent = safeFloat(loan.finePercent);
    const dailyInterestPercent = safeFloat(loan.dailyInterestPercent);
    const fundingCheck = loan.fundingAllocations?.length
      ? validateFundingAllocations(requestedPrincipal, loan.fundingAllocations)
      : null;
    if (fundingCheck && 'error' in fundingCheck) throw new Error(fundingCheck.error);
    const multiSourceAllocations = fundingCheck?.ok && fundingCheck.allocations.length > 1
      ? fundingCheck.allocations
      : [];
    if (multiSourceAllocations.length > 1) {
      throw new Error('A composição por várias fontes permanece temporariamente indisponível até a validação completa dos recebimentos e estornos.');
    }

    // ✅ contratos = owner_id
    const loanPayload: any = {
      id: loanId,
      owner_id: ownerId,
      operador_responsavel_id: activeUser.accessLevel === 'ADMIN' ? null : safeUUID(activeUser.id),
      client_id: finalClientId,
      source_id: safeUUID(loan.sourceId),

      status: loan.status || 'ATIVO',

      debtor_name: loan.debtorName,
      debtor_phone: loan.debtorPhone,
      debtor_document: loan.debtorDocument,
      debtor_address: loan.debtorAddress,

      preferred_payment_method: loan.preferredPaymentMethod,
      pix_key: loan.pixKey,

      principal,
      original_principal: editingLoan ? originalPrincipal : principal,
      interest_rate: interestRate,
      fine_percent: finePercent,
      daily_interest_percent: dailyInterestPercent,

      billing_cycle: loan.billingCycle,
      amortization_type: loan.amortizationType,
      start_date: loan.startDate,
      total_to_receive: safeFloat(loan.totalToReceive),

      notes: loan.notes,
      guarantee_description: loan.guaranteeDescription,
      is_archived: loan.isArchived || false,
      skip_weekends: loan.skipWeekends || false,
      interest_free_installment: loan.interestFreeInstallment === true,

      funding_total_payable: loan.fundingTotalPayable,
      funding_cost: loan.fundingCost,
      funding_provider: loan.fundingProvider,
      funding_fee_percent: loan.fundingFeePercent,
      funding_calculation_mode: loan.fundingCalculationMode,
      funding_installments_count: loan.fundingInstallmentsCount,
      funding_monthly_rate: loan.fundingMonthlyRate,
      funding_installment_value: loan.fundingInstallmentValue,
      customer_margin_percent: loan.customerMarginPercent,
      customer_installment_value: loan.customerInstallmentValue,
      customer_total_payable: loan.customerTotalPayable,
      funding_payment_method: loan.fundingPaymentMethod,

      policies_snapshot: loan.policiesSnapshot,
      cliente_foto_url: loan.clientAvatarUrl,
    };

    const selectedSource = _sources.find(source => safeUUID(source.id) === safeUUID(loan.sourceId));
    const hasExplicitMultiSourceAllocations = !editingLoan && Array.isArray(loan.fundingAllocations) && loan.fundingAllocations.length > 1;
    const isCardFundedLoan = !editingLoan && usesSingleCardSource(
      selectedSource?.type,
      loan.fundingPaymentMethod,
      loan.fundingAllocations?.length || 0,
    );

    if (editingLoan) {
      await runContractMutationWithSchemaFallback(loanPayload, (payload) =>
        supabase.from('contratos').update(payload).eq('id', safeUUID(loanId))
      );

      // Edição sem mudança de capital: preservar o fluxo cadastral existente.
      if (loan.installments?.length) {
        const instPayload = loan.installments.map((inst, index) => ({
          id: ensureUUID(inst.id),
          loan_id: loanId,
          profile_id: ownerId,

          numero_parcela: (inst as any).number ?? (inst as any).numero_parcela ?? index + 1,
          data_vencimento: inst.dueDate,
          due_date: inst.dueDate,
          valor_parcela: safeFloat(inst.amount),

          // colunas extras (se existirem)
          amount: safeFloat(inst.amount),
          scheduled_principal: safeFloat(inst.scheduledPrincipal),
          scheduled_interest: safeFloat(inst.scheduledInterest),
          principal_remaining: safeFloat(inst.principalRemaining),
          interest_remaining: safeFloat(inst.interestRemaining),
          late_fee_accrued: safeFloat(inst.lateFeeAccrued),
        }));

        if (loan.billingCycle === 'INSTALLMENT_FIXED') {
          const { data: existingRows, error: existingRowsErr } = await supabase
            .from('parcelas')
            .select('id, numero_parcela')
            .eq('loan_id', safeUUID(loanId))
            .order('numero_parcela', { ascending: true });

          if (existingRowsErr) throw existingRowsErr;

          for (let index = 0; index < (existingRows || []).length; index++) {
            const row = existingRows[index] as any;
            const { error: tempNumberErr } = await supabase
              .from('parcelas')
              .update({ numero_parcela: 100000 + index })
              .eq('id', row.id);

            if (tempNumberErr) throw tempNumberErr;
          }
        }

        const { error: upsertErr } = await supabase.from('parcelas').upsert(instPayload, { onConflict: 'id' });
        if (upsertErr) throw upsertErr;
      }

    } else if (multiSourceAllocations.length > 1) {
      const instPayload = (loan.installments || []).map((inst, index) => ({
        id: ensureUUID(inst.id),
        number: (inst as any).number ?? (inst as any).numero_parcela ?? index + 1,
        due_date: inst.dueDate,
        amount: safeFloat(inst.amount),
        scheduled_principal: safeFloat(inst.scheduledPrincipal),
        scheduled_interest: safeFloat(inst.scheduledInterest),
        principal_remaining: safeFloat(inst.principalRemaining),
        interest_remaining: safeFloat(inst.interestRemaining),
        late_fee_accrued: safeFloat(inst.lateFeeAccrued),
      }));
      const { error } = await supabase.rpc('create_contract_multi_source_v1', {
        p_contract: {
          ...loanPayload,
          profile_id: ownerId,
          source_id: safeUUID(multiSourceAllocations[0].sourceId),
          portal_token: loan.portalToken || generateUUID(),
          portal_shortcode: loan.portalShortcode || Math.floor(100000 + Math.random() * 900000).toString(),
          created_at: new Date().toISOString(),
        },
        p_installments: instPayload,
        p_allocations: multiSourceAllocations,
        p_profile_id: ownerId,
        p_operator_id: safeUUID(activeUser.id),
        p_debit_sources: true,
      });
      if (error) throw new Error(error.message);
    } else {
      let existingCardLoan = false;
      if (isCardFundedLoan) {
        const { data: existing, error: existingError } = await supabase.from('contratos')
          .select('id, owner_id, source_id, principal, funding_total_payable, funding_installments_count')
          .eq('id', loanId).maybeSingle();
        if (existingError) throw existingError;
        if (existing) {
          if (safeUUID(existing.owner_id) !== ownerId
            || safeUUID(existing.source_id) !== safeUUID(loan.sourceId)
            || safeFloat(existing.principal) !== principal
            || safeFloat(existing.funding_total_payable) !== safeFloat(loan.fundingTotalPayable)
            || Number(existing.funding_installments_count || 1) !== Number(loan.fundingInstallmentsCount || 1)) {
            throw new Error('O contrato pode ter sido gravado com dados diferentes. Confira-o antes de tentar novamente.');
          }
          existingCardLoan = true;
        }
      }
      if (isCardFundedLoan && !existingCardLoan && !options?.skipTransaction) {
        const { data: links, error: linksError } = await supabase.from('capital_source_wallet_references')
          .select('target_kind,target_id').eq('source_id', safeUUID(loan.sourceId));
        if (linksError) throw new Error('Não foi possível conferir o cartão vinculado. Atualize a Carteira e tente novamente.');
        const cardLink = links?.length === 1 && links[0].target_kind === 'CARD' ? links[0] : null;
        let card: { status: string; credit_limit: number; used_limit: number } | null = null;
        if (cardLink) {
          const { data, error } = await supabase.from('personal_wallet_cards')
            .select('status,credit_limit,used_limit').eq('id', cardLink.target_id).maybeSingle();
          if (error) throw new Error('Não foi possível conferir o cartão vinculado. Atualize a Carteira e tente novamente.');
          card = data;
        }
        const issue = checkLinkedCardFunding(links || [], card, safeFloat(loan.fundingTotalPayable) || safeFloat(loan.principal));
        if (issue === 'LINK') throw new Error('Vincule exatamente um cartão da Carteira à fonte antes de emitir o contrato.');
        if (issue === 'CARD') throw new Error('O cartão vinculado está indisponível. Ative-o ou escolha outra fonte.');
        // Uma compra já efetivada pelo banco deve poder ser contabilizada mesmo
        // durante uma conciliação pendente. O banco validará data, valor, prova
        // e autorização de SUPER_ADMIN dentro da RPC transacional.
        if (issue === 'LIMIT' && loan.policiesSnapshot?.cardPurchaseAlreadyCharged !== true) {
          throw new Error('Crédito disponível insuficiente para o total financiado. Confira o limite do cartão.');
        }
      }
      if (!existingCardLoan) {
        await runContractMutationWithSchemaFallback({
          ...loanPayload,
          portal_token: loan.portalToken || generateUUID(),
          portal_shortcode: loan.portalShortcode || Math.floor(100000 + Math.random() * 900000).toString(),
          created_at: new Date().toISOString(),
        }, (payload) => supabase.from('contratos').insert(payload));
      }

      if (loan.installments?.length) {
        const instPayload = loan.installments.map((inst, index) => ({
          id: ensureUUID(inst.id),
          loan_id: loanId,
          profile_id: ownerId,

          numero_parcela: (inst as any).number ?? (inst as any).numero_parcela ?? index + 1,
          data_vencimento: inst.dueDate,
          due_date: inst.dueDate,
          valor_parcela: safeFloat(inst.amount),

          amount: safeFloat(inst.amount),
          scheduled_principal: safeFloat(inst.scheduledPrincipal),
          scheduled_interest: safeFloat(inst.scheduledInterest),
          principal_remaining: safeFloat(inst.principalRemaining),
          interest_remaining: safeFloat(inst.interestRemaining),
          late_fee_accrued: safeFloat(inst.lateFeeAccrued),

          status: 'PENDENTE',
          paid_total: 0,
        }));

        let shouldInsertInstallments = true;
        if (existingCardLoan) {
          const { count, error: countError } = await supabase.from('parcelas')
            .select('id', { count: 'exact', head: true }).eq('loan_id', loanId);
          if (countError) throw countError;
          if (count && count !== instPayload.length) {
            throw new Error('O contrato pode ter sido gravado com parcelas incompletas. Confira-o antes de tentar novamente.');
          }
          shouldInsertInstallments = !count;
        }
        if (shouldInsertInstallments) {
          const { error: instErr } = await supabase.from('parcelas').insert(instPayload);
          if (instErr) throw instErr;
        }
      }

      // Saída de Caixa (novo contrato)
      const safeSrcId = safeUUID(loan.sourceId);
      if (hasExplicitMultiSourceAllocations && !options?.skipTransaction) {
        const allocationsPayload = (loan.fundingAllocations || []).map((allocation) => ({
          source_id: safeUUID(allocation.sourceId),
          amount: Math.round(Number(allocation.amount || 0) * 100) / 100,
        }));
        const { error: allocationError } = await supabase.rpc('finalize_loan_funding_allocations_v1', {
          p_loan_id: safeUUID(loanId),
          p_allocations: allocationsPayload,
        });
        if (allocationError) {
          throw new Error('O contrato pode ter sido gravado, mas a composição entre fontes falhou. Confira os saldos, o cartão e o contrato antes de tentar novamente.');
        }
      } else if (isCardFundedLoan && !options?.skipTransaction) {
        const { error: finalizationError } = await supabase.rpc('finalize_card_funded_loan_v1', {
          p_loan_id: safeUUID(loanId),
        });
        if (finalizationError) {
          const known = String(finalizationError.message || '');
          if (/Informe data, valor e identificação|Valor da cobrança bancária diferente|Data da cobrança bancária fora|Esta identificação de compra bancária já está|Limite disponível do cartão insuficiente/i.test(known)) {
            throw new Error('O contrato pode ter sido gravado, mas o cartão não foi lançado. ' + known + ' Confira o contrato antes de tentar novamente.');
          }
          throw new Error('O contrato pode ter sido gravado, mas o cartão não foi lançado. Confira os dados, o limite e o contrato antes de tentar novamente.');
        }
      } else if (safeSrcId && !options?.skipTransaction) {
        await adjustSourceBalanceSafe(safeSrcId, -principal);

        const { error: initialEntryError } = await supabase.from('transacoes').insert({
          id: generateUUID(),
          loan_id: safeUUID(loanId),
          profile_id: safeUUID(ownerId),
          source_id: safeSrcId,
          date: new Date().toISOString(),
          type: 'LOAN_INITIAL',
          amount: principal,
          principal_delta: 0,
          interest_delta: 0,
          late_fee_delta: 0,
          category: 'INVESTIMENTO',
          notes: 'Empréstimo Inicial',
        });
        if (initialEntryError) {
          throw new Error('O contrato pode ter sido gravado, mas a movimentação inicial falhou. Confira o contrato e a fonte de capital antes de tentar novamente.');
        }
      }
    }

    return true;
  },

  async setCapitalOnlyRecovery(loan: Loan, enabled: boolean, activeUser: UserProfile) {
    const safeId = safeUUID(loan.id);
    if (!safeId) throw new Error('Contrato invalido.');
    if (!activeUser?.id) throw new Error('Usuario nao autenticado.');

    const { data, error } = await supabase.rpc('set_capital_only_recovery', {
      p_loan_id: safeId,
      p_enabled: enabled,
    });
    if (error) throw new Error('Nao foi possivel atualizar a condicao do contrato. Tente novamente.');
    if (!data?.ok || data.enabled !== enabled) throw new Error('Nao foi possivel confirmar a alteracao do contrato.');
    return data;
  },

  async assertClientCanBorrow(loan: Loan, _existingLoans: Loan[]) {
    const document = onlyDigits(loan.debtorDocument);
    const { data, error } = await supabase.rpc('assess_client_credit_v1', {
      p_client_id: safeUUID(loan.clientId),
      p_document: document.length === 11 || document.length === 14 ? document : null,
    });
    if (error) {
      console.error('[ContractsService] Erro ao verificar situação de crédito:', error);
      throw new Error('Não foi possível verificar o histórico de crédito nesta conta. Atualize o sistema antes de emitir.');
    }
    if (!data || !['ALLOW', 'BLOCK', 'REVIEW'].includes(data.status)) {
      throw new Error('Não foi possível confirmar a situação do cliente. Nenhum contrato foi emitido.');
    }
    if (data.status === 'BLOCK') {
      throw new Error('Há uma pendência de pagamento confirmada nesta conta. Regularize o histórico antes de conceder novo crédito.');
    }
    if (data.status === 'REVIEW') {
      throw new Error('Há contrato arquivado sem classificação suficiente. Revise o motivo do arquivamento antes de emitir novo crédito.');
    }
  },

  async saveNote(loanId: string, note: string) {
    const safeId = safeUUID(loanId);
    if (!safeId) throw new Error('ID inválido.');

    try {
      const { syncService } = await import('./sync.service');
      await syncService.enqueueOperation({
        table: 'contratos',
        operation: 'UPDATE',
        data: { id: safeId, notes: note },
        id: safeId
      });
      return true;
    } catch (e) {
      console.error('[ContractsService] Erro ao salvar nota:', e);
      throw e;
    }
  },

  async listAporteOrigins(profileId: string): Promise<CapitalAdvanceOrigin[]> {
    const ownerId = safeUUID(profileId);
    if (!ownerId) throw new Error('Perfil inválido.');
    const { data, error } = await supabase.rpc('list_capital_advance_origins_v1', { p_profile_id: ownerId });
    if (error) throw error;
    if (!Array.isArray(data)) throw new Error('Não foi possível consultar as origens.');
    return (data as CapitalAdvanceOrigin[]).map(origin => {
      const available = origin.available == null ? null : Number(origin.available);
      return { ...origin, available: available != null && Number.isFinite(available) ? available : null };
    });
  },

  async addAporte(params: {
    loanId: string;
    amount: number;
    originKind: CapitalAdvanceOriginKind;
    originId: string;
    cardTotal?: number;
    installmentId?: string;
    notes?: string;
    activeUser: UserProfile;
  }) {
    const { loanId, amount, originKind, originId, cardTotal, installmentId, notes, activeUser } = params;
    const ownerId = safeUUID(activeUser.supervisor_id) || safeUUID(activeUser.id);
    const targetId = safeUUID(originId);
    const contractId = safeUUID(loanId);
    if (!ownerId || !targetId || !contractId || !['SOURCE', 'ACCOUNT', 'CARD'].includes(originKind)) throw new Error('Origem ou perfil inválido.');
    const total = originKind === 'CARD' ? (cardTotal ?? amount) : amount;
    if (!Number.isFinite(amount) || amount <= 0 || !Number.isFinite(total) || total < amount) throw new Error('Valor inválido.');
    if (typeof navigator !== 'undefined' && !navigator.onLine) throw new Error('Conecte-se à internet para registrar este aporte com segurança.');
    const stableRequest = getStableFinancialRequestKey(`capital-advance:wallet-v1:${contractId}:${installmentId || 'auto'}:${originKind}:${targetId}:${amount.toFixed(2)}:${total.toFixed(2)}`);
    const { data, error } = await supabase.rpc('process_wallet_capital_advance_v1', {
      p_idempotency_key: stableRequest.idempotencyKey,
      p_loan_id: contractId,
      p_installment_id: safeUUID(installmentId),
      p_profile_id: ownerId,
      p_origin_kind: originKind,
      p_origin_id: targetId,
      p_amount: amount,
      p_card_total: originKind === 'CARD' ? total : null,
      p_notes: notes || null,
    });
    if (error) throw new Error(`Erro ao aplicar aporte: ${error.message}`);
    if (data?.success !== true) throw new Error('Não foi possível confirmar o aporte. Confira o contrato antes de tentar novamente.');
    clearStableFinancialRequestKey(stableRequest.storageKey);
    return true;
  },

  async markAsBilled(loanId: string, currentCount: number = 0) {
    const safeId = safeUUID(loanId);
    if (!safeId) throw new Error('ID inválido.');

    const now = new Date().toISOString();
    const updatedData = {
      id: safeId,
      last_billed_at: now,
      billing_count: (currentCount || 0) + 1
    };

    try {
      const { db } = await import('./offline/adminOfflineStore');
      const { syncService } = await import('./sync.service');

      await db.contratos.update(safeId, updatedData);

      const { error: remoteError } = await supabase
        .from('contratos')
        .update({
          last_billed_at: now,
          billing_count: updatedData.billing_count
        })
        .eq('id', safeId);

      if (!remoteError) return true;

      console.warn('[ContractsService] Falha ao persistir cobranca imediatamente, enfileirando sync:', remoteError);
      await syncService.enqueueOperation({
        table: 'contratos',
        operation: 'UPDATE',
        data: updatedData,
        id: safeId
      });

      return true;
    } catch (e: any) {
      console.error('[ContractsService] Erro ao marcar cobrança:', e);
      throw e;
    }
  },
};
