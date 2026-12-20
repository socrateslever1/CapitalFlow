# Cofrinho com metas — contrato compartilhado (CapitalFlow ↔ SimpleCapital)

Fonte única: Supabase do CapitalFlow. O SimpleCapital deve usar as mesmas
tabelas/RPCs (mesma conta do usuário), nunca uma cópia local divergente.

## Tabelas (RLS por `owner_user_id = auth.uid()`, leitura `authenticated`)

- `personal_wallet_savings_goals`: `id`, `owner_user_id`, `name`,
  `target_amount` (alvo > 0), `saved_amount` (guardado ≥ 0),
  `create_request_id` (único por dono), `archived_at`, `created_at`, `updated_at`.
- `personal_wallet_savings_movements`: `id`, `owner_user_id`, `goal_id`,
  `account_id`, `operation_id`, `kind` (`DEPOSIT`|`WITHDRAW`), `amount`,
  `saved_after`, `request_id` (único por dono), `created_at`.

Progresso = `saved_amount / target_amount` (teto visual 100%); faltam =
`max(0, target_amount - saved_amount)`. Guardar além do alvo é permitido.

## RPCs (security definer, idempotentes por request_id)

- `personal_wallet_create_savings_goal(p_name text, p_target_amount numeric, p_request_id uuid)`
  → `{goal_id, replayed}`. Mesmo request com valores diferentes é erro.
- `personal_wallet_move_savings_goal(p_goal_id uuid, p_account_id uuid, p_kind text, p_amount numeric, p_request_id uuid)`
  → `{goal_id, saved_amount, operation_id, replayed}`.
  `DEPOSIT` debita a conta e soma na meta; `WITHDRAW` faz o inverso e não
  passa do guardado. Saldo insuficiente na conta é erro, sem escrita parcial.
- `personal_wallet_archive_savings_goal(p_goal_id uuid)` → só com guardado = 0.

## Semântica financeira (obrigatória nos dois apps)

- Guardar **não é gasto**; retirar **não é receita**. As operações na conta são
  `SAVINGS_DEPOSIT`/`SAVINGS_WITHDRAW` em `personal_wallet_account_operations`
  (categoria `Cofrinho`) e ficam fora de gasto por período, fluxo e categorias.
- Total da carteira = saldos das contas + `saved_amount` das metas ativas;
  guardar/retirar não muda esse total.
- Conta espelhada em fonte de capital (`capital_source_id`) move conta e fonte
  juntas, exigindo saldos iguais antes; divergência bloqueia com erro claro.
- Valores em reais com 2 casas; datas de operação em America/Manaus.
- Cliente sem a migration (erro `PGRST202`/`42P01`): esconder/desabilitar a
  seção sem quebrar a carteira (retrocompatível).

Migration: `supabase/migrations/20261220010000_wallet_savings_goals.sql`.
