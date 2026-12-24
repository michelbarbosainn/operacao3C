-- Alterar job existente, preservando identificação, credencial e histórico. Cron GMT; horários BRT 00h,06h,12h,18h.
select cron.alter_job((select jobid from cron.job where jobname='innova-londrina-mail-5min'),schedule:='0 3,9,15,21 * * *');
