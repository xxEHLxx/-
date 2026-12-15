-- =====================================================================
-- Ondo — vues, déclencheurs et fonctions transactionnelles
-- =====================================================================

-- ---------------------------------------------------------------------
-- Utilitaires
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger profiles_updated_at before update on public.profiles for each row execute function public.set_updated_at();
create trigger channels_updated_at before update on public.channels for each row execute function public.set_updated_at();
create trigger videos_updated_at before update on public.videos for each row execute function public.set_updated_at();
create trigger playlists_updated_at before update on public.playlists for each row execute function public.set_updated_at();
create trigger upload_sessions_updated_at before update on public.upload_sessions for each row execute function public.set_updated_at();
create trigger processing_jobs_updated_at before update on public.processing_jobs for each row execute function public.set_updated_at();
create trigger user_preferences_updated_at before update on public.user_preferences for each row execute function public.set_updated_at();

-- Nombre pseudo-aléatoire stable dans [0,1) pour un couple (identifiant, graine).
create or replace function public.stable_rand(p_id uuid, p_seed text)
returns double precision language sql immutable parallel safe
as $$
  select (('x' || lpad(substr(md5(p_id::text || coalesce(p_seed, '')), 1, 8), 16, '0'))::bit(64)::bigint)::double precision / 4294967296.0
$$;

-- Transforme une saisie libre en tsquery préfixée sûre (mots alphanumériques uniquement).
create or replace function public.prefix_tsquery(p_text text, p_op text default '&')
returns tsquery language sql immutable parallel safe
set search_path = public, extensions, pg_temp
as $$
  select case when count(*) = 0 then null
              else to_tsquery('simple', string_agg(w || ':*', case when p_op = '|' then ' | ' else ' & ' end)) end
  from (
    select distinct w from unnest(regexp_split_to_array(public.f_norm(coalesce(p_text, '')), '[^a-z0-9]+')) as w
    where w <> '' and length(w) <= 40
    limit 12
  ) t
$$;

-- ---------------------------------------------------------------------
-- Création automatique du profil, de la chaîne et des préférences
-- ---------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_username text := lower(coalesce(new.raw_user_meta_data ->> 'username', ''));
  v_display  text := left(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), 60);
  v_slug     text;
begin
  if v_username !~ '^[a-z0-9](?:[a-z0-9._-]{1,28})[a-z0-9]$'
     or exists (select 1 from public.profiles where lower(username) = v_username) then
    v_username := 'user' || substr(replace(new.id::text, '-', ''), 1, 10);
  end if;
  if v_display = '' then v_display := v_username; end if;

  v_slug := regexp_replace(v_username, '[._]', '-', 'g');
  v_slug := regexp_replace(v_slug, '-{2,}', '-', 'g');
  if char_length(v_slug) < 3 or v_slug !~ '^[a-z0-9](?:[a-z0-9-]{1,38})[a-z0-9]$'
     or exists (select 1 from public.channels where lower(slug) = v_slug) then
    v_slug := 'c-' || substr(replace(new.id::text, '-', ''), 1, 12);
  end if;

  insert into public.profiles (id, username, display_name) values (new.id, v_username, v_display);
  insert into public.channels (owner_id, name, slug, is_primary) values (new.id, v_display, v_slug, true);
  insert into public.user_preferences (user_id) values (new.id);
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- Compteurs cohérents (maintenus par déclencheurs)
-- ---------------------------------------------------------------------
create or replace function public.video_init_stats()
returns trigger language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  insert into public.video_statistics (video_id) values (new.id) on conflict do nothing;
  return new;
end $$;
create trigger videos_init_stats after insert on public.videos for each row execute function public.video_init_stats();

create or replace function public.subscriptions_counter()
returns trigger language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    update public.channels set subscriber_count = subscriber_count + 1 where id = new.channel_id;
  elsif tg_op = 'DELETE' then
    update public.channels set subscriber_count = greatest(subscriber_count - 1, 0) where id = old.channel_id;
  end if;
  return null;
end $$;
create trigger subscriptions_count after insert or delete on public.subscriptions
  for each row execute function public.subscriptions_counter();

create or replace function public.video_reactions_counter()
returns trigger language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  d_like int := 0; d_dislike int := 0; v uuid;
begin
  if tg_op in ('INSERT', 'UPDATE') then
    v := new.video_id;
    if new.reaction_type = 'like' then d_like := d_like + 1; else d_dislike := d_dislike + 1; end if;
  end if;
  if tg_op in ('DELETE', 'UPDATE') then
    v := coalesce(v, old.video_id);
    if old.reaction_type = 'like' then d_like := d_like - 1; else d_dislike := d_dislike - 1; end if;
  end if;
  if d_like <> 0 or d_dislike <> 0 then
    update public.video_statistics
       set like_count = greatest(like_count + d_like, 0),
           dislike_count = greatest(dislike_count + d_dislike, 0),
           updated_at = now()
     where video_id = v;
  end if;
  return null;
end $$;
create trigger video_reactions_count after insert or update or delete on public.video_reactions
  for each row execute function public.video_reactions_counter();

create or replace function public.comment_reactions_counter()
returns trigger language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  d_like int := 0; d_dislike int := 0; c uuid;
begin
  if tg_op in ('INSERT', 'UPDATE') then
    c := new.comment_id;
    if new.reaction_type = 'like' then d_like := d_like + 1; else d_dislike := d_dislike + 1; end if;
  end if;
  if tg_op in ('DELETE', 'UPDATE') then
    c := coalesce(c, old.comment_id);
    if old.reaction_type = 'like' then d_like := d_like - 1; else d_dislike := d_dislike - 1; end if;
  end if;
  if d_like <> 0 or d_dislike <> 0 then
    update public.comments
       set like_count = greatest(like_count + d_like, 0), dislike_count = greatest(dislike_count + d_dislike, 0)
     where id = c;
  end if;
  return null;
end $$;
create trigger comment_reactions_count after insert or update or delete on public.comment_reactions
  for each row execute function public.comment_reactions_counter();

-- Profondeur limitée : une réponse à une réponse est rattachée au fil racine.
create or replace function public.comments_before_insert()
returns trigger language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  p record;
begin
  if new.parent_id is not null then
    select id, parent_id, video_id, author_id into p from public.comments where id = new.parent_id;
    if not found then raise exception 'parent_not_found' using errcode = 'P0002'; end if;
    if p.video_id <> new.video_id then raise exception 'parent_video_mismatch' using errcode = '22023'; end if;
    new.reply_to_author_id := coalesce(new.reply_to_author_id, p.author_id);
    if p.parent_id is not null then new.parent_id := p.parent_id; end if;
  end if;
  return new;
