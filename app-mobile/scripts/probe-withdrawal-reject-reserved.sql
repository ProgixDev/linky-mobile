-- Sonde 2026-12-24 : process_withdrawal('rejected') sur une demande reservee.
-- Rollback garanti (raise final). Attendu APRES la migration 20261224_01 :
--   A=OK(rejected,ledger=1) B,C,D=REFUS(payout_in_progress) E=OK(rejected,ledger=1) F=OK(paid,ledger=0)
-- Avant la migration, B/C/D passent (contrôle négatif mesuré le 2026-12-24).
do $dry$
declare
  v_admin uuid; v_user uuid; v_cur text; v_out text := ''; v_id uuid; v_st text; v_led int;
  r record;
begin

  select id into v_admin from public.users where is_admin limit 1;
  select w.user_id, w.currency into v_user, v_cur from public.wallets w join public.users u on u.id=w.user_id
   where w.kind='seller' and not u.is_admin
     and w.user_id not in ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002')
   order by w.created_at limit 1;
  for r in select * from (values
     ('A_libre_rejet',        null::text, null::text, false, 'rejected'),
     ('B_manuel_rejet',       'MANUAL',   null,       true,  'rejected'),
     ('C_lengopay_vol_rejet', 'INITIATED','PAY_X',    true,  'rejected'),
     ('D_non_rattache_rejet', null,       null,       true,  'rejected'),
     ('E_lengopay_failed_rejet','FAILED', 'PAY_Y',    true,  'rejected'),
     ('F_lengopay_vol_paye',  'INITIATED','PAY_Z',    true,  'paid')
  ) t(label, pst, pid, claimed, outcome) loop
    insert into public.withdrawal_requests(user_id,currency,amount_minor,status,destination,wallet_kind,payout_claimed_at,payout_status,payout_pay_id)
    values (v_user, v_cur, 1000, 'approved', 'Orange Money - 000', 'seller',
            case when r.claimed then now() end, r.pst, r.pid)
    returning id into v_id;
    begin
      perform public.process_withdrawal(v_id, v_admin, r.outcome, 'dryrun');
      select status into v_st from public.withdrawal_requests where id=v_id;
      select count(*) into v_led from public.ledger_entries where ref_id=v_id;
      v_out := v_out || r.label || '=OK(' || v_st || ',ledger=' || v_led || ') ';
    exception when others then
      v_out := v_out || r.label || '=REFUS(' || sqlerrm || ') ';
    end;
  end loop;
  raise exception 'DRYRUN_RESULT %', v_out;
end
$dry$;