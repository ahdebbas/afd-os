-- Additive hardening for existing installs. Apply with a reviewed migration
-- after confirming that the service-role OAuth handlers are in use.
-- Restrictive rules also cover older deployments with a permissive own-row rule.
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'whoop_tokens'
    and policyname = 'Provider tokens are server only') then
    create policy "Provider tokens are server only" on public.whoop_tokens
      as restrictive for select to anon, authenticated using (false);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'app_state'
    and policyname = 'WHOOP handoff is server only') then
    create policy "WHOOP handoff is server only" on public.app_state
      as restrictive for all to anon, authenticated
      using (key <> 'whoop-authorization-v1') with check (key <> 'whoop-authorization-v1');
  end if;
end $$;
