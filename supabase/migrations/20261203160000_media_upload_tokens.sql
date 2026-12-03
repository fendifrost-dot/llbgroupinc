-- One-time tokens for loading course files into the private buckets through the
-- admin-media-upload function, so the service role key never has to be handled.
-- Only the SHA-256 hash is stored. RLS is on with no policies: only the
-- service role (the function) can read this table.
--
-- To load files later: insert a row with the hash of a fresh random token and
-- an expiry, send the token in the x-upload-token header, delete the row after.

drop function if exists public.has_role(uuid, public.app_role);
drop table if exists public.user_roles;
drop type if exists public.app_role;

create table if not exists public.media_upload_tokens (
  token_sha256 text primary key,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
alter table public.media_upload_tokens enable row level security;
revoke all on public.media_upload_tokens from anon, authenticated;
