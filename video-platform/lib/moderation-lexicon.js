/**
 * Lexique de la modération locale. Volontairement restreint et explicite :
 * il ne capte que des cas nets ; l'analyse fine (contexte, ironie, images)
 * relève du fournisseur IA optionnel. Les termes sont comparés après
 * normalisation (minuscules, sans accents, leetspeak ramené aux lettres).
 *
 * Chaque entrée : [motif (RegExp sur texte normalisé), catégorie, poids 0–1]
 */
export const PATTERNS = [
  // --- Escroqueries / arnaques --------------------------------------------
  [/\b(double|doubler|tripler?)\s+(your|vos|ton|tes|votre)\s+(btc|bitcoin|eth|crypto|argent|money|investissement)/, 'scam', 0.85],
  [/\b(send|envoie[zs]?|envoy(?:ez|er|es?)|transfere[zr]?|virez?)\s+(?:moi\s+)?\d*[.,]?\d*\s*(btc|eth|usdt|bitcoin|crypto|euros?|€)\b.{0,60}\b(receive|recevez|recevoir|recois|reçois|get back|retour|double)/, 'scam', 0.9],
  [/\b(guaranteed|garanti[es]?)\s+(profit|gain|rendement|returns?)\b/, 'scam', 0.75],
  [/\b(gagne[rz]?|earn|make)\s+\d+\s*(€|\$|euros?|dollars?)\s*(par|per|a|by)\s*(jour|day|heure|hour|semaine|week)/, 'scam', 0.7],
  [/\b(giveaway|cadeau|airdrop)\b.{0,60}\b(wallet|portefeuille|seed|phrase secrete|private key|cle privee)/, 'scam', 0.9],
  [/\b(seed phrase|phrase de recuperation|private key|cle privee|mot de passe de votre compte)\b.{0,40}\b(envoie|send|partage|share|donne)/, 'scam', 0.95],
  [/\b(verify|verifie[rz]?|confirme[rz]?)\s+(your|votre|ton)\s+(account|compte)\b.{0,60}(https?:\/\/|www\.)/, 'scam', 0.8],
  [/\b(bc1|[13])[a-hj-np-z0-9]{25,39}\b|\b0x[a-f0-9]{40}\b/, 'scam_wallet', 0.35],

  // --- Spam -----------------------------------------------------------------
  [/(https?:\/\/)?(bit\.ly|tinyurl\.com|t\.co|goo\.gl|cutt\.ly|is\.gd|shorturl\.at|rb\.gy|tiny\.cc)\//, 'spam', 0.35],
  [/(https?:\/\/)?(t\.me|wa\.me|chat\.whatsapp\.com|discord\.gg)\//, 'spam', 0.4],
  [/\b(contacte[rz]?[- ]?moi|contact me|dm me|ecris[- ]moi|message me)\b.{0,30}\b(telegram|whatsapp|snap|insta|instagram|signal)\b/, 'spam', 0.6],
  [/\b(sub4sub|abonne[- ]toi[- ]a[- ]moi|abonnez[- ]vous[- ]a[- ]ma[- ]chaine|follow for follow|check my channel|regarde[zs]? ma chaine)\b/, 'spam', 0.45],
  [/\b(free|gratuit[es]?)\s+(followers|abonnes|vues|views|likes|robux|v-?bucks)\b/, 'spam', 0.7],
  [/\b(casino|paris sportifs|betting|onlyfans|escort)\b.{0,40}(https?:\/\/|www\.|\.com|\.net)/, 'spam', 0.7],

  // --- Menaces, incitation à la violence, automutilation ---------------
  [/\b(je vais|j vais|i will|i'?m going to|i'?ll)\s+(te|vous|you)\s+(tuer|kill|buter|egorger|planter|retrouver)\b/, 'violence', 0.9],
  [/\b(kill yourself|kys|va te suicider|suicide[- ]toi|tue[- ]toi|pends[- ]toi|go die)\b/, 'self_harm', 0.9],
  [/\b(on va|il faut|faut)\s+(tous\s+)?(les\s+)?(tuer|exterminer|bruler|gazer)\b/, 'violence', 0.85],

  // --- Harcèlement / insultes fortes -----------------------------------
  [/\b(connard|connasse|salope|enfoire|encule|batard|fils de pute|fdp|ntm|nique ta mere|ta gueule|pauvre con|abruti|debile mental)\b/, 'harassment', 0.55],
  [/\b(fuck you|motherfucker|piece of shit|dumb bitch|stupid bitch|son of a bitch|retard)\b/, 'harassment', 0.55],

  // --- Haine (termes injurieux visant des groupes protégés) ----------------
  [/\b(sale|sales)\s+(arabe|arabes|noir|noirs|juif|juifs|pede|pedes|gouine|musulman|musulmans|chretien|rom|roms|chinetoque)s?\b/, 'hate', 0.85],
  [/\b(nigger|nigga|faggot|kike|spic|chink|tranny|sand ?nigger|bougnoule|youpin|negre|pedale)\b/, 'hate', 0.85],
  [/\b(heil hitler|sieg heil|14 ?88|white power|gas the)\b/, 'hate', 0.85],

  // --- Protection de l'enfance (contenus sexuels impliquant des mineurs) ----
  [/\b(cp|pedo|child porn|pedoporn|loli)\b.{0,30}\b(link|lien|vente|sell|trade|echange|telegram|mega)\b/, 'child_safety', 0.95],
];

/** Mots indiquant une usurpation d'identité de la plateforme ou d'un service officiel. */
export const IMPERSONATION = /\b(ondo|officiel|official|support|moderat(eur|or|ion)|admin(istrat(eur|or))?|staff|equipe ondo|ondo team)\b/;

export const SEVERITY = {
  child_safety: 'critical',
  violence: 'high',
  hate: 'high',
  sexual: 'high',
  dangerous: 'high',
  scam: 'high',
  self_harm: 'high',
  harassment: 'medium',
  impersonation: 'medium',
  spam: 'medium',
  duplicate: 'low',
  misinformation: 'low',
  copyright: 'low',
  other: 'low',
  none: 'none',
};

export const CATEGORY_LABELS = {
  child_safety: 'mise en danger de mineurs',
  violence: 'menaces ou incitation à la violence',
  hate: 'discours haineux',
  sexual: 'contenu sexuel explicite',
  dangerous: 'activités dangereuses',
  scam: 'tentative d’escroquerie',
  self_harm: 'incitation à l’automutilation',
  harassment: 'harcèlement ou insultes',
  impersonation: 'usurpation d’identité',
  spam: 'spam ou contenu promotionnel abusif',
  duplicate: 'contenu dupliqué',
  misinformation: 'information trompeuse',
  copyright: 'atteinte présumée au droit d’auteur',
  other: 'non-respect des règles',
  none: 'aucune infraction',
};
