# CapitalFlow Android (híbrido — Capacitor 8)

A versão Android reaproveita o frontend React/Vite e as mesmas RPCs e Edge Functions Supabase da Web. Nenhum cálculo de pagamento ou estorno é transportado para lógica nativa.

## Pipeline oficial de build e publicação

O workflow `.github/workflows/android-apk.yml` executa em pull requests, em pushes na `main` que afetem o app e manualmente (`workflow_dispatch`):

- **Pull Requests / diagnósticos:** gera e valida `app-debug.apk` no artefato **CapitalFlow-Android-debug-NAO-OFICIAL-nao-atualiza-o-instalado** (uso interno de CI; nunca publicado no link de download).
- **Produção (`main`):** aguarda aprovação completa do `Quality Gates` para o commit exato (`GITHUB_SHA`), usa a toolchain Capacitor 8 travada em `package-lock.json`, valida vulnerabilidades de produção (`npm audit --omit=dev --audit-level=high`), aplica `scripts/android/apply-native-shell.py` e `scripts/android/install_launcher_icon.py`, gera `versionCode` monotônico (`100000 + GITHUB_RUN_NUMBER`) e `versionName` alinhado à versão do aplicativo, assina `assembleRelease` com a keystore permanente dos 4 GitHub Secrets (`ANDROID_RELEASE_*`), executa o **smoke test em emulador Android API 35 (incluindo checagem de WebView) antes da publicação** e só então publica o par imutável `CapitalFlow-Android-<versionCode>.apk` + `.sha256` em `android-signed-beta` (mantendo os 3 mais recentes) junto com o par canônico `CapitalFlow-Android.apk` + `.sha256` nas releases `android-signed-beta` e `android-preview` após checar identidade do certificado e SHA-256 pós-upload. Em seguida, `.github/workflows/android-device-smoke.yml` valida ponta a ponta que `/api/android/version` e `/api/android/apk` no Cloudflare Pages servem exatamente o commit e o SHA-256 assinados.

## Distribuição e atualização in-app

- **Navegador Android:** convite no sino aponta para `/api/android/apk` (`functions/api/android/apk.ts`), proxy binário em streaming no domínio oficial do CapitalFlow.
- **APK instalado:** descoberta de nova versão via `/api/android/version` e API do GitHub Releases (no sino e em background via `CapitalFlowUpdateJob`), pré-download preferencial do asset imutável `CapitalFlow-Android-<versionCode>.apk` (com fallback seguro para o asset canônico em releases legadas) validando SHA-256, `packageName`, `versionCode` e certificado assinante (`CapitalFlowApkInstallerPlugin`), e instalação explícita via `PackageInstaller.Session`.

## Funcionamento

- O pacote da interface web é compilado em `dist/` e embarcado no APK via Capacitor 8 (`com.socrateslever.capitalflow`).
- O frontend comunica-se com o projeto Supabase existente usando somente credenciais públicas.
- Configurações opcionais do repositório: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` e `VITE_PUBLIC_APP_ORIGIN` em GitHub Actions Variables. Se não forem definidas, o aplicativo mantém os fallbacks públicos existentes no projeto (`https://capflow.pages.dev`).
- Nunca configure `service_role`, `sb_secret_`, banco de dados com senha, nem chaves privadas em variáveis `VITE_`.
- O bundle é local, mas autenticação e operações financeiras precisam de internet. Não confirme pagamentos offline ou assuma sucesso após perda de conectividade.
- Faça ensaios em aparelho Android físico de login, sessão persistida, links de recuperação, portal, recibos, upload/download, PIX, permissões e transações financeiras antes de considerar a validação visual concluída.

## Desenvolvimento local

```bash
npm ci
npm run build
npx cap add android
npx cap sync android
python3 scripts/android/apply-native-shell.py
cd android && ./gradlew assembleDebug
```

A pasta `android/` é gerada durante o workflow; todas as customizações nativas vivem em `native/android/` e `scripts/android/`.
