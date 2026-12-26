CREATE OR REPLACE FUNCTION public.pcd_finance_request_create(p_kind text, p_expected_on date, p_items jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_item jsonb;v_r public.pcd_routes%ROWTYPE;v_state public.pcd_route_payment_state%ROWTYPE;
v_driver text;v_branch text;v_amt numeric(14,2);v_due numeric(14,2);v_balance numeric(14,2);v_total numeric(14,2):=0;v_id bigint;v_count integer:=0;v_rid bigint;
BEGIN
 IF NOT public.pcd_payment_is_admin() THEN RAISE EXCEPTION 'Acesso não autorizado'; END IF;
 IF p_kind NOT IN ('ADVANCE','SETTLEMENT') OR p_expected_on IS NULL OR p_items IS NULL OR jsonb_typeof(p_items)<>'array' OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Solicitação inválida'; END IF;
 -- Serializa solicitações concorrentes do mesmo usuário; revalida saldo no banco.
 PERFORM pg_advisory_xact_lock(2026,1365);
 FOR v_item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
  v_rid:=(v_item->>'route_id')::bigint;v_amt:=round((v_item->>'amount')::numeric,2);v_due:=round((v_item->>'total_due')::numeric,2);
  IF v_amt IS NULL OR v_amt<=0 OR v_due IS NULL OR v_due<=0 THEN RAISE EXCEPTION 'Valor inválido'; END IF;
  SELECT * INTO v_r FROM public.pcd_routes WHERE id=v_rid FOR UPDATE;
  IF NOT FOUND OR v_r.plan_number::text IS DISTINCT FROM v_item->>'plan' OR v_r.route_date::text IS DISTINCT FROM v_item->>'route_date' OR coalesce(v_r.driver_name,'') IS DISTINCT FROM coalesce(v_item->>'driver','') THEN RAISE EXCEPTION 'Rota % divergente; atualize Faturamento',v_rid; END IF;
  IF NOT innova_mf_private.core_branch_can_read(v_r.branch_code) THEN RAISE EXCEPTION 'Filial sem acesso'; END IF;
  IF v_branch IS NULL THEN v_branch:=v_r.branch_code; END IF;
  IF v_branch IS DISTINCT FROM v_r.branch_code THEN RAISE EXCEPTION 'Solicitação deve conter rotas de uma única filial'; END IF;
  PERFORM innova_mf_private.core_assert_londrina_payable(v_rid,v_due);
  IF v_driver IS NULL THEN v_driver:=v_item->>'driver'; END IF;
  IF v_driver IS NULL OR btrim(v_driver)='' OR v_driver IS DISTINCT FROM v_item->>'driver' THEN RAISE EXCEPTION 'Selecione rotas do mesmo motorista'; END IF;
  SELECT * INTO v_state FROM public.pcd_route_payment_state WHERE route_id=v_rid;
  IF FOUND AND v_state.is_settled THEN RAISE EXCEPTION 'Rota % já quitada',v_rid; END IF;
  IF FOUND AND v_state.locked_total IS NOT NULL AND abs(v_due-v_state.locked_total)>0.009 THEN RAISE EXCEPTION 'Total divergente na rota %',v_rid; END IF;
  v_balance:=v_due-coalesce(v_state.advance_paid,0)-coalesce(v_state.settlement_paid,0);
  IF v_balance<=0 OR v_amt>v_balance+0.009 THEN RAISE EXCEPTION 'Saldo insuficiente na rota %',v_rid; END IF;
  IF EXISTS(SELECT 1 FROM public.pcd_finance_request_items i JOIN public.pcd_finance_requests q ON q.id=i.request_id WHERE i.route_id=v_rid AND q.status='PENDING') THEN RAISE EXCEPTION 'Rota % já possui solicitação pendente; cancele-a antes de reenviar',v_rid; END IF;
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_items) e WHERE (e->>'route_id')::bigint=v_rid GROUP BY e->>'route_id' HAVING count(*)>1) THEN RAISE EXCEPTION 'Rota duplicada no envio'; END IF;
  v_total:=v_total+v_amt;v_count:=v_count+1;
 END LOOP;
 INSERT INTO public.pcd_finance_requests(driver_name,kind,expected_on,total_amount) VALUES(v_driver,p_kind,p_expected_on,v_total) RETURNING id INTO v_id;
 FOR v_item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
  INSERT INTO public.pcd_finance_request_items(request_id,route_id,plan_number,route_date,amount,total_due_snapshot)
  VALUES(v_id,(v_item->>'route_id')::bigint,v_item->>'plan',(v_item->>'route_date')::date,round((v_item->>'amount')::numeric,2),round((v_item->>'total_due')::numeric,2));
 END LOOP;
 RETURN jsonb_build_object('id',v_id,'saved',v_count,'total',v_total,'status','PENDING');
END $function$
;

CREATE OR REPLACE FUNCTION public.pcd_finance_request_list()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 IF NOT public.pcd_payment_is_admin() THEN RAISE EXCEPTION 'Acesso não autorizado'; END IF;
 RETURN coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.id DESC) FROM (
  SELECT q.id,q.driver_name,q.kind,q.expected_on,q.status,q.total_amount,q.created_at,count(i.id)::int AS route_count,
    case when count(distinct r.branch_code)=1 then min(r.branch_code) when count(distinct r.branch_code)>1 then 'MISTA' else 'SEM_FILIAL' end as branch_code
  FROM public.pcd_finance_requests q LEFT JOIN public.pcd_finance_request_items i ON i.request_id=q.id
  LEFT JOIN public.pcd_routes r ON r.id=i.route_id
  GROUP BY q.id ORDER BY q.id DESC LIMIT 500
 ) t),'[]'::jsonb);
END $function$
;
