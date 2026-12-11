// The only place the app loads player snapshots. Used by the validation report only.
import zergggyInfernus from '../../data/zergggy/infernus-purchases.json';
import deathyLash from '../../data/validation/deathy-lash-purchases.json';
import zergggyMina from '../../data/validation/zergggy-mina-purchases.json';
import type { ZergggyMatch } from '../types.ts';

export interface ValidationSet {
  player: string;
  heroId: number;
  heroName: string;
  matches: ZergggyMatch[];
}

export const VALIDATION_SETS: ValidationSet[] = [
  { player: 'Zergggy', heroId: 1, heroName: 'Infernus', matches: zergggyInfernus as unknown as ZergggyMatch[] },
  { player: 'Deathy', heroId: 31, heroName: 'Lash', matches: deathyLash as unknown as ZergggyMatch[] },
  { player: 'Zergggy', heroId: 63, heroName: 'Mina', matches: zergggyMina as unknown as ZergggyMatch[] },
];

export const VALIDATION_HERO_ID = 1; // Infernus
export const zergggyMatches = VALIDATION_SETS[0].matches;
