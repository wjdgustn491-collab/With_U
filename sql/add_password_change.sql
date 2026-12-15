-- 로그인한 계정(기업·지주·운영자)의 비밀번호 변경.
-- 적용 순서: company_accounts.sql → add_landowner_role.sql → 이 파일
-- 현재 비밀번호를 확인한 뒤 바꾸고, 지금 쓰는 세션을 뺀 다른 로그인 세션은 모두 끊는다.
begin;
create or replace function public.withu_change_password(p_account uuid,p_current text,p_new text,p_keep_session text,p_client_hash text)
returns jsonb language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare u public.withu_accounts; counter integer;
begin
 if p_account is null or p_current is null or p_new is null or octet_length(p_current)>72 or octet_length(p_new)>72 or length(p_new)<8
    or p_keep_session !~ '^[a-f0-9]{64}$' or p_client_hash !~ '^[a-f0-9]{64}$' then return jsonb_build_object('status',400); end if;
 perform pg_advisory_xact_lock(hashtextextended(p_client_hash,0));
 insert into public.withu_auth_attempts values(p_client_hash,now(),1)
 on conflict(client_hash) do update set attempts=case when withu_auth_attempts.window_start < now()-interval '15 minutes' then 1 else withu_auth_attempts.attempts+1 end,
 window_start=case when withu_auth_attempts.window_start < now()-interval '15 minutes' then now() else withu_auth_attempts.window_start end
 returning attempts into counter;
 if counter>20 then return jsonb_build_object('status',429); end if;
 select * into u from public.withu_accounts where id=p_account for update;
 if u.id is null or extensions.crypt(p_current,u.password_hash) is distinct from u.password_hash then return jsonb_build_object('status',401); end if;
 update public.withu_accounts set password_hash=extensions.crypt(p_new,extensions.gen_salt('bf',10)) where id=p_account;
 delete from public.withu_sessions where account_id=p_account and token_hash<>p_keep_session;
 return jsonb_build_object('status',200);
end $$;
revoke all on function public.withu_change_password(uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.withu_change_password(uuid,text,text,text,text) to service_role;
notify pgrst,'reload schema';
commit;
