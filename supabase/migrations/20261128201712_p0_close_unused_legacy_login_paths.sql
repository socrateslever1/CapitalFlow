-- Remove alternate legacy login endpoints that bypass the bounded login path.
revoke execute on function public.resolve_profile_login(text,text), public.rpc_login_por_senha_acesso(text,text) from public,anon,authenticated;
grant execute on function public.resolve_profile_login(text,text), public.rpc_login_por_senha_acesso(text,text) to service_role;
notify pgrst,'reload schema';
