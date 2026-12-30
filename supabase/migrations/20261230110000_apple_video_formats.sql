-- QuickTime の MOV と MP4 は拡張子と保存時の MIME 型を一致させる。
update storage.buckets
set allowed_mime_types = array['video/mp4','video/quicktime']
where id = 'kimetomo-post-videos' and not public;

alter table public.kimetomo_timeline_posts
  drop constraint kimetomo_post_video_shape,
  add constraint kimetomo_post_video_shape check (
    video_path is null or (
      image_path is null and not women_only and not anonymous and expires_at is null
      and video_path ~ ('^' || author_id::text || '/[0-9a-f-]{36}[.](mp4|mov)$')
    )
  );

alter policy "kimetomo video upload" on storage.objects
  with check (
    bucket_id = 'kimetomo-post-videos'
    and (select public.kimetomo_caller_is_admin())
    and (select public.kimetomo_caller_is_member())
    and name ~ ('^' || (select auth.uid())::text || '/[0-9a-f-]{36}[.](mp4|mov)$')
  );

create or replace function public.kimetomo_own_post_video(p_path text)
returns boolean language sql stable security definer set search_path = '' as $video$
  select public.kimetomo_caller_is_admin() and public.kimetomo_caller_is_member()
    and split_part(p_path, '/', 1) = auth.uid()::text
    and exists (
      select 1 from storage.objects o
      where o.bucket_id = 'kimetomo-post-videos' and o.name = p_path
        and o.metadata->>'mimetype' = case
          when p_path like '%.mov' then 'video/quicktime'
          when p_path like '%.mp4' then 'video/mp4'
        end
    );
$video$;
