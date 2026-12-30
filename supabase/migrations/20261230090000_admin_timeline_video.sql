-- 動画は一般タイムラインの管理者投稿に限る。画像の権限とは独立させる。
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('kimetomo-post-videos', 'kimetomo-post-videos', false, 6291456, array['video/mp4']);

alter table public.kimetomo_timeline_posts
  add column video_path text,
  add constraint kimetomo_post_video_shape check (
    video_path is null or (
      image_path is null and not women_only and not anonymous and expires_at is null
      and video_path ~ ('^' || author_id::text || '/[0-9a-f-]{36}[.]mp4$')
    )
  );

create unique index kimetomo_post_video_path on public.kimetomo_timeline_posts (video_path)
  where video_path is not null;

create policy "kimetomo video upload" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'kimetomo-post-videos'
    and (select public.kimetomo_caller_is_admin())
    and (select public.kimetomo_caller_is_member())
    and name ~ ('^' || (select auth.uid())::text || '/[0-9a-f-]{36}[.]mp4$')
  );

create policy "kimetomo video read" on storage.objects
  for select to authenticated using (
    bucket_id = 'kimetomo-post-videos'
    and (select public.kimetomo_caller_is_member())
    and (
      (select public.kimetomo_caller_is_admin())
      or exists (select 1 from public.kimetomo_timeline_posts p where p.video_path = objects.name)
    )
  );

create policy "kimetomo video delete" on storage.objects
  for delete to authenticated using (
    bucket_id = 'kimetomo-post-videos'
    and (select public.kimetomo_caller_is_admin())
    and not exists (select 1 from public.kimetomo_timeline_posts p where p.video_path = objects.name)
  );

-- 投稿とストレージの RLS が相互に参照しないよう、本人の動画の存在だけを確認する。
create function public.kimetomo_own_post_video(p_path text)
returns boolean language sql stable security definer set search_path = '' as $video$
  select public.kimetomo_caller_is_admin() and public.kimetomo_caller_is_member()
    and split_part(p_path, '/', 1) = auth.uid()::text
    and exists (
      select 1 from storage.objects o
      where o.bucket_id = 'kimetomo-post-videos' and o.name = p_path
        and o.metadata->>'mimetype' = 'video/mp4'
    );
$video$;
revoke all on function public.kimetomo_own_post_video(text) from public, anon;
grant execute on function public.kimetomo_own_post_video(text) to authenticated;

create policy "kimetomo video post admin only" on public.kimetomo_timeline_posts
  as restrictive for insert to authenticated with check (
    video_path is null or public.kimetomo_own_post_video(video_path)
  );

-- 本文の編集で動画の追加・差し替えを許さない。
create function public.kimetomo_keep_post_video()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.video_path is distinct from old.video_path then
    raise exception '投稿後に動画を変更できません';
  end if;
  return new;
end;
$$;

create trigger kimetomo_keep_post_video before update on public.kimetomo_timeline_posts
  for each row execute function public.kimetomo_keep_post_video();

-- チャットの写真用バケットで動画の MIME 型を使ったアップロードも防ぐ。
create policy "kimetomo chat media jpeg only" on storage.objects
  as restrictive for insert to authenticated with check (
    bucket_id <> 'circle-private-media' or coalesce(metadata->>'mimetype', 'image/jpeg') = 'image/jpeg'
  );
