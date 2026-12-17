-- Identité locale pour les politiques du moteur. À appliquer sur une base dédiée.
create schema if not exists auth;

create table if not exists auth.easy_compta_local_identity (
  installed boolean primary key default true check (installed)
);

create table if not exists auth.users (
  id uuid primary key,
  email text unique not null
);

create or replace function auth.jwt()
returns jsonb
language sql stable
as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb;
$$;

create or replace function auth.uid()
returns uuid
language sql stable
as $$
  select nullif(auth.jwt() ->> 'sub', '')::uuid;
$$;

create or replace function auth.email()
returns text
language sql stable
as $$
  select auth.jwt() ->> 'email';
$$;

create or replace function auth.role()
returns text
language sql stable
as $$
  select coalesce(auth.jwt() ->> 'role', current_setting('role', true));
$$;

do $$
begin
  if not exists (select from pg_roles where rolname = 'anon') then
    create role anon nologin noinherit;
  end if;
  if not exists (select from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin noinherit;
  end if;
  if not exists (select from pg_roles where rolname = 'service_role') then
    create role service_role nologin noinherit bypassrls;
  end if;
end;
$$;

grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.jwt(), auth.uid(), auth.email(), auth.role() to anon, authenticated, service_role;
