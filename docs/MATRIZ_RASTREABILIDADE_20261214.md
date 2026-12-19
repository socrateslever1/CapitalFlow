# Matriz de rastreabilidade — consolidação definitiva 14/12/2026

Gerada antes da publicação do PR central complementar. Situações:
pendente, em implementação, implementado, homologado, publicado,
bloqueado. Nenhum item é marcado concluído sem evidência; validação
em aparelho físico do proprietário nunca é presumida. O SHA final do
PR central e as evidências de produção são registrados no PR e no
relatório de entrega (o documento não pode conter o próprio SHA).

| Pedido | PR/branch | Arquivos principais | Situação | SHA/evidência | Teste funcional | Homologação | Produção |
|---|---|---|---|---|---|---|---|
| Troca de devedor com fonte indisponível | #185 `feat/consolidacao-20261214` | fluxo de troca de devedor e testes do #185 | publicado | merge `25cf78e8`; gates da main verdes | suíte do #185 + Quality Gates da main | CI; aparelho pendente | Cloudflare 200 com texto da correção conferido em 15/12 |
| Ordenação maior saldo/crédito | #184 fechado sem merge, absorvido pelo #185 | arquivos funcionais idênticos aos da main pós-#185 (comparação arquivo a arquivo) | publicado | `25cf78e8`; head #184 `1f9ab442` | testes de ordenação na suíte | CI; aparelho pendente | main publicada; divergências restantes eram superconjunto da main |
| Gemini/OAuth/DCR/MCP/documentos | #182 fechado sem merge, absorvido pelo #185; #183 mergeado | `supabase/functions/capitalflow-mcp/*`, migrations `20261214180000`/`20261214182000`, `docs/MCP*.md`, `tests/mcp/mcp-connector.test.ts` | publicado | `25cf78e8`; Edge `capitalflow-mcp` v10 ACTIVE | `test:mcp`; discovery OAuth/PKCE conferido em produção | discovery 200, POST sem token 401 com WWW-Authenticate; clientes externos sem tocar dados reais pendentes onde sem acesso | migration 180000 registrada; objetos da 182000 presentes (registro histórico a regularizar); RLS ativa nas tabelas OAuth |
| Prazo extra (congelar opcional) | #179 mergeado | contratos, RPCs `set/cancel`, modal | publicado | merge do trem de 14/12; migration aplicada e verificada | testes de prazo extra na suíte financeira | smoke com rollback em produção | colunas/RPCs em produção; 0 contratos com prazo na verificação |
| Anti-fechar acidental | #181 mergeado + continuação #174 neste PR | formulários de valores, `components/ui/Modal.tsx`, notas/renegociação | implementado | #181 na main; guarda em notas neste PR | `unsaved-changes-guard`, testes de modal | CI local; aparelho pendente | parte do #181 em produção; complemento aguarda este PR |
| Conexões com IA | #170/#180/#183 mergeados | Perfil, `services/chatIntegration.service.ts` | publicado | mains de 14/12 | testes de integrações/perfil | CI; aparelho pendente | flag do conector ligada no #185 |
| Cabeçalhos/janelas suspensas | #176 mergeado + continuação #174 neste PR | `components/ui/Modal.tsx`, `PageHeader.tsx`, `WalletPageFrame`, dossiê, módulos, detalhes | implementado | cherry-picks reconciliados neste PR | `modal-header-standard`, renderizações | CI local; visual no aparelho pendente | base do #176 em produção; complemento aguarda este PR |
| Atualizador interno/manifesto | sem PR anterior; neste PR | `utils/androidUpdateManifest.ts`, `AndroidNativeUpdateNotice.tsx`, `functions/api/android/version.ts`, plugin Java, workflow Android | implementado | manifesto `android-update.json` completo; endpoint primário via CDN (sem rate-limit da API) | testes de manifesto/identidade/nativo atualizados | emulador/dispositivo isolado pendente nesta etapa | endpoint atual retorna 503 (causa: dependência exclusiva da API do GitHub); correção aguarda publicação |
| Assinatura P0 (APK não atualiza) | neste PR | `scripts/android/release-identity.json`, `release-safety.mjs`, workflow, docs Android | implementado | causa raiz comprovada com apksigner: debug (certificado Android Debug, versionCode 1) distribuído como atualização sobre oficial (certificado permanente, versionCode 101054) | validador de identidade/manifesto; CI bloqueia debug/divergência | upgrade sobre APK oficial anterior pendente nesta etapa | chave oficial preservada nos secrets; nenhuma chave nova; desinstalar nunca é o caminho |
| Laboratório de regressão #147 | #147 `qa/regression-lab-20261203` absorvido parcialmente neste PR | `.github/workflows/regression-lab.yml`, `docs/REGRESSION_LAB.md`, `tests/e2e/*`, `tests/db/*` | em implementação | Playwright desktop/mobile em PR/main; `database-regression` só manual | e2e do laboratório | CI do PR central | baseline schema-only ausente: replay de migrations falha sem objetos pré-migrations; promover a gate só após baseline validado |
| Continuação #174 (UI/Voltar/sobreposição) | branch `fix/receipt-ux-negotiated-settlement-20261213` | Modal/PageHeader, exit guard, NavHub/suporte, ícones | implementado | cherry-picks `a84965c7..head` reconciliados semanticamente | testes de modal/exit/nav atualizados | CI local; aparelho pendente | aguarda este PR |
| Alertas legados e ações do cartão | branch `fix/legacy-alerts-card-actions-20261212` (sem PR) | `billingNotificationSchedule.ts`, `useAppNotifications.ts`, `contractActionStyles.ts`, footer | implementado | cherry-picks reconciliados; cores aprovadas preservadas | teste financeiro de alertas legados ampliado | CI local | aguarda este PR |
| UI/Voltar/importação bancária/recebimentos | #174/#175 + neste PR | `wallet-import-contract.test.mjs`, `quick-receipt-destination-ui.test.mjs`, `useExitGuard.ts` | implementado | testes investigados antes de qualquer ajuste; cobertura preservada/ampliada | suíte de qualidade/importação/recebimentos | CI local; aparelho pendente | base em produção; complemento aguarda este PR |
| Portal: múltiplos contratos e parcelamentos | #173 mergeado + correção neste PR | `portalContractHydration.ts`, `ClientPortalView.tsx`, `useClientPortalLogic.ts`, migration `20261215030000` | implementado | gap corrigido: acordo só vinha no contrato primário; RPC passa a trazer acordo/parcelas por contrato; quitados visíveis com status; parcelas pagas marcadas sem seleção | testes de hidratação (2 acordos separados), `portal-multi-contract` | CI local; migration a aplicar/verificar | aguarda migration + deploy deste PR |
| Demais PRs mergeados até #185 | ver apêndice | — | publicado | mains correspondentes; gates verdes no `25cf78e8` | Quality Gates/Android/AI Routing/device smoke da main | CI | Cloudflare e release oficial conferidos |
| Branches históricas fechadas sem merge/sem PR | ver apêndice | — | pendente | preservadas, nenhuma excluída; recentes únicas tratadas acima | auditoria de conteúdo exigida antes de qualquer merge | — | não mergear indiscriminadamente (risco de regressão); classificação por PR no apêndice |

