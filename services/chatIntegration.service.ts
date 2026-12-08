import { supabase } from '../lib/supabase';

export type IntegrationScope = 'read' | 'write' | 'money';
export type IntegrationToken = {
  id: string; name: string; token_prefix: string; scopes: IntegrationScope[];
  created_at: string; expires_at: string; last_used_at: string | null; revoked_at: string | null;
};
export type IntegrationPending = {
  id: string; tool: string; summary: string; status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXPIRED' | 'FAILED';
  result_message: string | null; created_at: string; expires_at: string; decided_at: string | null;
};
export type IntegrationAuditEntry = { id: number; tool: string; ok: boolean; message: string | null; created_at: string };

const FUNCTION_NAME = 'capitalflow-mcp';

/** Endereço do conector (o link pessoal vai no final); o segredo nunca é guardado no navegador. */
export const connectorUrl = (secret: string): string => {
  const base = String((supabase as unknown as { supabaseUrl?: string }).supabaseUrl || '').replace(/\/$/, '');
  return `${base}/functions/v1/${FUNCTION_NAME}/${secret}`;
};
export const openApiUrl = (): string => {
  const base = String((supabase as unknown as { supabaseUrl?: string }).supabaseUrl || '').replace(/\/$/, '');
  return `${base}/functions/v1/${FUNCTION_NAME}/openapi.json`;
};

export const chatIntegrationService = {
  async createToken(name: string, scopes: IntegrationScope[]): Promise<{ id: string; secret: string; prefix: string }> {
    const { data, error } = await supabase.rpc('create_integration_token', { p_name: name, p_scopes: scopes });
    if (error) throw new Error(error.message);
    return data as { id: string; secret: string; prefix: string };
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
      .select('id,tool,ok,message,created_at').order('created_at', { ascending: false }).limit(limit);
    if (error) throw new Error(error.message);
    return (data || []) as IntegrationAuditEntry[];
  },
};

export const toolLabel = (tool: string): string => ({
  registrar_despesa: 'Registrar despesa', registrar_receita: 'Registrar receita', desfazer_lancamento: 'Desfazer lançamento',
  pagar_fatura: 'Pagar fatura', transferir: 'Transferir', pagar_conta: 'Pagar conta a pagar',
  listar_contas: 'Consultar contas', listar_cartoes: 'Consultar cartões', listar_contas_a_pagar: 'Consultar contas a pagar',
  resumo_carteira: 'Resumo da Carteira', ultimos_lancamentos: 'Últimos lançamentos',
} as Record<string, string>)[tool.replace(/ \(aprovada\)$/, '')] || tool;

export const SCOPE_LABEL: Record<IntegrationScope, string> = {
  read: 'Consultar', write: 'Lançar despesas e receitas', money: 'Pagar e transferir (com sua aprovação)',
};
