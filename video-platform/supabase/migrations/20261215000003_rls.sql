-- =====================================================================
-- Ondo — Row Level Security, privilèges et fonctions exposées
--
-- Principe : le navigateur ne parle jamais directement à PostgREST ; toutes
-- les écritures passent par le backend (clé service role, contrôles explicites,
-- modération, limitation de débit). La RLS est néanmoins activée PARTOUT et
-- n'autorise, pour un détenteur de la clé publique + d'un JWT utilisateur, que
-- la lecture des données publiques et la gestion de ses propres ressources
-- non sensibles. Défense en profondeur si la clé publique est utilisée à
-- l'extérieur du backend.
-- =====================================================================

do $$
declare t text;
begin
  foreach t in array array[
    'profiles', 'channels', 'categories', 'tags', 'videos', 'video_access_grants', 'video_tags', 'video_assets',
    'video_subtitles', 'upload_sessions', 'processing_jobs', 'subscriptions', 'comments', 'video_reactions',
    'comment_reactions', 'playlists', 'playlist_items', 'watch_history', 'watch_later', 'notifications',
    'user_blocks', 'search_history', 'user_preferences', 'recommendation_feedback', 'video_statistics',
    'video_daily_stats', 'reports', 'moderation_events', 'appeals', 'system_metrics', 'system_alerts', 'storage_orphans'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
  end loop;
end $$;

-- Vues matérialisées et vue des cartes : pas d'accès direct client.
revoke all on public.trending_scores from anon, authenticated;
revoke all on public.search_lexicon from anon, authenticated;
revoke all on public.video_cards from anon, authenticated;

-- ---------------------------------------------------------------------
-- Lecture publique
-- ---------------------------------------------------------------------
grant select (id, username, display_name, avatar_path, banner_path, biography, created_at, account_status)
  on public.profiles to anon, authenticated;
create policy profiles_read on public.profiles for select to anon, authenticated
  using (account_status in ('active', 'limited') or id = auth.uid());
grant update (display_name, biography, privacy_settings) on public.profiles to authenticated;
grant select (privacy_settings) on public.profiles to authenticated;
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

grant select on public.channels to anon, authenticated;
create policy channels_read on public.channels for select to anon, authenticated
  using (visibility = 'public' or owner_id = auth.uid());
grant update (name, description, links) on public.channels to authenticated;
create policy channels_update_own on public.channels for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

grant select on public.categories to anon, authenticated;
create policy categories_read on public.categories for select to anon, authenticated using (true);

grant select on public.tags to anon, authenticated;
create policy tags_read on public.tags for select to anon, authenticated using (true);

grant select (id, owner_id, channel_id, title, description, thumbnail_path, duration, visibility, publication_status,
              processing_status, available_qualities, category_id, language, tags_text, allow_comments,
              moderation_status, created_at, published_at, updated_at)
  on public.videos to anon, authenticated;
create policy videos_read on public.videos for select to anon, authenticated
  using (public.can_view_video_rls(id));
-- Métadonnées éditoriales seulement ; visibilité, publication et stockage : serveur uniquement.
grant update (title, description, category_id, language, allow_comments) on public.videos to authenticated;
create policy videos_update_own on public.videos for update to authenticated
  using (owner_id = auth.uid() and deleted_at is null) with check (owner_id = auth.uid());

grant select on public.video_tags to anon, authenticated;
create policy video_tags_read on public.video_tags for select to anon, authenticated
  using (public.can_view_video_rls(video_id));

grant select on public.video_statistics to anon, authenticated;
create policy video_statistics_read on public.video_statistics for select to anon, authenticated
  using (public.can_view_video_rls(video_id));

grant select on public.video_subtitles to anon, authenticated;
create policy video_subtitles_read on public.video_subtitles for select to anon, authenticated
  using (public.can_view_video_rls(video_id));

grant select (id, video_id, author_id, parent_id, reply_to_author_id, content, status, like_count, dislike_count,
              reply_count, edited, created_at, updated_at, pinned_at)
  on public.comments to anon, authenticated;
create policy comments_read on public.comments for select to anon, authenticated
  using ((status = 'visible' and public.can_view_video_rls(video_id)) or author_id = auth.uid());

grant select on public.playlists to anon, authenticated;
create policy playlists_read on public.playlists for select to anon, authenticated
  using (visibility in ('public', 'unlisted') or owner_id = auth.uid());
grant insert (title, description, visibility, owner_id), update (title, description, visibility), delete
  on public.playlists to authenticated;
create policy playlists_insert_own on public.playlists for insert to authenticated with check (owner_id = auth.uid());
create policy playlists_update_own on public.playlists for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy playlists_delete_own on public.playlists for delete to authenticated using (owner_id = auth.uid());

grant select on public.playlist_items to anon, authenticated;
create policy playlist_items_read on public.playlist_items for select to anon, authenticated
  using (exists (select 1 from public.playlists p where p.id = playlist_id
                  and (p.visibility in ('public', 'unlisted') or p.owner_id = auth.uid()))
         and public.can_view_video_rls(video_id));
grant delete on public.playlist_items to authenticated;
create policy playlist_items_delete_own on public.playlist_items for delete to authenticated
  using (exists (select 1 from public.playlists p where p.id = playlist_id and p.owner_id = auth.uid()));

-- ---------------------------------------------------------------------
-- Ressources personnelles (propriétaire uniquement)
-- ---------------------------------------------------------------------
grant select, insert (subscriber_id, channel_id, notification_enabled), update (notification_enabled), delete
  on public.subscriptions to authenticated;
create policy subscriptions_own on public.subscriptions for all to authenticated
  using (subscriber_id = auth.uid()) with check (subscriber_id = auth.uid());

grant select, delete on public.video_reactions to authenticated;
create policy video_reactions_own on public.video_reactions for select to authenticated using (user_id = auth.uid());
create policy video_reactions_delete_own on public.video_reactions for delete to authenticated using (user_id = auth.uid());

grant select, delete on public.comment_reactions to authenticated;
create policy comment_reactions_own on public.comment_reactions for select to authenticated using (user_id = auth.uid());
create policy comment_reactions_delete_own on public.comment_reactions for delete to authenticated using (user_id = auth.uid());

grant select, delete on public.watch_history to authenticated;
create policy watch_history_own_read on public.watch_history for select to authenticated using (user_id = auth.uid());
create policy watch_history_own_delete on public.watch_history for delete to authenticated using (user_id = auth.uid());

grant select, delete on public.watch_later to authenticated;
create policy watch_later_own_read on public.watch_later for select to authenticated using (user_id = auth.uid());
create policy watch_later_own_delete on public.watch_later for delete to authenticated using (user_id = auth.uid());

grant select, delete, update (read_at) on public.notifications to authenticated;
create policy notifications_own_read on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notifications_own_update on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notifications_own_delete on public.notifications for delete to authenticated using (user_id = auth.uid());

grant select, delete on public.user_blocks to authenticated;
create policy user_blocks_own_read on public.user_blocks for select to authenticated using (blocker_id = auth.uid());
create policy user_blocks_own_delete on public.user_blocks for delete to authenticated using (blocker_id = auth.uid());

grant select, delete on public.search_history to authenticated;
create policy search_history_own_read on public.search_history for select to authenticated using (user_id = auth.uid());
create policy search_history_own_delete on public.search_history for delete to authenticated using (user_id = auth.uid());

grant select, update (autoplay, default_quality, playback_speed, captions_enabled, captions_language, theme,
                      browser_notifications, notification_prefs, recommendation_prefs)
  on public.user_preferences to authenticated;
create policy user_preferences_own_read on public.user_preferences for select to authenticated using (user_id = auth.uid());
create policy user_preferences_own_update on public.user_preferences for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select on public.recommendation_feedback to authenticated;
create policy recommendation_feedback_own on public.recommendation_feedback for select to authenticated using (user_id = auth.uid());

grant select on public.video_access_grants to authenticated;
create policy video_access_grants_read on public.video_access_grants for select to authenticated
  using (user_id = auth.uid()
         or exists (select 1 from public.videos v where v.id = video_id and v.owner_id = auth.uid()));

grant select on public.video_daily_stats to authenticated;
create policy video_daily_stats_owner on public.video_daily_stats for select to authenticated
  using (exists (select 1 from public.videos v where v.id = video_id and v.owner_id = auth.uid()));

grant select on public.reports to authenticated;
create policy reports_own_read on public.reports for select to authenticated using (reporter_id = auth.uid());

grant select on public.moderation_events to authenticated;
create policy moderation_events_own_read on public.moderation_events for select to authenticated
  using (subject_user_id = auth.uid());

grant select on public.appeals to authenticated;
create policy appeals_own_read on public.appeals for select to authenticated using (user_id = auth.uid());

-- upload_sessions, processing_jobs, video_assets, system_*, storage_orphans :
-- aucune politique → aucun accès client. Seul le backend (service role) y accède.

-- ---------------------------------------------------------------------
-- Fonctions : exécution réservée au backend, sauf l'outil RLS
-- ---------------------------------------------------------------------
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname not in ('f_unaccent', 'f_norm', 'stable_rand', 'prefix_tsquery', 'set_updated_at')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;

grant execute on function public.can_view_video_rls(uuid) to anon, authenticated;
-- Les fonctions SECURITY DEFINER de déclencheurs ne sont pas appelables directement (type trigger).

-- Privilèges du backend
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant select on public.trending_scores, public.search_lexicon, public.video_cards to service_role;
