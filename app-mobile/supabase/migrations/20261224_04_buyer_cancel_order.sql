-- L'ACHETEUR annule sa commande tant que la remise n'a pas commence
-- (client 2026-12-24, message vocal : « tu as le droit d'annuler la commande
-- tant que la commande n'est pas en cours de livraison »).
--
-- Fenetre = l'etape « En cours de preparation » du suivi :
--   * paiement en ligne : statut 'paid' (le vendeur n'a pas encore marque
--     l'envoi / la mise a disposition, qui passe la commande en 'preparing') ;
--   * especes / don : 'placed' ou 'paid' (rien n'est au sequestre) ;
--   * ET aucune livraison deja prise en main : in_transit, delivered ou failed
--     ferment la porte. Une livraison seulement 'assigned' (le livreur n'a pas
--     encore recupere le colis) est annulee avec la commande.
--
-- L'argent ne passe QUE par refund_order_to_buyer, le coeur de remboursement
-- deja eprouve (balayage nocturne, bouton « Debloquer ») : sequestre ->
-- solde Linky de l'acheteur, article + commission + frais de livraison, stock
-- restitue, livraison ouverte annulee. Cette fonction n'ecrit AUCUNE ligne de
-- grand livre elle-meme. Especes et don : aucun argent n'a jamais ete depose au
-- sequestre (qui est POOLE), donc aucune sortie : statut 'cancelled', le
-- declencheur restitue le stock.
--
-- Verrous : la commande (FOR UPDATE) puis ses livraisons (FOR UPDATE). Une
-- prise en charge concurrente du livreur (livreur-mark-pickup, UPDATE garde sur
-- status='assigned') passe soit avant — on voit in_transit et on refuse — soit
-- apres — elle trouve 'cancelled' et echoue.
--
-- Les avis : le coeur ecrit « Commande remboursee » aux deux parties ; on les
-- retire (meme transaction, meme now()) et la fonction edge buyer-cancel-order
-- ecrit les bons avis ET pousse sur les telephones, vendeur et livreur compris.
-- Corps en ASCII (accents par chr()) : il passe aussi par execute dans la
-- repetition a blanc, qui abime les caracteres non ASCII.
create or replace function public.buyer_cancel_order(p_order_id uuid, p_buyer_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_order     record;
  v_now       timestamptz := now();
  v_no_money  boolean;
  v_livreurs  uuid[];
  v_status    text;
begin
  select id, reference, buyer_id, seller_id, status, payment_method, total_minor, events
    into v_order
    from public.orders
   where id = p_order_id
     for update;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0002';
  end if;
  if v_order.buyer_id is distinct from p_buyer_id then
    raise exception 'not_order_buyer' using errcode = '42501';
  end if;

  -- La remise a commence cote vendeur : plus d'annulation.
  if v_order.status in ('preparing', 'delivered') then
    raise exception 'handoff_started' using errcode = '22023', detail = 'statut ' || v_order.status;
  end if;

  perform 1 from public.deliveries where order_id = p_order_id for update;
  if exists (select 1 from public.deliveries
              where order_id = p_order_id and status in ('in_transit', 'delivered', 'failed')) then
    raise exception 'handoff_started' using errcode = '22023', detail = 'livraison en cours';
  end if;

  v_no_money := coalesce(v_order.payment_method, '') in ('cod', 'gift');
  if v_no_money then
    if v_order.status not in ('placed', 'paid') then
      raise exception 'invalid_status' using errcode = '22023', detail = 'recu ' || v_order.status;
    end if;
  elsif v_order.status <> 'paid' then
    raise exception 'invalid_status' using errcode = '22023', detail = 'recu ' || v_order.status;
  end if;

  select coalesce(array_agg(distinct livreur_id), '{}')
    into v_livreurs
    from public.deliveries
   where order_id = p_order_id and status = 'assigned' and livreur_id is not null;

  if v_no_money then
    update public.orders
       set status = 'cancelled',
           events = v_order.events || jsonb_build_array(jsonb_build_object(
             'at', v_now, 'label', 'Annul' || chr(233) || 'e par l''acheteur', 'kind', 'buyer_cancel')),
           updated_at = v_now
     where id = p_order_id;
    update public.deliveries
       set status = 'cancelled', updated_at = v_now
     where order_id = p_order_id and status in ('unassigned', 'assigned');
    v_status := 'cancelled';
  else
    perform public.refund_order_to_buyer(
      p_order_id, 'Annul' || chr(233) || 'e par l''acheteur ' || chr(8212) || ' rembours' || chr(233) || 'e',
      'buyer_cancel', false);
    delete from public.notifications
     where ref_type = 'order' and ref_id = p_order_id
       and created_at = v_now and title = 'Commande rembours' || chr(233) || 'e';
    v_status := 'refunded';
  end if;

  return jsonb_build_object(
    'order_id', p_order_id,
    'reference', v_order.reference,
    'seller_id', v_order.seller_id,
    'status', v_status,
    'refunded_minor', case when v_no_money then 0 else v_order.total_minor end,
    'livreur_ids', to_jsonb(v_livreurs));
end;
$function$;

revoke all on function public.buyer_cancel_order(uuid, uuid) from public, anon, authenticated;
grant execute on function public.buyer_cancel_order(uuid, uuid) to service_role;
notify pgrst, 'reload schema';
