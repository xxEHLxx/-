'use strict';

/**
 * Références gabonaises servant de matière première au moteur d'identité.
 * Ce ne sont PAS des noms imposés : l'IA s'en inspire, les combine ou en tire des évocations,
 * en comprenant d'abord le rôle de l'élément à nommer. Chaque entrée porte une note de sens
 * pour que le rapprochement entre la référence et la fonction soit motivé.
 */
const LEXICON = {
    province: [
        ['Estuaire', 'province de la capitale, ouverture sur l’océan, point de rencontre'],
        ['Haut-Ogooué', 'hauts plateaux du sud-est, sources de l’Ogooué'],
        ['Moyen-Ogooué', 'cœur fluvial du pays, lacs et passages'],
        ['Ngounié', 'chutes et vallées, carrefour du sud'],
        ['Nyanga', 'extrême sud, côte sauvage et lagunes'],
        ['Ogooué-Ivindo', 'grande forêt du nord-est, chutes de Kongou'],
        ['Ogooué-Lolo', 'collines forestières du centre-sud'],
        ['Ogooué-Maritime', 'delta, lagunes et côte atlantique'],
        ['Woleu-Ntem', 'nord, frontière, plateaux agricoles']
    ],
    city: [
        ['Libreville', 'capitale, administration, échanges'], ['Port-Gentil', 'ville portuaire et industrielle, logistique'],
        ['Franceville', 'porte du Haut-Ogooué'], ['Oyem', 'capitale du Woleu-Ntem, commerce transfrontalier'],
        ['Lambaréné', 'ville sur l’Ogooué, hôpital historique, soin et accueil'], ['Mouila', 'capitale de la Ngounié'],
        ['Tchibanga', 'capitale de la Nyanga'], ['Koulamoutou', 'capitale de l’Ogooué-Lolo'], ['Makokou', 'porte de l’Ivindo'],
        ['Moanda', 'cité minière'], ['Bitam', 'nord, carrefour commercial'], ['Mayumba', 'plage, plages de ponte des tortues luth'],
        ['Owendo', 'port et zone d’activités'], ['Akanda', 'commune au nord de Libreville, mangroves'], ['Ntoum', 'porte d’entrée terrestre de l’Estuaire'],
        ['Ndjolé', 'escale sur l’Ogooué'], ['Fougamou', 'chutes de l’Impératrice'], ['Omboué', 'lagune Fernan-Vaz'], ['Gamba', 'littoral et réserves'],
        ['Lastoursville', 'grottes et Ogooué'], ['Okondja', 'plateaux du nord-est'], ['Mitzic', 'route du nord'], ['Cocobeach', 'frontière maritime nord'],
        ['Léconi', 'plateaux Batéké, canyons']
    ],
    quarter: [
        ['Mont-Bouët', 'grand marché de Libreville, commerce populaire'], ['Glass', 'quartier historique de Libreville'],
        ['Louis', 'quartier animé de Libreville'], ['Nkembo', 'quartier de Libreville'], ['Akébé', 'quartier résidentiel de Libreville'],
        ['Nzeng-Ayong', 'quartier de Libreville'], ['Lalala', 'quartier de Libreville'], ['Batterie IV', 'quartier de Libreville'],
        ['Okala', 'quartier nord de Libreville'], ['Port-Môle', 'port de Libreville, départs et arrivées'], ['Bord de mer', 'front de mer de Libreville, promenade']
    ],
    park: [
        ['Loango', 'parc côtier : forêts, savanes, plages, faune emblématique'], ['Lopé', 'parc classé au patrimoine mondial, savanes et forêts, gravures rupestres'],
        ['Ivindo', 'parc des chutes de Kongou et Mingouli'], ['Minkébé', 'immense massif forestier du nord'], ['Moukalaba-Doudou', 'parc du sud-ouest, grands singes'],
        ['Pongara', 'pointe face à Libreville, plages de ponte'], ['Akanda', 'mangroves et oiseaux migrateurs'], ['Monts de Cristal', 'forêts de brume, biodiversité'],
        ['Plateaux Batéké', 'savanes d’altitude du sud-est'], ['Birougou', 'montagnes du Chaillu'], ['Mayumba', 'parc marin'], ['Mwagné', 'clairières du nord-est'], ['Waka', 'forêt du centre']
    ],
    water: [
        ['Ogooué', 'grand fleuve qui traverse le pays : lien, flux, continuité'], ['Ngounié', 'rivière du sud'], ['Nyanga', 'fleuve du sud'],
        ['Ivindo', 'rivière des chutes'], ['Komo', 'estuaire de Libreville'], ['Woleu', 'rivière du nord'], ['Ntem', 'fleuve frontalier du nord'],
        ['Mbei', 'rivière des Monts de Cristal'], ['Offoué', 'rivière de la Lopé'], ['Mpassa', 'rivière de Franceville'],
        ['Kongou', 'chutes de l’Ivindo, puissance'], ['Poubara', 'chutes et pont de lianes sur l’Ogooué, passage'], ['Fernan-Vaz', 'lagune'],
        ['Nkomi', 'lagune'], ['Azingo', 'lac'], ['Onangué', 'lac du Moyen-Ogooué'], ['Mondah', 'baie au nord de Libreville'],
        ['Cap Estérias', 'pointe rocheuse au nord de Libreville'], ['Pointe-Denis', 'presqu’île face à Libreville'], ['Cap Lopez', 'pointe de Port-Gentil']
    ],
    fauna: [
        ['éléphant de forêt', 'mémoire, force tranquille'], ['gorille', 'puissance protectrice'], ['mandrill', 'couleurs, présence remarquée'],
        ['chimpanzé', 'intelligence sociale'], ['panthère', 'discrétion, vigilance'], ['perroquet gris', 'parole, répétition fidèle'],
        ['tortue luth', 'endurance, retour fidèle'], ['baleine à bosse', 'voyage, voix qui porte'], ['calao', 'messager des canopées'],
        ['pangolin', 'protection'], ['sitatunga', 'agilité dans les marais'], ['buffle de forêt', 'robustesse'],
        ['hippopotame des plages de Loango', 'surprise, singularité'], ['aigle pêcheur', 'précision'], ['lamantin', 'calme des eaux'],
        ['céphalophe', 'vivacité']
    ],
    flora: [
        ['okoumé', 'arbre emblématique, solidité, construction'], ['moabi', 'arbre géant, longévité'], ['padouk', 'bois rouge, caractère'],
        ['kévazingo', 'arbre majestueux et rare'], ['ozigo', 'arbre fruitier forestier'], ['atanga', 'safou, fruit partagé à la saison'],
        ['andok', 'noix de mangue sauvage (odika)'], ['ébène', 'bois précieux'], ['azobé', 'bois de résistance'], ['palétuvier', 'mangrove, interface terre-mer']
    ],
    culture: [
        ['mvet', 'harpe-cithare et épopée chantée des peuples fang : récit, transmission'], ['masques punu', 'art du sud, finesse (à évoquer avec respect)'],
        ['reliquaires kota', 'art métallique du nord-est (à évoquer avec respect)'], ['raphia', 'tissage, assemblage patient'],
        ['nyembwe', 'sauce à la noix de palme, partage du repas'], ['odika', 'pâte de mangue sauvage, saveur forte'],
        ['bâton de manioc', 'aliment du quotidien, simplicité'], ['marché', 'échange, négociation, conseil'], ['pirogue', 'voyage sur le fleuve, transport, accompagnement']
    ],
    language: [
        ['fang', 'langue du nord et de l’Estuaire'], ['myènè', 'langues côtières (mpongwè, orungu, nkomi, galwa…)'], ['punu', 'langue du sud'],
        ['nzebi', 'langue du centre-sud'], ['téké', 'langue des plateaux Batéké'], ['kota', 'langue du nord-est'], ['obamba', 'langue du Haut-Ogooué'],
        ['vili', 'langue de la côte sud'], ['sira', 'langue de la Ngounié'], ['kélé', 'langue de l’Ogooué'], ['benga', 'langue côtière'],
        ['« mbolo »', 'salutation fang très répandue au Gabon : accueil']
    ]
};

