# CapitalFlow WhatsApp Gateway (ServerDroid / HomeDroid)

Gateway leve de WhatsApp **sem navegador (sem Chromium)**, usando `@whiskeysockets/baileys` em Node.js puro, desenhado para rodar 24h no **ServerDroid / HomeDroid** (Alpine + PRoot) com baixo consumo de RAM (~60–120 MB) e **isolamento por usuário/instância**.

## Isolamento multiusuário

- **Cada usuário tem sua própria configuração:** no CapitalFlow (`Perfil → WhatsApp`), a tabela `whatsapp_configs` já é isolada por `profile_id`.
- **No ServerDroid de cada usuário:** na primeira execução, o gateway gera automaticamente uma `admin key` única do aparelho e uma instância `default` com sua própria `apiKey` (apenas o hash SHA-256 fica salvo no `config.json`).
- **Vários usuários no mesmo ServerDroid (opcional):** cada operador pode receber uma instância separada (`POST /admin/instances` com `x-admin-key`), com pasta `auth/` independente, QR Code independente, `apiKey` exclusiva e `webhookUrl`/`webhookSecret` próprios. A `apiKey` da instância A **nunca** autoriza envio, QR ou logout na instância B.

## Compatibilidade imediata com o CapitalFlow

O endpoint de envio segue o mesmo contrato `EVOLUTION` já implementado em `supabase/functions/whatsapp-send/index.ts`:

- `POST /message/sendText/:instanceId`
- Header: `apikey: <CHAVE_DA_INSTANCIA>`
- Body: `{ "number": "5511999999999", "text": "Mensagem", "delay": 1200 }`

Não exige alteração em RPCs financeiras nem migrations para começar a enviar mensagens de teste.

## Instalação no ServerDroid (via SSH)

1. Copie a pasta `automation/whatsapp-gateway/` para o celular (ex.: via SFTP na porta `8022` do ServerDroid).
2. Conecte via SSH no ServerDroid e execute:
   ```sh
   sh install-homedroid-alpine.sh
   cf-wa-gateway
   ```
3. Consulte as chaves geradas na primeira execução (somente no aparelho, permissão `600`):
   - Admin key: `/var/lib/cf-wa-gateway/.initial-admin-key`
   - API key da instância `default`: `/var/lib/cf-wa-gateway/instances/default/.initial-api-key`
   *(Depois de anotar em local seguro, você pode remover os arquivos `.initial-*`; o servidor usa apenas os hashes.)*

## Conectar o WhatsApp (QR Code)

Consulte o QR Code da sua instância (substitua `default` pelo seu `instanceId` e `SUA_API_KEY` pela chave da instância):

```sh
curl -H "apikey: SUA_API_KEY" http://127.0.0.1:3010/instance/default/qr
```

O retorno traz `qr` (string) e `qrDataUrl` (imagem PNG em base64 para abrir no navegador e escanear no WhatsApp → Aparelhos conectados).

Para checar o status da conexão:

```sh
curl -H "apikey: SUA_API_KEY" http://127.0.0.1:3010/instance/default/status
```

## Criar uma instância separada para outro usuário (mesmo ServerDroid)

```sh
curl -X POST http://127.0.0.1:3010/admin/instances \
  -H "Content-Type: application/json" \
  -H "x-admin-key: SUA_ADMIN_KEY" \
  -d '{"instanceId":"operador-2","label":"Operador 2"}'
```

A resposta retorna a `apiKey` exclusiva da instância `operador-2` uma única vez.

## Expor com HTTPS para o CapitalFlow (sem abrir porta no roteador)

1. Mantenha o gateway escutando apenas em `127.0.0.1:3010`.
2. No painel do **ServerDroid**, ative o **Cloudflare Tunnel** apontando um subdomínio HTTPS (ex.: `https://wa.seudominio.com.br`) para `http://127.0.0.1:3010`.
3. No **CapitalFlow**, abra **Perfil → WhatsApp**:
   - **Tipo de API:** `Evolution API`
   - **URL da API:** `https://wa.seudominio.com.br` (sem barra no final)
   - **ID da Instância:** `default` (ou o `instanceId` do usuário)
   - **Token:** a `apiKey` exclusiva daquela instância
4. Salve e use o botão de **envio de teste** para um número seu.

## Testes automatizados

```bash
node --test automation/whatsapp-gateway/gateway-core.test.mjs
```

## Limitações conhecidas

- Este gateway foi validado por testes unitários no núcleo (`gateway-core.test.mjs`). A validação em aparelho Android físico (PRoot/Alpine + reconexão 24h sob gestão de bateria do Android) deve ser executada antes de integrá-lo como serviço oficial da HomeDroid Store.
- O protocolo não oficial (Baileys) depende da estabilidade da sessão WhatsApp Web; evite disparos em massa e respeite cadências humanas.
