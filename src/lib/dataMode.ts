/**
 * Mode « site statique » (GitHub Pages) : l'interface interroge directement
 * Open-Meteo depuis le navigateur, sans serveur Express.
 *
 * Activé à la compilation par `VITE_STATIC_DATA=true`. Par défaut le frontend
 * passe par `/api` et conserve donc le comportement de développement.
 */
export const STATIC_DATA = import.meta.env.VITE_STATIC_DATA === 'true';
