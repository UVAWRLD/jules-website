// All positions in metres. World: x = east, z = south, origin = OSM centre of the club.
// Club-local positions (hotspots, model) are relative to CLUB.

export const CLUB = { x: -59, z: -27 };          // club house footprint centre (OSM ways 145083110 + 145069940)
export const GEO = { lat: 43.13494, lon: 5.74051 };

export const COLORS = {
  signal: 0xff6a2b,     // Bandol sunset orange: pins, scan line, the one action
  massing: 0xece6dc,    // neighbours as architect's model
};

// Areas kept free of generated pines and flattened under the model (club-local).
export const CLEAR_RECTS = [
  [-14, -14, 16, 15],     // building, front and side terraces
  [-2, 14.5, 9.2, 25],    // deck of the terrace under the pines (the pines stand round it)
  [-2, 25.5, 4.4, 37.6],  // scooter parking
];
export const FLAT_RECT = [-18, -14, 17, 40];

// Courts (world metres). Padel cages read off the orthophoto; tennis comes from OSM pitches.
// To move a court, change x/z (centre) and ang (radians, 0 = long side north–south).
export const PADEL = [
  { id: 'A', x: -36.3, z: 16.1, ang: 0 },
  { id: 'B', x: -9.3, z: 16.4, ang: 0 },
  { id: 'C', x: -10.2, z: 34.4, ang: Math.PI / 2 },
  { id: 'E', x: 27.7, z: 43.7, ang: 0.5 },
  // The old synthetic tennis court by the sea is now a block of three green padel courts, side by side.
  { id: 'F', x: 20.0, z: 67.4, ang: -1.07, color: '#3d8a52' },
  { id: 'G', x: 25.3, z: 77.0, ang: -1.07, color: '#3d8a52' },
  { id: 'H', x: 30.5, z: 86.7, ang: -1.07, color: '#3d8a52' },
];
export const TENNIS_SURFACE = { 232498799: 'clay' }; // others: hard (red on green)
export const NOT_TENNIS = [232498800, 232498789];                                     // the padel area, drawn as cages

// Chapters for the capsule.
// Before / after pairs shown in the cards: assets/pairs/<img>-avant.webp and <img>-apres.webp (ext: 'jpg' for a JPEG pair).
export const CHAPTERS = [
  { id: 'exterieur', label: 'Extérieur' },
  { id: 'abords', label: 'Abords' },
  { id: 'interieur', label: 'Intérieur' },
];

