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