end $$;
create trigger comments_flatten before insert on public.comments for each row execute function public.comments_before_insert();

create or replace function public.comments_counter()
returns trigger language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  was_visible boolean := false; is_visible boolean := false; vid uuid; par uuid;
begin
  if tg_op in ('UPDATE', 'DELETE') then was_visible := old.status = 'visible'; vid := old.video_id; par := old.parent_id; end if;
  if tg_op in ('INSERT', 'UPDATE') then is_visible := new.status = 'visible'; vid := new.video_id; par := new.parent_id; end if;
  if was_visible = is_visible then return null; end if;
  update public.video_statistics
     set comment_count = greatest(comment_count + case when is_visible then 1 else -1 end, 0), updated_at = now()
   where video_id = vid;
  if par is not null then
    update public.comments set reply_count = greatest(reply_count + case when is_visible then 1 else -1 end, 0) where id = par;
  end if;
  return null;
end $$;
create trigger comments_count after insert or update of status or delete on public.comments
  for each row execute function public.comments_counter();

create or replace function public.playlist_items_counter()
returns trigger language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    update public.playlists set item_count = item_count + 1, updated_at = now() where id = new.playlist_id;
  elsif tg_op = 'DELETE' then
    update public.playlists set item_count = greatest(item_count - 1, 0), updated_at = now() where id = old.playlist_id;
  end if;
  return null;
end $$;
create trigger playlist_items_count after insert or delete on public.playlist_items
  for each row execute function public.playlist_items_counter();

create or replace function public.video_tags_sync()
returns trigger language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  vid uuid := coalesce(new.video_id, old.video_id);
begin
  if tg_op = 'INSERT' then
    update public.tags set usage_count = usage_count + 1 where id = new.tag_id;
  elsif tg_op = 'DELETE' then
    update public.tags set usage_count = greatest(usage_count - 1, 0) where id = old.tag_id;
  end if;
  update public.videos v
     set tags_text = coalesce((select string_agg(t.name, ' ' order by t.name)
                                 from public.video_tags vt join public.tags t on t.id = vt.tag_id
                                where vt.video_id = vid), '')
   where v.id = vid;
  return null;
end $$;
create trigger video_tags_sync after insert or delete on public.video_tags
  for each row execute function public.video_tags_sync();

-- ---------------------------------------------------------------------
-- Vue « carte vidéo » (colonnes publiques uniquement)
-- ---------------------------------------------------------------------
create view public.video_cards with (security_invoker = true) as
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
  coalesce((select max((q ->> 'height')::int) from jsonb_array_elements(v.available_qualities) q), 0) as max_height,
  (v.publication_status = 'published' and v.visibility = 'public' and v.moderation_status in ('approved', 'limited')
     and c.visibility = 'public' and p.account_status in ('active', 'limited'))       as is_listed,
  (v.publication_status = 'published' and v.visibility = 'public' and v.moderation_status = 'approved'
     and c.visibility = 'public' and p.account_status in ('active', 'limited'))       as is_recommendable
from public.videos v
join public.channels c on c.id = v.channel_id
join public.profiles p on p.id = v.owner_id
left join public.video_statistics s on s.video_id = v.id
where v.deleted_at is null;

-- ---------------------------------------------------------------------
-- Contrôle d'accès central
-- ---------------------------------------------------------------------
create or replace function public.can_view_video(p_video uuid, p_viewer uuid)
returns boolean language sql stable security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from public.videos v
      join public.profiles p on p.id = v.owner_id
     where v.id = p_video
       and v.deleted_at is null
       and (
         (p_viewer is not null and v.owner_id = p_viewer)
         or (
           v.publication_status = 'published'
           and v.processing_status = 'ready'
           and v.moderation_status in ('approved', 'limited')
           and p.account_status in ('active', 'limited')
           and (
             v.visibility in ('public', 'unlisted')
             or (v.visibility = 'private' and p_viewer is not null
                 and exists (select 1 from public.video_access_grants g where g.video_id = v.id and g.user_id = p_viewer))
           )
         )
       )
  )
$$;

-- Variante pour la RLS : l'identité vient exclusivement du JWT.
create or replace function public.can_view_video_rls(p_video uuid)
returns boolean language sql stable security definer
set search_path = public, pg_temp
as $$ select public.can_view_video(p_video, auth.uid()) $$;

-- ---------------------------------------------------------------------
-- File de traitement
-- ---------------------------------------------------------------------
create or replace function public.enqueue_job(
  p_type text, p_video uuid default null, p_user uuid default null,
  p_payload jsonb default '{}'::jsonb, p_priority smallint default 5, p_delay_seconds int default 0)
returns uuid language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_id uuid;
begin
  insert into public.processing_jobs (job_type, video_id, user_id, payload, priority, run_after)
  values (p_type, p_video, p_user, coalesce(p_payload, '{}'::jsonb), p_priority, now() + make_interval(secs => p_delay_seconds))
  on conflict do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_id from public.processing_jobs
     where job_type = p_type and status in ('queued', 'running')
       and ((p_video is not null and video_id = p_video) or (p_video is null and user_id = p_user and video_id is null))
     limit 1;
  end if;
  return v_id;
end $$;

create or replace function public.claim_processing_job(p_worker text, p_lease_seconds int, p_types text[] default null)
returns setof public.processing_jobs language sql security definer set search_path = public, pg_temp
as $$
  update public.processing_jobs j
     set status = 'running',
         locked_by = p_worker,
         lease_expires_at = now() + make_interval(secs => p_lease_seconds),
         attempts = j.attempts + 1,
         started_at = coalesce(j.started_at, now()),
         error_code = null,
         error_message = null
   where j.id = (
     select q.id from public.processing_jobs q
      where q.status = 'queued' and q.run_after <= now()
        and (p_types is null or q.job_type = any (p_types))
      order by q.priority, q.run_after, q.created_at
      for update skip locked
      limit 1)
  returning j.*
$$;

create or replace function public.heartbeat_job(
  p_job uuid, p_worker text, p_lease_seconds int, p_progress real default null,
  p_stage text default null, p_checkpoint jsonb default null)
returns boolean language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  update public.processing_jobs
     set lease_expires_at = now() + make_interval(secs => p_lease_seconds),
         progress = coalesce(least(greatest(p_progress, 0), 1), progress),
         stage = coalesce(p_stage, stage),
         checkpoint = case when p_checkpoint is null then checkpoint else checkpoint || p_checkpoint end
   where id = p_job and locked_by = p_worker and status = 'running';
  return found;
