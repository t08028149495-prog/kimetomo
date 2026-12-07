-- admin-7: 管理者向けの通知を、管理画面の該当項目につなぐ。
-- 新しい通知だけを対象にし、送信済みの通知には触れない。
begin;

create or replace function public.kimetomo_set_admin_push_link()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.url := './?tab=admin&open=' || new.ref_id;
  return new;
end;
$$;

drop trigger if exists kimetomo_admin_push_link on public.kimetomo_bell_notifications;
create trigger kimetomo_admin_push_link
  before insert on public.kimetomo_bell_notifications
  for each row
  when (new.kind = 'admin_notice'
    and new.ref_id in ('report', 'bug', 'waitlist', 'waitlist_auto', 'support_paypay'))
  execute function public.kimetomo_set_admin_push_link();

commit;
