-- resolve_dispute : gardes DON / ESPECES rendues ATTEIGNABLES (2026-12-23).
--
-- Constat (console admin, LK-2026-10224, commande en especes en litige) : les
-- gardes GIFT_ORDER / COD_ORDER avaient ete collees DANS les blocs
-- « if not found then raise 'order_not_found' » — apres le raise, donc jamais
-- executees. Le remboursement est parti du sequestre POOLE (l'argent des autres
-- acheteurs) et n'a ete arrete que par INSUFFICIENT_FUNDS sur le solde global.
--
-- Correctif, ecrit a partir de pg_get_functiondef (corps live, pas le depot) :
--  1. les deux blocs morts retires ;
--  2. garde DON apres le verrou ;
--  3. ESPECES : le litige se clot SANS ecriture au grand livre (acheteur
--     gagnant -> cancelled, vendeur gagnant -> released) ;
--  4. controle par commande order_escrow_balance = total_minor, comme
--     refund_order_to_buyer et admin_force_resolve_order.
--
-- Repetition a blanc (bloc DO avorte) : T1 especes -> cancelled, 0 ecriture ;
-- T2 sequestre <> total -> escrow_mismatch ; T3 normal -> refunded, 4 lignes
-- (2 virements) ; T4 especes deja close -> invalid_status.
-- ⚠ Appliquer en instruction de PREMIER niveau (pas dans un DO/execute :
-- les accents y seraient corrompus).