end $$;

-- Remet en file les travaux dont le bail a expiré (processus arrêté, serveur redémarré…).
create or replace function public.requeue_stalled_jobs(p_retry_base_seconds int default 60)
returns integer language plpgsql security definer set search_path = public, pg_temp
as $$
declare n int := 0; r record;
begin
  for r in
    select id, video_id, job_type, attempts, max_attempts from public.processing_jobs
     where status = 'running' and lease_expires_at < now()
     for update skip locked
  loop
    if r.attempts >= r.max_attempts then
      update public.processing_jobs
         set status = 'failed', error_code = 'stalled', error_message = 'Travail interrompu trop de fois', completed_at = now(), locked_by = null
       where id = r.id;
      if r.job_type = 'process' and r.video_id is not null then
        update public.videos set processing_status = 'failed', processing_error = 'Le traitement a été interrompu à plusieurs reprises.'
         where id = r.video_id;
      end if;
    else
      update public.processing_jobs
         set status = 'queued', locked_by = null, lease_expires_at = null,
             run_after = now() + make_interval(secs => p_retry_base_seconds * power(2, greatest(r.attempts - 1, 0))::int)
       where id = r.id;
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

-- Validation atomique du résultat d'un traitement vidéo.
create or replace function public.finalize_video_processing(p_video uuid, p_data jsonb)
returns void language plpgsql security definer set search_path = public, pg_temp
as $$
declare a jsonb;
begin
  perform 1 from public.videos where id = p_video and deleted_at is null for update;
  if not found then raise exception 'video_not_found' using errcode = 'P0002'; end if;

  delete from public.video_assets where video_id = p_video and asset_type in ('hls_master', 'hls_video', 'hls_audio', 'storyboard');
  for a in select * from jsonb_array_elements(coalesce(p_data -> 'assets', '[]'::jsonb)) loop
    insert into public.video_assets (video_id, storage_bucket, storage_key, asset_type, resolution, width, codec, bitrate, file_size, object_count, checksum, metadata)
    values (p_video, a ->> 'storage_bucket', a ->> 'storage_key', a ->> 'asset_type',
            nullif(a ->> 'resolution', '')::int, nullif(a ->> 'width', '')::int, a ->> 'codec',
            nullif(a ->> 'bitrate', '')::int, coalesce((a ->> 'file_size')::bigint, 0),
            coalesce((a ->> 'object_count')::int, 1), a ->> 'checksum', coalesce(a -> 'metadata', '{}'::jsonb))
    on conflict (storage_bucket, storage_key) do update
      set file_size = excluded.file_size, object_count = excluded.object_count, checksum = excluded.checksum,
          bitrate = excluded.bitrate, metadata = excluded.metadata;
  end loop;

  update public.videos set
    duration               = (p_data ->> 'duration')::real,
    source_width           = (p_data ->> 'source_width')::int,
    source_height          = (p_data ->> 'source_height')::int,
    source_info            = coalesce(p_data -> 'source_info', '{}'::jsonb),
    available_qualities    = coalesce(p_data -> 'available_qualities', '[]'::jsonb),
    playback_variants      = coalesce(p_data -> 'playback_variants', '{}'::jsonb),
    playback_manifest_path = p_data ->> 'playback_manifest_path',
    storage_bucket         = p_data ->> 'storage_bucket',
    storage_prefix         = p_data ->> 'storage_prefix',
    storyboard             = p_data -> 'storyboard',
    thumbnail_candidates   = coalesce(p_data -> 'thumbnail_candidates', thumbnail_candidates),
    thumbnail_path         = coalesce(thumbnail_path, p_data -> 'thumbnail_candidates' ->> 0),
    processing_status      = 'ready',
    processing_error       = null
  where id = p_video;
end $$;

-- ---------------------------------------------------------------------
-- Notifications
-- ---------------------------------------------------------------------
create or replace function public.create_notification(
  p_user uuid, p_type text, p_actor uuid, p_resource_type text, p_resource_id uuid,
  p_title text, p_content text, p_link text, p_dedup text default null)
returns uuid language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_id uuid; v_on boolean;
begin
  if p_user is null or (p_actor is not null and p_actor = p_user) then return null; end if;
  if p_actor is not null and exists (
       select 1 from public.user_blocks where (blocker_id = p_user and blocked_id = p_actor)) then
    return null;
  end if;
  select coalesce((notification_prefs ->> p_type)::boolean, true) into v_on from public.user_preferences where user_id = p_user;
  if coalesce(v_on, true) is false and p_type not in ('account', 'moderation') then return null; end if;
  insert into public.notifications (user_id, notification_type, actor_id, resource_type, resource_id, title, content, link, dedup_key)
  values (p_user, p_type, p_actor, p_resource_type, p_resource_id, left(p_title, 200), left(coalesce(p_content, ''), 500), p_link, p_dedup)
  on conflict do nothing
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.notify_new_video(p_video uuid)
returns integer language plpgsql security definer set search_path = public, pg_temp
as $$
declare n int;
begin
  insert into public.notifications (user_id, notification_type, actor_id, resource_type, resource_id, title, content, link, dedup_key)
  select s.subscriber_id, 'new_video', v.owner_id, 'video', v.id,
         left(c.name || ' a publié une vidéo', 200), left(v.title, 500), '/watch/' || v.id, 'new_video:' || v.id
    from public.videos v
    join public.channels c on c.id = v.channel_id
    join public.subscriptions s on s.channel_id = v.channel_id and s.notification_enabled
    left join public.user_preferences up on up.user_id = s.subscriber_id
   where v.id = p_video
     and v.visibility = 'public' and v.publication_status = 'published'
     and coalesce((up.notification_prefs ->> 'new_video')::boolean, true)
     and not exists (select 1 from public.user_blocks b where b.blocker_id = s.subscriber_id and b.blocked_id = v.owner_id)
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- Publication : uniquement si traitement + modération terminés.
create or replace function public.try_publish_video(p_video uuid)
returns text language plpgsql security definer set search_path = public, pg_temp
as $$
declare v record; first_publication boolean;
begin
  select * into v from public.videos where id = p_video and deleted_at is null for update;
  if not found then return 'not_found'; end if;
  if v.publication_status = 'published' then return 'published'; end if;
  if v.publication_status = 'blocked' or v.moderation_status in ('hidden', 'removed') then return 'blocked'; end if;
  if not v.publish_requested then return v.publication_status; end if;
  if v.processing_status <> 'ready' or v.moderation_status = 'pending' then
    update public.videos set publication_status = 'pending' where id = p_video and publication_status = 'draft';
    return 'pending';
  end if;
  first_publication := v.published_at is null;
  update public.videos
     set publication_status = 'published', published_at = coalesce(published_at, now())
   where id = p_video;
  if first_publication and v.visibility = 'public' then
    perform public.notify_new_video(p_video);
  end if;
  return 'published';
