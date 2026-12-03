# CapitalFlow Server — fundação experimental

Distribuição separada do mesmo código-fonte para o HomeDroid. A produção cloud permanece inalterada. O modo Vite homedroid exige configuração explícita de backend privado e chave pública anon/publishable; os dois clientes Supabase não recorrem ao projeto cloud nesse modo e usam armazenamento de sessão separado. Nunca colocar service_role ou segredos no frontend.

Teste de configuração: npx tsx --test tests/architecture/homedroid-server.test.ts.

Build experimental: com VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY explicitamente definidos no ambiente, execute npx vite build --mode homedroid. Isto produz somente o frontend configurado para um backend compatível já existente; NÃO é ainda uma instalação autônoma. HTTP é aceito exclusivamente em loopback; acesso remoto exige HTTPS em rede privada.

## Bloqueios antes de oferecer na loja

- Empacotar PostgreSQL e os serviços necessários de Auth, REST, Storage, Realtime e Edge Functions para ARM64/PRoot, sem Docker privilegiado.
- Executar as 276 migrações em banco local vazio e validar RLS, autenticação, isolamento entre contas, regras financeiras, auditoria, backups e restauração.
- Auditar todas as chamadas diretas a serviços externos e referências de produção, incluindo notificações, integrações e portal.
- Gerar chaves e credenciais por instalação, gateway HTTPS confiável e pacote verificável com atualização e rollback.
- Testes reais de instalação no Android. Sem essas provas, não disponibilizar como serviço instalável nem importar dados de produção.

O modo cloud continua sendo o padrão; nenhum banco remoto foi alterado. A proteção introduzida cobre os dois clientes Supabase compartilhados e o build, não constitui certificação de isolamento de todas as integrações.