// Yves's brief, one stop per change.
// anchor / cam = club-local [x, y, z]; cam is an offset from the anchor.
export const HOTSPOTS = [
  {
    id: 'facade', n: '01', chapter: 'exterieur',
    title: 'Façade', sub: 'Mix béton et pierre apparente.',
    caption: 'Murs du club house rénovés',
    changes: ['Murs rénovés en mix béton et pierre apparente', 'Toiture en tuiles conservée'],
    photos: ['IMG_0988', 'IMG_0992'],
    pairs: [{ img: 'entree', ext: 'jpg', label: 'Entrée et terrasse avant' }, { img: 'clim', ext: 'jpg', label: 'Porche ouest, clim habillée' }, { img: 'arriere-cour', ext: 'jpg', land: true, label: 'Arrière-cour, côté graviers' }],
    anchor: [6.0, 4.0, -1.7], cam: [16, 3.5, 12],
    prompt: `Photorealistic architectural renovation of THIS exact photo. Keep the camera angle, lens, sky, palm tree, parking and every surrounding element identical. Renovate the club house walls in a mix of smooth board-formed light concrete and exposed warm Provençal limestone (pierre apparente). Keep the terracotta roof tiles. Replace window and door frames with slim anodised grey aluminium. Late-afternoon Mediterranean light, real materials, natural shadows.`,
  },
  {
    id: 'enseigne', n: '02', chapter: 'exterieur',
    title: 'Enseigne', sub: 'Au-dessus des baies vitrées.',
    caption: 'TC Bandol Padel Horizon',
    changes: ['Lettres individuelles sur le mur, au-dessus des baies', 'TC BANDOL PADEL HORIZON, puis « Padel & Tennis »'],
    photos: ['IMG_0988'],
    pairs: [{ img: 'entree', ext: 'jpg', label: 'Entrée et terrasse avant' }],
    anchor: [6.2, 3.85, -2.4], cam: [10, -1.8, 3],
    prompt: `Same photo, same renovation. On the gable above the large glazed bays, mount a sign in individual brushed-metal letters with a soft warm backlight: "TC BANDOL PADEL HORIZON" and underneath, smaller, "Padel & Tennis". Clean sans-serif lettering, perfectly legible, no other text anywhere.`,
  },
  {
    id: 'baies', n: '03', chapter: 'exterieur',
    title: 'Baies vitrées', sub: 'Huisseries alu gris.',
    caption: 'Menuiseries remplacées',
    changes: ['Huisseries des baies vitrées en aluminium gris', 'Profils fins, grands vitrages'],
    photos: ['IMG_0992'],
    pairs: [{ img: 'allee', ext: 'jpg', label: 'Allée du pro shop' }],
    anchor: [-3.7, 1.5, 1.2], cam: [-6, 1, 11],
    prompt: `Photorealistic renovation of THIS exact photo, same framing. Clean up the side path. Walls in mixed light concrete and exposed limestone. Replace the windows with large glazed bays in slim anodised grey aluminium frames. Remove the clutter, the plastic chair and the paper notices. Keep the vegetation.`,
  },
  {
    id: 'terrasse-avant', n: '04', chapter: 'exterieur',
    title: 'Terrasse avant', sub: 'Plus large, en teck beige.',
    caption: 'Tables de restaurant et mange-debout',
    changes: ['Terrasse élargie en teck beige', 'Tables de restaurant sympas', 'Mange-debout le long du garde-corps'],
    photos: ['IMG_0988'],
    pairs: [{ img: 'entree', ext: 'jpg', label: 'Entrée et terrasse avant' }],
    anchor: [8.8, 1.2, -3.3], cam: [13, 9, 11],
    prompt: `Same photo. On the paved square in front of the glazed bays, build a wide raised deck in beige teak. On it: friendly restaurant tables with rattan chairs and a few standing bar tables (mange-debout) with stools, two beige parasols. Inviting, Mediterranean, late-afternoon sun.`,
  },
  {
    id: 'terrasse-laterale', n: '05', chapter: 'exterieur',
    title: 'Terrasse latérale', sub: 'Teck et auvent prolongé.',
    caption: 'Protégée du soleil et de la pluie',
    changes: ['Terrasse en teck beige sur le côté', 'Auvent prolongé sur toute la terrasse', 'Protection soleil et pluie'],
    photos: ['IMG_0989', 'IMG_0993'],
    pairs: [{ img: 'laterale', ext: 'jpg', label: 'Terrasse latérale' }],
    anchor: [2.5, 2, 11.3], cam: [13, 8, 10],
    prompt: `Photorealistic renovation of THIS exact photo, same framing. Replace the crazy-paving with a beige teak deck terrace. Extend the awning into a long, slim grey aluminium pergola with adjustable louvres that covers the whole terrace, protecting from sun and rain. Restaurant tables and chairs underneath, potted olive trees. Keep the pines and the hedge.`,
  },
  {
    id: 'terrasse-haut', n: '06', chapter: 'exterieur',
    title: 'Terrasse du haut', sub: 'À l’étage, 25 m².',
    caption: 'Ouverte sur la salle de réunion',
    changes: ['Terrasse de l’étage en teck beige', 'Garde-corps en verre', 'Grande baie vitrée vers la salle de réunion'],
    photos: [],
    pairs: [{ img: 'terrasse-haut', ext: 'jpg', label: 'Terrasse de l’étage' }, { img: 'loggia', ext: 'jpg', land: true, label: 'Loggia de l’étage' }],
    anchor: [-2.0, 3.7, -1.7], cam: [-10, 6.5, 9],
    prompt: `Same club house. The flat roof terrace on the first floor, today flooded and bare, becomes a beige teak deck with frameless glass railings, a few bistro tables, potted plants and a parasol, looking over the pines to the sea. A wide sliding glass door in slim grey aluminium opens onto it from the meeting room. Late-afternoon Mediterranean light.`,
  },
  {
    id: 'scooters', n: '07', chapter: 'abords',
    title: 'Parking scooters', sub: '10 places délimitées.',
    caption: '10 scooters au maximum',
    changes: ['10 places au maximum', 'Places délimitées au sol'],
    photos: ['IMG_0990', 'IMG_0995'],
    pairs: [{ img: 'scooters', ext: 'jpg', label: 'Parking scooters' }],
    anchor: [1.2, 0.6, 31.5], cam: [17, 13, 4],
    prompt: `Photorealistic edit of THIS exact photo, same framing. Turn the scooter area into a tidy parking for 10 scooters maximum: 10 bays marked with crisp white painted lines and small numbers on fresh asphalt, the scooters parked neatly inside the bays. Keep the pines, the sea horizon and the sky identical.`,
  },
  {
    id: 'terrasse-pins', n: '08', chapter: 'abords',
    title: 'Terrasse sous les pins', sub: 'Des couverts en plus.',
    caption: 'Teck beige, comme le club house',
    changes: ['Nouvelle terrasse en teck beige', 'Plus de places de restauration'],
    photos: ['IMG_0991'],
    pairs: [{ img: 'pins', ext: 'jpg', label: 'Terrasse sous les pins' }],
    anchor: [3.6, 1, 21], cam: [17, 15, 16],
    prompt: `Photorealistic edit of THIS exact photo, same framing. Next to the scooter parking, add a raised beige teak deck terrace under the pines with restaurant tables and chairs, to gain seating. Matching the club house terrace. Keep the trees, sea horizon and sky identical.`,
  },
  {
    id: 'accueil', n: '09', chapter: 'interieur', interior: true,
    title: 'Accueil', sub: 'Bar arrondi en bois beige.',
    caption: 'À l’entrée, à gauche',
    changes: ['Bar d’accueil arrondi en bois beige', '« TC Bandol » sur le bar', 'Derrière, la machine à corder et la porte du back-office et de la cuisine'],
    photos: [],
    pairs: [{ img: 'accueil-bar', ext: 'jpg', land: true, label: 'Bar d’accueil' }, { img: 'sanitaires', ext: 'jpg', label: 'Sanitaires' }, { img: 'couloir-femmes', ext: 'jpg', label: 'Circulation PMR, côté femmes' }, { img: 'couloir-hommes', ext: 'jpg', label: 'Circulation PMR, côté hommes' }, { img: 'cabines-pmr', ext: 'jpg', label: 'Vestiaire et sanitaire PMR' }, { img: 'douche', ext: 'jpg', label: 'Douche de plain-pied' }],
    anchor: [2.3, 1.6, 4.6], cam: [8, 12, -8],
    prompt: `Interior of a renovated Mediterranean tennis & padel club house in Bandol, Provence. On the left as you enter, a curved reception bar in light beige oak with "TC BANDOL" lettering on its front, a computer and one receptionist. Exposed limestone and light concrete walls, grey aluminium glazing, terracotta and teak accents, warm natural light. Architectural photography, 24mm. --ar 3:4 --style raw`,
  },
  {
    id: 'proshop', n: '10', chapter: 'interieur', interior: true,
    title: 'Pro shop', sub: 'Un mur dédié.',
    caption: 'Raquettes et textile',
    changes: ['Mur de raquettes de padel et de tennis', 'Textile : portants, table et mannequin', 'Polos, sweats, robes, shorts, casquettes'],
    photos: [],
    pairs: [{ img: 'salon', ext: 'jpg', land: true, label: 'Salon et pro shop' }],
    anchor: [-1.5, 1.4, 7.0], cam: [4, 10, -9],
    prompt: `Same club house interior. One whole wall dedicated to a pro shop: padel rackets displayed in a neat grid on oak slats, padel and tennis apparel on a rail, and textile on a wall rail, a freestanding rail, an oak display table with folded shirts and caps, and a dress form. Calm, premium, Mediterranean light. --ar 3:4 --style raw`,
  },
  {
    id: 'restaurant', n: '11', chapter: 'interieur', interior: true,
    title: 'Restaurant', sub: 'Au fond à droite.',
    caption: 'La cuisine se devine derrière la vitre',
    changes: ['Tables de restaurant beiges', 'Cuisine derrière une baie vitrée'],
    photos: [],
    anchor: [-1.4, 1.2, -4.2], cam: [9, 12, 6],
    prompt: `Same club house interior. At the back on the right, a restaurant area with beige tables and rattan chairs. Behind it, the kitchen can be glimpsed through a large glazed partition in grey aluminium. Exposed stone, light concrete, teak. --ar 3:4 --style raw`,
  },
  {
    id: 'etage', n: '12', chapter: 'interieur', interior: true, level: 1,
    title: 'Étage', sub: 'Le R+1 réaménagé.',
    caption: 'Bureau, vestiaires, salle de réunion',
    changes: ['Bureau de direction', 'Vestiaires hommes et femmes', 'Salle de réunion ouverte sur la terrasse'],
    photos: [],
    pairs: [{ img: 'palier', ext: 'jpg', land: true, label: 'Palier de l’étage' }, { img: 'bureau', ext: 'jpg', land: true, label: 'Bureau de direction' }, { img: 'salle-reunion', ext: 'jpg', label: 'Salle de réunion' }, { img: 'vestiaires-etage', ext: 'jpg', label: 'Vestiaires de l’étage' }],
    anchor: [2.0, 4.0, -1.9], cam: [-3, 15, 10.5],
    prompt: `First floor of the same club house, seen from above with the roof lifted: a director's office by the window onto the roof terrace, men's and women's changing rooms with sage lockers and oak benches, and a meeting room with a long oak table for twelve opening through a wide glass door onto the teak terrace. Light oak floors, white partitions. --ar 3:4 --style raw`,
  },
];

