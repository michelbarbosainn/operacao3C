-- Executado após foundation.sql e deploy validado; extensões pg_cron e pg_net já habilitadas.
begin;
create policy innova_londrina_mail_read on storage.objects for select to authenticated using(bucket_id='innova-londrina-mail' and exists(select 1 from public.innova_mf_branches b where b.code='LONDRINA'));
select cron.schedule('innova-londrina-mail-5min','*/5 * * * *',$job$
 select net.http_post(url:='https://mqvwxzccvkbchyfzjhpr.supabase.co/functions/v1/innova-londrina-mail',headers:=jsonb_build_object('Content-Type','application/json','x-innova-cron',(select decrypted_secret from vault.decrypted_secrets where name='innova_londrina_mail_cron')),body:='{}'::jsonb,timeout_milliseconds:=120000);
$job$);
commit;