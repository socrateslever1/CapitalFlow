/**
 * O assistente Flux fica desligado até a resposta ficar precisa (decisão do dono em 30/11/2026).
 * Para religar, troque para `true`: nenhum outro código do Flux foi removido.
 */
export const FLUX_ASSISTANT_ENABLED = false;

/**
 * Conexão do CapitalFlow com o Claude e o ChatGPT. Só ligar depois de aplicar a migration
 * `20261203000100` e publicar a função `capitalflow-mcp` no Supabase (banco antes do app).
 */
export const CHAT_INTEGRATION_ENABLED = false;
