import { EXT, FLOORS, PAIRS } from './plan-data.js';

// All positions in metres. World: x = east, z = south, origin = OSM centre of the club.
// Club-local positions (hotspots, model) are relative to CLUB.

export const CLUB = { x: -59, z: -27 };          // club house footprint centre (OSM ways 145083110 + 145069940)
// Origin of the technical drawing in club-local metres. Its +x points north.
export const PLAN_ORIGIN = { x: -6.83, z: 8 };
export const GEO = { lat: 43.13494, lon: 5.74051 };

export const COLORS = {
  signal: 0xff6a2b,     // Bandol sunset orange: pins, scan line, the one action
  massing: 0xece6dc,    // neighbours as architect's model
};

// Areas kept free of generated pines and flattened under the model (club-local).
export const CLEAR_RECTS = [
  [32.7, 35.8, 38.1, 44.2], // padel kiosk
  [14, 1.5, 22, 5.6],    // crossing to the first court
  [9.4, 15, 14.1, 29.5], // forecourt to the pines
  [14, 24.9, 61, 29.5],  // cross path between tennis and padel
  [18.3, -10, 21, 26],   // footway along the fence
  [-14, -14, 16, 15],     // building, front and side terraces
  [-2, 14.5, 9.2, 25],    // deck of the terrace under the pines (the pines stand round it)
  [-2, 23.8, 6.1, 37.6],  // scooter parking
];
// First court west sideline. The break in the planting is aligned with
// the wicket, just north of the net. Dimensions are estimates from the aerial.
export const ACCESS = { pitch: 232498803, z: 3.55, half: 1.22 };
// Downhill from the club platform to the padel courts, in site metres.
export const walkGrade = x => .028 - .043 * Math.max(0, x - 20.5);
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

export const CHAPTERS = [
  { id: 'exterieur', label: 'Abords' },
  { id: 'rdc', label: 'RDC' },
  { id: 'r1', label: 'Étage' }
];

