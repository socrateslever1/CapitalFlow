/**
 * O assistente Flux fica desligado até a resposta ficar precisa (decisão do dono em 30/11/2026).
 * Para religar, troque para `true`: nenhum outro código do Flux foi removido.
 */
export const FLUX_ASSISTANT_ENABLED = false;

/**
 * Conexão do CapitalFlow com o Claude e o ChatGPT. Só ligar depois de aplicar a migration
 * `20261203000100` e publicar a função `capitalflow-mcp` no Supabase (banco antes do app).
 */
export const CHAT_INTEGRATION_ENABLED = true;

/**
 * Conector específico do Gemini (endereço sem chave + consentimento OAuth).
 * Ligado na consolidação de 14/12/2026: migration aplicada e função
 * `capitalflow-mcp` v10 em produção com o cadastro OAuth (DCR/https)
 * corrigido e validado; a tela Conexões com IA oferece o passo a passo.
 */
export const GEMINI_CONNECTOR_ENABLED = true;
