-- =====================================================================================
-- KEWA 2 — migration Supabase (idempotente). À exécuter dans Supabase > SQL Editor.
-- Conserve les comptes (owners) et les numéros (connections) existants.
-- Les anciennes tables (instances, instance_profiles, session_data, instance_events, …)
-- ne sont ni lues ni supprimées : vous pourrez les archiver plus tard.
-- =====================================================================================

create extension if not exists pgcrypto;

-- Garde-fou : KEWA 2 suppose des identifiants uuid pour owners.id.
do $$
declare t text;
begin
  select data_type into t from information_schema.columns where table_schema = 'public' and table_name = 'owners' and column_name = 'id';
  if t is not null and t <> 'uuid' then
    raise exception 'owners.id est de type % : KEWA 2 attend uuid. Adaptez les colonnes owner_id ci-dessous avant de poursuivre.', t;
  end if;
end $$;

-- ---------- Comptes (table existante conservée, colonnes ajoutées) ----------
create table if not exists owners (
  id uuid primary key default gen_random_uuid(),
  email text,
  name text,
  lang text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table owners add column if not exists email text;
alter table owners add column if not exists name text;
alter table owners add column if not exists lang text;
alter table owners add column if not exists created_at timestamptz not null default now();
alter table owners add column if not exists updated_at timestamptz not null default now();
alter table owners add column if not exists role text not null default 'user';
alter table owners add column if not exists disabled_at timestamptz;
alter table owners add column if not exists session_epoch timestamptz;
alter table owners add column if not exists primary_number text;
alter table owners add column if not exists max_numbers int;
alter table owners add column if not exists email_verified_at timestamptz;
alter table owners add column if not exists password_hash text;
alter table owners add column if not exists password_updated_at timestamptz;
alter table owners add column if not exists totp_secret text;
alter table owners add column if not exists totp_enabled boolean not null default false;
alter table owners add column if not exists preferences jsonb not null default '{}'::jsonb;
alter table owners add column if not exists last_login_at timestamptz;
create unique index if not exists owners_email_unique on owners (lower(email)) where email is not null;

-- Sessions de connexion (liste et révocation des appareils).
create table if not exists owner_sessions (
  id text primary key,
  owner_id uuid not null references owners(id) on delete cascade,
  device text,
  ip text,
  method text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz
);
create index if not exists owner_sessions_owner_idx on owner_sessions (owner_id, revoked_at);

-- ---------- Numéros WhatsApp (table existante conservée) ----------
create table if not exists connections (
  number text primary key,
  owner_id uuid not null references owners(id) on delete cascade,
  instance_id uuid,
  slot int,
  is_primary boolean not null default false,
  status text not null default 'offline',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table connections add column if not exists label text;
alter table connections add column if not exists last_error text;
alter table connections add column if not exists last_connected_at timestamptz;
alter table connections add column if not exists wa_name text;
alter table connections add column if not exists updated_at timestamptz not null default now();
create index if not exists connections_owner_idx on connections (owner_id);

-- ---------- Paramètres de plateforme (modèle IA global, etc.) ----------
create table if not exists platform_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

-- ---------- Identités générées par l'IA (vocabulaire, catégories, agents, modules) ----------
create table if not exists identities (
  id uuid primary key default gen_random_uuid(),
  scope text not null,                      -- module | feature | category | agent | workspace | tool
  key text not null,                        -- clé fonctionnelle stable (ex. module.marketplace, agent:<uuid>)
  owner_id uuid references owners(id) on delete cascade,
  label text not null,
  tagline text,
  description text,
  personality jsonb not null default '{}'::jsonb,
  origin text,                              -- référence gabonaise (lieu, fleuve, faune, langue…)
  origin_type text,
  rationale text,
  source text not null default 'ai',        -- ai | manual
  locked boolean not null default false,
  previous_label text,
  renamed_at timestamptz,
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists identities_scope_key on identities (scope, key);
create index if not exists identities_label_idx on identities (lower(label));

-- ---------- Marketplace ----------
create table if not exists agent_categories (
  key text primary key,
  icon text not null default 'spark',
  sort int not null default 100,
  origin text not null default 'system',    -- system | ai
  created_at timestamptz not null default now()
);

create table if not exists agents (
  id uuid primary key default gen_random_uuid(),
  slug text not null,
  owner_id uuid references owners(id) on delete cascade,    -- null = agent officiel KEWA
  kind text not null,                                        -- plan fonctionnel (sales, booking, custom…)
  category_key text references agent_categories(key) on update cascade on delete set null,
  visibility text not null default 'private',                -- private | shared | public
  publication_status text not null default 'draft',          -- draft | proposed | pending | published | rejected | suspended
  name text not null,
  tagline text,
  description text,
  mission text,
  personality jsonb not null default '{}'::jsonb,
  capabilities text[] not null default '{}',
  tools text[] not null default '{}',
  permissions text[] not null default '{}',
  model text,
  params jsonb not null default '{}'::jsonb,
  limits jsonb not null default '{}'::jsonb,
  instructions text,
  knowledge_hint text,
  config_schema jsonb not null default '[]'::jsonb,
  icon jsonb not null default '{}'::jsonb,
  version text not null default '1.0.0',
  share_token text,
  moderation_note text,
  installs_count int not null default 0,
  rating_avg numeric(3,2) not null default 0,
  rating_count int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz
);
create unique index if not exists agents_slug_unique on agents (slug);
-- Persona humaine (prénom, spécialité…), avatar procédural et mise en scène enregistrés ; propositions de l'IA.
alter table agents add column if not exists persona jsonb not null default '{}'::jsonb;
alter table agents add column if not exists avatar jsonb not null default '{}'::jsonb;
alter table agents add column if not exists presentation jsonb not null default '{}'::jsonb;
alter table agents add column if not exists examples jsonb not null default '[]'::jsonb;
alter table agents add column if not exists origin text not null default 'user';          -- system | user | ai
alter table agents add column if not exists proposal jsonb;                               -- justification de l'IA, décision humaine
create index if not exists agents_catalog_idx on agents (publication_status, visibility, category_key);
create index if not exists agents_owner_idx on agents (owner_id);
create unique index if not exists agents_share_token on agents (share_token) where share_token is not null;

create table if not exists agent_versions (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references agents(id) on delete cascade,
  version text not null,
  changelog text,
  snapshot jsonb not null,
  created_by uuid references owners(id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists agent_versions_unique on agent_versions (agent_id, version);

create table if not exists agent_favorites (
  owner_id uuid not null references owners(id) on delete cascade,
  agent_id uuid not null references agents(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (owner_id, agent_id)
);

create table if not exists agent_reviews (
  agent_id uuid not null references agents(id) on delete cascade,
  owner_id uuid not null references owners(id) on delete cascade,
  rating int not null check (rating between 1 and 5),
  comment text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (agent_id, owner_id)
);

-- ---------- Installations (un agent dans l'espace d'un utilisateur) ----------
create table if not exists agent_installations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references owners(id) on delete cascade,
  agent_id uuid not null references agents(id) on delete restrict,
  agent_version text not null,
  name text,
  status text not null default 'setup',              -- setup | active | paused
  connection_number text references connections(number) on update cascade on delete set null,
  config jsonb not null default '{}'::jsonb,         -- réponses au formulaire de l'agent
  scope jsonb not null default '{}'::jsonb,          -- discussions concernées
  granted_permissions text[] not null default '{}',
  model text,
  priority int not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists installations_owner_idx on agent_installations (owner_id);
create index if not exists installations_conn_idx on agent_installations (connection_number) where connection_number is not null;

-- ---------- Connaissances (par installation) ----------
create table if not exists knowledge_items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references owners(id) on delete cascade,
  installation_id uuid not null references agent_installations(id) on delete cascade,
  kind text not null default 'faq',                  -- faq | product | service | policy | note
  title text not null,
  content text not null default '',
  data jsonb not null default '{}'::jsonb,
  tags text[] not null default '{}',
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists knowledge_inst_idx on knowledge_items (installation_id);

-- ---------- Données produites par les agents (commandes, réservations, demandes, prospects, relances) ----------
create table if not exists agent_records (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references owners(id) on delete cascade,
  installation_id uuid not null references agent_installations(id) on delete cascade,
  type text not null,                                -- order | booking | ticket | lead | note | followup
  status text not null default 'open',
  contact text,
  contact_name text,
  title text,
  data jsonb not null default '{}'::jsonb,
  due_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists records_inst_idx on agent_records (installation_id, type, created_at desc);
create index if not exists records_owner_idx on agent_records (owner_id, created_at desc);
create index if not exists records_due_idx on agent_records (due_at) where type = 'followup' and status = 'open';

-- ---------- Conversations utiles (fenêtre glissante, jamais l'historique complet) ----------
create table if not exists conversations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references owners(id) on delete cascade,
  installation_id uuid not null references agent_installations(id) on delete cascade,
  chat_jid text not null,
  contact_name text,
  is_group boolean not null default false,
  summary text,
  messages jsonb not null default '[]'::jsonb,
  message_count int not null default 0,
  needs_human boolean not null default false,
  paused_until timestamptz,
  last_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create unique index if not exists conversations_unique on conversations (installation_id, chat_jid);
-- Réponse retardée (IA indisponible) : reprise automatique, y compris après un redémarrage.
alter table conversations add column if not exists pending_since timestamptz;
create index if not exists conversations_pending_idx on conversations (pending_since) where pending_since is not null;
create index if not exists conversations_owner_idx on conversations (owner_id, last_at desc);

-- ---------- Activité (événements importants uniquement, purge automatique) ----------
create table if not exists activity_events (
  id bigserial primary key,
  owner_id uuid references owners(id) on delete cascade,
  installation_id uuid references agent_installations(id) on delete cascade,
  number text,
  type text not null,
  level text not null default 'info',
  message text not null,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists activity_owner_idx on activity_events (owner_id, created_at desc);
create index if not exists activity_created_idx on activity_events (created_at);

-- Statistiques agrégées par jour (compteurs incrémentés par lots).
create table if not exists daily_stats (
  owner_id uuid not null references owners(id) on delete cascade,
  installation_id uuid not null references agent_installations(id) on delete cascade,
  day date not null,
  messages_in int not null default 0,
  messages_out int not null default 0,
  ai_calls int not null default 0,
  tokens int not null default 0,
  tool_calls int not null default 0,
  errors int not null default 0,
  contacts int not null default 0,
  primary key (installation_id, day)
);
create index if not exists daily_stats_owner_idx on daily_stats (owner_id, day desc);

create or replace function kewa_bump_stats(rows jsonb) returns void language sql as $$
  insert into daily_stats (owner_id, installation_id, day, messages_in, messages_out, ai_calls, tokens, tool_calls, errors, contacts)
  select (r->>'owner_id')::uuid, (r->>'installation_id')::uuid, (r->>'day')::date,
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
$$;

create or replace function kewa_bump_installs(agent uuid, delta int) returns void language sql as $$
  update agents set installs_count = greatest(0, installs_count + delta) where id = agent;
$$;

-- ---------- Journal d'audit (opérations sensibles) ----------
create table if not exists audit_log (
  id bigserial primary key,
  actor_id uuid,
  action text not null,
  target text,
  ip text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists audit_created_idx on audit_log (created_at desc);

-- ---------- RLS : le navigateur ne parle jamais à Supabase ; seule la clé service (serveur) accède aux données ----------
alter table owners enable row level security;
alter table owner_sessions enable row level security;
alter table connections enable row level security;
alter table platform_settings enable row level security;
alter table identities enable row level security;
alter table agent_categories enable row level security;
alter table agents enable row level security;
alter table agent_versions enable row level security;
alter table agent_favorites enable row level security;
alter table agent_reviews enable row level security;
alter table agent_installations enable row level security;
alter table knowledge_items enable row level security;
alter table agent_records enable row level security;
alter table conversations enable row level security;
alter table activity_events enable row level security;
alter table daily_stats enable row level security;
alter table audit_log enable row level security;
revoke execute on function kewa_bump_stats(jsonb) from public, anon, authenticated;
revoke execute on function kewa_bump_installs(uuid, int) from public, anon, authenticated;

-- Facultatif, une fois la migration validée (anciennes fonctions KEWA Cloud) :
-- drop view if exists public_instances; drop table if exists node_assignments, bot_admins, admins_cache;
