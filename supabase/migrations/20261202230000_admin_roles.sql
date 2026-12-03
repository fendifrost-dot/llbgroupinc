-- Admin role, kept in its own table (never on profiles) so a user can never
-- grant it to themselves. Used by admin-media-upload to let the site owner load
-- course files into the private buckets without handling the service role key.

do $$ begin
  create type public.app_role as enum ('admin');
exception when duplicate_object then null;
end $$;

create table if not exists public.user_roles (
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  created_at timestamptz not null default now(),
  primary key (user_id, role)
);

alter table public.user_roles enable row level security;

drop policy if exists user_roles_read_own on public.user_roles;
create policy user_roles_read_own on public.user_roles
  for select to authenticated using (user_id = auth.uid());
-- No insert/update/delete policies: roles are granted by migration or SQL only.

create or replace function public.has_role(p_user_id uuid, p_role public.app_role)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.user_roles where user_id = p_user_id and role = p_role);
$$;

revoke all on function public.has_role(uuid, public.app_role) from public, anon;
grant execute on function public.has_role(uuid, public.app_role) to authenticated, service_role;

-- The site owner's account.
insert into public.user_roles (user_id, role)
select id, 'admin' from auth.users where lower(email) = 'fendifrost@gmail.com'
on conflict do nothing;