## Causa raiz P0 (resumo verificável)

- Oficial `android-signed-beta`: pacote `com.socrateslever.capitalflow`,
  versionName 1.0.1054, versionCode 101054, certificado SHA-256
  `d878990798ba77e325ac3385b571fa24fa589eed358cada6705ab8ab5363ae5d`,
  v2+v3, APK SHA-256
  `e4213aff6a5eebcdcfacc0327573bcf1bdc3b43928db9b615772e8f8b8600a4b`.
- Debug distribuído por link: mesmo pacote, versionCode 1, certificado
  Android Debug diferente a cada runner. Android exige mesmo pacote,
  mesmo certificado e versionCode maior: incompatibilidade total,
  sem relação com nome do arquivo.
- Correção: identidade pública pinada, manifesto completo validado
  antes/depois, CI bloqueando debug/divergência, artefato debug
  renomeado como não oficial, release oficial sem prerelease e com
  tag versionada.

## Apêndice — branches remotas (classificação em 15/12/2026)

| Branch | Último commit | SHA | PR | Classificação |
|---|---|---|---|---|
| `audit/v5-non-invasive-baseline` | 2026-10-25 | `21836073` | #36 closed | PR fechado sem merge; ver matriz (absorvida/obsoleta/parcial conforme item) |
| `chore/android-once-signing-setup-20261029` | 2026-10-29 | `ae6a1f93` | #64 closed | PR fechado sem merge; ver matriz (absorvida/obsoleta/parcial conforme item) |
| `chore/skills-engenharia-continua-20261101` | 2026-11-01 | `d397bf75` | #93 closed | PR fechado sem merge; ver matriz (absorvida/obsoleta/parcial conforme item) |
| `claude/brave-gauss-omjewc` | 2026-11-12 | `00898be5` | — | sem PR; histórica, não mergear sem auditoria de conteúdo |
| `codex/wallet-ui-feedback-20261118` | 2026-11-19 | `c263ace9` | #140 closed, #138 closed | PR mergeado (squash/direct); branch residual |
| `design/simulator-reference-layout` | 2026-07-19 | `dbe2e6f3` | #7 closed | PR mergeado (squash/direct); branch residual |
| `docs/changelog-wallet-20261119` | 2026-11-19 | `56ad09a2` | #139 closed | PR mergeado (squash/direct); branch residual |
| `feat/android-brand-icon-20261029` | 2026-10-29 | `fc0c0f54` | #72 closed | PR mergeado (squash/direct); branch residual |
| `feat/android-hybrid-apk-20261029` | 2026-10-29 | `7b8b5077` | #60 closed | PR mergeado (squash/direct); branch residual |
| `feat/anti-fechar-acidental-20261214` | 2026-12-14 | `9c07b3e9` | #181 closed | integrada por ancestralidade |
| `feat/archive-reasons-credit-policy-20261103` | 2026-11-03 | `5cbb2ed3` | #107 closed | PR mergeado (squash/direct); branch residual |
| `feat/conectar-gemini-20261214` | 2026-12-14 | `d92fccb2` | #183 closed | integrada por ancestralidade |
| `feat/consolidacao-20261214` | 2026-12-15 | `e9ded1a7` | #185 closed | PR mergeado (squash/direct); branch residual |
| `feat/financial-monthly-balance-20261101` | 2026-11-01 | `ddf36416` | #96 closed | PR mergeado (squash/direct); branch residual |
| `feat/funding-cost-and-wallet-card-link-20261103` | 2026-11-03 | `0919985a` | #108 closed | PR mergeado (squash/direct); branch residual |
| `feat/ios-capacitor-build-validation-20261030` | 2026-10-30 | `f116f451` | #91 closed | PR fechado sem merge; ver matriz (absorvida/obsoleta/parcial conforme item) |
| `feat/mcp-acesso-total-20261214` | 2026-12-14 | `04cadd1e` | #182 closed | PR fechado sem merge; ver matriz (absorvida/obsoleta/parcial conforme item) |
| `feat/ordenar-saldo-credito-20261214` | 2026-12-14 | `1f9ab442` | #184 closed | PR fechado sem merge; ver matriz (absorvida/obsoleta/parcial conforme item) |
| `feat/payment-decisions-loan-value-toggle-scroll` | 2026-09-11 | `745223b4` | #15 closed | PR mergeado (squash/direct); branch residual |
| `feat/prazo-extra-20261214` | 2026-12-14 | `a988e5b7` | #179 closed | integrada por ancestralidade |
| `feat/profile-integrations-20261207` | 2026-12-07 | `4c998491` | #152 closed | PR mergeado (squash/direct); branch residual |
| `feat/wallet-canonical-capital-link-20261029` | 2026-10-29 | `5bc98489` | #59 closed | PR fechado sem merge; ver matriz (absorvida/obsoleta/parcial conforme item) |
| `feat/wallet-global-pin-20261030` | 2026-10-30 | `7495d2a6` | #77 closed | PR mergeado (squash/direct); branch residual |
| `feat/wallet-invoice-intelligence-20261030` | 2026-10-30 | `2d13cd49` | #75 closed | PR mergeado (squash/direct); branch residual |
| `feat/wallet-payable-revisions-20261207` | 2026-12-07 | `87f5add8` | #153 closed | PR mergeado (squash/direct); branch residual |
| `feat/wallet-smart-reveal-import-20261206` | 2026-12-06 | `bd22713b` | #151 closed | PR mergeado (squash/direct); branch residual |
| `feat/wallet-statement-actions-20261205` | 2026-12-05 | `a13a7060` | #148 closed | PR mergeado (squash/direct); branch residual |
| `feature/ai-routing-state-v1` | 2026-10-12 | `363a49b3` | #30 closed | PR mergeado (squash/direct); branch residual |
| `feature/client-collection-days-default-20261010` | 2026-10-10 | `19cc1106` | #29 closed | PR mergeado (squash/direct); branch residual |
| `feature/collection-days-20261010` | 2026-10-10 | `09ea155d` | #28 closed, #27 closed | PR mergeado (squash/direct); branch residual |
| `feature/financial-integrity-layer` | 2026-09-10 | `d31617a0` | #13 closed | PR mergeado (squash/direct); branch residual |
| `feature/published-update-notifier` | 2026-10-26 | `64557d01` | #56 closed | PR mergeado (squash/direct); branch residual |
| `feature/v5-financial-ai-android-hardening` | 2026-10-25 | `497e87e5` | #47 closed | PR mergeado (squash/direct); branch residual |
| `feature/wallet-account-operations-statement-import` | 2026-10-25 | `8c7bf0e0` | #41 closed, #40 closed | PR mergeado (squash/direct); branch residual |
| `feature/wallet-card-opening-position` | 2026-10-26 | `e5f46a1b` | #55 closed | PR mergeado (squash/direct); branch residual |
| `feature/wallet-overview-consolidated` | 2026-10-26 | `23a8e5a9` | #52 closed | PR mergeado (squash/direct); branch residual |
| `feature/wallet-recurring-obligations-consolidated` | 2026-10-25 | `0782bc4b` | #50 closed | PR mergeado (squash/direct); branch residual |
| `feature/wallet-v7-atomic-release` | 2026-10-25 | `f2661e83` | #46 closed | PR mergeado (squash/direct); branch residual |
| `fix-capital-only-state` | 2026-09-14 | `aa6bb16d` | #25 closed | PR mergeado (squash/direct); branch residual |
| `fix/agreement-billing-alerts-20261112` | 2026-11-12 | `5afa0457` | #135 closed | PR mergeado (squash/direct); branch residual |
| `fix/agreement-module-build` | 2026-09-09 | `c289bd10` | #10 closed | PR mergeado (squash/direct); branch residual |
| `fix/android-apk-notice-user-copy-20261030` | 2026-10-30 | `0ab8c929` | #90 closed | PR mergeado (squash/direct); branch residual |
| `fix/android-cert-parser-20261029` | 2026-10-29 | `05c033db` | #69 closed | PR mergeado (squash/direct); branch residual |
| `fix/android-immutable-signing-update-20261029` | 2026-10-29 | `2c096fe7` | #67 closed | PR mergeado (squash/direct); branch residual |
| `fix/android-inapp-package-session-20261030` | 2026-10-30 | `d42d281f` | #83 closed | PR mergeado (squash/direct); branch residual |
| `fix/android-insets-root-safe-area-20261029` | 2026-10-29 | `69e9ff96` | #71 closed | PR mergeado (squash/direct); branch residual |
| `fix/android-native-back-safe-area-20261029` | 2026-10-29 | `6947644a` | #68 closed | PR mergeado (squash/direct); branch residual |
| `fix/android-native-back-status-insets-20261029` | 2026-10-29 | `b562a205` | #70 closed | PR mergeado (squash/direct); branch residual |
| `fix/android-quick-access-channel-priority-20261122` | 2026-11-22 | `45174790` | #141 closed | PR mergeado (squash/direct); branch residual |
| `fix/android-release-signing-20261029` | 2026-10-29 | `40822ba7` | #63 closed | PR mergeado (squash/direct); branch residual |
| `fix/android-responsive-viewport-all-form-factors-20261029` | 2026-10-29 | `3848d258` | #66 closed | PR mergeado (squash/direct); branch residual |
| `fix/android-stable-download-release-20261029` | 2026-10-29 | `d4b70573` | #62 closed | PR mergeado (squash/direct); branch residual |
| `fix/android-update-errors-ptbr-retry-20261102` | 2026-11-02 | `6d786ca9` | #99 closed | PR mergeado (squash/direct); branch residual |
| `fix/archive-button-visual-20261102` | 2026-11-02 | `bd88901d` | #102 closed | PR mergeado (squash/direct); branch residual |
| `fix/atomic-payment-reversal` | 2026-09-07 | `55c9b272` | — | sem PR; histórica, não mergear sem auditoria de conteúdo |
| `fix/auth-login-mobile-alignment-20261029` | 2026-10-29 | `96a15177` | #65 closed | PR mergeado (squash/direct); branch residual |
| `fix/capital-transfer-wallet-layout-20261113` | 2026-11-13 | `81890981` | #137 closed | PR mergeado (squash/direct); branch residual |
| `fix/cloudflare-build-interest-handling` | 2026-09-12 | `5917e4bf` | #18 closed | PR mergeado (squash/direct); branch residual |
| `fix/cloudflare-build-notifications` | 2026-07-18 | `99149ae4` | #1 closed | PR mergeado (squash/direct); branch residual |
| `fix/complete-payment-integrity-ui` | 2026-09-12 | `964b2983` | — | sem PR; histórica, não mergear sem auditoria de conteúdo |
| `fix/complete-payment-integrity-ui-v2` | 2026-09-12 | `02b54447` | #19 closed | PR mergeado (squash/direct); branch residual |
| `fix/conexoes-ia-sem-modulo-carteira-20261214` | 2026-12-14 | `3453359e` | #180 closed | integrada por ancestralidade |
| `fix/contract-issuance-errors-20261103` | 2026-11-03 | `98d15db0` | #106 closed | PR mergeado (squash/direct); branch residual |
| `fix/contracts-ledger-readability-and-safe-reversal-20261029` | 2026-10-29 | `5390df7d` | #73 closed | PR mergeado (squash/direct); branch residual |
| `fix/dashboard-indicators-sidebar-alignment-20261030` | 2026-10-30 | `aa78f7f8` | #88 closed | PR mergeado (squash/direct); branch residual |
| `fix/financial-business-date-20261103` | 2026-11-03 | `07d7a610` | #105 closed | PR mergeado (squash/direct); branch residual |
| `fix/flux-android-browser-back-20261109` | 2026-11-09 | `54359643` | #122 closed | PR mergeado (squash/direct); branch residual |
| `fix/full-app-pwa-cache-wallet-buttons-20261110` | 2026-11-10 | `8bd7faa2` | #125 closed | PR mergeado (squash/direct); branch residual |
| `fix/hardening-real-invoice-20261103` | 2026-11-03 | `f193b957` | #112 closed | PR mergeado (squash/direct); branch residual |
| `fix/invoice-navigation-clean-20261104` | 2026-11-04 | `b460c20a` | #115 closed | PR mergeado (squash/direct); branch residual |
| `fix/label-charges-ptbr-20261102` | 2026-11-02 | `f6534354` | #98 closed | PR mergeado (squash/direct); branch residual |
| `fix/legacy-alerts-card-actions-20261212` | 2026-12-12 | `478537a5` | — | sem PR; histórica, não mergear sem auditoria de conteúdo |
| `fix/legal-archive-wallet-balance-20261111` | 2026-11-11 | `f659a87c` | #133 closed | PR mergeado (squash/direct); branch residual |
| `fix/mcp-approval-safety-20261206` | 2026-12-07 | `b5845613` | #150 closed | PR mergeado (squash/direct); branch residual |
| `fix/mcp-transport-safety-20261206` | 2026-12-07 | `b0feacb3` | #149 closed | PR mergeado (squash/direct); branch residual |
| `fix/mobile-payment-offer-scroll` | 2026-08-20 | `18fb5bdb` | — | sem PR; histórica, não mergear sem auditoria de conteúdo |
| `fix/notification-bell-portal-20261102` | 2026-11-02 | `2a5efc23` | #101 closed | PR mergeado (squash/direct); branch residual |
| `fix/notification-contract-routing` | 2026-07-19 | `e997c2b8` | #6 closed | PR mergeado (squash/direct); branch residual |
| `fix/optional-card-funding-fee-20261110` | 2026-11-10 | `8ee3b4de` | #127 closed | PR mergeado (squash/direct); branch residual |
| `fix/optional-wallet-receipt-withdrawal-routing-20261110` | 2026-11-10 | `7bce2158` | #128 closed | PR mergeado (squash/direct); branch residual |
| `fix/partial-payment-display-ptbr-20261102` | 2026-11-02 | `3ec05d49` | #97 closed | PR mergeado (squash/direct); branch residual |
| `fix/payment-offer-full-percentage-settlement-20261102` | 2026-11-02 | `d950ba82` | #100 closed | PR mergeado (squash/direct); branch residual |
| `fix/payment-offer-mobile-navigation` | 2026-09-12 | `b40fc43c` | #24 closed | PR mergeado (squash/direct); branch residual |
| `fix/payment-offer-mobile-production` | 2026-09-12 | `720bc41c` | #23 closed | PR mergeado (squash/direct); branch residual |
| `fix/payment-offer-modal-scroll` | 2026-09-11 | `6df67214` | #16 closed | PR mergeado (squash/direct); branch residual |
| `fix/payment-offer-modal-zindex` | 2026-09-12 | `265dbe58` | #17 closed | PR mergeado (squash/direct); branch residual |
| `fix/payment-offer-navigation` | 2026-09-12 | `824cdc6e` | #22 closed | PR fechado sem merge; ver matriz (absorvida/obsoleta/parcial conforme item) |
| `fix/public-links-android-localhost-20261030` | 2026-10-30 | `f58c2b06` | #89 closed | PR mergeado (squash/direct); branch residual |
| `fix/pwa-background-resume` | 2026-07-19 | `f3b49e91` | #5 closed | PR mergeado (squash/direct); branch residual |
| `fix/pwa-instant-resume-and-update` | 2026-07-19 | `44a2751d` | #9 closed | PR mergeado (squash/direct); branch residual |
| `fix/pwa-launch-experience` | 2026-09-10 | `b537423e` | #11 closed | PR mergeado (squash/direct); branch residual |
| `fix/pwa-precache-mjs-worker-20261110` | 2026-11-10 | `5892e056` | #126 closed | PR mergeado (squash/direct); branch residual |
| `fix/quick-receipt-cents-20261111` | 2026-11-11 | `c59c7311` | #132 closed | PR mergeado (squash/direct); branch residual |
| `fix/quick-receipt-optional-wallet-destination-20261110` | 2026-11-10 | `c20d6c82` | #130 closed | PR fechado sem merge; ver matriz (absorvida/obsoleta/parcial conforme item) |
| `fix/quick-receipt-wallet-destination-20261110` | 2026-11-10 | `425d3cca` | #129 closed | PR mergeado (squash/direct); branch residual |
| `fix/receipt-floating-calendar-20261213` | 2026-12-13 | `907f26b0` | #175 closed | PR mergeado (squash/direct); branch residual |
| `fix/receipt-installment-breakdown-20261101` | 2026-11-01 | `aaae6002` | #92 closed | PR mergeado (squash/direct); branch residual |
| `fix/receipt-ux-negotiated-settlement-20261213` | 2026-12-14 | `f0cb6696` | #174 closed | PR mergeado (squash/direct); branch residual |
| `fix/release-notices-once-per-version-20261101` | 2026-11-01 | `7dedaa3f` | #94 closed | PR mergeado (squash/direct); branch residual |
| `fix/renewal-partial-interest-and-loan-preview` | 2026-09-11 | `4a2813bf` | #14 closed | PR mergeado (squash/direct); branch residual |
| `fix/responsive-payment-modal-and-inapp-apk` | 2026-10-30 | `d907b879` | #78 closed | PR mergeado (squash/direct); branch residual |
| `fix/restrict-legal-document-rpc-20260924` | 2026-09-24 | `5ee11c7a` | #26 closed | PR fechado sem merge; ver matriz (absorvida/obsoleta/parcial conforme item) |
| `fix/security-finance-ai-20261103` | 2026-11-03 | `82f80be5` | #104 closed | PR mergeado (squash/direct); branch residual |
| `fix/unify-receipt-experience-20261014` | 2026-10-14 | `a2b8d65c` | #35 closed | PR mergeado (squash/direct); branch residual |
| `fix/updates-only-bell-20261101` | 2026-11-01 | `d9a6113d` | #95 closed | PR mergeado (squash/direct); branch residual |
| `fix/v5-android-apk-and-ai-recovery` | 2026-10-25 | `5560f398` | #49 closed | PR mergeado (squash/direct); branch residual |
| `fix/wallet-bank-limit-initial-flicker-20261122` | 2026-11-22 | `a4046224` | #143 closed | PR mergeado (squash/direct); branch residual |
| `fix/wallet-bank-picker-vault-isolated-20261030` | 2026-10-30 | `ca439dcd` | #81 closed | PR fechado sem merge; ver matriz (absorvida/obsoleta/parcial conforme item) |
| `fix/wallet-card-available-limit-20261104` | 2026-11-04 | `b3235956` | #113 closed | PR mergeado (squash/direct); branch residual |
| `fix/wallet-card-create-rpc-20261030` | 2026-10-30 | `5d89273f` | #76 closed | PR mergeado (squash/direct); branch residual |
| `fix/wallet-card-opening-overlimit-20261030` | 2026-10-30 | `b9f4972c` | #79 closed | PR fechado sem merge; ver matriz (absorvida/obsoleta/parcial conforme item) |
| `fix/wallet-commitments-canonical-20261030` | 2026-10-30 | `61972f06` | #86 closed | PR fechado sem merge; ver matriz (absorvida/obsoleta/parcial conforme item) |
| `fix/wallet-consistency-2026-11-11` | 2026-11-11 | `0ce015fb` | #131 closed | PR mergeado (squash/direct); branch residual |
| `fix/wallet-expense-sheet-account-actions-20261109` | 2026-11-09 | `e8e2047b` | #123 closed | PR mergeado (squash/direct); branch residual |
| `fix/wallet-history-complete-20261103` | 2026-11-03 | `e42b54d2` | #103 closed | PR mergeado (squash/direct); branch residual |
| `fix/wallet-history-void-receipts-access-20261113` | 2026-11-13 | `49ee074a` | #136 closed | PR mergeado (squash/direct); branch residual |
| `fix/wallet-invoice-edit-cancel-due-date-20261030` | 2026-10-30 | `62577c00` | #80 closed | PR fechado sem merge; ver matriz (absorvida/obsoleta/parcial conforme item) |
| `fix/wallet-issuer-invoice-commit-20261030` | 2026-10-30 | `d8bbea48` | #85 closed | PR mergeado (squash/direct); branch residual |
| `fix/wallet-live-card-available-projection-20261123` | 2026-11-23 | `e69961e6` | #144 closed | PR fechado sem merge; ver matriz (absorvida/obsoleta/parcial conforme item) |
| `fix/wallet-missing-financial-rpcs-20261104` | 2026-11-04 | `84901ee5` | #116 closed | PR mergeado (squash/direct); branch residual |
| `fix/wallet-mobile-copy-fields-20261029` | 2026-10-29 | `0e7eb83f` | #61 closed | PR mergeado (squash/direct); branch residual |
| `fix/wallet-modal-footer-layout-20261030` | 2026-10-30 | `e76361cb` | #82 closed | PR mergeado (squash/direct); branch residual |
| `fix/wallet-module-security-realtime` | 2026-10-25 | `ddfb754f` | #51 closed | PR mergeado (squash/direct); branch residual |
| `fix/wallet-money-fields-clearable-20261109` | 2026-11-09 | `8c3149dd` | #121 closed | PR mergeado (squash/direct); branch residual |
| `fix/wallet-money-input-unification-20261030` | 2026-10-30 | `66654dcc` | #87 closed | PR fechado sem merge; ver matriz (absorvida/obsoleta/parcial conforme item) |
| `fix/wallet-money-mask-single-calculator` | 2026-11-08 | `82d30f76` | #119 closed | PR mergeado (squash/direct); branch residual |
| `fix/wallet-navigation-capital-master-20261029` | 2026-10-29 | `5fde0843` | #58 closed | PR mergeado (squash/direct); branch residual |
| `fix/wallet-overview-card-previews-ptbr` | 2026-10-26 | `4d82cd87` | #54 closed | PR mergeado (squash/direct); branch residual |
| `fix/wallet-pwa-preload-legal-cleanup-20261110` | 2026-11-09 | `a827049d` | #124 closed | PR mergeado (squash/direct); branch residual |
| `fix/wallet-receipt-routing-audit-20261109` | 2026-11-09 | `03f9eb06` | #120 closed | PR fechado sem merge; ver matriz (absorvida/obsoleta/parcial conforme item) |
| `fix/wallet-regression-ci-gate-20261029` | 2026-10-29 | `e5d9aa1a` | #74 closed | PR mergeado (squash/direct); branch residual |
| `fix/wallet-timeline-test-build-20261104` | 2026-11-04 | `a5a2538d` | #114 closed | PR mergeado (squash/direct); branch residual |
| `gh-pages` | 2026-12-06 | `0e6939ea` | — | sem PR; histórica, não mergear sem auditoria de conteúdo |
| `integration/wallet-agent-changes` | 2026-11-24 | `282f8a8b` | #146 closed | PR fechado sem merge; ver matriz (absorvida/obsoleta/parcial conforme item) |
| `integration/wallet-invoice-cycle-20261030` | 2026-10-30 | `e4aaa60d` | #84 closed | PR mergeado (squash/direct); branch residual |
| `ops/verify-cloudflare-20261103` | 2026-11-03 | `b5eb1557` | — | sem PR; histórica, não mergear sem auditoria de conteúdo |
| `perf/wallet-charge-fk-coverage-20261104` | 2026-11-04 | `1ba30d13` | #117 closed | PR mergeado (squash/direct); branch residual |
| `qa/regression-lab-20261203` | 2026-12-14 | `9c7ff975` | #147 open | PR aberto |
| `redesign/portal-layer-v1` | 2026-07-19 | `ddf37780` | #4 closed | PR fechado sem merge; ver matriz (absorvida/obsoleta/parcial conforme item) |
| `refactor/wallet-physical-pages` | 2026-10-26 | `c204992b` | #53 closed | PR mergeado (squash/direct); branch residual |
| `release/v5-audit-android-artifact` | 2026-10-25 | `2dc319b7` | #48 closed | PR mergeado (squash/direct); branch residual |
| `security/harden-without-session-expiry` | 2026-09-10 | `e224df3a` | #12 closed | PR mergeado (squash/direct); branch residual |
| `security/individual-signature-links-20261103` | 2026-11-03 | `2844188a` | #111 closed | PR mergeado (squash/direct); branch residual |
| `security/portal-document-preflight-20261103` | 2026-11-03 | `c5461b74` | #110 closed | PR mergeado (squash/direct); branch residual |
| `security/revoke-unsafe-legacy-document-rpcs-20261103` | 2026-11-03 | `69160676` | #109 closed | PR mergeado (squash/direct); branch residual |
| `test/expand-ai-routing-evals` | 2026-10-12 | `d43709b6` | #32 closed | PR fechado sem merge; ver matriz (absorvida/obsoleta/parcial conforme item) |
| `test/financial-integrity-suite` | 2026-09-12 | `24540a1b` | #20 closed | PR mergeado (squash/direct); branch residual |
| `test/real-concurrency-e2e` | 2026-09-12 | `42e1cb88` | #21 closed | PR fechado sem merge; ver matriz (absorvida/obsoleta/parcial conforme item) |