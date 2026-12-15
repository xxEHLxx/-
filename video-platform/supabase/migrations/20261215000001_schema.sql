-- =====================================================================
-- Ondo — schéma principal (tables, contraintes, index)
-- Supabase PostgreSQL 15+ — à appliquer avec `node scripts/migrate.js`
-- ou `supabase db push`.
-- =====================================================================

create extension if not exists pg_trgm with schema extensions;
create extension if not exists unaccent with schema extensions;

-- Normalisation insensible aux accents, IMMUTABLE pour pouvoir être indexée.
create or replace function public.f_unaccent(text)
returns text
language sql immutable parallel safe strict
set search_path = public, extensions, pg_temp
as $$ select extensions.unaccent('extensions.unaccent'::regdictionary, $1) $$;

create or replace function public.f_norm(text)
returns text
language sql immutable parallel safe strict
set search_path = public, extensions, pg_temp
as $$ select lower(public.f_unaccent($1)) $$;

-- ---------------------------------------------------------------------
-- Profils (1 ligne par utilisateur Supabase Auth)
-- ---------------------------------------------------------------------
create table public.profiles (
  id                uuid primary key references auth.users (id) on delete cascade,
  username          text not null,
  display_name      text not null,
  avatar_path       text,
  banner_path       text,
  biography         text not null default '',
  account_status    text not null default 'active'
                    check (account_status in ('active', 'limited', 'suspended', 'banned', 'deleting')),
  status_until      timestamptz,
  status_reason     text,
  restrictions      jsonb not null default '{}'::jsonb,
  trust_score       real not null default 0.5 check (trust_score between 0 and 1),
  privacy_settings  jsonb not null default '{"show_subscriptions": false, "show_playlists": true}'::jsonb,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint profiles_username_format check (username ~ '^[a-z0-9](?:[a-z0-9._-]{1,28})[a-z0-9]$'),
  constraint profiles_display_name_len check (char_length(display_name) between 1 and 60),
  constraint profiles_bio_len check (char_length(biography) <= 1000)
);
create unique index profiles_username_key on public.profiles (lower(username));
create index profiles_display_name_trgm on public.profiles using gin (public.f_norm(display_name) extensions.gin_trgm_ops);

-- ---------------------------------------------------------------------
-- Chaînes
-- ---------------------------------------------------------------------
create table public.channels (
  id                uuid primary key default gen_random_uuid(),
  owner_id          uuid not null references public.profiles (id) on delete cascade,
  name              text not null,
  slug              text not null,
  description       text not null default '',
  avatar_path       text,
  banner_path       text,
  links             jsonb not null default '[]'::jsonb,
  visibility        text not null default 'public' check (visibility in ('public', 'hidden')),
  is_primary        boolean not null default true,
  subscriber_count  integer not null default 0 check (subscriber_count >= 0),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint channels_slug_format check (slug ~ '^[a-z0-9](?:[a-z0-9-]{1,38})[a-z0-9]$'),
  constraint channels_name_len check (char_length(name) between 1 and 60),
  constraint channels_description_len check (char_length(description) <= 5000)
);
create unique index channels_slug_key on public.channels (lower(slug));
create unique index channels_one_primary_per_owner on public.channels (owner_id) where is_primary;
create index channels_owner_idx on public.channels (owner_id);
create index channels_name_trgm on public.channels using gin (public.f_norm(name) extensions.gin_trgm_ops);

-- ---------------------------------------------------------------------
-- Catégories & tags
-- ---------------------------------------------------------------------
create table public.categories (
  id          smallint generated always as identity primary key,
  slug        text not null unique,
  name        text not null,
  description text not null default '',
  icon        text not null default 'grid',
  image_path  text,
  position    smallint not null default 0
);

create table public.tags (
  id           bigint generated always as identity primary key,
  name         text not null,
  usage_count  integer not null default 0,
  created_at   timestamptz not null default now(),
  constraint tags_name_format check (name ~ '^[a-z0-9][a-z0-9-]{0,38}[a-z0-9]?$')
);
create unique index tags_name_key on public.tags (name);
create index tags_name_trgm on public.tags using gin (name extensions.gin_trgm_ops);

