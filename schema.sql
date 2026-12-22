create extension if not exists btree_gist;
create table businesses(id uuid primary key default gen_random_uuid(), owner uuid not null references auth.users, name text not null,
  open_hour int not null default 9, close_hour int not null default 19, days int[] not null default '{0,1,2,3,4,5}');
create table services(id uuid primary key default gen_random_uuid(), business_id uuid not null references businesses on delete cascade,
  name text not null, minutes int not null check(minutes>0), price int not null);
create table appointments(id uuid primary key default gen_random_uuid(), business_id uuid not null references businesses on delete cascade,
  customer uuid references auth.users on delete cascade, customer_name text, phone text, service text,
  starts_at timestamptz not null, ends_at timestamptz not null check(ends_at>starts_at), status text not null default 'booked',
  exclude using gist(business_id with =, tstzrange(starts_at,ends_at) with &&) where (status='booked'));
alter table businesses enable row level security;
alter table services enable row level security;
alter table appointments enable row level security;
create function owns(b uuid) returns boolean language sql security definer set search_path=public
  as $$select exists(select 1 from businesses where id=b and owner=auth.uid())$$;
create policy a on businesses for select to authenticated using(true);
create policy b on businesses for update to authenticated using(owner=auth.uid());
create policy c on services for select to authenticated using(true);
create policy d on appointments for select to authenticated using(customer=auth.uid() or owns(business_id));
create policy e on appointments for insert to authenticated with check(owns(business_id) and customer is null);

create function slots(p_service uuid, p_day date) returns setof timestamptz language sql security definer set search_path=public as $$
  select t from services s join businesses b on b.id=s.business_id
  cross join lateral generate_series((p_day+make_interval(hours=>b.open_hour)) at time zone 'Asia/Jerusalem',
    (p_day+make_interval(hours=>b.close_hour, mins=>-s.minutes)) at time zone 'Asia/Jerusalem', interval '30 min') t
  where s.id=p_service and extract(dow from p_day)::int=any(b.days) and t>now() and p_day<current_date+60
  and not exists(select 1 from appointments a where a.business_id=b.id and a.status='booked'
    and tstzrange(a.starts_at,a.ends_at) && tstzrange(t,t+make_interval(mins=>s.minutes)))$$;

create function book(p_service uuid, p_at timestamptz) returns void language plpgsql security definer set search_path=public as $$
declare s services; m jsonb := auth.jwt()->'user_metadata';
begin
  if auth.uid() is null or p_at not in (select slots(p_service,(p_at at time zone 'Asia/Jerusalem')::date)) then
    raise exception 'slot unavailable'; end if;
  select * into s from services where id=p_service;
  insert into appointments(business_id,customer,customer_name,phone,service,starts_at,ends_at)
  values(s.business_id,auth.uid(),m->>'name',m->>'phone',s.name,p_at,p_at+make_interval(mins=>s.minutes));
end$$;

create function cancel(p_id uuid) returns void language sql security definer set search_path=public as $$
  update appointments set status='cancelled' where id=p_id and (customer=auth.uid() or owns(business_id))$$;
create function delete_me() returns void language sql security definer set search_path=public as $$
  delete from auth.users where id=auth.uid()$$;

-- Data API access (required since 2026: new tables are not exposed automatically)
grant usage on schema public to authenticated;
grant select, update on businesses to authenticated;
grant select on services to authenticated;
grant select, insert on appointments to authenticated;
revoke execute on all functions in schema public from public, anon;
grant execute on function owns(uuid), slots(uuid,date), book(uuid,timestamptz), cancel(uuid), delete_me() to authenticated;