// Références à ne pas utiliser comme nom commercial : rites, sociétés initiatiques et éléments sacrés.
const RESTRICTED = ['bwiti', 'iboga', 'ngil', 'mwiri', 'ndjembe', 'njembe', 'nzobi', 'mbumba', 'missoko', 'ombwiri'];

const GUIDELINES = [
    'Comprends d’abord la fonction de l’élément, puis choisis une référence gabonaise dont le sens éclaire cette fonction.',
    'Varie les sources (lieux, fleuves, parcs, faune, flore, langues, savoir-faire) et les provinces représentées : évite de tout centrer sur Libreville.',
    'Le nom doit être court (1 à 3 mots, 28 caractères maximum), prononçable, mémorisable, sans guillemets ni emoji.',
    'N’utilise jamais de rites, sociétés initiatiques ou plantes sacrées comme nom commercial, ni de personnalités politiques, ni de stéréotypes ethniques.',
    'N’invente pas de mots présentés comme issus d’une langue gabonaise : si tu cites un mot d’une langue, il doit être réel et courant ; sinon, préfère un lieu ou un élément naturel.',
    'Explique en une phrase le lien entre la référence et la fonction (rationale), de façon factuelle.',
    'Le ton est professionnel et chaleureux, à la qualité d’un produit international.'
];

function lexiconPrompt() {
    return Object.entries(LEXICON).map(([type, list]) => `${type}: ${list.map(([n, d]) => `${n} (${d})`).join('; ')}`).join('\n');
}

module.exports = { LEXICON, RESTRICTED, GUIDELINES, lexiconPrompt };
