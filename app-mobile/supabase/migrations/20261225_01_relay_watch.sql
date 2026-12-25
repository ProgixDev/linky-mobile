-- VEILLE DU RELAIS LENGOPAY (2026-12-25)
--
-- Depuis le 2026-12-24, TOUS les appels Lengopay à clé (encaissements Orange /
-- MTN / Kulu / PayCard ET versements vendeurs / livreurs) passent par un seul
-- serveur à IP fixe (Hetzner, infra/lengopay-relay). S'il tombe, ou si
-- Lengopay se met à refuser la clé ou l'IP, plus aucun paiement guinéen ne
-- passe — et personne n'était prévenu.
--
-- cron-relay-watch (toutes les 5 min) fait un appel réel à clé par le relais
-- (le solde) et note le résultat ici. ops_watch_record décide seul, sous
-- verrou, s'il faut prévenir :
--   'down'       : 2 échecs d'affilée (≥ 5 min ; le redémarrage de sécurité
--                  de 04:00 UTC dure ~1 min et ne doit pas réveiller qui que
--                  ce soit) et aucune alerte encore partie ;
--   'still_down' : toujours en panne, dernière alerte il y a plus de 3 h ;
--   'recovered'  : de nouveau bon après une alerte partie.
-- Si l'e-mail échoue, ops_watch_alert_failed efface la trace de l'alerte :
-- le passage suivant réessaie au lieu de croire que quelqu'un sait.

create table if not exists public.ops_watch (
  name           text primary key,
  ok             boolean     not null default true,
  fail_count     integer     not null default 0,
  failing_since  timestamptz,
  last_alert_at  timestamptz,
  last_error     text,
  checked_at     timestamptz not null default now()
);

alter table public.ops_watch enable row level security;
revoke all on public.ops_watch from public, anon, authenticated;
grant select, insert, update on public.ops_watch to service_role;

create or replace function public.ops_watch_record(
  p_name  text,
  p_ok    boolean,
  p_error text default null
) returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_row   public.ops_watch;
  v_alert text := null;
begin
  insert into public.ops_watch (name) values (p_name) on conflict (name) do nothing;
  select * into v_row from public.ops_watch where name = p_name for update;

  if p_ok then
    if v_row.last_alert_at is not null then
      v_alert := 'recovered';
    end if;
    update public.ops_watch
       set ok = true, fail_count = 0, failing_since = null, last_alert_at = null,
           last_error = null, checked_at = now()
     where name = p_name
     returning * into v_row;
  else
    v_row.fail_count := v_row.fail_count + 1;
    if v_row.fail_count >= 2 and v_row.last_alert_at is null then
      v_alert := 'down';
    elsif v_row.fail_count >= 2 and v_row.last_alert_at < now() - interval '3 hours' then
      v_alert := 'still_down';
    end if;
    update public.ops_watch
       set ok = false,
           fail_count = v_row.fail_count,
           failing_since = coalesce(v_row.failing_since, now()),
           last_alert_at = case when v_alert is not null then now() else v_row.last_alert_at end,
           last_error = left(p_error, 500),
           checked_at = now()
     where name = p_name
     returning * into v_row;
  end if;

  return jsonb_build_object(
    'alert', v_alert,
    'fail_count', v_row.fail_count,
    'failing_since', v_row.failing_since,
    'last_error', v_row.last_error
  );
end;
$$;

-- L'e-mail d'alerte n'est pas parti : on efface la trace pour que le passage
-- suivant réessaie. Seulement si la panne est toujours là (rien à faire sinon).
create or replace function public.ops_watch_alert_failed(p_name text)
returns void
language plpgsql
security definer
set search_path to ''
as $$
begin
  update public.ops_watch set last_alert_at = null where name = p_name and ok = false;
end;
$$;

revoke all on function public.ops_watch_record(text, boolean, text) from public, anon, authenticated;
revoke all on function public.ops_watch_alert_failed(text) from public, anon, authenticated;
grant execute on function public.ops_watch_record(text, boolean, text) to service_role;
grant execute on function public.ops_watch_alert_failed(text) to service_role;

-- La fonction de lancement reprend l'URL, la clé publique et le x-cron-secret
-- de kick_pending_nudges (déjà en service) SANS qu'ils transitent par ce
-- fichier : le secret n'a pas sa place dans le dépôt.
do $do$
declare
  v_src    text;
  v_secret text;
  v_anon   text;
begin
  select pg_get_functiondef('public.kick_pending_nudges()'::regprocedure) into v_src;
  v_secret := substring(v_src from '''x-cron-secret'',\s*''([^'']+)''');
  v_anon   := substring(v_src from '''apikey'',\s*''([^'']+)''');
  if v_secret is null or v_anon is null then
    raise exception 'kick_pending_nudges: secret ou cle introuvable';
  end if;

  execute format($f$
    create or replace function public.kick_relay_watch()
    returns void
    language plpgsql
    security definer
    set search_path to ''
    as $body$
    begin
      perform net.http_post(
        url := 'https://mkaddhcjneilvwqethjo.supabase.co/functions/v1/cron-relay-watch',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'apikey', %L,
          'Authorization', 'Bearer ' || %L,
          'x-cron-secret', %L
        ),
        body := jsonb_build_object('source', 'pg_cron', 'fired_at', now())
      );
    end;
    $body$;
  $f$, v_anon, v_anon, v_secret);
end
$do$;

revoke all on function public.kick_relay_watch() from public, anon, authenticated;

do $$
begin
  perform cron.unschedule(jobid) from cron.job where jobname = 'linky-relay-watch';
exception when others then null;
end $$;

select cron.schedule('linky-relay-watch', '2-59/5 * * * *', 'select public.kick_relay_watch();');

notify pgrst, 'reload schema';
