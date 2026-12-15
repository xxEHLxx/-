-- =====================================================================
-- Ondo — empreintes perceptuelles des vidéos (détection des republications)
-- =====================================================================
create table public.video_fingerprints (
  video_id     uuid not null references public.videos (id) on delete cascade,
  frame_index  smallint not null,
  hash         bigint not null,
  primary key (video_id, frame_index)
);
create index video_fingerprints_hash_idx on public.video_fingerprints (hash);

alter table public.video_fingerprints enable row level security;
alter table public.video_fingerprints force row level security;
revoke all on table public.video_fingerprints from anon, authenticated;
grant all on table public.video_fingerprints to service_role;
