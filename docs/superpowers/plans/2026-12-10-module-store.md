# Module Store Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make each user's installed modules persistent and manageable through clear Install/Uninstall actions, while preserving the loan core and all existing users' current access.

**Architecture:** Keep module installation preference separate from `user_modulos` and administrative entitlements. Store a per-auth-user preference in Supabase, expose a typed registry for the four approved optional modules, and use that registry to drive the sidebar, Store, mobile navigation, and route guard. New users get no optional modules; existing users are backfilled with the current available set, respecting an explicit Wallet denial.

**Tech Stack:** React, TypeScript, Vite, Supabase Postgres/RLS, Lucide, Node test runner, existing `npm` quality gates.

**Spec:** `docs/superpowers/specs/2026-12-10-module-store-design.md`

## Global Constraints

- Preserve all current modules for existing users; only new users start with the basic loan workflow.
- Core routes always available: dashboard, clients, contracts/details, capital, and settings.
- Store v1 optional modules: Legal, Simulator, Personal Wallet, and Chat. SimpleCapital is not installable yet.
- Installation preference does not grant an administrative entitlement or financial-data access.
- Uninstall hides and blocks the module interface but never deletes its data.
- Keep `user_modulos` write restrictions and existing Wallet RPC authorization unchanged.
- Apply database writes only through an additive, RLS-protected migration; validate against the linked remote schema before applying.
- Update `CHANGELOG.md`, `src/constants/changelog.ts`, and `docs/CARTEIRA_CONTINUIDADE.md` in the same integration commit.

## Review Focus

1. Existing profiles with an explicit Wallet denial must not regain Wallet access during backfill.
2. New profiles with no installation rows must see only the loan core, including after reload and login.
3. A client cannot read or write another auth user's module preferences.
4. Install failure/offline state must never be shown as successful; inaccessible Wallet cannot be installed by a preference write.
5. Direct routes, mobile navigation, and an already-open module must all honor uninstall without deleting user data.

---

### Task 1: Persistent per-user installation preferences

**Files:**
- Create: `supabase/migrations/20261210180000_user_module_installations.sql`
- Create: `tests/architecture/module-installation-schema.test.mjs`
- Modify: `package.json` (`test:architecture` and `test:module-store`)

**Interfaces:**
- Table: `public.user_module_installations(user_id uuid, module_key text, installed boolean, updated_at timestamptz)` with primary key `(user_id, module_key)`.
- `module_key` allows `legal`, `simulator`, `wallet`, `chat`, plus hidden `reports` and `intelligence` compatibility flags for existing profiles.
- RLS permits authenticated users to select/insert/update/delete only rows with `user_id = auth.uid()`; `UPDATE` has both `USING` and `WITH CHECK`.
- Authenticated table grants are limited to the operations covered by those policies; anon/public have none.
- Backfill every existing auth user with the three universally available modules plus hidden `reports` and `intelligence` compatibility flags as installed; set Wallet installed only when `user_modulos` has no explicit inactive row. New users have no optional rows and resolve to not installed.
- Do not alter `user_modulos`, `feature_registry`, `profile_feature_access`, Wallet RPCs, or financial tables.

**Steps:**

- [ ] Write schema architecture tests for table key, module whitelist, RLS ownership, no anon grants, existing-user backfill, Wallet denial preservation, and no writes to financial tables or `user_modulos`.
- [ ] Run `node --test tests/architecture/module-installation-schema.test.mjs` and confirm the new tests fail because the migration is absent.
- [ ] Add the additive migration and register `test:module-store` in `package.json`; include the schema test in `test:architecture`.
- [ ] Run `node --test tests/architecture/module-installation-schema.test.mjs` and confirm all assertions pass.
- [ ] Run local database tests for the new RLS table where the configured local DB is available; record an unavailable database runtime as a limitation rather than skipping silently.
- [ ] Commit the migration and schema tests as `feat: add per-user module installation preferences`.

