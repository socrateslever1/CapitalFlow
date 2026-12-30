import { supabase } from '../lib/supabase';

export type IntegrationScope = 'read' | 'write' | 'money' | 'money_direct' | 'report_admin';
export type IntegrationToken = {
  id: string; name: string; token_prefix: string; scopes: IntegrationScope[];
  created_at: string; expires_at: string; last_used_at: string | null; revoked_at: string | null;
};
export type IntegrationPending = {
  id: string; tool: string; summary: string; status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXPIRED' | 'FAILED';
  result_message: string | null; created_at: string; expires_at: string; decided_at: string | null;
};
export type IntegrationAuditEntry = { id: number; token_id: string | null; tool: string; ok: boolean; message: string | null; created_at: string };
export type IntegrationAdminReportStatus = 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED' | 'DISMISSED';
export type IntegrationAdminReport = {
  id: string;
  owner_user_id: string;
  category: 'INCONSISTENCIA_FINANCEIRA' | 'ERRO_SISTEMA' | 'BUG_INTERFACE' | 'SUGESTAO';
  severity: 'BAIXA' | 'MEDIA' | 'ALTA' | 'CRITICA';
  title: string;
  description: string;
  context_json: Record<string, unknown>;
  status: IntegrationAdminReportStatus;
  admin_notes: string | null;
  created_at: string;
  resolved_at: string | null;
};

const FUNCTION_NAME = 'capitalflow-mcp';

/**
 * Endereço limpo do conector, SEM chave: é o único endereço que a tela gera.
 * A chave vai separada, só no campo de autenticação/Bearer da tela de conexão
 * da IA. O servidor ainda aceita a chave no caminho apenas para conexões
 * antigas já configuradas assim (legado); nenhuma URL nova leva chave.
 */
export const cleanConnectorUrl = (): string => {
  const base = String((supabase as unknown as { supabaseUrl?: string }).supabaseUrl || '').replace(/\/$/, '');
  return `${base}/functions/v1/${FUNCTION_NAME}`;
};
/** Endereço OAuth do conector (sem segredo): é o que o Gemini pede em Apps personalizados. */
export const oauthConnectorUrl = cleanConnectorUrl;
export const openApiUrl = (): string => {
  const base = String((supabase as unknown as { supabaseUrl?: string }).supabaseUrl || '').replace(/\/$/, '');
  return `${base}/functions/v1/${FUNCTION_NAME}/openapi.json`;
};

export const chatIntegrationService = {
  async createToken(name: string, scopes: IntegrationScope[]): Promise<{ id: string; secret: string; prefix: string }> {
    const { data, error } = await supabase.rpc('create_integration_token', { p_name: name, p_scopes: scopes });
    if (error) {
      if (/permissoes invalidas|scopes_check/i.test(error.message) && (scopes.includes('money_direct') || scopes.includes('report_admin'))) {
        throw new Error('As novas permissões de execução direta e reporte ao administrador aguardam a atualização do banco de dados.');
      }
      throw new Error(error.message);
    }
    return data as { id: string; secret: string; prefix: string };
  },
  /**
   * Trocar chave: gera nova com mesmo nome/permissões e invalida a anterior.
   * Caminho oficial é a RPC transacional rotate_integration_token; enquanto a
   * migration não estiver aplicada no banco, cai para criar+revogar e, se a
   * revogação falhar, devolve a chave nova COM aviso visível (a anterior
   * continua ativa e precisa ser revogada na tela) — nunca finge que trocou.
   */
  async rotateToken(token: IntegrationToken): Promise<RotatedToken> {
    return rotateWithFallback({
      rotateRpc: async () => {
        const { data, error } = await supabase.rpc('rotate_integration_token', { p_id: token.id });
        if (error) throw error;
        return data as { id: string; secret: string; prefix: string };
      },
      create: () => chatIntegrationService.createToken(token.name, token.scopes),
      revoke: () => chatIntegrationService.revokeToken(token.id),
    });
  },
  async revokeToken(id: string) {
    const { error } = await supabase.rpc('revoke_integration_token', { p_id: id });
    if (error) throw new Error(error.message);
  },
  async listTokens(): Promise<IntegrationToken[]> {
    const { data, error } = await supabase.from('integration_tokens')
      .select('id,name,token_prefix,scopes,created_at,expires_at,last_used_at,revoked_at').order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data || []) as IntegrationToken[];
  },
  async listPending(): Promise<IntegrationPending[]> {
    const { data, error } = await supabase.from('integration_pending_actions')
      .select('id,tool,summary,status,result_message,created_at,expires_at,decided_at').order('created_at', { ascending: false }).limit(20);
    if (error) throw new Error(error.message);
    return (data || []) as IntegrationPending[];
  },
  async decide(id: string, approve: boolean): Promise<{ ok: boolean; status?: string; mensagem?: string; erro?: string }> {
    const { data, error } = await supabase.rpc('integration_decide', { p_pending: id, p_approve: approve });
    if (error) throw new Error(error.message);
    return data as { ok: boolean; status?: string; mensagem?: string; erro?: string };
  },
  async listAudit(limit = 15): Promise<IntegrationAuditEntry[]> {
    const { data, error } = await supabase.from('integration_audit')
      .select('id,token_id,tool,ok,message,created_at').order('created_at', { ascending: false }).limit(limit);
    if (error) throw new Error(error.message);
    return (data || []) as IntegrationAuditEntry[];
  },
  async listAdminReports(limit = 40): Promise<IntegrationAdminReport[]> {
    const { data, error } = await supabase.from('integration_admin_reports')
      .select('id,owner_user_id,category,severity,title,description,context_json,status,admin_notes,created_at,resolved_at')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) {
      if (error.code === '42P01' || /does not exist|relation/i.test(error.message)) return [];
      throw new Error(error.message);
    }
    return (data || []) as IntegrationAdminReport[];
  },
  async updateAdminReport(reportId: string, status: IntegrationAdminReportStatus, adminNotes?: string | null) {
    const { data, error } = await supabase.rpc('admin_update_integration_report', {
      p_report_id: reportId,
      p_status: status,
      p_admin_notes: adminNotes ?? null,
    });
    if (error) throw new Error(error.message);
    return data as { id: string; status: IntegrationAdminReportStatus; resolved_at: string | null };
  },
};

