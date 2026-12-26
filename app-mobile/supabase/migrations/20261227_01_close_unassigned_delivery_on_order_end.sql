-- COURSES ORPHELINES (2026-12-27)
--
-- Une commande « livraison a domicile » nait avec sa course 'unassigned'
-- (trg_create_delivery_for_new_order). Quand la commande meurt avant tout
-- livreur, la course restait 'unassigned' pour toujours :
--   - paiement expire / echoue : process_intent_outcome annule la commande
--     sans toucher a la course (84 cas, aout -> octobre 2026) ;
--   - remise confirmee par le vendeur sans livreur : commande 'released',
--     course toujours 'unassigned' (2 cas).
-- Invisibles dans les apps (les listes filtrent sur le statut de la
-- commande), mais du bruit dans toute requete sur les courses.
--
-- On ne touche PAS aux fonctions d'argent (process_intent_outcome & co) : un
-- declencheur sur le statut de la commande ferme la course orpheline, quel
-- que soit le chemin qui a termine la commande. Seules les courses
-- 'unassigned' sont fermees : une course deja confiee a un livreur reste
-- l'affaire des chemins qui la gerent deja (annulation acheteur,
-- remboursement, livraison). Aucun effet d'argent : le livreur n'est paye que
-- sur une course 'delivered'.

create or replace function public.close_unassigned_delivery_on_order_end()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  update public.deliveries
     set status = 'cancelled', updated_at = now()
   where order_id = new.id
     and status = 'unassigned';
  return null;
end;
$$;

revoke all on function public.close_unassigned_delivery_on_order_end() from public, anon, authenticated;

drop trigger if exists trg_close_unassigned_delivery_on_order_end on public.orders;
create trigger trg_close_unassigned_delivery_on_order_end
  after update of status on public.orders
  for each row
  when (new.status in ('cancelled', 'refunded', 'released') and old.status is distinct from new.status)
  execute function public.close_unassigned_delivery_on_order_end();

-- Rattrapage unique : les courses deja orphelines.
update public.deliveries d
   set status = 'cancelled', updated_at = now()
  from public.orders o
 where o.id = d.order_id
   and d.status = 'unassigned'
   and o.status in ('cancelled', 'refunded', 'released');