// Material callouts shown in "Projet" for each stop (club-local metres). tex = texture set in assets/tex.
const TEAK = { label: 'Teck beige', tex: 'teak' };
export const SWATCHES = {
  facade: [
    { label: 'Béton', tex: 'concrete', at: [4.65, 1.6, -7.9] },
    { label: 'Pierre apparente', tex: 'stone', at: [6.15, 4.7, -0.6] },
    { label: 'Alu gris', color: '#6f7377', at: [6.15, 1.4, -3.4] },
  ],
  enseigne: [{ label: 'Lettrage rétroéclairé', color: '#f5e6cf', at: [6.25, 3.85, -2.4] }],
  baies: [
    { label: 'Alu gris', color: '#6f7377', at: [-3.75, 1.4, 1.2] },
    { label: 'Vitrage clair', color: '#a9c4c8', at: [-3.75, 1.1, 2.6] },
  ],
  'terrasse-avant': [{ ...TEAK, at: [9.5, 0.32, -2] }, { label: 'Garde-corps verre', color: '#bfd6d8', at: [13.2, 0.9, -6] }],
  'terrasse-laterale': [{ ...TEAK, at: [0, 0.3, 11.5] }, { label: 'Pergola alu', color: '#6f7377', at: [2.5, 3.05, 12] }],
  scooters: [{ label: 'Enrobé', tex: 'asphalt', at: [2.7, 0.05, 33.5] }, { label: 'Marquage blanc', color: '#f5f3ee', at: [0.3, 0.05, 28.46] }],
  'terrasse-haut': [{ ...TEAK, at: [-2.9, 3.25, 1.3] }, { label: 'Garde-corps verre', color: '#bfd6d8', at: [-1.2, 3.9, 2.0] }],
  'terrasse-pins': [{ ...TEAK, at: [3.0, 0.32, 17.6] }],
  accueil: [{ label: 'Bois clair', color: '#d8c09a', at: [2.3, 0.8, 3.7] }],
  proshop: [{ label: 'Tasseaux chêne', tex: 'oak', at: [-1.5, 1.6, 7.3] }],
  restaurant: [{ label: 'Parquet chêne', tex: 'oak', at: [-1.2, 0.06, -2] }],
  etage: [{ label: 'Parquet chêne', tex: 'oak', at: [2.6, 3.13, 1.3] }, { label: 'Casiers', color: '#8aa39b', at: [3.5, 4.0, -4.8] }],
};

export const ATTRIBUTION = 'Orthophoto, altimétrie et bâti © IGN · Courts © OpenStreetMap · Mobilier et plantes © Poly Haven (CC0) · Scooters « Gilera Runner » © _MC_ et « Vespa Scooter » © Marina Belov (Sketchfab), simplifiés · Raquettes « Padel Racket » © ARTEL_3D (CC BY 4.0) et « Wilson Tennis Racket » © shakira.clancy (Sketchfab), simplifiées · Son « Console Startup » © vibritherabjit123, Freesound (CC BY 4.0), raccourci et adouci · Ambiance des courts © itsadrizzit, Freesound (CC0) · Clic © benzix2, Freesound (CC0)';
