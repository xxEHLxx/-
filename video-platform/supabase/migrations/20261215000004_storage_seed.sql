-- =====================================================================
-- Ondo — buckets Supabase Storage (images uniquement, jamais de vidéo)
-- et données de référence.
-- =====================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('avatars',       'avatars',       true,  2097152,  array['image/webp']),
  ('banners',       'banners',       true,  4194304,  array['image/webp']),
  ('thumbnails',    'thumbnails',    true,  2097152,  array['image/webp']),
  -- Miniatures des vidéos privées : URL signées uniquement.
  ('private-media', 'private-media', false, 2097152,  array['image/webp']),
  -- Sauvegardes de la base (facultatif, voir scripts/backup.js).
  ('backups',       'backups',       false, null,     null)
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Aucune politique sur storage.objects pour anon/authenticated : l'écriture se fait
-- exclusivement côté serveur (clé service role) après validation et ré-encodage,
-- et le listage des buckets publics est donc impossible depuis le navigateur.

insert into public.categories (slug, name, description, icon, position) values
  ('films-animation',  'Films & animation',     'Courts-métrages, animation et cinéma indépendant.',        'film',      1),
  ('musique',          'Musique',               'Clips, concerts, sessions live et créations sonores.',     'music',     2),
  ('jeux-video',       'Jeux vidéo',            'Parties commentées, analyses et créations autour du jeu.', 'gamepad',   3),
  ('sciences-tech',    'Sciences & technologie','Vulgarisation, expériences, informatique et ingénierie.',  'atom',      4),
  ('education',        'Éducation',             'Cours, tutoriels et ressources pour apprendre.',           'book',      5),
  ('sport',            'Sport',                 'Compétitions, entraînements et sports de plein air.',      'trophy',    6),
  ('voyage-nature',    'Voyage & nature',       'Paysages, découvertes et carnets de route.',               'mountain',  7),
  ('cuisine',          'Cuisine',               'Recettes, techniques et gastronomie.',                      'chef',      8),
  ('art-design',       'Art & design',          'Illustration, photographie, architecture et artisanat.',   'palette',   9),
  ('actualites',       'Actualités & société',  'Reportages, débats et analyses.',                          'newspaper', 10),
  ('humour',           'Humour',                'Sketchs, stand-up et comédie.',                            'smile',     11),
  ('vlog',             'Vie quotidienne',       'Vlogs, témoignages et récits personnels.',                 'camera',    12),
  ('auto-moto',        'Auto & moto',           'Essais, mécanique et sports mécaniques.',                  'car',       13),
  ('animaux',          'Animaux',               'Faune, compagnons et documentaires animaliers.',           'paw',       14)
on conflict (slug) do nothing;
