-- 2026-12-24 - Commandes payees a la livraison abandonnees.
--   1. orders.cod_notice_at : marqueur du rappel de la veille.
--   2. admin_force_resolve_order : branche ESPECES (cloture sans ecriture) --
--      corps repris de pg_get_functiondef (prod), un bloc ajoute.
--   3. expire_stale_cod_orders() : annule apres 7 jours sans livraison engagee,
--      rappel a J-1 ; le declencheur existant rend le stock.
--   4. Droits : service_role/postgres seuls. 5. pg_cron chaque nuit.
-- Appliquer en instruction de premier niveau (accents dans les avis).

alter table public.orders add column if not exists cod_notice_at timestamptz;

CREATE OR REPLACE FUNCTION public.admin_force_resolve_order(p_order_id uuid, p_admin_id uuid, p_outcome text, p_reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_order              record;
  v_before             jsonb;
  v_after              jsonb;
  v_escrow_wallet      uuid;
  v_seller_wallet      uuid;
  v_platform_wallet    uuid;
  v_now                timestamptz := now();
  v_held               bigint;
begin
  perform public.assert_admin(p_admin_id);

  if p_outcome not in ('refund', 'release') then
    raise exception 'invalid_outcome'
      using errcode = '22023', detail = 'attendu refund ou release';
  end if;

  if coalesce(nullif(btrim(p_reason), ''), '') = '' then
    -- Un motif est exige : c'est un geste hors du cours normal, il doit rester
    -- explicable des mois plus tard a qui relit admin_actions.
    raise exception 'reason_required' using errcode = '22023';
  end if;

  select id, reference, buyer_id, seller_id, amount_minor, fees_minor,
         delivery_fee_minor, total_minor, status, events
    into v_order
    from public.orders
   where id = p_order_id
     for update;

  if not found then
    raise exception 'order_not_found' using errcode = 'P0002';
  -- DON : cette commande n'a JAMAIS rien depose au sequestre, qui est POOLE.
  -- Toute sortie d'argent ici prendrait celui des AUTRES acheteurs. La seule
  -- cloture valable est confirm_gift_order_receipt, qui n'ecrit aucune ligne
  -- au grand livre.
  if (select payment_method from public.orders where id = p_order_id) = 'gift' then
    raise exception 'GIFT_ORDER';
  end if;
  end if;

  -- Meme garde d'auto-traitement que resolve_dispute : un administrateur ne
  -- tranche pas une affaire ou il est partie.
  if p_admin_id = v_order.buyer_id or p_admin_id = v_order.seller_id then
    raise exception 'self_deal_forbidden' using errcode = 'P0001';
  end if;

  if v_order.status = 'disputed' then
    raise exception 'use_resolve_dispute'
      using errcode = '22023',
            detail = 'commande en litige : passer par resolve_dispute';
  end if;

  if v_order.status not in ('paid', 'preparing', 'delivered') then
    raise exception 'invalid_status'
      using errcode = '22023',
            detail = 'deblocable depuis paid/preparing/delivered, recu ' || v_order.status;
  end if;

  -- ESPECES (2026-12-24). Linky ne detient RIEN sur une commande payee a la
  -- livraison : refund_order_to_buyer et la liberation leveraient
  -- escrow_mismatch, et la commande n'avait AUCUNE issue (seul un litige de
  -- l'acheteur la debloquait) -- son stock restait retenu. Meme regle que la
  -- branche especes de resolve_dispute : cloture SANS AUCUNE ECRITURE au
  -- grand livre. refund = annulee (le declencheur rend le stock, la course
  -- non commencee est annulee) ; release = cloturee comme remise.
  if (select payment_method from public.orders where id = p_order_id) = 'cod' then
    select to_jsonb(o.*) into v_before from public.orders o where o.id = p_order_id;

    update public.orders
       set status = case when p_outcome = 'refund' then 'cancelled' else 'released' end,
           events = v_order.events || jsonb_build_array(jsonb_build_object(
             'at', v_now,
             'label', case when p_outcome = 'refund'
                           then 'Commande annulée par un administrateur'
                           else 'Commande clôturée par un administrateur' end,
             'kind', case when p_outcome = 'refund' then 'admin_force_refund' else 'admin_force_release' end,
             'cod', true,
             'admin_id', p_admin_id,
             'reason', p_reason)),
           updated_at = v_now
     where id = p_order_id;

    if p_outcome = 'refund' then
      update public.deliveries
         set status = 'cancelled', updated_at = v_now
       where order_id = p_order_id and status in ('unassigned', 'assigned');

      insert into public.notifications
        (user_id, category, title, body, icon_hint, deeplink, ref_type, ref_id, app)
      values
        (v_order.buyer_id, 'order', 'Commande annulée',
         'La commande ' || v_order.reference || ' a été annulée par le support Linky. Tu n''as rien à payer.',
         'info', '/order/' || v_order.id::text, 'order', v_order.id, 'marketplace'),
        (v_order.seller_id, 'order', 'Commande annulée',
         'La commande ' || v_order.reference || ' a été annulée par le support Linky. L''article est remis en stock.',
         'info', '/seller/orders/' || v_order.id::text, 'order', v_order.id, 'marketplace');
    else
      insert into public.notifications
        (user_id, category, title, body, icon_hint, deeplink, ref_type, ref_id, app)
      values
        (v_order.buyer_id, 'order', 'Commande clôturée',
         'La commande ' || v_order.reference || ' a été clôturée par le support Linky.',
         'info', '/order/' || v_order.id::text, 'order', v_order.id, 'marketplace'),
        (v_order.seller_id, 'order', 'Commande clôturée',
         'La commande ' || v_order.reference || ' (payée en espèces) a été clôturée par le support Linky.',
         'check', '/seller/orders/' || v_order.id::text, 'order', v_order.id, 'marketplace');
    end if;

    select to_jsonb(o.*) into v_after from public.orders o where o.id = p_order_id;
    insert into public.admin_actions (
      admin_id, target_type, target_id, action, reason, metadata,
      before_snapshot, after_snapshot
    ) values (
      p_admin_id, 'order', p_order_id, 'order.force_resolve', p_reason,
      jsonb_build_object('outcome', p_outcome, 'from_status', v_order.status, 'cod', true),
      v_before, v_after
    );
    return;
  end if;

  select to_jsonb(o.*) into v_before from public.orders o where o.id = p_order_id;

  if p_outcome = 'refund' then
    -- Meme chemin que le balayage automatique, a un detail pres :
    -- auto_refunded_at reste nul. Ce compteur mesure les remboursements
    -- OBTENUS PAR LE SILENCE ; un geste d'administrateur n'en est pas un et ne
    -- doit pas rapprocher l'acheteur de la revue manuelle.
    perform public.refund_order_to_buyer(
      p_order_id,
      'Remboursement décidé par un administrateur',
      'admin_force_refund',
      false
    );
  else
    select id into v_escrow_wallet
      from public.wallets
     where user_id = '00000000-0000-0000-0000-000000000001' and currency = 'GNF';

    select id into v_platform_wallet
      from public.wallets
     where user_id = '00000000-0000-0000-0000-000000000002' and currency = 'GNF';

    insert into public.wallets (user_id, kind, currency)
      values (v_order.seller_id, 'seller', 'GNF')
      on conflict (user_id, kind, currency) do nothing;

    select id into v_seller_wallet
      from public.wallets
     where user_id = v_order.seller_id and kind = 'seller' and currency = 'GNF';

    -- Le sequestre detient-il REELLEMENT l'argent de CETTE commande ?
    --
    -- post_transfer ne verifie que le solde GLOBAL du portefeuille de
    -- sequestre, ou toutes les commandes sont melangees. Sans ce controle, une
    -- liberation sur une commande dont le sequestre est vide paierait son
    -- vendeur avec l'argent d'une AUTRE commande, et le trou n'apparaitrait
    -- qu'au moment ou la victime reclamerait le sien.
    --
    -- C'est le pire endroit possible pour l'oublier : ce levier sert justement
    -- aux commandes anormales — celles que le balayage nocturne refuse de
    -- toucher PARCE QUE leurs comptes ne tombent pas juste.
    --
    -- La branche remboursement avait deja cette garde (dans
    -- refund_order_to_buyer) ; la branche liberation ne l'avait pas. Les deux
    -- sorties d'argent sont maintenant symetriques.
    v_held := public.order_escrow_balance(p_order_id);
    if v_held <> v_order.total_minor then
      raise exception 'escrow_mismatch'
        using errcode = 'P0001',
              detail = 'sequestre ' || v_held || ' pour un total de ' || v_order.total_minor;
    end if;

    perform public.post_transfer(
      v_escrow_wallet, v_seller_wallet, v_order.amount_minor,
      'order_release', v_order.id
    );
    perform public.post_transfer(
      v_escrow_wallet, v_platform_wallet,
      v_order.fees_minor + coalesce(v_order.delivery_fee_minor, 0),
      'order_platform_fee', v_order.id
    );

    update public.orders
       set status = 'released',
           events = v_order.events || jsonb_build_array(jsonb_build_object(
             'at', v_now,
             'label', 'Fonds libérés par un administrateur',
             'kind', 'admin_force_release',
             'admin_id', p_admin_id,
             'reason', p_reason)),
           updated_at = v_now
     where id = p_order_id;

    insert into public.notifications
      (user_id, category, title, body, icon_hint, deeplink, ref_type, ref_id, app)
    values
      (v_order.seller_id, 'order', 'Fonds libérés',
       'Le montant de la commande ' || v_order.reference || ' a été versé sur ton solde Linky.',
       'check', '/seller/orders/' || v_order.id::text, 'order', v_order.id, 'marketplace'),
      (v_order.buyer_id, 'order', 'Commande clôturée',
       'La commande ' || v_order.reference || ' a été clôturée par le support Linky.',
       'info', '/order/' || v_order.id::text, 'order', v_order.id, 'marketplace');
  end if;

  select to_jsonb(o.*) into v_after from public.orders o where o.id = p_order_id;

  insert into public.admin_actions (
    admin_id, target_type, target_id, action, reason, metadata,
    before_snapshot, after_snapshot
  ) values (
    p_admin_id, 'order', p_order_id, 'order.force_resolve', p_reason,
    jsonb_build_object('outcome', p_outcome, 'from_status', v_order.status),
    v_before, v_after
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.expire_stale_cod_orders()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
-- Commandes PAYEES A LA LIVRAISON jamais livrees (2026-12-24).
--
-- Une commande en especes retient son stock des sa creation et Linky ne
-- detient rien dessus : aucun balayage ne la touchait (expire_stale_escrows
-- exclut 'cod'), et elle bloquait l'article pour toujours. Passe le delai sans
-- qu'aucun livreur ne soit parti, elle est ANNULEE : aucune ecriture au grand
-- livre, le declencheur trg_restore_stock_on_order_cancel rend le stock, la
-- course non commencee est annulee, l'acheteur et le vendeur sont prevenus.
-- La veille, un rappel aux deux.
--
-- Ecartees (un humain tranche depuis la console, admin_force_resolve_order) :
-- livraison engagee ou revenue (in_transit / delivered / failed), et toute
-- commande 'delivered' (les billets ont pu changer de main).
declare
  v_enabled   boolean;
  v_days      int;
  v_ndays     int;
  v_now       timestamptz := now();
  r           record;
  v_deadline  timestamptz;
  v_status    text;
  v_dstatus   text;
  v_lines     jsonb := '[]'::jsonb;
  v_cancelled int := 0;
  v_notices   int := 0;
  v_would     int := 0;
  v_seen      int := 0;
begin
  v_enabled := coalesce((public.platform_setting('cod_auto_cancel_enabled', 'true'::jsonb) #>> '{}')::boolean, true);
  v_days    := coalesce((public.platform_setting('cod_auto_cancel_days', '7'::jsonb) #>> '{}')::int, 7);
  v_ndays   := coalesce((public.platform_setting('cod_notice_days', '6'::jsonb) #>> '{}')::int, 6);

  for r in
    select o.id, o.reference, o.buyer_id, o.seller_id, o.created_at, o.cod_notice_at,
           (select d.status from public.deliveries d where d.order_id = o.id limit 1) as delivery_status
      from public.orders o
     where o.payment_method = 'cod'
       and o.status in ('placed', 'paid', 'preparing')
     order by o.created_at asc
  loop
    v_seen := v_seen + 1;
    v_deadline := r.created_at + make_interval(days => v_days);

    if r.delivery_status in ('in_transit', 'delivered', 'failed') then
      v_lines := v_lines || jsonb_build_array(jsonb_build_object(
        'commande', r.reference, 'decision', 'ecartee',
        'raison', 'livraison engagee (' || r.delivery_status || ')', 'echeance', v_deadline));
      continue;
    end if;

    if v_now < v_deadline then
      if v_enabled and r.cod_notice_at is null
         and v_now >= r.created_at + make_interval(days => v_ndays) then
        insert into public.notifications
          (user_id, category, title, body, icon_hint, deeplink, ref_type, ref_id, app)
        values
          (r.buyer_id, 'order', 'Commande pas encore livrée',
           'La commande ' || r.reference || ' n''est pas encore livrée. Sans livraison d''ici demain, elle sera annulée automatiquement. Tu n''as rien payé.',
           'info', '/order/' || r.id::text, 'order', r.id, 'marketplace'),
          (r.seller_id, 'order', 'Commande à livrer avant demain',
           'La commande ' || r.reference || ' (paiement à la livraison) n''est toujours pas partie. Sans livraison d''ici demain, elle sera annulée et l''article remis en stock.',
           'info', '/seller/orders/' || r.id::text, 'order', r.id, 'marketplace');
        update public.orders set cod_notice_at = v_now where id = r.id;
        v_notices := v_notices + 1;
        v_lines := v_lines || jsonb_build_array(jsonb_build_object(
          'commande', r.reference, 'decision', 'rappel envoye', 'echeance', v_deadline));
      else
        v_lines := v_lines || jsonb_build_array(jsonb_build_object(
          'commande', r.reference, 'decision', 'en cours', 'echeance', v_deadline));
      end if;
      continue;
    end if;

    if not v_enabled then
      v_would := v_would + 1;
      v_lines := v_lines || jsonb_build_array(jsonb_build_object(
        'commande', r.reference, 'decision', 'SERAIT ANNULEE', 'echeance', v_deadline));
      continue;
    end if;

    -- Chaque annulation dans son propre bloc : une ligne abimee ne doit pas
    -- geler tout le balayage, chaque nuit, sans bruit.
    begin
      -- Reverifier SOUS VERROU : l'acheteur a pu confirmer la remise, ou un
      -- livreur partir, entre la lecture de la boucle et maintenant.
      select status into v_status from public.orders where id = r.id for update;
      select status into v_dstatus from public.deliveries where order_id = r.id limit 1 for update;
      if v_status not in ('placed', 'paid', 'preparing') then
        v_lines := v_lines || jsonb_build_array(jsonb_build_object(
          'commande', r.reference, 'decision', 'ecartee', 'raison', 'statut change (' || v_status || ')'));
        continue;
      end if;
      if v_dstatus in ('in_transit', 'delivered', 'failed') then
        v_lines := v_lines || jsonb_build_array(jsonb_build_object(
          'commande', r.reference, 'decision', 'ecartee', 'raison', 'livraison engagee (' || v_dstatus || ')'));
        continue;
      end if;

      update public.orders
         set status = 'cancelled',
             events = coalesce(events, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
               'at', v_now,
               'label', 'Annulée automatiquement — non livrée sous ' || v_days || ' jours',
               'kind', 'cod_auto_cancel',
               'cod', true)),
             updated_at = v_now
       where id = r.id;

      update public.deliveries
         set status = 'cancelled', updated_at = v_now
       where order_id = r.id and status in ('unassigned', 'assigned');

      insert into public.notifications
        (user_id, category, title, body, icon_hint, deeplink, ref_type, ref_id, app)
      values
        (r.buyer_id, 'order', 'Commande annulée',
         'La commande ' || r.reference || ' n''a pas été livrée sous ' || v_days || ' jours : elle est annulée. Tu n''as rien à payer.',
         'info', '/order/' || r.id::text, 'order', r.id, 'marketplace'),
        (r.seller_id, 'order', 'Commande annulée',
         'La commande ' || r.reference || ' n''a pas été livrée sous ' || v_days || ' jours : elle est annulée et l''article est remis en stock.',
         'info', '/seller/orders/' || r.id::text, 'order', r.id, 'marketplace');

      v_cancelled := v_cancelled + 1;
      v_lines := v_lines || jsonb_build_array(jsonb_build_object(
        'commande', r.reference, 'decision', 'annulee'));
    exception when others then
      v_lines := v_lines || jsonb_build_array(jsonb_build_object(
        'commande', r.reference, 'decision', 'echec', 'erreur', sqlerrm));
    end;
  end loop;

  return jsonb_build_object(
    'a', v_now,
    'actif', v_enabled,
    'delai_jours', v_days,
    'examinees', v_seen,
    'annulees', v_cancelled,
    'rappels', v_notices,
    'seraient_annulees', v_would,
    'detail', v_lines
  );
end;
$function$;

revoke all on function public.expire_stale_cod_orders() from public, anon, authenticated;
grant execute on function public.expire_stale_cod_orders() to service_role;

select cron.schedule('linky-expire-cod-orders', '47 4 * * *', 'select public.expire_stale_cod_orders();');