end $$;

-- ---------------------------------------------------------------------
-- Statistiques & historique
-- ---------------------------------------------------------------------
create or replace function public.increment_video_stats(p_items jsonb)
returns void language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  with items as (
    select (e ->> 'video_id')::uuid as video_id,
           greatest(coalesce((e ->> 'views')::int, 0), 0) as views,
           greatest(coalesce((e ->> 'watch_seconds')::bigint, 0), 0) as watch_seconds
      from jsonb_array_elements(p_items) e
  ), valid as (
    select i.* from items i join public.videos v on v.id = i.video_id
  ), s as (
    update public.video_statistics st
       set view_count = st.view_count + valid.views,
           watch_seconds = st.watch_seconds + valid.watch_seconds,
           last_viewed_at = case when valid.views > 0 then now() else st.last_viewed_at end,
           updated_at = now()
      from valid where st.video_id = valid.video_id
     returning st.video_id
  )
  insert into public.video_daily_stats as d (video_id, day, views, watch_seconds)
  select video_id, current_date, views, watch_seconds from valid
  on conflict (video_id, day) do update
     set views = d.views + excluded.views, watch_seconds = d.watch_seconds + excluded.watch_seconds;
end $$;

create or replace function public.record_watch_progress(p_user uuid, p_video uuid, p_position real, p_completed boolean)
returns void language sql security definer set search_path = public, pg_temp
as $$
  insert into public.watch_history as w (user_id, video_id, last_position, completed)
  values (p_user, p_video, greatest(p_position, 0), p_completed)
  on conflict (user_id, video_id) do update
     set last_position = greatest(excluded.last_position, 0),
         completed = excluded.completed,
         watch_count = w.watch_count + case when w.updated_at < now() - interval '6 hours' then 1 else 0 end,
         updated_at = now()
$$;

create or replace function public.record_impressions(p_user uuid, p_videos uuid[])
returns void language sql security definer set search_path = public, pg_temp
as $$
  insert into public.recommendation_feedback as f (user_id, video_id, impressions)
  select p_user, v, 1 from unnest(p_videos) v
   where exists (select 1 from public.videos where id = v)
  on conflict (user_id, video_id) do update set impressions = f.impressions + 1, updated_at = now()
$$;

-- ---------------------------------------------------------------------
-- Playlists
-- ---------------------------------------------------------------------
create or replace function public.add_playlist_item(p_playlist uuid, p_video uuid)
returns public.playlist_items language plpgsql security definer set search_path = public, pg_temp
as $$
declare r public.playlist_items;
begin
  perform 1 from public.playlists where id = p_playlist for update;
  insert into public.playlist_items (playlist_id, video_id, position)
  values (p_playlist, p_video, coalesce((select max(position) + 1 from public.playlist_items where playlist_id = p_playlist), 0))
  on conflict (playlist_id, video_id) do nothing
  returning * into r;
  if r.id is null then
    select * into r from public.playlist_items where playlist_id = p_playlist and video_id = p_video;
  end if;
  return r;
end $$;

create or replace function public.reorder_playlist(p_playlist uuid, p_video_ids uuid[])
returns void language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  perform 1 from public.playlists where id = p_playlist for update;
  update public.playlist_items pi
     set position = o.ord - 1
    from unnest(p_video_ids) with ordinality as o(video_id, ord)
   where pi.playlist_id = p_playlist and pi.video_id = o.video_id;
  -- Les éléments non mentionnés sont placés à la fin, dans leur ordre actuel.
  with rest as (
    select id, row_number() over (order by position) as rn from public.playlist_items
     where playlist_id = p_playlist and not (video_id = any (p_video_ids))
  )
  update public.playlist_items pi set position = coalesce(array_length(p_video_ids, 1), 0) + rest.rn - 1
    from rest where pi.id = rest.id;
  update public.playlists set updated_at = now() where id = p_playlist;
end $$;

-- ---------------------------------------------------------------------
-- Découverte : tendances, lexique, recherche, recommandations
-- ---------------------------------------------------------------------
create materialized view public.trending_scores as
select d.video_id,
       (sum(d.views * power(0.65, current_date - d.day)) + sum(d.watch_seconds * power(0.65, current_date - d.day)) / 120.0)
       / power(greatest(extract(epoch from now() - v.published_at) / 3600.0, 0) + 2, 0.35) as score
  from public.video_daily_stats d
  join public.videos v on v.id = d.video_id
 where d.day > current_date - 7
   and v.publication_status = 'published' and v.visibility = 'public'
   and v.moderation_status = 'approved' and v.deleted_at is null
 group by d.video_id, v.published_at
having sum(d.views) > 0;
create unique index trending_scores_video on public.trending_scores (video_id);
create index trending_scores_score on public.trending_scores (score desc);

create materialized view public.search_lexicon as
select word, ndoc
  from ts_stat($q$select search_vector from public.videos
                 where publication_status = 'published' and visibility = 'public' and deleted_at is null$q$)
 where length(word) between 3 and 40 and word !~ '^[0-9]+$';
create unique index search_lexicon_word on public.search_lexicon (word);
create index search_lexicon_trgm on public.search_lexicon using gin (word extensions.gin_trgm_ops);

create or replace function public.refresh_discovery(p_what text default 'all')
returns void language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if p_what in ('all', 'trending') then refresh materialized view concurrently public.trending_scores; end if;
  if p_what in ('all', 'lexicon') then refresh materialized view concurrently public.search_lexicon; end if;
end $$;

create or replace function public.trending_videos(p_category smallint default null, p_limit int default 24, p_offset int default 0)
returns setof public.video_cards language sql stable security definer
set search_path = public, pg_temp
as $$
  select c.* from public.trending_scores t
  join public.video_cards c on c.id = t.video_id
 where c.is_recommendable and (p_category is null or c.category_id = p_category)
 order by t.score desc, c.published_at desc
 limit least(p_limit, 100) offset p_offset
$$;

