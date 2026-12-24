-- 2026-12-24 - process_withdrawal('rejected') refuse une demande dont le
-- virement est reserve (manuel ou Lengopay), sauf echec Lengopay prouve.
-- Corps repris de pg_get_functiondef (prod), UNE garde ajoutee. ASCII seul.
-- CREATE OR REPLACE conserve les droits (service_role seul) : verifie apres.
CREATE OR REPLACE FUNCTION public.process_withdrawal(p_request_id uuid, p_admin_id uuid, p_outcome text, p_reason text DEFAULT NULL::text)
 RETURNS SETOF withdrawal_requests
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_req       record;
  v_before    jsonb;
  v_after     jsonb;
  v_wallet_id uuid;
  v_balance   bigint;
  v_now       timestamptz := now();
begin
  perform public.assert_admin(p_admin_id);

  if p_outcome not in ('paid', 'rejected') then
    raise exception 'invalid_outcome'
      using errcode = '22023', detail = 'expected paid or rejected';
  end if;
  if p_outcome = 'rejected' and nullif(p_reason, '') is null then
    raise exception 'reason_required' using errcode = '22023';
  end if;

  -- Lock the request ; two admins clicking at once serialize here.
  select * into v_req
    from public.withdrawal_requests
    where id = p_request_id
    for update;
  if not found then
    raise exception 'request_not_found' using errcode = 'P0002';
  end if;
  if v_req.status not in ('pending', 'approved') then
    raise exception 'request_closed'
      using errcode = '22023', detail = 'request is ' || v_req.status;
  end if;

  -- REJET D'UNE DEMANDE RESERVEE (2026-12-24). Rejeter rend les fonds au
  -- vendeur. Si un virement est reserve (manuel en cours, ou Lengopay
  -- parti / en attente / non rattache), l'argent peut deja etre sur son
  -- telephone : il toucherait deux fois. La console le cachait deja ; c'est
  -- desormais le serveur qui refuse.
  --   * reservation manuelle  -> la relacher d'abord ("Relacher")
  --   * Lengopay en vol       -> attendre leur rappel, ou "Marquer paye"
  --   * Lengopay FAILED       -> rejet permis : 'FAILED' n'est ecrit que par
  --     le rappel verifie aupres de Lengopay ou par leur reponse directe,
  --     toujours avec un pay_id.
  if p_outcome = 'rejected'
     and v_req.payout_claimed_at is not null
     and not (v_req.payout_status = 'FAILED' and v_req.payout_pay_id is not null) then
    raise exception 'payout_in_progress'
      using errcode = '22023',
            detail = 'payout reserved (status ' || coalesce(v_req.payout_status, 'none') || ')';
  end if;

  v_before := to_jsonb(v_req);

  if p_outcome = 'paid' and v_req.status = 'pending' then
    -- Balance is re-checked NOW (payout time), not at request time - funds
    -- were never held, the seller may have spent them since.
    select id into v_wallet_id
      from public.wallets
      where user_id = v_req.user_id and kind = v_req.wallet_kind and currency = v_req.currency
      for update;
    if v_wallet_id is null then
      -- No wallet = nothing was ever credited ; cannot cover the payout.
      raise exception 'insufficient_funds'
        using errcode = '22023', detail = 'no wallet for currency ' || v_req.currency;
    end if;

    v_balance := coalesce(
      (select balance_after from public.ledger_entries
         where wallet_id = v_wallet_id
         order by created_at desc, id desc limit 1), 0);
    if v_balance < v_req.amount_minor then
      raise exception 'insufficient_funds'
        using errcode = '22023',
              detail = format('balance %s < amount %s', v_balance, v_req.amount_minor);
    end if;

    -- EXTERNAL EXIT : one-sided debit, mirror image of confirm_topup's
    -- one-sided credit. Running balance_after convention preserved.
    insert into public.ledger_entries
      (wallet_id, direction, amount_minor, balance_after, ref_type, ref_id)
    values
      (v_wallet_id, 'debit', v_req.amount_minor,
       v_balance - v_req.amount_minor, 'withdrawal_payout', p_request_id);
  end if;
  -- REJET. Une demande 'pending' n'avait rien retenu : rien a rendre.
  -- Une demande 'approved', si : on lui rend ses fonds, sinon le vendeur
  -- perdrait l'argent sans jamais l'avoir recu.
  if p_outcome = 'rejected' and v_req.status = 'approved' then
    select id into v_wallet_id
      from public.wallets
     where user_id = v_req.user_id and kind = v_req.wallet_kind and currency = v_req.currency
     for update;
    if v_wallet_id is null then
      raise exception 'wallet_missing' using errcode = 'P0002';
    end if;
    v_balance := coalesce(
      (select balance_after from public.ledger_entries
         where wallet_id = v_wallet_id
         order by created_at desc, id desc limit 1), 0);
    insert into public.ledger_entries
      (wallet_id, direction, amount_minor, balance_after, ref_type, ref_id)
    values
      (v_wallet_id, 'credit', v_req.amount_minor,
       v_balance + v_req.amount_minor, 'withdrawal_release', p_request_id);
  end if;

  update public.withdrawal_requests
    set status     = p_outcome,
        reason     = nullif(p_reason, ''),
        decided_at = v_now,
        decided_by = p_admin_id,
        updated_at = v_now
    where id = p_request_id;

  select to_jsonb(w.*) into v_after
    from public.withdrawal_requests w
    where w.id = p_request_id;

  insert into public.admin_actions (
    admin_id, target_type, target_id, action, reason, metadata,
    before_snapshot, after_snapshot
  ) values (
    p_admin_id,
    'withdrawal_request',
    p_request_id,
    case p_outcome when 'paid' then 'withdrawal.paid' else 'withdrawal.rejected' end,
    nullif(p_reason, ''),
    jsonb_build_object(
      'outcome', p_outcome,
      'amount_minor', v_req.amount_minor,
      'currency', v_req.currency,
      'destination', v_req.destination
    ),
    v_before,
    v_after
  );

  return query
    select * from public.withdrawal_requests where id = p_request_id;
end;
$function$;
