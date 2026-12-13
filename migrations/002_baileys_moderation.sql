-- =====================================================================================
-- KEWA — migration 002 : modération graphique des groupes + compatibilité owners.id TEXT
-- Idempotente : peut être exécutée plusieurs fois (Supabase > SQL Editor). Ne supprime aucune table ni donnée.
-- =====================================================================================

-- ---------- Modération : réglages par groupe et par numéro WhatsApp ----------
create table if not exists group_settings (
  number text not null references connections(number) on update cascade on delete cascade,
  group_jid text not null,
  owner_id text not null,
  subject text,
  enabled boolean not null default true,
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (number, group_jid)
);
create index if not exists group_settings_owner_idx on group_settings (owner_id);

-- Avertissements : une ligne par membre, par groupe et par numéro.
create table if not exists group_warnings (
  id bigserial primary key,
  owner_id text not null,
  number text not null references connections(number) on update cascade on delete cascade,
  group_jid text not null,
  member text not null,                 -- numéro de téléphone (ou identifiant LID si WhatsApp ne donne pas le numéro)
  member_jid text,
  member_name text,
  count int not null default 0,
  reasons jsonb not null default '[]'::jsonb,
  last_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists group_warnings_member_key on group_warnings (number, group_jid, member);
create index if not exists group_warnings_owner_idx on group_warnings (owner_id, updated_at desc);

-- Historique des actions de modération (automatiques ou manuelles), purgé avec la rétention d'activité.
create table if not exists moderation_log (
  id bigserial primary key,
  owner_id text not null,
  number text not null,
  group_jid text not null,
  group_subject text,
  actor text not null default 'auto',   -- auto | user
  actor_id text,
  action text not null,
  target text,
  target_name text,
  reason text,
  result text not null default 'ok',    -- ok | failed | partial | skipped
  error text,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists moderation_log_owner_idx on moderation_log (owner_id, created_at desc);
create index if not exists moderation_log_group_idx on moderation_log (number, group_jid, created_at desc);
create index if not exists moderation_log_created_idx on moderation_log (created_at);

alter table group_settings enable row level security;
alter table group_warnings enable row level security;
alter table moderation_log enable row level security;

-- ---------- Compatibilité des identifiants de compte (owners.id TEXT) ----------
-- 1. Si owners.id est TEXT, les colonnes de compte encore en uuid sont converties en TEXT (valeurs conservées : uuid::text),
--    après retrait des seules clés étrangères portant sur ces colonnes (elles ne pouvaient pas viser un owners.id TEXT).
-- 2. Les clés étrangères vers owners(id) sont ajoutées quand les types concordent, en NOT VALID : les lignes existantes
--    ne sont pas contrôlées (aucune perte), les nouvelles le sont.
do $$
declare
  ot text;
  r record;
  fk record;
  dt text;
begin
  select data_type into ot from information_schema.columns where table_schema = 'public' and table_name = 'owners' and column_name = 'id';
  if ot is null then
    raise notice 'Table owners absente : compatibilité ignorée.';
    return;
  end if;
  for r in
    select c.table_name, c.column_name, c.data_type from information_schema.columns c
    where c.table_schema = 'public'
      and c.column_name in ('owner_id', 'created_by', 'updated_by', 'actor_id')
      and c.table_name in ('owner_sessions', 'connections', 'platform_settings', 'identities', 'agents', 'agent_versions', 'agent_favorites',
                           'agent_reviews', 'agent_installations', 'knowledge_items', 'agent_records', 'conversations', 'activity_events',
                           'daily_stats', 'audit_log', 'group_settings', 'group_warnings', 'moderation_log')
  loop
    if ot = 'text' and r.data_type = 'uuid' then
      for fk in
        select con.conname from pg_constraint con
        join pg_attribute a on a.attrelid = con.conrelid and a.attnum = any (con.conkey)
        where con.contype = 'f' and con.conrelid = format('public.%I', r.table_name)::regclass and a.attname = r.column_name
      loop
        execute format('alter table public.%I drop constraint %I', r.table_name, fk.conname);
      end loop;
      execute format('alter table public.%I alter column %I type text using %I::text', r.table_name, r.column_name, r.column_name);
      raise notice 'Colonne %.% convertie en text.', r.table_name, r.column_name;
    end if;
  end loop;

  for r in
    select * from (values
      ('owner_sessions', 'owner_id', 'cascade'), ('connections', 'owner_id', 'cascade'), ('identities', 'owner_id', 'cascade'),
      ('agents', 'owner_id', 'cascade'), ('agent_versions', 'created_by', 'set null'), ('agent_favorites', 'owner_id', 'cascade'),
      ('agent_reviews', 'owner_id', 'cascade'), ('agent_installations', 'owner_id', 'cascade'), ('knowledge_items', 'owner_id', 'cascade'),
      ('agent_records', 'owner_id', 'cascade'), ('conversations', 'owner_id', 'cascade'), ('activity_events', 'owner_id', 'cascade'),
      ('daily_stats', 'owner_id', 'cascade'), ('group_settings', 'owner_id', 'cascade'), ('group_warnings', 'owner_id', 'cascade'),
      ('moderation_log', 'owner_id', 'cascade')
    ) as t(tbl, col, ondel)
  loop
    select data_type into dt from information_schema.columns where table_schema = 'public' and table_name = r.tbl and column_name = r.col;
    if dt is null or dt <> ot then continue; end if;
    if exists (
      select 1 from pg_constraint con join pg_attribute a on a.attrelid = con.conrelid and a.attnum = any (con.conkey)
      where con.contype = 'f' and con.conrelid = format('public.%I', r.tbl)::regclass and a.attname = r.col
    ) then continue; end if;
    execute format('alter table public.%I add constraint %I foreign key (%I) references public.owners(id) on delete %s not valid',
                   r.tbl, r.tbl || '_' || r.col || '_owner_fk', r.col, r.ondel);
  end loop;

  -- Compteurs journaliers : la conversion d'owner_id suit le type réel de la colonne.
  select data_type into dt from information_schema.columns where table_schema = 'public' and table_name = 'daily_stats' and column_name = 'owner_id';
  if dt is not null then
    execute format($f$
      create or replace function kewa_bump_stats(rows jsonb) returns void language sql as $b$
        insert into daily_stats (owner_id, installation_id, day, messages_in, messages_out, ai_calls, tokens, tool_calls, errors, contacts)
        select (r->>'owner_id')::%s, (r->>'installation_id')::uuid, (r->>'day')::date,
               coalesce((r->>'messages_in')::int, 0), coalesce((r->>'messages_out')::int, 0), coalesce((r->>'ai_calls')::int, 0),
               coalesce((r->>'tokens')::int, 0), coalesce((r->>'tool_calls')::int, 0), coalesce((r->>'errors')::int, 0), coalesce((r->>'contacts')::int, 0)
        from jsonb_array_elements(rows) r
        on conflict (installation_id, day) do update set
          messages_in = daily_stats.messages_in + excluded.messages_in,
          messages_out = daily_stats.messages_out + excluded.messages_out,
          ai_calls = daily_stats.ai_calls + excluded.ai_calls,
          tokens = daily_stats.tokens + excluded.tokens,
          tool_calls = daily_stats.tool_calls + excluded.tool_calls,
          errors = daily_stats.errors + excluded.errors,
          contacts = daily_stats.contacts + excluded.contacts;
      $b$
    $f$, dt);
    execute 'revoke execute on function kewa_bump_stats(jsonb) from public, anon, authenticated';
  end if;
end $$;
