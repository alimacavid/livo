-- Review/apply with Claude only. No changes to existing booking/crew senders.
create table public.text_messages (
 id uuid primary key default gen_random_uuid(),
 request_id uuid,
 recipient_name text not null default '',
 phone text not null check(phone ~ '^\+[1-9][0-9]{7,14}$'),
 booking_id uuid references public.bookings(id) on delete set null,
 person_id uuid references public.people(id) on delete set null,
 customer_id uuid references public.customers(id) on delete set null,
 type text not null check(type in ('crew','customer','other')),
 template text not null default 'custom',
 body text not null check(length(body) between 1 and 1600),
 status text not null default 'pending' check(status in ('pending','sent','failed')),
 twilio_sid text unique,
 provider_status text,
 error text,
 source text not null default 'admin' check(source in ('admin','twilio')),
 sent_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 sent_at timestamptz,
 unique(request_id,phone)
);
create index text_messages_newest on public.text_messages(created_at desc,id desc);
create index text_messages_booking on public.text_messages(booking_id) where booking_id is not null;
create index text_messages_person on public.text_messages(person_id) where person_id is not null;
create index text_messages_customer on public.text_messages(customer_id) where customer_id is not null;
create index text_messages_send_rate on public.text_messages(created_at) where source='admin';
alter table public.text_messages enable row level security;
revoke all on public.text_messages from anon,authenticated;
grant select on public.text_messages to authenticated;
grant all on public.text_messages to service_role;
create policy admin_read_text_messages on public.text_messages for select to authenticated
 using ((select auth.jwt()->'app_metadata'->>'role')='admin');

-- Service-only atomic reservation: shared rolling minute, concurrency-safe, idempotent.
create function public.admin_reserve_texts(p_sender uuid,p_request uuid,p_body text,p_template text,p_recipients jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_existing integer; v_total integer; v_n integer; v_rows jsonb;
begin
 if not exists(select 1 from auth.users where id=p_sender and raw_app_meta_data->>'role'='admin') then
  raise exception 'Admin session required.';
 end if;
 if p_request is null or p_body is null or length(btrim(p_body)) not between 1 and 1600
  or jsonb_typeof(p_recipients) is distinct from 'array' then raise exception 'Invalid text request.'; end if;
 v_n:=jsonb_array_length(p_recipients);
 if v_n not between 1 and 30 then raise exception 'Choose 1 to 30 recipients.'; end if;
 if (select count(distinct x->>'phone') from jsonb_array_elements(p_recipients) x)<>v_n then
  raise exception 'Duplicate phone numbers.';
 end if;
 perform pg_advisory_xact_lock(hashtextextended('livo-admin-texts',0));
 select count(*) into v_existing from public.text_messages where request_id=p_request;
 if v_existing>0 then
  if v_existing<>v_n or exists(select 1 from public.text_messages m where m.request_id=p_request and
    (m.sent_by is distinct from p_sender or m.body<>p_body or not exists(
      select 1 from jsonb_array_elements(p_recipients) x where x->>'phone'=m.phone))) then
   raise exception 'This request was already used. Start a new message.';
  end if;
  select jsonb_agg(to_jsonb(m) order by m.phone) into v_rows from public.text_messages m where request_id=p_request;
  return jsonb_build_object('created',false,'messages',v_rows);
 end if;
 select count(*) into v_total from public.text_messages where source='admin' and created_at>clock_timestamp()-interval '60 seconds';
 if v_total+v_n>30 then raise exception 'Limit: 30 texts per minute. Please wait a minute and try again.' using errcode='P0001'; end if;
 insert into public.text_messages(request_id,recipient_name,phone,booking_id,person_id,customer_id,type,body,template,sent_by)
 select p_request,left(coalesce(x->>'name',''),200),x->>'phone',nullif(x->>'booking_id','')::uuid,
  nullif(x->>'person_id','')::uuid,nullif(x->>'customer_id','')::uuid,x->>'type',p_body,left(coalesce(p_template,'custom'),80),p_sender
 from jsonb_array_elements(p_recipients) x;
 select jsonb_agg(to_jsonb(m) order by m.phone) into v_rows from public.text_messages m where request_id=p_request;
 return jsonb_build_object('created',true,'messages',v_rows);
end $$;
revoke all on function public.admin_reserve_texts(uuid,uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.admin_reserve_texts(uuid,uuid,text,text,jsonb) to service_role;

-- History refresh preserves admin attribution/links when a Twilio SID is already known.
create function public.admin_import_texts(p_rows jsonb) returns void
language plpgsql security invoker set search_path='' as $$
begin
 if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows)>100 then raise exception 'Invalid history page.'; end if;
 perform pg_advisory_xact_lock(hashtextextended('livo-text-history',0));
 insert into public.text_messages(recipient_name,phone,person_id,customer_id,type,body,status,twilio_sid,provider_status,error,source,created_at,sent_at)
 select left(coalesce(x->>'recipient_name',''),200),x->>'phone',nullif(x->>'person_id','')::uuid,
  nullif(x->>'customer_id','')::uuid,x->>'type',x->>'body',x->>'status',x->>'twilio_sid',x->>'provider_status',
  x->>'error','twilio',(x->>'created_at')::timestamptz,nullif(x->>'sent_at','')::timestamptz
 from jsonb_array_elements(p_rows) x
 on conflict(twilio_sid) do update set status=excluded.status,provider_status=excluded.provider_status,
  error=excluded.error,sent_at=excluded.sent_at;
end $$;
revoke all on function public.admin_import_texts(jsonb) from public,anon,authenticated;
grant execute on function public.admin_import_texts(jsonb) to service_role;

-- History may arrive before a provider response is saved. Keep the original
-- admin reservation/attribution and merge only its duplicate imported SID row.
create function public.admin_finish_text(p_id uuid,p_patch jsonb) returns void
language plpgsql security invoker set search_path='' as $$
declare v_sid text:=nullif(p_patch->>'twilio_sid','');
begin
 if coalesce(p_patch->>'status','') not in ('pending','sent','failed') then raise exception 'Invalid text status.'; end if;
 perform pg_advisory_xact_lock(hashtextextended('livo-text-history',0));
 if v_sid is not null then
  delete from public.text_messages where twilio_sid=v_sid and id<>p_id and source='twilio';
 end if;
 update public.text_messages set status=p_patch->>'status',
  twilio_sid=coalesce(v_sid,twilio_sid),provider_status=p_patch->>'provider_status',
  error=p_patch->>'error',sent_at=nullif(p_patch->>'sent_at','')::timestamptz
 where id=p_id and source='admin';
 if not found then raise exception 'Text reservation not found.'; end if;
end $$;
revoke all on function public.admin_finish_text(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.admin_finish_text(uuid,jsonb) to service_role;
