# CapitalFlow — Instruções para Claude Code

**Fonte única de verdade:** siga integralmente [`AGENTS.md`](./AGENTS.md) e [`docs/AGENT_EXECUTION_CONTRACT.md`](./docs/AGENT_EXECUTION_CONTRACT.md).

Antes de qualquer alteração:
1. Leia `AGENTS.md` e o bloco de estado atual no topo de [`docs/CARTEIRA_CONTINUIDADE.md`](./docs/CARTEIRA_CONTINUIDADE.md) (incluindo migrations pendentes no Supabase remoto).
2. Verifique `git status`: se houver alterações não commitadas de outra sessão na `main`, não misture arquivos; use `git worktree` ou alinhe com o proprietário antes de commitar.
3. Trave padrões recorrentes em componentes compartilhados e testes em `tests/architecture/` (rodados em `npm run test:architecture` / `npm run test:quality`), nunca apenas em texto.