-- ---------------------------------------------------------------------
-- Vidéos
-- ---------------------------------------------------------------------
create table public.videos (
  id                    uuid primary key default gen_random_uuid(),
  owner_id              uuid not null references public.profiles (id) on delete cascade,
  channel_id            uuid not null references public.channels (id) on delete cascade,
  title                 text not null,
  description           text not null default '',
  thumbnail_path        text,
  thumbnail_candidates  jsonb not null default '[]'::jsonb,
  duration              real,
  visibility            text not null default 'private' check (visibility in ('public', 'unlisted', 'private')),
  publication_status    text not null default 'draft' check (publication_status in ('draft', 'pending', 'published', 'blocked')),
  processing_status     text not null default 'uploading'
                        check (processing_status in ('uploading', 'queued', 'processing', 'ready', 'failed')),
  processing_error      text,
  source_width          integer,
  source_height         integer,
  source_info           jsonb not null default '{}'::jsonb,
  available_qualities   jsonb not null default '[]'::jsonb,
  playback_manifest_path text,
  playback_variants     jsonb not null default '{}'::jsonb,
  storage_bucket        text check (storage_bucket in ('public', 'private')),
  storage_prefix        text,
  storyboard            jsonb,
  category_id           smallint references public.categories (id) on delete set null,
  language              text check (language is null or language ~ '^[a-z]{2,3}(-[A-Za-z]{2,4})?$'),
  tags_text             text not null default '',
  allow_comments        boolean not null default true,
  moderation_status     text not null default 'pending'
                        check (moderation_status in ('pending', 'approved', 'limited', 'hidden', 'removed')),
  moderation_reason     text,
  publish_requested     boolean not null default false,
  deleted_at            timestamptz,
  created_at            timestamptz not null default now(),
  published_at          timestamptz,
  updated_at            timestamptz not null default now(),
  search_vector         tsvector generated always as (
                          setweight(to_tsvector('simple'::regconfig, public.f_norm(coalesce(title, ''))), 'A') ||
                          setweight(to_tsvector('simple'::regconfig, public.f_norm(coalesce(tags_text, ''))), 'B') ||
                          setweight(to_tsvector('simple'::regconfig, public.f_norm(left(coalesce(description, ''), 4000))), 'C')
                        ) stored,
  constraint videos_title_len check (char_length(title) between 1 and 120),
  constraint videos_description_len check (char_length(description) <= 8000)
);
create index videos_owner_idx on public.videos (owner_id, created_at desc);
create index videos_channel_published_idx on public.videos (channel_id, published_at desc)
  where publication_status = 'published' and deleted_at is null;
create index videos_listed_idx on public.videos (published_at desc)
  where publication_status = 'published' and visibility = 'public' and deleted_at is null;
create index videos_category_idx on public.videos (category_id, published_at desc)
  where publication_status = 'published' and visibility = 'public' and deleted_at is null;
create index videos_search_idx on public.videos using gin (search_vector);
create index videos_title_trgm on public.videos using gin (public.f_norm(title) extensions.gin_trgm_ops);
create index videos_processing_idx on public.videos (processing_status) where processing_status <> 'ready';