CREATE OR REPLACE FUNCTION public.resolve_dispute(p_order_id uuid, p_admin_id uuid, p_outcome text, p_reason text DEFAULT NULL::text, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_order               record;
  v_before              jsonb;
  v_after               jsonb;
  v_new_status          text;
  v_buyer_wallet_id     uuid;
  v_seller_wallet_id    uuid;
  v_escrow_wallet_id    uuid;
  v_platform_wallet_id  uuid;
  v_event               jsonb;
  v_now                 timestamptz := now();
  v_buyer_id            uuid;
  v_seller_id           uuid;
  v_method              text;
  v_held                bigint;
begin
  -- Guard: admin?
  perform public.assert_admin(p_admin_id);

  -- Guard: outcome valid?
  if p_outcome not in ('refund', 'release') then
    raise exception 'invalid_outcome'
      using errcode = '22023', detail = 'expected refund or release';
  end if;

  -- Phase V.4 — self-deal guard. Cheap pre-read so we can fail fast
  -- BEFORE locking the order row (locks held across a self-deal abort
  -- would still complete the assertion, but a no-lock fast-fail is
  -- friendlier to concurrent legitimate resolutions).
  select buyer_id, seller_id into v_buyer_id, v_seller_id
    from public.orders
    where id = p_order_id;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0002';
  end if;
  if p_admin_id = v_buyer_id or p_admin_id = v_seller_id then
    raise exception 'self_deal_forbidden' using errcode = 'P0001';
  end if;

  -- Lock the order
  select id, buyer_id, seller_id, amount_minor, fees_minor, delivery_fee_minor, total_minor, status, events
    into v_order
    from public.orders
    where id = p_order_id
    for update;

  if not found then
    raise exception 'order_not_found' using errcode = 'P0002';
  end if;

  if v_order.status <> 'disputed' then
    raise exception 'invalid_status'
      using errcode = '22023', detail = 'order must be in disputed status, got ' || v_order.status;
  end if;

  -- 2026-12-23 — LES GARDES DON / ESPECES ETAIENT DU CODE MORT : elles avaient
  -- ete collees DANS les blocs « if not found then raise … », apres le raise.
  -- Un litige en especes partait donc rembourser depuis le sequestre POOLE,
  -- c'est-a-dire avec l'argent des AUTRES acheteurs ; seul un solde global
  -- insuffisant l'a arrete (LK-2026-10224). Elles sont ici, apres le verrou.
  select payment_method into v_method from public.orders where id = p_order_id;

  -- DON : rien n'a jamais ete depose au sequestre ; seule cloture valable :
  -- confirm_gift_order_receipt.
  if v_method = 'gift' then
    raise exception 'GIFT_ORDER';
  end if;

  -- ESPECES : Linky ne detient RIEN sur cette commande. Le litige se clot donc
  -- SANS AUCUNE ECRITURE au grand livre : acheteur gagnant = commande annulee
  -- (il n'a rien paye, les billets passent a la remise) ; vendeur gagnant =
  -- commande cloturee comme remise.
  if v_method = 'cod' then
    v_new_status := case when p_outcome = 'refund' then 'cancelled' else 'released' end;
    select to_jsonb(o.*) into v_before from public.orders o where o.id = p_order_id;
    v_event := jsonb_build_object(
      'at',       v_now,
      'label',    'Litige résolu',
      'kind',     'dispute_resolved',
      'outcome',  p_outcome,
      'cod',      true,
      'admin_id', p_admin_id,
      'reason',   nullif(p_reason, ''),
      'note',     nullif(p_note, '')
    );
    update public.orders
      set status = v_new_status,
          events = v_order.events || jsonb_build_array(v_event),
          updated_at = v_now
      where id = v_order.id;
    if p_outcome = 'refund' then
      update public.deliveries
         set status = 'cancelled', updated_at = v_now
       where order_id = v_order.id and status in ('unassigned', 'assigned');
    end if;
    select to_jsonb(o.*) into v_after from public.orders o where o.id = p_order_id;
    insert into public.admin_actions (
      admin_id, target_type, target_id, action, reason, metadata,
      before_snapshot, after_snapshot
    ) values (
      p_admin_id, 'order', p_order_id, 'dispute.resolve', nullif(p_reason, ''),
      jsonb_build_object('outcome', p_outcome, 'note', nullif(p_note, ''), 'cod', true),
      v_before, v_after
    );
    return;
  end if;

  -- CE QUE CETTE COMMANDE A DEPOSE, pas le solde global du sequestre poole :
  -- meme controle que refund_order_to_buyer et admin_force_resolve_order.
  v_held := public.order_escrow_balance(p_order_id);
  if v_held <> v_order.total_minor then
    raise exception 'escrow_mismatch'
      using errcode = 'P0001',
            detail = 'sequestre ' || v_held || ' pour un total de ' || v_order.total_minor;
  end if;

  -- Snapshot avant mutation (full row so audit replays bit-for-bit).
  select to_jsonb(o.*) into v_before
    from public.orders o
    where o.id = p_order_id;

  -- Resolve wallet ids common to both branches.
  select id into v_escrow_wallet_id
    from public.wallets
    where user_id = '00000000-0000-0000-0000-000000000001' and currency = 'GNF';

  if p_outcome = 'refund' then
    v_new_status := 'refunded';

    insert into public.wallets (user_id, kind, currency)
      values (v_order.buyer_id, 'seller', 'GNF')
      on conflict (user_id, kind, currency) do nothing;

    select id into v_buyer_wallet_id
      from public.wallets
      where user_id = v_order.buyer_id and kind = 'seller' and currency = 'GNF';

    perform public.post_transfer(
      v_escrow_wallet_id, v_buyer_wallet_id, v_order.amount_minor,
      'order_refund', v_order.id
    );
    perform public.post_transfer(
      v_escrow_wallet_id, v_buyer_wallet_id, v_order.fees_minor + coalesce(v_order.delivery_fee_minor, 0),
      'order_fee_refund', v_order.id
    );

  else
    v_new_status := 'released';

    insert into public.wallets (user_id, kind, currency)
      values (v_order.seller_id, 'seller', 'GNF')
      on conflict (user_id, kind, currency) do nothing;

    select id into v_seller_wallet_id
      from public.wallets
      where user_id = v_order.seller_id and kind = 'seller' and currency = 'GNF';

    select id into v_platform_wallet_id
      from public.wallets
      where user_id = '00000000-0000-0000-0000-000000000002' and currency = 'GNF';

    perform public.post_transfer(
      v_escrow_wallet_id, v_seller_wallet_id, v_order.amount_minor,
      'order_release', v_order.id
    );
    perform public.post_transfer(
      v_escrow_wallet_id, v_platform_wallet_id, v_order.fees_minor + coalesce(v_order.delivery_fee_minor, 0),
      'order_platform_fee', v_order.id
    );
  end if;

  v_event := jsonb_build_object(
    'at',       v_now,
    'label',    'Litige résolu',
    'kind',     'dispute_resolved',
    'outcome',  p_outcome,
    'admin_id', p_admin_id,
    'reason',   nullif(p_reason, ''),
    'note',     nullif(p_note, '')
  );

  update public.orders
    set status = v_new_status,
        events = v_order.events || jsonb_build_array(v_event),
        updated_at = v_now
    where id = v_order.id;

  select to_jsonb(o.*) into v_after
    from public.orders o
    where o.id = p_order_id;

  insert into public.admin_actions (
    admin_id, target_type, target_id, action, reason, metadata,
    before_snapshot, after_snapshot
  ) values (
    p_admin_id,
    'order',
    p_order_id,
    'dispute.resolve',
    nullif(p_reason, ''),
    jsonb_build_object('outcome', p_outcome, 'note', nullif(p_note, '')),
    v_before,
    v_after
  );
end;
$function$;
