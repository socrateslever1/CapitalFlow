# Continuidade Técnica — CapitalFlow (arquivo de histórico)

Blocos arquivados de `docs/CARTEIRA_CONTINUIDADE.md` em 08/12/2026 para manter o
arquivo ativo abaixo de 400 linhas, conforme a regra do próprio arquivo.

## 29/11/2026 — Formulário de contrato, Pix direto (+55) e Novo Aporte (`aafab5e`)

- Combobox unificado de cliente, alinhamento de datas, contraste dos botões de modalidade e grade `grid-cols-2 sm:grid-cols-3` em `LoanFundingCostFields.tsx`.
- Correção do Pix direto (EMVCo/Bacen) para celulares de 11 dígitos (`+55`) e validação de CPF módulo 11 (`utils/pixGenerator.ts`, `InstallmentPixModal.tsx`).
- Atalho **Novo Aporte** dentro de **Ajustar Contrato** e migration candidata `20261129043000_wallet_capital_advance_v1_card_options.sql`.

## 29/11/2026 — Listas de contas com logo, ações ao alcance do polegar e APK (`131e454`, `4462f60`, `02873fc`)

- `WalletAccountLogo` nas listas de contas e ações de confirmação à direita no mobile.
- `@capacitor/local-notifications` registrado em `capacitor.config.json` para avisos de vencimento no APK Android.
- Transferência negativa entre fonte independente e conta da Carteira homologada com PGlite e PostgreSQL 17.6 (migration aplicada em `20261129180217`).

## 29/11/2026 — Blocos adicionais arquivados

- Hook pre-commit com `npm run test:architecture`, conversão de seletores para `SelectOptionList` e o alinhamento entre `AGENTS.md` e `CLAUDE.md` permaneceram registrados no histórico da época.
- Novo Aporte passou a usar a assinatura remota atual em uma única chamada quando aplicável, com erro no rodapé e fechamento imediato após confirmação; a seleção de fontes passou a separar contas, cartões e fontes independentes.
- Redução de polling e ajustes de Push Web/Mobile foram registrados no commit `e245c1c`; o APK continua limitado a lembretes locais quando fechado.

## 29/11/2026 — Correção de asserção após migração de seletor

- CI 46325165317 avançou além do teste de hash financeiro e falhou em wallet-report-access.test.mjs: a asserção esperava disabled no elemento option antigo. WalletCapitalLinks fornece disabled: !selectable ao SelectOptionList, o componente aplica disabled={disabled || option.disabled} ao botão e a validação requestLink rejeita opções não selecionáveis. A asserção passa a verificar toda essa cadeia. Não houve alteração das permissões ou da lógica de vínculo. Gates completos da árvore combinada e revisão independente não verificados.

## 29/11/2026 — Saldos reais e origem padrão na abertura de contrato (correção parcial)

- O seletor consulta o catálogo de origens autorizado por perfil, apresenta contas e cartões reais, inclusive saldos negativos e recursos sem vínculo, sem classificar fontes BANK como contas. Saldo ausente fica indisponível; cada recurso conserva sua identidade. Fontes históricas e emissão pelo cartão anteriormente vinculado permanecem disponíveis pelo fluxo já existente.
- Novo contrato começa no Capital padrão, não na primeira fonte cadastrada; atualização de fontes não reinicia o formulário. A emissão direta de conta/cartão ainda exige RPC transacional de criação e integração de recebimentos/estornos: não habilitada nesta correção. Não substituir o ID de um recurso pelo ID de uma fonte arbitrária. Nenhuma RPC, RLS, saldo ou histórico alterado.
- Testes estruturais focados realizados; Quality Gates completo, revisão independente e teste em dispositivo físico ainda pendentes. Rollback por git revert; sem rollback de dados necessário.
