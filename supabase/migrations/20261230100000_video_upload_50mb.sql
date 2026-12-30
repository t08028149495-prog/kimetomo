-- 管理者の動画用バケットだけを 50 MiB に引き上げる。
update storage.buckets
set file_size_limit = 52428800
where id = 'kimetomo-post-videos' and not public
  and allowed_mime_types = array['video/mp4'];
