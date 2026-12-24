-- Courier face photos move out of the public `avatars` bucket into a PRIVATE
-- bucket. The photo is given to Linky for vetting (Dépose application), not
-- chosen to be shown; next to the name + phone in the console it is identity
-- data, and a public URL opens it for anyone, forever, if it ever leaks.
--
-- storage.objects carries no policy, so only the service role (edge functions)
-- reaches the bucket. Clients get short-lived signed URLs from the endpoints
-- that return the field (see supabase/functions/_shared/livreur-face.ts).
--
-- The 3 photos uploaded before this change were moved by
-- scripts/move-livreur-faces-private.ps1 (storage API copy, row update, public
-- copy deleted). Old Dépose builds that still upload to `avatars` are handled by
-- livreur-apply, which moves the file before storing anything.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('livreur-faces', 'livreur-faces', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
