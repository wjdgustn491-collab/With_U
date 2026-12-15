-- 지주(landowner) 계정 추가와 장치의 지주·기업 동시 연결.
-- 적용 순서: company_workspaces.sql → device_locations.sql → company_accounts.sql → 이 파일
-- 되돌리기: rollback_landowner_role.sql
begin;

-- 1) 계정 종류에 지주 추가. 지주도 company_workspaces에 자기 자료 공간(company_id)을 가진다.
do $$
declare c record;
begin
 for c in select conname from pg_constraint where conrelid='public.withu_accounts'::regclass and contype='c' loop
  execute format('alter table public.withu_accounts drop constraint %I', c.conname);
 end loop;
end $$;
alter table public.withu_accounts add constraint withu_accounts_role_check check(role in ('admin','company','landowner'));
alter table public.withu_accounts add constraint withu_accounts_workspace_check
 check ((role in ('company','landowner') and company_id is not null) or (role='admin' and company_id is null));

-- 2) 한 장치를 지주 1곳과 기업 1곳에 각각 연결할 수 있게 한다. 기존 연결은 모두 기업 연결로 유지된다.
alter table public.company_devices add column if not exists link_role text not null default 'company';
alter table public.company_devices drop constraint if exists company_devices_link_role_check;
alter table public.company_devices add constraint company_devices_link_role_check check(link_role in ('company','landowner'));
alter table public.company_devices drop constraint if exists company_devices_pkey;
alter table public.company_devices add constraint company_devices_pkey primary key(device_id,link_role);

-- 3) 회원가입에서 계정 종류(p_role)를 받는다. 관리자 계정은 회원가입으로 만들 수 없다.
drop function if exists public.withu_authenticate(text,text,text,text,text,text,text);
create or replace function public.withu_authenticate(p_action text,p_username text,p_password text,p_name text,p_boundary text,p_session_hash text,p_client_hash text,p_role text default 'company')
returns jsonb language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare u public.withu_accounts; c uuid; counter integer; dummy text;
begin
 if p_action not in ('signup','login','admin-login') or p_username !~ '^[a-z0-9][a-z0-9_.-]{2,49}$' or octet_length(p_password)>72 or length(p_password)<1 or p_session_hash !~ '^[a-f0-9]{64}$' or p_client_hash !~ '^[a-f0-9]{64}$' then return jsonb_build_object('status',400); end if;
 perform pg_advisory_xact_lock(hashtextextended(p_client_hash,0));
 insert into public.withu_auth_attempts values(p_client_hash,now(),1)
 on conflict(client_hash) do update set attempts=case when withu_auth_attempts.window_start < now()-interval '15 minutes' then 1 else withu_auth_attempts.attempts+1 end,
 window_start=case when withu_auth_attempts.window_start < now()-interval '15 minutes' then now() else withu_auth_attempts.window_start end
 returning attempts into counter;
 if counter>20 then return jsonb_build_object('status',429); end if;
 if p_action='signup' then
  if p_username='admin' or length(p_password)<8 or coalesce(p_role,'') not in ('company','landowner') or coalesce(length(btrim(p_name)),0) not between 1 and 120 or coalesce(length(btrim(p_boundary)),0) not between 1 and 500 then return jsonb_build_object('status',400); end if;
  perform pg_advisory_xact_lock(hashtextextended('username:'||p_username,0));
  if exists(select 1 from public.withu_accounts where username=p_username) then return jsonb_build_object('status',409); end if;
  c=gen_random_uuid();
  insert into public.company_workspaces(id,name,document) values(c,p_name,jsonb_build_object('version',1,'id',c,'name',p_name,'boundary',p_boundary,'emissions','[]'::jsonb,'credits','[]'::jsonb,'surveys','[]'::jsonb,'reports','[]'::jsonb));
  insert into public.withu_accounts(username,password_hash,role,company_id) values(p_username,extensions.crypt(p_password,extensions.gen_salt('bf',10)),p_role,c) returning * into u;
 else
  select * into u from public.withu_accounts where username=p_username;
  select password_hash into dummy from public.withu_accounts where username='admin';
  if extensions.crypt(p_password,coalesce(u.password_hash,dummy)) is distinct from u.password_hash or u.id is null or (p_action='admin-login')<>(u.role='admin') then return jsonb_build_object('status',401); end if;
 end if;
 delete from public.withu_sessions where expires_at<now();
 insert into public.withu_sessions values(p_session_hash,u.id,now()+interval '8 hours');
 return jsonb_build_object('status',200,'user',jsonb_build_object('id',u.id,'username',u.username,'role',u.role,'company_id',u.company_id));
end $$;
revoke all on function public.withu_authenticate(text,text,text,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.withu_authenticate(text,text,text,text,text,text,text,text) to service_role;
notify pgrst,'reload schema';
commit;
