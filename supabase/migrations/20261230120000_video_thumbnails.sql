-- 動画と一緒に小さな JPEG を保存し、一覧では動画本体を取得しない。
alter table public.kimetomo_timeline_posts
  add column video_thumbnail text,
  add constraint kimetomo_post_video_thumbnail_check check (
    video_thumbnail is null or (
      video_path is not null
      and octet_length(video_thumbnail) between 100 and 32768
      and video_thumbnail like '/9j/%'
      and video_thumbnail ~ '^[A-Za-z0-9+/]+={0,2}$'
    )
  );

create or replace function public.kimetomo_keep_post_video()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.video_path is distinct from old.video_path
     or (new.video_thumbnail is distinct from old.video_thumbnail and auth.uid() is not null) then
    raise exception '投稿後に動画を変更できません';
  end if;
  return new;
end;
$$;
