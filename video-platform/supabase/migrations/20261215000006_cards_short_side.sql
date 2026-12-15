-- Ondo — max_height des cartes vidéo = petit côté de la meilleure qualité (convention « 1080p »),
-- correct aussi pour les vidéos verticales (1080×1920 → 1080, et non 1920).
create or replace view public.video_cards with (security_invoker = true) as
select
  v.id,
  v.title,
  left(v.description, 280)                            as description_excerpt,
  v.thumbnail_path,
  v.duration,
  v.visibility,
  v.publication_status,
  v.moderation_status,
  v.processing_status,
  v.published_at,
  v.created_at,
  v.category_id,
  v.language,
  v.owner_id,
  v.channel_id,
  c.name                                              as channel_name,
  c.slug                                              as channel_slug,
  c.avatar_path                                       as channel_avatar_path,
  c.subscriber_count                                  as channel_subscribers,
  c.created_at                                        as channel_created_at,
  coalesce(s.view_count, 0)                           as view_count,
  coalesce(s.like_count, 0)                           as like_count,
  coalesce(s.dislike_count, 0)                        as dislike_count,
  coalesce(s.comment_count, 0)                        as comment_count,
  coalesce((select max(coalesce((q ->> 'short_side')::int, (q ->> 'height')::int)) from jsonb_array_elements(v.available_qualities) q), 0) as max_height,
  (v.publication_status = 'published' and v.visibility = 'public' and v.moderation_status in ('approved', 'limited')
     and c.visibility = 'public' and p.account_status in ('active', 'limited'))       as is_listed,
  (v.publication_status = 'published' and v.visibility = 'public' and v.moderation_status = 'approved'
     and c.visibility = 'public' and p.account_status in ('active', 'limited'))       as is_recommendable
from public.videos v
join public.channels c on c.id = v.channel_id
join public.profiles p on p.id = v.owner_id
left join public.video_statistics s on s.video_id = v.id
where v.deleted_at is null;