create or replace function public.search_videos(
  p_query text, p_sort text default 'relevance', p_duration text default null,
  p_category smallint default null, p_since_days int default null,
  p_limit int default 20, p_offset int default 0)
returns setof public.video_cards language sql stable security definer
set search_path = public, extensions, pg_temp
set pg_trgm.word_similarity_threshold = 0.5
as $$
  with q as (
    select public.f_norm(p_query) as nq, public.prefix_tsquery(p_query, '&') as tq
  ), m as (
    select v.id,
           ts_rank_cd(v.search_vector, q.tq, 32) as r_text,
           word_similarity(q.nq, public.f_norm(v.title)) as r_sim
      from public.videos v, q
     where q.tq is not null
       and v.deleted_at is null
       and (v.search_vector @@ q.tq or q.nq <% public.f_norm(v.title))
  )
  select c.* from m join public.video_cards c on c.id = m.id
   where c.is_listed
     and (p_category is null or c.category_id = p_category)
     and (p_since_days is null or c.published_at > now() - make_interval(days => p_since_days))
     and (p_duration is null
          or (p_duration = 'short' and c.duration < 240)
          or (p_duration = 'medium' and c.duration >= 240 and c.duration <= 1200)
          or (p_duration = 'long' and c.duration > 1200))
   order by
     case p_sort
       when 'date' then extract(epoch from c.published_at)::double precision
       when 'popularity' then c.view_count::double precision
       else (m.r_text * 10 + m.r_sim * 3 + ln(1 + c.view_count) * 0.04 + c.like_count * 0.0005)::double precision
     end desc nulls last,
     c.published_at desc
   limit least(p_limit, 50) offset p_offset
$$;

create or replace function public.search_channels(p_query text, p_limit int default 10, p_offset int default 0)
returns table (id uuid, name text, slug text, avatar_path text, description text, subscriber_count int, video_count bigint)
language sql stable security definer
set search_path = public, extensions, pg_temp
set pg_trgm.word_similarity_threshold = 0.5
as $$
  with q as (select public.f_norm(p_query) as nq)
  select c.id, c.name, c.slug, c.avatar_path, left(c.description, 200), c.subscriber_count,
         (select count(*) from public.video_cards vc where vc.channel_id = c.id and vc.is_listed)
    from public.channels c join public.profiles p on p.id = c.owner_id, q
   where c.visibility = 'public' and p.account_status in ('active', 'limited')
     and (q.nq <% public.f_norm(c.name) or lower(c.slug) like '%' || replace(replace(q.nq, '%', ''), '_', '') || '%')
   order by word_similarity(q.nq, public.f_norm(c.name)) desc, c.subscriber_count desc
   limit least(p_limit, 50) offset p_offset
$$;

create or replace function public.search_profiles(p_query text, p_limit int default 10, p_offset int default 0)
returns table (id uuid, username text, display_name text, avatar_path text, channel_slug text)
language sql stable security definer
set search_path = public, extensions, pg_temp
set pg_trgm.word_similarity_threshold = 0.5
as $$
  with q as (select public.f_norm(p_query) as nq)
  select p.id, p.username, p.display_name, p.avatar_path,
         (select c.slug from public.channels c where c.owner_id = p.id and c.is_primary and c.visibility = 'public')
    from public.profiles p, q
   where p.account_status in ('active', 'limited')
     and (q.nq <% public.f_norm(p.display_name) or p.username like replace(replace(q.nq, '%', ''), '_', '') || '%')
   order by (p.username = q.nq) desc, word_similarity(q.nq, public.f_norm(p.display_name)) desc
   limit least(p_limit, 50) offset p_offset
$$;

create or replace function public.search_playlists(p_query text, p_limit int default 10, p_offset int default 0)
returns table (id uuid, title text, description text, item_count int, owner_id uuid, owner_name text, thumbnail_path text, updated_at timestamptz)
language sql stable security definer
set search_path = public, extensions, pg_temp
set pg_trgm.word_similarity_threshold = 0.5
as $$
  with q as (select public.f_norm(p_query) as nq)
  select pl.id, pl.title, left(pl.description, 200), pl.item_count, pl.owner_id, p.display_name,
         coalesce(pl.thumbnail_path, (select vc.thumbnail_path from public.playlist_items pi
                                        join public.video_cards vc on vc.id = pi.video_id and vc.is_listed
                                       where pi.playlist_id = pl.id order by pi.position limit 1)),
         pl.updated_at
    from public.playlists pl join public.profiles p on p.id = pl.owner_id, q
   where pl.visibility = 'public' and pl.item_count > 0 and p.account_status in ('active', 'limited')
     and q.nq <% public.f_norm(pl.title)
   order by word_similarity(q.nq, public.f_norm(pl.title)) desc, pl.item_count desc
   limit least(p_limit, 50) offset p_offset
$$;

create or replace function public.search_suggestions(p_prefix text, p_limit int default 8)
returns table (suggestion text, kind text)
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  with q as (select regexp_replace(public.f_norm(btrim(p_prefix)), '[%_\\]', '', 'g') as nq),
  cand as (
    select vc.title as suggestion, 'video'::text as kind, ln(2 + vc.view_count) + 1 as w
      from public.video_cards vc, q
     where vc.is_listed and length(q.nq) >= 2
       and (public.f_norm(vc.title) like q.nq || '%' or public.f_norm(vc.title) like '% ' || q.nq || '%')
    union all
    select c.name, 'channel', ln(2 + c.subscriber_count) + 1.5
      from public.channels c, q
     where c.visibility = 'public' and length(q.nq) >= 2 and public.f_norm(c.name) like q.nq || '%'
    union all
    select l.word, 'term', ln(1 + l.ndoc)
      from public.search_lexicon l, q
     where length(q.nq) >= 2
       and l.word like (regexp_split_to_array(q.nq, '\s+'))[array_length(regexp_split_to_array(q.nq, '\s+'), 1)] || '%'
  )
  select suggestion, min(kind) from (select * from cand order by w desc limit 60) c
   group by suggestion
   order by max(w) desc
   limit least(p_limit, 15)
$$;

create or replace function public.spell_suggest(p_query text)
returns text language sql stable security definer
set search_path = public, extensions, pg_temp
set pg_trgm.similarity_threshold = 0.35
as $$
  with words as (
    select w, ord from unnest(regexp_split_to_array(public.f_norm(coalesce(p_query, '')), '[^a-z0-9]+')) with ordinality as t(w, ord)
     where w <> ''
  ), fixed as (
    select ord, w,
           case
             when length(w) < 4 or exists (select 1 from public.search_lexicon l where l.word = words.w) then w
             else coalesce((select l.word from public.search_lexicon l
                             where l.word % words.w
                             order by similarity(l.word, words.w) desc, l.ndoc desc limit 1), w)
           end as fw
      from words
  )
  select case when bool_or(w <> fw) then string_agg(fw, ' ' order by ord) end from fixed