-- Autorisations explicites de lecture pour les vidéos privées.
create table public.video_access_grants (
  video_id    uuid not null references public.videos (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  granted_at  timestamptz not null default now(),
  primary key (video_id, user_id)
);
create index video_access_grants_user_idx on public.video_access_grants (user_id);

create table public.video_tags (
  video_id  uuid not null references public.videos (id) on delete cascade,
  tag_id    bigint not null references public.tags (id) on delete cascade,
  primary key (video_id, tag_id)
);
create index video_tags_tag_idx on public.video_tags (tag_id);

-- Références aux objets R2 (une ligne par rendu / manifeste / ressource, pas par segment).
create table public.video_assets (
  id            uuid primary key default gen_random_uuid(),
  video_id      uuid not null references public.videos (id) on delete cascade,
  storage_bucket text not null check (storage_bucket in ('public', 'private')),
  storage_key   text not null,
  asset_type    text not null check (asset_type in ('hls_master', 'hls_video', 'hls_audio', 'storyboard', 'subtitle', 'source')),
  resolution    integer,
  width         integer,
  codec         text,
  bitrate       integer,
  file_size     bigint not null default 0,
  object_count  integer not null default 1,
  checksum      text,
  metadata      jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now()
);
create index video_assets_video_idx on public.video_assets (video_id);
create unique index video_assets_key_unique on public.video_assets (storage_bucket, storage_key);

create table public.video_subtitles (
  id           uuid primary key default gen_random_uuid(),
  video_id     uuid not null references public.videos (id) on delete cascade,
  language     text not null check (language ~ '^[a-z]{2,3}(-[A-Za-z]{2,4})?$'),
  label        text not null check (char_length(label) between 1 and 60),
  storage_key  text not null,
  file_size    integer not null default 0,
  is_default   boolean not null default false,
  created_at   timestamptz not null default now()
);
create index video_subtitles_video_idx on public.video_subtitles (video_id);

-- Sessions d'upload multipart (R2).
create table public.upload_sessions (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  video_id      uuid not null references public.videos (id) on delete cascade,
  r2_upload_id  text not null,
  storage_key   text not null,
  file_name     text not null,
  file_size     bigint not null check (file_size > 0),
  file_fingerprint text,
  mime_type     text,
  part_size     bigint not null,
  part_count    integer not null check (part_count between 1 and 10000),
  status        text not null default 'active' check (status in ('active', 'completing', 'completed', 'aborted', 'expired')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  expires_at    timestamptz not null,
  completed_at  timestamptz
);
create index upload_sessions_user_idx on public.upload_sessions (user_id, status);
create index upload_sessions_expiry_idx on public.upload_sessions (expires_at) where status in ('active', 'completing');

-- File de traitement.
create table public.processing_jobs (
  id               uuid primary key default gen_random_uuid(),
  video_id         uuid references public.videos (id) on delete cascade,
  user_id          uuid references public.profiles (id) on delete cascade,
  job_type         text not null check (job_type in ('process', 'relocate', 'delete_video', 'delete_account', 'moderate_video', 'appeal_review')),
  status           text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed', 'cancelled')),
  attempts         integer not null default 0,
  max_attempts     integer not null default 4,
  priority         smallint not null default 5,
  progress         real not null default 0 check (progress between 0 and 1),
  stage            text,
  checkpoint       jsonb not null default '{}'::jsonb,
  payload          jsonb not null default '{}'::jsonb,
  error_code       text,
  error_message    text,
  run_after        timestamptz not null default now(),
  locked_by        text,
  lease_expires_at timestamptz,
  created_at       timestamptz not null default now(),
  started_at       timestamptz,
  completed_at     timestamptz,
  updated_at       timestamptz not null default now()
);
create index processing_jobs_queue_idx on public.processing_jobs (priority, run_after) where status = 'queued';
create index processing_jobs_running_idx on public.processing_jobs (lease_expires_at) where status = 'running';
create index processing_jobs_video_idx on public.processing_jobs (video_id);
-- Idempotence : un seul travail actif d'un type donné par vidéo.
create unique index processing_jobs_one_active on public.processing_jobs (video_id, job_type)
  where status in ('queued', 'running') and video_id is not null;
create unique index processing_jobs_one_active_user on public.processing_jobs (user_id, job_type)
  where status in ('queued', 'running') and video_id is null and user_id is not null;

-- ---------------------------------------------------------------------
-- Interactions
-- ---------------------------------------------------------------------
create table public.subscriptions (
  id                    uuid primary key default gen_random_uuid(),
  subscriber_id         uuid not null references public.profiles (id) on delete cascade,
  channel_id            uuid not null references public.channels (id) on delete cascade,
  notification_enabled  boolean not null default true,
  created_at            timestamptz not null default now(),
  constraint subscriptions_unique unique (subscriber_id, channel_id)
);
create index subscriptions_channel_idx on public.subscriptions (channel_id);

create table public.comments (
  id                  uuid primary key default gen_random_uuid(),
  video_id            uuid not null references public.videos (id) on delete cascade,
  author_id           uuid references public.profiles (id) on delete set null,
  parent_id           uuid references public.comments (id) on delete cascade,
  reply_to_author_id  uuid references public.profiles (id) on delete set null,
  content             text not null,
  status              text not null default 'visible' check (status in ('visible', 'pending', 'hidden', 'removed', 'deleted')),
  like_count          integer not null default 0,
  dislike_count       integer not null default 0,
  reply_count         integer not null default 0,
  edited              boolean not null default false,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  pinned_at           timestamptz,
  constraint comments_content_len check (char_length(content) between 0 and 5000)
);
create index comments_video_top_idx on public.comments (video_id, created_at desc) where parent_id is null;
create index comments_video_top_likes_idx on public.comments (video_id, like_count desc, created_at desc) where parent_id is null;
create index comments_parent_idx on public.comments (parent_id, created_at);
create index comments_author_idx on public.comments (author_id, created_at desc);
create unique index comments_one_pin_per_video on public.comments (video_id) where pinned_at is not null;

create table public.video_reactions (
  id             uuid primary key default gen_random_uuid(),
  video_id       uuid not null references public.videos (id) on delete cascade,
  user_id        uuid not null references public.profiles (id) on delete cascade,
  reaction_type  text not null check (reaction_type in ('like', 'dislike')),
  created_at     timestamptz not null default now(),
  constraint video_reactions_unique unique (video_id, user_id)
);
create index video_reactions_user_idx on public.video_reactions (user_id, created_at desc);

create table public.comment_reactions (
  id             uuid primary key default gen_random_uuid(),
  comment_id     uuid not null references public.comments (id) on delete cascade,
  user_id        uuid not null references public.profiles (id) on delete cascade,
  reaction_type  text not null check (reaction_type in ('like', 'dislike')),
  created_at     timestamptz not null default now(),
  constraint comment_reactions_unique unique (comment_id, user_id)
);
create index comment_reactions_user_idx on public.comment_reactions (user_id);

create table public.playlists (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null references public.profiles (id) on delete cascade,
  title           text not null,
  description     text not null default '',
  visibility      text not null default 'private' check (visibility in ('public', 'unlisted', 'private')),
  thumbnail_path  text,
  item_count      integer not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint playlists_title_len check (char_length(title) between 1 and 120),
  constraint playlists_description_len check (char_length(description) <= 2000)
);
create index playlists_owner_idx on public.playlists (owner_id, updated_at desc);
create index playlists_title_trgm on public.playlists using gin (public.f_norm(title) extensions.gin_trgm_ops);

create table public.playlist_items (
  id           uuid primary key default gen_random_uuid(),
  playlist_id  uuid not null references public.playlists (id) on delete cascade,
  video_id     uuid not null references public.videos (id) on delete cascade,
  position     integer not null,
  added_at     timestamptz not null default now(),
  constraint playlist_items_unique unique (playlist_id, video_id)
);
create index playlist_items_order_idx on public.playlist_items (playlist_id, position);
create index playlist_items_video_idx on public.playlist_items (video_id);

create table public.watch_history (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references public.profiles (id) on delete cascade,
  video_id       uuid not null references public.videos (id) on delete cascade,
  last_position  real not null default 0,
  completed      boolean not null default false,
  watch_count    integer not null default 1,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint watch_history_unique unique (user_id, video_id)
);
create index watch_history_user_idx on public.watch_history (user_id, updated_at desc);

create table public.watch_later (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  video_id    uuid not null references public.videos (id) on delete cascade,
  created_at  timestamptz not null default now(),
  constraint watch_later_unique unique (user_id, video_id)
);
create index watch_later_user_idx on public.watch_later (user_id, created_at desc);

create table public.notifications (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references public.profiles (id) on delete cascade,
  notification_type  text not null check (notification_type in
                     ('new_video', 'comment_reply', 'new_comment', 'reaction', 'new_subscriber', 'appeal', 'account', 'moderation')),
  actor_id           uuid references public.profiles (id) on delete set null,
  resource_type      text,
  resource_id        uuid,
  title              text not null,
  content            text not null default '',
  link               text,
  dedup_key          text,
  read_at            timestamptz,
  created_at         timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;
create unique index notifications_dedup on public.notifications (user_id, dedup_key) where dedup_key is not null;

create table public.user_blocks (
  id          uuid primary key default gen_random_uuid(),
  blocker_id  uuid not null references public.profiles (id) on delete cascade,
  blocked_id  uuid not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  constraint user_blocks_unique unique (blocker_id, blocked_id),
  constraint user_blocks_not_self check (blocker_id <> blocked_id)
);
create index user_blocks_blocked_idx on public.user_blocks (blocked_id);

create table public.search_history (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  query       text not null check (char_length(query) between 1 and 200),
  created_at  timestamptz not null default now()
);
create unique index search_history_unique on public.search_history (user_id, public.f_norm(query));
create index search_history_user_idx on public.search_history (user_id, created_at desc);

create table public.user_preferences (
  user_id               uuid primary key references public.profiles (id) on delete cascade,
  autoplay              boolean not null default true,
  default_quality       text not null default 'auto',
  playback_speed        real not null default 1 check (playback_speed between 0.25 and 3),
  captions_enabled      boolean not null default false,
  captions_language     text,
  theme                 text not null default 'system' check (theme in ('system', 'dark', 'light')),
  browser_notifications boolean not null default false,
  notification_prefs    jsonb not null default
    '{"new_video": true, "comment_reply": true, "new_comment": true, "reaction": true, "new_subscriber": true, "appeal": true, "account": true}'::jsonb,
  recommendation_prefs  jsonb not null default '{"personalized": true, "history_paused": false, "search_history_paused": false}'::jsonb,
  updated_at            timestamptz not null default now()
);

create table public.recommendation_feedback (
  user_id      uuid not null references public.profiles (id) on delete cascade,
  video_id     uuid not null references public.videos (id) on delete cascade,
  impressions  integer not null default 0,
  clicks       integer not null default 0,
  dismissed    boolean not null default false,
  updated_at   timestamptz not null default now(),
  primary key (user_id, video_id)
);

-- ---------------------------------------------------------------------
-- Statistiques agrégées
-- ---------------------------------------------------------------------
create table public.video_statistics (
  video_id        uuid primary key references public.videos (id) on delete cascade,
  view_count      bigint not null default 0,
  like_count      integer not null default 0,
  dislike_count   integer not null default 0,
  comment_count   integer not null default 0,
  watch_seconds   bigint not null default 0,
  last_viewed_at  timestamptz,
  updated_at      timestamptz not null default now()
);

create table public.video_daily_stats (
  video_id       uuid not null references public.videos (id) on delete cascade,
  day            date not null,
  views          integer not null default 0,
  watch_seconds  bigint not null default 0,
  primary key (video_id, day)
);
create index video_daily_stats_day_idx on public.video_daily_stats (day);

-- ---------------------------------------------------------------------
-- Modération
-- ---------------------------------------------------------------------
create table public.reports (
  id                 uuid primary key default gen_random_uuid(),
  reporter_id        uuid references public.profiles (id) on delete set null,
  target_type        text not null check (target_type in ('video', 'comment', 'channel', 'profile')),
  target_id          uuid not null,
  reason             text not null check (reason in
                     ('spam', 'scam', 'hate', 'harassment', 'violence', 'sexual', 'child_safety', 'dangerous',
                      'impersonation', 'copyright', 'misinformation', 'self_harm', 'other')),
  details            text not null default '' check (char_length(details) <= 2000),
  weight             real not null default 1,
  processing_status  text not null default 'pending' check (processing_status in ('pending', 'processing', 'resolved', 'dismissed')),
  automated_decision text,
  decision_reason    text,
  created_at         timestamptz not null default now(),
  resolved_at        timestamptz
);
create unique index reports_one_per_reporter on public.reports (reporter_id, target_type, target_id) where reporter_id is not null;
create index reports_target_idx on public.reports (target_type, target_id, created_at desc);
create index reports_pending_idx on public.reports (created_at) where processing_status in ('pending', 'processing');

create table public.moderation_events (
  id               uuid primary key default gen_random_uuid(),
  target_type      text not null check (target_type in ('video', 'comment', 'channel', 'profile', 'account', 'image')),
  target_id        uuid not null,
  subject_user_id  uuid references public.profiles (id) on delete cascade,
  detection_type   text not null,
  confidence       real not null check (confidence between 0 and 1),
  decision         text not null check (decision in
                   ('allow', 'monitor', 'limit', 'hide', 'remove', 'restrict', 'suspend', 'ban', 'restore', 'warn')),
  reason           text not null,
  source           text not null default 'auto' check (source in ('upload', 'publish', 'report', 'appeal', 'scan', 'auto')),
  details          jsonb not null default '{}'::jsonb,
  is_violation     boolean not null default false,
  reversed_at      timestamptz,
  created_at       timestamptz not null default now()
);
create index moderation_events_target_idx on public.moderation_events (target_type, target_id, created_at desc);
create index moderation_events_subject_idx on public.moderation_events (subject_user_id, created_at desc);

create table public.appeals (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null references public.profiles (id) on delete cascade,
  moderation_event_id  uuid not null references public.moderation_events (id) on delete cascade,
  message              text not null check (char_length(message) between 10 and 2000),
  status               text not null default 'pending' check (status in ('pending', 'reviewing', 'upheld', 'overturned')),
  outcome_reason       text,
  created_at           timestamptz not null default now(),
  resolved_at          timestamptz,
  constraint appeals_one_per_event unique (moderation_event_id)
);
create index appeals_user_idx on public.appeals (user_id, created_at desc);

-- ---------------------------------------------------------------------
-- Supervision technique (jamais exposée aux utilisateurs)
-- ---------------------------------------------------------------------
create table public.system_metrics (
  id           bigint generated always as identity primary key,
  metric       text not null,
  value        jsonb not null,
  recorded_at  timestamptz not null default now()
);
create index system_metrics_idx on public.system_metrics (metric, recorded_at desc);

create table public.system_alerts (
  id           bigint generated always as identity primary key,
  level        text not null check (level in ('info', 'warning', 'critical')),
  code         text not null,
  message      text not null,
  details      jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now(),
  resolved_at  timestamptz
);
create index system_alerts_open_idx on public.system_alerts (code) where resolved_at is null;

-- Objets R2 sans référence : enregistrés à la première détection, supprimés après délai de grâce.
create table public.storage_orphans (
  bucket         text not null,
  prefix         text not null,
  first_seen_at  timestamptz not null default now(),
  primary key (bucket, prefix)
);