**Done when:** New users default to the loan core, existing users retain currently available optional modules, and self-service preference rows cannot cross auth-user boundaries or grant backend entitlements.

### Task 2: Module registry, service, and state hook

**Files:**
- Create: `features/modules/moduleRegistry.ts`
- Create: `features/modules/moduleInstallations.service.ts`
- Create: `features/modules/useModuleInstallations.ts`
- Create: `tests/features/moduleInstallations.service.test.ts`
- Create: `tests/architecture/module-registry.test.mjs`

**Interfaces:**
- `ModuleKey = 'legal' | 'simulator' | 'wallet' | 'chat'`.
- `MODULE_REGISTRY` provides key, label, description, tab, icon key, and availability per module.
- `listOwnModuleInstallations(): Promise<Set<ModuleKey>>` reads only the authenticated user's rows under RLS; absent row means not installed.
- `setOwnModuleInstalled(key: ModuleKey, installed: boolean): Promise<void>` upserts one preference row and throws on auth, network, RLS, or missing-schema errors.
- Hook result: `{ installed, loading, pendingKeys, error, install, uninstall, refresh }`; a pending operation cannot report success before Supabase confirms it.
- Wallet installation also checks `walletRepository.getAccess(authUserId)`; an explicit admin denial blocks installing Wallet and is represented as unavailable.

**Steps:**

- [ ] Write service tests for absent rows, installed rows, idempotent install/uninstall, network failure, and rejected Wallet entitlement.
- [ ] Run `npx tsx --test tests/features/moduleInstallations.service.test.ts` and confirm the new tests fail before implementation.
- [ ] Implement the typed registry and Supabase service using the authenticated identity; do not pass a client-chosen `user_id` to writes.
- [ ] Implement the hook with user-scoped loading, pending states, refresh on app foreground, and fail-closed behavior while state is unknown.
- [ ] Run `npx tsx --test tests/features/moduleInstallations.service.test.ts` and `node --test tests/architecture/module-registry.test.mjs`.
- [ ] Commit the registry, preference service, and hook as `feat: add module installation state`.

**Done when:** Module preference is per auth user, synchronizes across sessions, and cannot masquerade as backend entitlement.

### Task 3: Store and menu with explicit actions

**Files:**
- Modify: `layout/NavHub.tsx`
- Modify: `layout/NavHubController.tsx`
- Create: `features/modules/ModuleStorePage.tsx`
- Modify: `types.ts` (`AppTab`)
- Modify: `layout/HeaderBar.tsx`
- Modify: `i18n/locales/pt-BR.ts`, `i18n/locales/en.ts`, `i18n/locales/es.ts`
- Create: `tests/architecture/module-store-ui.test.mjs`

**Interfaces:**
- Add `MODULE_STORE` as an app tab and route label in all supported locales.
- Header in the module drawer uses title `Módulos`, a Lucide `Blocks` mark, and no `CapitalFlow` app-name heading.
- Installed module row separates navigation and action into sibling controls; the action has a visible `Desinstalar` label and accessible name `Desinstalar <module>`.
- Footer has `Loja de módulos` and `Configurações` entries.
- Store cards show the module description and explicit `Instalar` or `Desinstalar`; SimpleCapital shows `Em preparação` without an action.
- Confirmation toast after uninstall states that access was removed and data preserved; write errors keep the module installed in the UI and show an actionable error.

**Steps:**

- [ ] Write architecture/render tests for header text/icon, visible uninstall action, install action, SimpleCapital unavailable state, and independent module navigation/action controls.
- [ ] Run `node --test tests/architecture/module-store-ui.test.mjs` and confirm the assertions fail before the Store/menu changes.
- [ ] Implement the Store page and module drawer from `MODULE_REGISTRY` and the hook, with clear loading, empty, installed, unavailable, and error states.
- [ ] Add translated `MODULE_STORE` labels and use the existing app-shell tab path.
- [ ] Run `node --test tests/architecture/module-store-ui.test.mjs` and relevant i18n tests.
- [ ] Commit the Store and menu actions as `feat: add module store install controls`.