// Look-at in the drawing's (north,east) axes, then eye direction in site axes,
// and the width of the subject in metres. The camera fits the available viewport.
const ground = {
  salon: [4.85, 10.65, 4.8, 11, 6.4, 10.35],
  accueil: [10.65, 10.62, 2, 6, 8, 6.7],
  cuisine: [14.05, 10.69, 5, 10, 4, 6.9],
  reserve: [6.27, 7.43, -4, 10, -3, 4.5],
  pmr: [9.1, 6.89, -5, 10, -2, 4.7],
  dgt: [12.8, 8.09, 3, 14, 2, 6.2],
  vestF: [11.79, 5.19, 6, 12, -2, 6],
  douchesF: [11.84, 1.48, 3, 12, 5, 4.5],
  vestH: [13.94, 5.13, 6, 12, 2, 6],
  douchesH: [14.59, 1.45, 3, 12, 5, 4.8],
  esc: [15.36, 5.62, 3, 11, 2, 6.7],
};
const upstairs = {
  palier: [14.79, 6.11, -5, 12, 4, 7.9],
  reception: [11.5, 10.82, 7, 11, -3, 10.9],
  balcon2: [6.08, 10.65, 2, 6, 6, 5.4],
  perso: [12.17, 7.26, 4, 10, -3, 4.7],
  direction: [13.98, 1.45, 4, 9, 3, 5.7],
  balcon1: [11.31, 1.04, -3, 6, 4, 4.6],
  admin: [12.33, 4.42, 3, 10, -4, 5.2],
  terrasse: [7.67, 6.31, -6, 9, 4, 8.7]
};
const outside = {
  clubhouse: [8.07, 12.63, 17, 6, 9, 22, 3.69],
  terrasse1: [8.65, 14.63, 10, 7, -2, 19.8, 1.07],
  entree: [3.6, 13.6, 11, .52, 5.1, 10.4, 1.85],
  acces: [6.07, 5.83, -8, 6, 5, 13, 1.09],
  terrasse2: [-3.3, 11.28, 9, 1.07, 1.61, 10.6, 1.41],
  extension: [-9.54, 11.25, 8, 7, -3, 12.2, 1.03],
  scooters: [-18.11, 9.62, 7, 5, 3, 8.8, 1.02],
  cour: [16.68, 6.54, -2, 5, -9, 16, 1.96],
  cabanon: [-32, 42.25, 3, 2.94, 7, 10, 1.47],
};
const photoTitles = {
  'accueil-bar': 'Accueil et cuisine', 'clim': 'Déco-clim en aluminium gris',
  'cabines-pmr': 'Cabines de douche', 'douche': 'Douche individuelle',
  'entree': 'Façades et terrasse avant', 'bureau': 'Bureau de direction et balcon 1',
  'allee': 'Accès PMR', 'terrasse-haut': 'Terrasse du R+1'
};
export const HOTSPOTS = [];
function stops(chapter, rooms, views) {
  for (const [id, [x, z, dx, dy, dz, width, y]] of Object.entries(views)) {
    const room = rooms.find(r => r.id === id);
    const level = chapter === 'r1' ? 1 : 0;
    const interior = chapter !== 'exterieur';
    const pairs = room.pairs.map((img) => {
      const [ext, w, h] = PAIRS[img];
      return { img, ext, ratio: w / h, land: w > h, label: photoTitles[img] || room.name };
    });
    const norm = Math.hypot(dx, dy, dz);
    HOTSPOTS.push({
      id, chapter, level, interior, width, n: String(HOTSPOTS.length + 1).padStart(2, '0'),
      anchor: [PLAN_ORIGIN.x + z, y ?? (1.12 + level * 3.1), PLAN_ORIGIN.z - x],
      cam: [dx / norm, dy / norm, dz / norm],
      title: room.name, short: room.tag || room.name, sub: room.m2 || '', caption: room.desc, changes: room.changes,
      pairs
    });
  }
}
stops('exterieur', EXT, outside);
stops('rdc', FLOORS.rdc.rooms, ground);
stops('r1', FLOORS.r1.rooms, upstairs);

const composite = { label: 'Composite beige', color: '#d9c4a9' };
const guard = { label: 'Garde-corps en verre', color: '#b2d1d5' };
export const SWATCHES = {
  clubhouse: [{ label: 'Pierre apparente', tex: 'stone', at: [6.15, 1.5, 2.7] },
  { label: 'Béton clair', tex: 'concrete', at: [6.15, 4.6, -4.7] }],
  terrasse1: [{ ...composite, at: [8.05, .31, 1.2] }, { ...guard, at: [10.09, 1.13, -3.8] }],
  terrasse2: [{ label: 'Pergola en aluminium gris', color: '#757777', at: [6.87, 2.95, 11.62] }],
  extension: [{ ...composite, at: [6.41, .3, 16.58] }],
  terrasse: [{ ...guard, at: [-2.82, 4.23, -.27] }],
  scooters: [{ label: 'Dalles alvéolées grises', color: '#adada4', at: [3.35, .08, 25.14] }],
  reception: [{ label: 'Vinyle souple beige foncé', color: '#cbb9a1', at: [3.53, 3.36, -.157] }]
};

export const ATTRIBUTION = 'Orthophoto, altimétrie et bâti © IGN · Courts © OpenStreetMap · Mobilier et plantes © Poly Haven (CC0) · Scooters « Gilera Runner » © _MC_ et « Vespa Scooter » © Marina Belov (Sketchfab), simplifiés · Raquettes « Padel Racket » © ARTEL_3D (CC BY 4.0) et « Wilson Tennis Racket » © shakira.clancy (Sketchfab), simplifiées · Son « Console Startup » © vibritherabjit123, Freesound (CC BY 4.0), raccourci et adouci · Ambiance des courts © itsadrizzit, Freesound (CC0) · Clic © benzix2, Freesound (CC0)';
