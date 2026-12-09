-- Both rate limit functions evaluate timestamps from the last minute.
-- Cleanup can run hourly with the existing five-minute cutoff.
select cron.alter_job(job_id := jobid, schedule := '11 * * * *')
from cron.job
where jobname = 'kimetomo-ai-dm-requests-cleanup' and schedule <> '11 * * * *';

select cron.alter_job(job_id := jobid, schedule := '12 * * * *')
from cron.job
where jobname = 'kimetomo-ai-faq-requests-cleanup' and schedule <> '12 * * * *';