**Done when:** Users can see and execute an explicit install/uninstall action; successful state is persisted and failed state is never presented as complete.

### Task 4: Core-only onboarding and route enforcement

**Files:**
- Modify: `App.tsx`
- Modify: `layout/navigationPreferences.ts`
- Modify: `layout/BottomNav.tsx` as required for optional-tab filtering
- Modify: `tests/architecture/module-store-ui.test.mjs`
- Create: `tests/architecture/module-route-access.test.mjs`

**Interfaces:**
- Core tabs stay available: `DASHBOARD`, `CLIENTS`, `DOSSIER`, `SOURCES`, `PROFILE`, `SETTINGS`, `CONTRACT_DETAILS`.
- Optional tab mapping: `LEGAL`/`LEGAL_DOCUMENT_EDITOR` → `legal`; `SIMULATOR` → `simulator`; `MY_WALLET` → `wallet`; `SUPPORT` → `chat`.
- A `MODULE_STORE` tab is always available to authenticated users.
- Desktop/mobile navigation filters optional tabs from installed state; existing profiles are populated by the migration, new users default to core only.
- Central tab and URL route guards redirect unavailable optional module access to `MODULE_STORE`; uninstalling the active module updates app state and exits to the Store without deleting module data.
- `FLOW`/Intelligence and `REPORTS`/DRE use hidden compatibility flags (never shown in Store v1), backfilled for existing profiles and false by absence for new profiles.

**Steps:**

- [ ] Write tests for core tabs never being filtered, each optional route requiring its matching install, internal/direct routes being guarded, and uninstalling the active route returning to the Store.
- [ ] Run `node --test tests/architecture/module-route-access.test.mjs` and confirm route assertions fail before the guard.
- [ ] Load installation state in `App`, filter desktop and mobile optional navigation, add direct-route checks, and preserve the admin-only `PLATFORM_ADMIN` gate.
- [ ] Ensure module data and financial service calls are not deleted or modified by install/uninstall.
- [ ] Run `node --test tests/architecture/module-route-access.test.mjs` plus navigation persistence tests.
- [ ] Commit module-based navigation and route guards as `feat: gate optional module routes`.

**Done when:** New profiles see the lending core; existing profiles keep current modules; no unavailable module opens from a direct URL, side link, or mobile nav.

### Task 5: Integration, remote migration, and production verification

**Files:**
- Modify: `CHANGELOG.md`
- Modify: `src/constants/changelog.ts`
- Modify: `docs/CARTEIRA_CONTINUIDADE.md`
- Modify: `docs/superpowers/specs/2026-12-10-module-store-design.md` only if implementation decisions materially differ

**Steps:**

- [ ] Record the feature, compatibility behavior, exact tests, independent review, migration status, limitations, and rollback in all required logs.
- [ ] Run `git diff --check`, `npm run test:module-store`, `npm run test:architecture`, `npm run test:quality`, and `npm run test:wallet-visual-next`.
- [ ] Review migration state and current remote schema first; run Supabase CLI `--help` to confirm migration commands; apply the migration only after confirming the exact remote target and no missing earlier migration.
- [ ] Verify remotely that the table, RLS policies, grants, and backfilled counts match expectations without reading or exposing profile PII; exercise an authenticated self-row and cross-user denial with synthetic accounts if the configured DB workflow supports it.
- [ ] Request independent review of the full diff; address findings before integration.
- [ ] Commit directly to production `main` after gates, then verify Quality Gates, AI Routing, and Android APK workflows for the exact commit.

**Done when:** Supabase and app agree on per-user installation state; production workflows pass for the exact commit; rollback is a code revert plus a reversible schema rollback that preserves financial/module data.
