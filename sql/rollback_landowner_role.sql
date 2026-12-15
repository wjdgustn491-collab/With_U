-- add_landowner_role.sql 되돌리기. 지주 계정이 하나라도 있으면 자료 보호를 위해 중단한다.
begin;
do $$ begin
 if exists(select 1 from public.withu_accounts where role='landowner') then
  raise exception '지주 계정이 있습니다. 지주 계정과 자료를 먼저 정리한 뒤 되돌리세요.';
 end if;
end $$;
delete from public.company_devices where link_role='landowner';
alter table public.company_devices drop constraint if exists company_devices_pkey;
alter table public.company_devices add constraint company_devices_pkey primary key(device_id);
alter table public.company_devices drop constraint if exists company_devices_link_role_check;
alter table public.company_devices drop column if exists link_role;
alter table public.withu_accounts drop constraint if exists withu_accounts_role_check;
alter table public.withu_accounts drop constraint if exists withu_accounts_workspace_check;
alter table public.withu_accounts add constraint withu_accounts_role_check check(role in ('admin','company'));
alter table public.withu_accounts add constraint withu_accounts_workspace_check
 check ((role='company' and company_id is not null) or (role='admin' and company_id is null));
drop function if exists public.withu_authenticate(text,text,text,text,text,text,text,text);
-- 이전 7개 인자 함수는 company_accounts.sql의 withu_authenticate 정의를 다시 실행해 복원한다.
notify pgrst,'reload schema';
commit;
