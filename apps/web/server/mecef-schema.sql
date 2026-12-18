create schema if not exists easy_mecef;
revoke all on schema easy_mecef from public, anon;
grant usage on schema easy_mecef to authenticated;

create table if not exists easy_mecef.attempts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references ekwo.companies(id) on delete restrict,
  document_id uuid not null references ekwo.documents(id) on delete restrict,
  user_id uuid not null default auth.uid() references auth.users(id) on delete restrict,
  nim text not null,
  uid uuid,
  state text not null default 'submitting' check (state in
    ('submitting', 'pending', 'confirming', 'canceling', 'certified', 'canceled', 'rejected', 'uncertain')),
  request jsonb not null,
  snapshot jsonb not null,
  totals jsonb,
  security jsonb,
  message text,
  pending_since timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  check (state <> 'certified' or (uid is not null and security is not null))
);

create unique index if not exists mecef_one_live_attempt on easy_mecef.attempts(document_id)
where state not in ('canceled', 'rejected');
create unique index if not exists mecef_one_uid on easy_mecef.attempts(nim, uid) where uid is not null;
create index if not exists mecef_attempts_by_document on easy_mecef.attempts(company_id, document_id, created_at desc);

alter table easy_mecef.attempts enable row level security;
drop policy if exists mecef_read on easy_mecef.attempts;
create policy mecef_read on easy_mecef.attempts for select to authenticated
using (ekwo.has_capability(company_id, 'documents.read'));
drop policy if exists mecef_insert on easy_mecef.attempts;
create policy mecef_insert on easy_mecef.attempts for insert to authenticated
with check (user_id = auth.uid() and ekwo.has_capability(company_id, 'documents.post') and exists (
  select from ekwo.documents d where d.id = attempts.document_id and d.company_id = attempts.company_id and d.state = 'posted'
));
drop policy if exists mecef_update on easy_mecef.attempts;
create policy mecef_update on easy_mecef.attempts for update to authenticated
using (ekwo.has_capability(company_id, 'documents.post'))
with check (ekwo.has_capability(company_id, 'documents.post'));

grant select on easy_mecef.attempts to authenticated;
grant insert (company_id, document_id, nim, request, snapshot) on easy_mecef.attempts to authenticated;
grant update (state, uid, totals, security, message, pending_since, updated_at) on easy_mecef.attempts to authenticated;

create or replace function easy_mecef.protect_issued_document() returns trigger
language plpgsql security definer set search_path = easy_mecef, pg_temp as $$
begin
  if exists (
      select 1 from attempts where document_id = old.id and state not in ('canceled', 'rejected')
        and (new.state = 'draft' or (new.state = 'cancelled' and state <> 'certified'))
  ) then
    raise exception 'mecef_document_reserved: le document a une demande e-MECeF active ou certifiée'
      using errcode = '55000';
  end if;
  return new;
end
$$;
revoke execute on function easy_mecef.protect_issued_document() from public, anon, authenticated;
drop trigger if exists mecef_keep_posted_document on ekwo.documents;
create trigger mecef_keep_posted_document before update of state on ekwo.documents
for each row when (old.state is distinct from new.state)
execute function easy_mecef.protect_issued_document();
