do $$
begin
  if not exists (select from pg_roles where rolname = 'easy_compta_billing') then
    create role easy_compta_billing nologin noinherit nosuperuser nocreaterole nocreatedb nobypassrls;
  end if;
end;
$$;

create schema if not exists easy_billing;
revoke all on schema easy_billing from public, anon, authenticated;

create table if not exists easy_billing.settings (
  id boolean primary key default true check (id),
  monthly_xof integer not null check (monthly_xof between 1 and 10000000),
  updated_at timestamptz not null default now()
);

create table if not exists easy_billing.accounts (
  user_id uuid primary key references auth.users(id) on delete restrict,
  email text unique not null check (email = lower(email)),
  password_hash text,
  trial_ends_at timestamptz not null default (now() + interval '336 hours'),
  paid_until_live timestamptz,
  paid_until_sandbox timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists easy_billing.payments (
  id uuid primary key,
  user_id uuid not null references easy_billing.accounts(user_id) on delete restrict,
  plan text not null check (plan in ('monthly', 'annual')),
  amount_xof integer not null check (amount_xof > 0),
  mode text not null check (mode in ('sandbox', 'live')),
  provider_id text not null,
  checkout_url text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined', 'canceled', 'refunded')),
  created_at timestamptz not null default now(),
  approved_at timestamptz,
  unique (mode, provider_id),
  check (status <> 'approved' or approved_at is not null)
);

create index if not exists billing_payments_user_idx on easy_billing.payments (user_id, created_at desc);
grant usage on schema easy_billing, auth to easy_compta_billing;
grant select on easy_billing.settings, easy_billing.accounts, easy_billing.payments to easy_compta_billing;
grant update (monthly_xof, updated_at) on easy_billing.settings to easy_compta_billing;
grant insert (user_id, email, password_hash), update (paid_until_live, paid_until_sandbox) on easy_billing.accounts to easy_compta_billing;
grant insert (id, user_id, plan, amount_xof, mode, provider_id),
      update (checkout_url, status, approved_at) on easy_billing.payments to easy_compta_billing;
grant select (id, email), insert (id, email) on auth.users to easy_compta_billing;
