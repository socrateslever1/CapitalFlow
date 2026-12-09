import { createClient } from "https://esm.sh/@supabase/supabase-js@2.110.7";
import { extractToken, handleRpc, openApiDocument, TOOLS, isRecord, readJsonBounded } from "./protocol.ts";

const MAX_BODY_BYTES = 128 * 1024;
const FUNCTION_NAME = "capitalflow-mcp";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, mcp-protocol-version, mcp-session-id, accept",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
});

const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false, autoRefreshToken: false } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  const url = new URL(req.url);
  // Caminho depois do nome da função: /capitalflow-mcp/<resto>
  const rest = url.pathname.split(`/${FUNCTION_NAME}`).slice(1).join("") || "/";
  const token = extractToken(url.pathname, req.headers.get("authorization"));

  if (req.method === "GET" && rest.startsWith("/openapi.json")) {
    return json(openApiDocument(`${url.origin}/functions/v1/${FUNCTION_NAME}`));
  }
  if (req.method === "GET") {
    // Este servidor não abre fluxo SSE (permitido pela especificação MCP).
    return new Response(null, { status: 405, headers: { ...cors, allow: "POST, OPTIONS" } });
  }
  if (req.method !== "POST") return json({ erro: "Método não permitido." }, 405);
  if (!token) return json({ erro: "Link pessoal ausente ou inválido." }, 401);

  const callTool = async (name: string, args: Record<string, unknown>) => {
    const { data, error } = await supabase.rpc("integration_call", { p_token: token, p_tool: name, p_args: args });
    if (error) return { ok: false, erro: "Não foi possível concluir agora. Tente novamente em instantes." };
    return data as { ok: boolean; [key: string]: unknown };
  };

  const body = await readJsonBounded(req, MAX_BODY_BYTES);
  if (!body.ok) return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Corpo inválido ou grande demais." } }, 400);

  // REST para GPTs personalizados: POST /tools/<nome>
  const toolRoute = /^\/tools\/([a-z_]+)\/?$/.exec(rest);
  if (toolRoute) {
    if (!TOOLS.some((tool) => tool.name === toolRoute[1])) return json({ erro: "Ferramenta desconhecida." }, 404);
    if (!isRecord(body.value)) return json({ erro: "Argumentos inválidos." }, 400);
    const outcome = await callTool(toolRoute[1], body.value);
    const invalidLink = !outcome.ok && /link invalido|revogado|expirado/i.test(String(outcome.erro ?? ""));
    return json(outcome, invalidLink ? 401 : 200);
  }

  // MCP: JSON-RPC (uma mensagem ou lote)
  const messages = Array.isArray(body.value) ? body.value : [body.value];
  // Preserve legacy batch support without launching unbounded parallel writes.
  if (!messages.length || messages.length > 32)
    return json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Lote inválido." } }, 400);
  const replies: unknown[] = [];
  for (const message of messages) {
    const reply = await handleRpc(message, callTool);
    if (reply !== null) replies.push(reply);
  }
  if (!replies.length) return new Response(null, { status: 202, headers: cors });
  return json(Array.isArray(body.value) ? replies : replies[0]);
});
