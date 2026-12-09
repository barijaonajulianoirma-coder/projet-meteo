/**
 * Géométrie partagée de la carte schématique de Madagascar.
 * Coordonnées exprimées en longitude/latitude, projetées dans un repère 0–100.
 */
export const MAP_BOUNDS = { latMin: -25.8, latMax: -11.3, lonMin: 42.6, lonMax: 50.8 } as const;

/** Contour simplifié de Madagascar, dessiné dans le repère lon/lat de la carte. */
export const MADAGASCAR_OUTLINE: [number, number][] = [
  [49.4, -12.3],
  [50.1, -14.1],
  [50.0, -15.6],
  [49.6, -17.1],
  [49.1, -19.0],
  [48.4, -20.7],
  [47.6, -22.4],
  [47.0, -23.9],
  [46.4, -25.1],
  [45.2, -25.7],
  [43.9, -25.2],
  [43.5, -23.9],
  [43.3, -22.4],
  [43.7, -20.9],
  [44.3, -19.0],
  [44.1, -17.4],
  [44.8, -16.2],
  [45.6, -15.7],
  [46.6, -15.7],
  [47.4, -14.7],
  [48.0, -13.9],
  [48.6, -13.2],
  [49.1, -12.6],
];

export function project(longitude: number, latitude: number): { x: number; y: number } {
  return {
    x: ((longitude - MAP_BOUNDS.lonMin) / (MAP_BOUNDS.lonMax - MAP_BOUNDS.lonMin)) * 100,
    y: ((MAP_BOUNDS.latMax - latitude) / (MAP_BOUNDS.latMax - MAP_BOUNDS.latMin)) * 100,
  };
}

export const MADAGASCAR_OUTLINE_PATH = `${MADAGASCAR_OUTLINE.map(([longitude, latitude], index) => {
  const { x, y } = project(longitude, latitude);
  return `${index === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)}`;
}).join(' ')} Z`;
