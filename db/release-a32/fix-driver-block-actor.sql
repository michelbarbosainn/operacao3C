CREATE OR REPLACE FUNCTION public.pcd_v14_block_driver(p_driver_id bigint, p_from date, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_driver public.pcd_drivers%rowtype;
BEGIN
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM public.pcd_allowed_users WHERE user_id=auth.uid()) THEN RAISE EXCEPTION 'Nao autorizado'; END IF;
 IF p_from IS NULL OR nullif(btrim(p_reason),'') IS NULL THEN RAISE EXCEPTION 'Data e motivo obrigatorios'; END IF;
 SELECT * INTO v_driver FROM public.pcd_drivers WHERE id=p_driver_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Motorista nao encontrado'; END IF;
 IF EXISTS(SELECT 1 FROM public.pcd_driver_persistent_blocks WHERE driver_id=p_driver_id AND released_at IS NULL) THEN RAISE EXCEPTION 'Motorista ja possui bloqueio ativo; libere antes de criar outro'; END IF;
 INSERT INTO public.pcd_driver_persistent_blocks(driver_id,blocked_from,reason,blocked_by)
 VALUES(p_driver_id,p_from,btrim(p_reason),auth.uid())
 ON CONFLICT(driver_id) DO UPDATE SET blocked_from=EXCLUDED.blocked_from,reason=EXCLUDED.reason,blocked_by=EXCLUDED.blocked_by,blocked_at=now(),released_at=NULL,released_by=NULL,release_reason=NULL;
 INSERT INTO public.pcd_v5_audit(driver_id,actor,action,before_data,after_data)
 VALUES(p_driver_id,auth.uid(),'BLOQUEIO_PERSISTENTE',NULL,jsonb_build_object('from',p_from,'reason',btrim(p_reason)));
 RETURN jsonb_build_object('ok',true,'conflicting_routes',
   (SELECT count(*) FROM public.pcd_routes WHERE driver_id=p_driver_id AND route_date>=p_from AND is_active AND route_status<>'NÃO EMBARCOU'));
END;$function$
