-- Correção: lançar despesa de cartão SEM identificador de requisição (ajuste de fatura, lançamento rápido, página antiga)
-- falhava com "permission denied for schema private": a versão de 11 argumentos rodava com os direitos de quem chama e
-- chama private.wallet_card_first_due_date, esquema ao qual o usuário não tem acesso. A versão de 12 argumentos (usada pelo
-- formulário principal) já era security definer e chama esta por dentro; agora esta também é, com as mesmas verificações
-- internas (auth.uid(), Carteira ativa e posse da conta ou do cartão), sem ampliar o que o usuário consegue fazer.
alter function public.personal_wallet_create_expense(text, numeric, text, date, date, uuid, uuid, text, integer, text, text)
  security definer set search_path to 'public', 'pg_temp';