$$;

create or replace function public.recommend_videos(
  p_viewer uuid, p_limit int default 24, p_offset int default 0, p_seed text default '', p_category smallint default null)
returns setof public.video_cards language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  with
  personal as (
    select p_viewer is not null
           and coalesce((select (up.recommendation_prefs ->> 'personalized')::boolean
                           from public.user_preferences up where up.user_id = p_viewer), true) as on_
  ),
  hist as (
    select wh.video_id, wh.completed, wh.last_position, wh.updated_at, v.category_id, v.channel_id, v.duration
      from public.watch_history wh join public.videos v on v.id = wh.video_id
     where wh.user_id = p_viewer and (select on_ from personal)
       and wh.updated_at > now() - interval '120 days'
     order by wh.updated_at desc limit 300
  ),
  liked as (
    select r.video_id, v.category_id, v.channel_id
      from public.video_reactions r join public.videos v on v.id = r.video_id
     where r.user_id = p_viewer and r.reaction_type = 'like' and (select on_ from personal)
     order by r.created_at desc limit 200
  ),
  disliked as (
    select v.channel_id, count(*) as n
      from public.video_reactions r join public.videos v on v.id = r.video_id
     where r.user_id = p_viewer and r.reaction_type = 'dislike'
     group by v.channel_id
  ),
  cat_aff as (
    select category_id, sum(w) as w from (
      select category_id,
             (case when completed then 1.5 else 0.4 + least(coalesce(last_position / nullif(duration, 0), 0), 1) end)
             * exp(-extract(epoch from now() - updated_at) / 86400.0 / 45.0) as w
        from hist where category_id is not null
      union all
      select category_id, 2.0 from liked where category_id is not null
    ) x group by category_id
  ),
  cat_max as (select greatest(max(w), 0.0001) as m from cat_aff),
  tag_aff as (
    select vt.tag_id, count(*)::real as w
      from (select video_id from hist union all select video_id from liked) s
      join public.video_tags vt on vt.video_id = s.video_id
     group by vt.tag_id order by w desc limit 40
  ),
  chan_aff as (
    select channel_id, sum(w) as w from (
      select channel_id, 0.6::double precision as w from hist
      union all select channel_id, 1.5 from liked
      union all select channel_id, 3.0 from public.subscriptions where subscriber_id = p_viewer
    ) x group by channel_id
  ),
  searches as (
    select public.prefix_tsquery(string_agg(query, ' '), '|') as tq from (
      select sh.query from public.search_history sh
       where sh.user_id = p_viewer and (select on_ from personal)
       order by sh.created_at desc limit 8) s
  ),
  fb as (
    select video_id, impressions, clicks, dismissed from public.recommendation_feedback where user_id = p_viewer
  ),
  blocked as (
    select blocked_id as uid from public.user_blocks where blocker_id = p_viewer
    union select blocker_id from public.user_blocks where blocked_id = p_viewer
  ),
  trend as (
    select video_id, score / greatest((select max(score) from public.trending_scores), 0.0001) as norm
      from public.trending_scores order by score desc limit 300
  ),
  pool as (
    (select c.id from public.video_cards c where c.is_recommendable
       and (p_category is null or c.category_id = p_category)
      order by c.published_at desc limit 1500)
    union
    (select t.video_id from trend t)
    union
    (select c.id from public.video_cards c join chan_aff a on a.channel_id = c.channel_id
      where c.is_recommendable order by c.published_at desc limit 400)
    union
    (select c.id from public.video_cards c join cat_aff a on a.category_id = c.category_id
      where c.is_recommendable order by a.w desc, c.published_at desc limit 600)
  ),
  scored as (
    select c as card, c.channel_id,
        3.0 * coalesce(ca.w / (select m from cat_max), 0)
      + 2.5 * least(coalesce(ch.w, 0) / 3.0, 1)
      + 1.5 * least(coalesce((select count(*) from public.video_tags vt join tag_aff ta on ta.tag_id = vt.tag_id
                                where vt.video_id = c.id), 0) / 3.0, 1)
      + case when (select tq from searches) is not null and v.search_vector @@ (select tq from searches) then 1.0 else 0 end
      + 1.6 * exp(-extract(epoch from now() - c.published_at) / 86400.0 / 10.0)
      + 0.6 * ((c.like_count + 1.0) / (c.like_count + c.dislike_count + 2.0))
      + least(0.25 * log(1 + c.view_count), 1.2)
      + 1.2 * coalesce(tr.norm, 0)
      + case when c.channel_subscribers < 100 or c.channel_created_at > now() - interval '60 days' then 0.7 else 0 end
      + 0.9 * public.stable_rand(c.id, p_seed)
      - case when h.completed then 4 when h.video_id is not null then 1.5 else 0 end
      - 0.35 * least(greatest(coalesce(f.impressions, 0) - coalesce(f.clicks, 0) * 3, 0), 6)
      - 0.8 * least(coalesce(d.n, 0), 3)
      as score
      from pool
      join public.video_cards c on c.id = pool.id
      join public.videos v on v.id = c.id
      left join cat_aff ca on ca.category_id = c.category_id
      left join chan_aff ch on ch.channel_id = c.channel_id
      left join hist h on h.video_id = c.id
      left join fb f on f.video_id = c.id
      left join trend tr on tr.video_id = c.id
      left join disliked d on d.channel_id = c.channel_id
     where c.is_recommendable
       and (p_category is null or c.category_id = p_category)
       and (p_viewer is null or c.owner_id <> p_viewer)
       and coalesce(f.dismissed, false) = false
       and c.owner_id not in (select uid from blocked)
  ),
  ranked as (
    select card, score - (row_number() over (partition by channel_id order by score desc) - 1) * 1.2 as final
      from scored
  )
  select (card).* from ranked order by final desc, (card).published_at desc
   limit least(p_limit, 60) offset p_offset
$$;

