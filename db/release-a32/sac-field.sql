-- A3.2: proposta de migration; aplicar somente após homologação.
BEGIN;
CREATE FUNCTION public.pcd_a32_sac_field(p_route_id bigint,p_field text,p_expected text,p_value text,p_route_date date)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE r public.pcd_routes%ROWTYPE;
BEGIN
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM public.pcd_allowed_users WHERE user_id=auth.uid()) THEN RAISE EXCEPTION 'Não autorizado'; END IF;
 IF p_field IS NULL OR p_field NOT IN ('route_status','gm_status') THEN RAISE EXCEPTION 'Campo inválido'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(581221);
 SELECT * INTO r FROM public.pcd_routes WHERE id=p_route_id FOR UPDATE;
 IF NOT FOUND OR NOT r.is_active THEN RAISE EXCEPTION 'Rota não encontrada ou inativa'; END IF;
 IF r.route_date IS DISTINCT FROM p_route_date OR r.route_status IN ('NÃO EMBARCOU','CONTINUAR ROTA','TRANSFERIR CARRO') THEN RAISE EXCEPTION 'Rota alterada ou encerrada; atualize a consulta'; END IF;
 IF p_field='route_status' THEN
  IF r.route_status IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'Status alterado por outro operador; atualize a consulta'; END IF;
  IF p_value IS NULL OR p_value NOT IN ('EMPLACAR','PROGRAMADO','EM ROTA','CONCLUÍDO') THEN RAISE EXCEPTION 'Status inválido'; END IF;
  RETURN public.pcd_v8_sac(r.id,p_value,r.gm_status,coalesce(r.sac_notes,''),r.route_date);
 ELSE
  IF r.gm_status IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'GreenMile alterado por outro operador; atualize a consulta'; END IF;
  RETURN public.pcd_v8_sac(r.id,r.route_status,p_value,coalesce(r.sac_notes,''),r.route_date);
 END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.pcd_a32_sac_field(bigint,text,text,text,date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.pcd_a32_sac_field(bigint,text,text,text,date) TO authenticated;
COMMIT;
