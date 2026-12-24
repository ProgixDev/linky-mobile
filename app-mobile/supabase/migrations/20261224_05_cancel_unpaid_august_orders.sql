-- Menage ponctuel (2026-12-24) : 22 commandes restees 'placed' depuis aout.
-- Paiement en ligne jamais finalise, AUCUNE intention de paiement, stock non
-- pris (stock_taken = false). Elles datent d'avant la fenetre de paiement de
-- 20 min, qui ferme ce cas depuis (aucune commande 'placed' apres le 25 aout).
-- Elles s'affichaient « EN COURS » pour toujours dans « Mes commandes ».
--
-- Aucun argent (rien au sequestre, aucune intention), aucun stock (le
-- declencheur de restitution ne fait rien quand stock_taken est faux). La
-- livraison 'unassigned' creee a l'insertion est fermee avec la commande.
-- Corps ASCII, accents par chr() : il passe aussi par execute en repetition.
with targets as (
  select o.id
    from public.orders o
   where o.status = 'placed'
     and coalesce(o.payment_method, '') not in ('cod', 'gift')
     and o.created_at < timestamptz '2026-09-01 00:00:00+00'
     and o.stock_taken = false
     and not exists (select 1 from public.payment_intents pi
                      where pi.order_id = o.id
                         or (o.batch_id is not null and pi.batch_id = o.batch_id))
     and public.order_escrow_balance(o.id) = 0
),
upd as (
  update public.orders o
     set status = 'cancelled',
         events = o.events || jsonb_build_array(jsonb_build_object(
           'at', now(),
           'label', 'Annul' || chr(233) || 'e ' || chr(8212) || ' paiement jamais finalis' || chr(233),
           'kind', 'unpaid_expired')),
         updated_at = now()
    from targets t
   where o.id = t.id
  returning o.id
)
update public.deliveries d
   set status = 'cancelled', updated_at = now()
  from upd
 where d.order_id = upd.id
   and d.status = 'unassigned';