create or replace function public.related_videos(p_video uuid, p_viewer uuid, p_limit int default 20, p_seed text default '')
returns setof public.video_cards language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  with seed as (
    select v.id, v.channel_id, v.category_id, public.prefix_tsquery(v.title || ' ' || v.tags_text, '|') as tq
      from public.videos v where v.id = p_video
  ),
  seed_tags as (select tag_id from public.video_tags where video_id = p_video),
  hist as (select video_id, completed from public.watch_history where user_id = p_viewer),
  blocked as (
    select blocked_id as uid from public.user_blocks where blocker_id = p_viewer
    union select blocker_id from public.user_blocks where blocked_id = p_viewer
  ),
  pool as (
    (select c.id from public.video_cards c, seed s where c.is_recommendable and c.channel_id = s.channel_id
      order by c.published_at desc limit 40)
    union
    (select c.id from public.video_cards c, seed s where c.is_recommendable and c.category_id = s.category_id
      order by c.published_at desc limit 300)
    union
    (select vt.video_id from public.video_tags vt join seed_tags st on st.tag_id = vt.tag_id limit 300)
    union
    (select v.id from public.videos v, seed s where s.tq is not null and v.search_vector @@ s.tq
       and v.publication_status = 'published' and v.visibility = 'public' and v.deleted_at is null limit 300)
    union
    (select video_id from public.trending_scores order by score desc limit 80)
  ),
  scored as (
    select c as card, c.channel_id,
        2.5 * least(coalesce((select count(*) from public.video_tags vt join seed_tags st on st.tag_id = vt.tag_id
                                where vt.video_id = c.id), 0)::real / greatest((select count(*) from seed_tags), 1), 1)
      + case when c.channel_id = s.channel_id then 1.2 else 0 end
      + case when c.category_id = s.category_id then 1.0 else 0 end
      + case when s.tq is not null then least(ts_rank_cd(v.search_vector, s.tq) * 8, 2.5) else 0 end
      + 0.8 * exp(-extract(epoch from now() - c.published_at) / 86400.0 / 30.0)
      + 0.5 * ((c.like_count + 1.0) / (c.like_count + c.dislike_count + 2.0))
      + least(0.2 * log(1 + c.view_count), 1)
      + case when c.channel_subscribers < 100 then 0.4 else 0 end
      + 0.6 * public.stable_rand(c.id, p_seed)
      - case when h.completed then 2.5 when h.video_id is not null then 0.8 else 0 end
      as score
      from pool
      join public.video_cards c on c.id = pool.id
      join public.videos v on v.id = c.id
      cross join seed s
      left join hist h on h.video_id = c.id
     where c.is_recommendable and c.id <> p_video
       and c.owner_id not in (select uid from blocked)
  ),
  ranked as (
    select card, score - (row_number() over (partition by channel_id order by score desc) - 1) * 0.9 as final from scored
  )
  select (card).* from ranked order by final desc limit least(p_limit, 50)
$$;

create or replace function public.subscription_feed(p_viewer uuid, p_limit int default 24, p_offset int default 0)
returns setof public.video_cards language sql stable security definer
set search_path = public, pg_temp
as $$
  select c.* from public.subscriptions s
  join public.video_cards c on c.channel_id = s.channel_id
 where s.subscriber_id = p_viewer and c.is_listed
 order by c.published_at desc
 limit least(p_limit, 60) offset p_offset
$$;

create or replace function public.suggest_channels(p_viewer uuid, p_limit int default 8, p_seed text default '')
returns table (id uuid, name text, slug text, avatar_path text, description text, subscriber_count int, latest_video_at timestamptz)
language sql stable security definer
set search_path = public, pg_temp
as $$
  with active as (
    select c.channel_id, max(c.published_at) as latest, count(*) as n
      from public.video_cards c
     where c.is_recommendable and c.published_at > now() - interval '180 days'
     group by c.channel_id
  )
  select ch.id, ch.name, ch.slug, ch.avatar_path, left(ch.description, 160), ch.subscriber_count, a.latest
    from active a join public.channels ch on ch.id = a.channel_id
   where ch.visibility = 'public'
     and (p_viewer is null or ch.owner_id <> p_viewer)
     and not exists (select 1 from public.subscriptions s where s.subscriber_id = p_viewer and s.channel_id = ch.id)
     and not exists (select 1 from public.user_blocks b where b.blocker_id = p_viewer and b.blocked_id = ch.owner_id)
   order by
     -- mélange de chaînes établies et de nouveaux créateurs
     (least(ln(2 + ch.subscriber_count), 6) / 6.0) * 0.8
     + exp(-extract(epoch from now() - a.latest) / 86400.0 / 14.0)
     + case when ch.subscriber_count < 50 then 0.6 else 0 end
     + public.stable_rand(ch.id, p_seed) * 1.2 desc
   limit least(p_limit, 24)
$$;

-- ---------------------------------------------------------------------
-- Comptes : sessions, export, modération
-- ---------------------------------------------------------------------
create or replace function public.list_user_sessions(p_user uuid)
returns setof jsonb language sql stable security definer
set search_path = public, auth, pg_temp
as $$
  select to_jsonb(s) - 'factor_id' - 'tag' from auth.sessions s where s.user_id = p_user order by s.created_at desc
$$;

create or replace function public.revoke_user_session(p_user uuid, p_session uuid)
returns boolean language plpgsql security definer
set search_path = public, auth, pg_temp
as $$
begin
  delete from auth.sessions where id = p_session and user_id = p_user;
  return found;
end $$;

create or replace function public.session_is_active(p_session uuid)
returns boolean language sql stable security definer
set search_path = public, auth, pg_temp
as $$
  select exists (select 1 from auth.sessions where id = p_session and (not_after is null or not_after > now()))
$$;

create or replace function public.count_violations(p_user uuid, p_days int)
returns integer language sql stable security definer set search_path = public, pg_temp
as $$
  select count(*)::int from public.moderation_events
   where subject_user_id = p_user and is_violation and reversed_at is null
     and created_at > now() - make_interval(days => p_days)
$$;

create or replace function public.report_signals(p_target_type text, p_target uuid, p_window_minutes int)
returns jsonb language sql stable security definer set search_path = public, pg_temp
as $$
  with r as (
    select r.*, p.created_at as reporter_created_at, coalesce(p.trust_score, 0.5) as reporter_trust,
           r.created_at > now() - make_interval(mins => p_window_minutes) as is_recent
      from public.reports r left join public.profiles p on p.id = r.reporter_id
     where r.target_type = p_target_type and r.target_id = p_target
  )
  select jsonb_build_object(
    'total', (select count(*) from r),
    'recent', (select count(*) from r where is_recent),
    'recent_new_accounts', (select count(*) from r where is_recent and reporter_created_at > now() - interval '3 days'),
    'recent_low_trust', (select count(*) from r where is_recent and reporter_trust < 0.3),
    'weighted', (select coalesce(sum(weight), 0) from r),
    'reasons', (select coalesce(jsonb_object_agg(reason, n), '{}'::jsonb)
                  from (select reason, count(*) as n from r group by reason) x)
  )