export type RotatedToken = { id: string; secret: string; prefix: string; warning?: string };

/** RPC ausente no banco (migration ainda não aplicada) permite o fallback; outro erro, não. */
export const isMissingRotateRpc = (cause: unknown): boolean => {
  const err = cause as { code?: string; message?: string } | null;
  return err?.code === 'PGRST202' || err?.code === '42883'
    || /rotate_integration_token/i.test(err?.message || '') && /does not exist|not found|schema cache/i.test(err?.message || '');
};

export async function rotateWithFallback(deps: {
  rotateRpc: () => Promise<{ id: string; secret: string; prefix: string }>;
  create: () => Promise<{ id: string; secret: string; prefix: string }>;
  revoke: () => Promise<void>;
}): Promise<RotatedToken> {
  try {
    return await deps.rotateRpc();
  } catch (cause) {
    if (!isMissingRotateRpc(cause)) {
      throw new Error((cause as { message?: string })?.message || 'Não foi possível trocar a chave.');
    }
  }
  const created = await deps.create();
  try {
    await deps.revoke();
    return created;
  } catch {
    return {
      ...created,
      warning: 'Chave nova criada, mas a anterior NÃO foi revogada e continua ativa. Revogue a conexão antiga na lista assim que guardar a chave nova.',
    };
  }
}

export const toolLabel = (tool: string): string => ({
  registrar_despesa: 'Registrar despesa',
  registrar_receita: 'Registrar receita',
  criar_conta_a_pagar: 'Criar conta a pagar',
  editar_conta_a_pagar: 'Editar conta a pagar',
  agendar_pagamento: 'Agendar pagamento',
  importar_lancamentos_fatura: 'Importar fatura',
  desfazer_lancamento: 'Desfazer lançamento',
  criar_cliente: 'Criar cliente',
  atualizar_cliente: 'Atualizar cliente',
  criar_contrato: 'Criar contrato',
  pagar_fatura: 'Pagar fatura',
  transferir: 'Transferir',
  pagar_conta: 'Pagar conta a pagar',
  registrar_recebimento: 'Registrar recebimento',
  registrar_ocorrencia_admin: 'Reportar ocorrência ao Admin',
  listar_contas: 'Consultar contas',
  listar_cartoes: 'Consultar cartões',
  listar_contas_a_pagar: 'Consultar contas a pagar',
  listar_recorrencias: 'Consultar recorrências',
  listar_pendentes: 'Consultar agendamentos',
  listar_clientes: 'Consultar clientes',
  listar_fontes_capital: 'Consultar fontes de capital',
  listar_contratos: 'Consultar contratos',
  detalhar_contrato: 'Detalhar contrato',
  resumo_carteira: 'Resumo da Carteira',
  ultimos_lancamentos: 'Últimos lançamentos',
  extrato: 'Extrato filtrado',
  listar_categorias: 'Consultar categorias',
  detalhar_fatura: 'Detalhar fatura',
  proximos_vencimentos: 'Próximos vencimentos',
  simular_modalidades: 'Simular modalidades',
  gerar_documento_carteira: 'Gerar documento',
  editar_lancamento: 'Editar lançamento',
  excluir_lancamento: 'Excluir lançamento',
  criar_conta: 'Criar conta',
  editar_conta: 'Editar conta',
  ajustar_saldo_conta: 'Ajustar saldo',
  arquivar_conta: 'Arquivar conta',
  criar_cartao: 'Criar cartão',
  editar_cartao: 'Editar cartão',
  arquivar_cartao: 'Arquivar cartão',
  cancelar_conta_a_pagar: 'Cancelar conta a pagar',
  criar_recorrencia: 'Criar recorrência',
  editar_recorrencia: 'Editar recorrência',
  ativar_pausar_recorrencia: 'Ativar/pausar recorrência',
  gerar_vencimentos_recorrencias: 'Gerar vencimentos',
  cancelar_agendamento: 'Cancelar agendamento',
  efetivar_agendamento: 'Efetivar agendamento',
} as Record<string, string>)[tool.replace(/ \(aprovada\)$/, '')] || tool;

export const SCOPE_LABEL: Record<IntegrationScope, string> = {
  read: 'Consultar conta pessoal',
  write: 'Criar e lançar (Carteira, Clientes e Contratos)',
  money: 'Pagar e receber (com aprovação no app)',
  money_direct: 'Pagar, transferir e receber direto pelo chat',
  report_admin: 'Reportar erros e inconsistências ao Admin',
};