$$;

create or replace function public.export_user_data(p_user uuid)
returns jsonb language sql stable security definer set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'exported_at', now(),
    'profile', (select to_jsonb(p) - 'trust_score' from public.profiles p where p.id = p_user),
    'channels', (select coalesce(jsonb_agg(to_jsonb(c)), '[]') from public.channels c where c.owner_id = p_user),
    'videos', (select coalesce(jsonb_agg(jsonb_build_object(
                 'id', v.id, 'title', v.title, 'description', v.description, 'visibility', v.visibility,
                 'publication_status', v.publication_status, 'created_at', v.created_at, 'published_at', v.published_at,
                 'duration', v.duration, 'language', v.language, 'tags', v.tags_text)), '[]')
                 from public.videos v where v.owner_id = p_user and v.deleted_at is null),
    'comments', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'video_id', c.video_id, 'content', c.content,
                  'created_at', c.created_at, 'status', c.status)), '[]') from public.comments c where c.author_id = p_user),
    'subscriptions', (select coalesce(jsonb_agg(jsonb_build_object('channel_id', s.channel_id, 'created_at', s.created_at)), '[]')
                        from public.subscriptions s where s.subscriber_id = p_user),
    'reactions', (select coalesce(jsonb_agg(jsonb_build_object('video_id', r.video_id, 'type', r.reaction_type, 'created_at', r.created_at)), '[]')
                    from public.video_reactions r where r.user_id = p_user),
    'playlists', (select coalesce(jsonb_agg(jsonb_build_object('id', pl.id, 'title', pl.title, 'visibility', pl.visibility,
                    'items', (select coalesce(jsonb_agg(pi.video_id order by pi.position), '[]') from public.playlist_items pi where pi.playlist_id = pl.id))), '[]')
                    from public.playlists pl where pl.owner_id = p_user),
    'watch_history', (select coalesce(jsonb_agg(jsonb_build_object('video_id', w.video_id, 'position', w.last_position,
                        'completed', w.completed, 'updated_at', w.updated_at)), '[]') from public.watch_history w where w.user_id = p_user),
    'watch_later', (select coalesce(jsonb_agg(jsonb_build_object('video_id', w.video_id, 'created_at', w.created_at)), '[]')
                      from public.watch_later w where w.user_id = p_user),
    'search_history', (select coalesce(jsonb_agg(jsonb_build_object('query', s.query, 'created_at', s.created_at)), '[]')
                         from public.search_history s where s.user_id = p_user),
    'preferences', (select to_jsonb(u) from public.user_preferences u where u.user_id = p_user),
    'notifications', (select coalesce(jsonb_agg(jsonb_build_object('type', n.notification_type, 'title', n.title,
                        'content', n.content, 'created_at', n.created_at, 'read_at', n.read_at)), '[]')
                        from public.notifications n where n.user_id = p_user),
    'reports', (select coalesce(jsonb_agg(jsonb_build_object('target_type', r.target_type, 'target_id', r.target_id,
                  'reason', r.reason, 'created_at', r.created_at, 'status', r.processing_status)), '[]')
                  from public.reports r where r.reporter_id = p_user),
    'moderation_events', (select coalesce(jsonb_agg(jsonb_build_object('target_type', m.target_type, 'decision', m.decision,
                            'reason', m.reason, 'created_at', m.created_at, 'reversed_at', m.reversed_at)), '[]')
                            from public.moderation_events m where m.subject_user_id = p_user),
    'appeals', (select coalesce(jsonb_agg(jsonb_build_object('message', a.message, 'status', a.status,
                  'outcome', a.outcome_reason, 'created_at', a.created_at)), '[]') from public.appeals a where a.user_id = p_user),
    'blocks', (select coalesce(jsonb_agg(jsonb_build_object('blocked_id', b.blocked_id, 'created_at', b.created_at)), '[]')
                 from public.user_blocks b where b.blocker_id = p_user)
  )
$$;

-- ---------------------------------------------------------------------
-- Supervision
-- ---------------------------------------------------------------------
create or replace function public.storage_usage_summary()
returns jsonb language sql stable security definer set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'total_bytes', coalesce((select sum(file_size) from public.video_assets), 0),
    'public_bytes', coalesce((select sum(file_size) from public.video_assets where storage_bucket = 'public'), 0),
    'private_bytes', coalesce((select sum(file_size) from public.video_assets where storage_bucket = 'private'), 0),
    'object_count', coalesce((select sum(object_count) from public.video_assets), 0),
    'video_count', (select count(*) from public.videos where deleted_at is null and processing_status = 'ready'),
    'avg_video_bytes', coalesce((select avg(t) from (select sum(file_size) t from public.video_assets group by video_id) x), 0),
    'pending_upload_bytes', coalesce((select sum(file_size) from public.upload_sessions where status in ('active', 'completing')), 0),
    'queued_source_bytes', coalesce((select sum(us.file_size) from public.upload_sessions us
                                      join public.videos v on v.id = us.video_id
                                     where us.status = 'completed' and v.processing_status in ('queued', 'processing', 'failed')), 0),
    'jobs', (select coalesce(jsonb_object_agg(status, n), '{}') from (
               select status, count(*) n from public.processing_jobs
                where status in ('queued', 'running') or updated_at > now() - interval '24 hours'
                group by status) j)
  )
$$;

create or replace function public.apply_retention(p_notifications_days int, p_search_days int, p_metrics_days int default 90)
returns jsonb language plpgsql security definer set search_path = public, pg_temp
as $$
declare a int; b int; c int; d int;
begin
  delete from public.notifications where created_at < now() - make_interval(days => p_notifications_days);
  get diagnostics a = row_count;
  delete from public.search_history where created_at < now() - make_interval(days => p_search_days);
  get diagnostics b = row_count;
  delete from public.system_metrics where recorded_at < now() - make_interval(days => p_metrics_days);
  get diagnostics c = row_count;
  delete from public.processing_jobs where status in ('done', 'cancelled') and completed_at < now() - interval '30 days';
  get diagnostics d = row_count;
  delete from public.video_daily_stats where day < current_date - 400;
  return jsonb_build_object('notifications', a, 'search_history', b, 'metrics', c, 'jobs', d);
end $$;
