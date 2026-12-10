// The only place the app loads Zergggy's snapshot. Used by the validation report only.
import purchases from '../../data/zergggy/infernus-purchases.json';
import type { ZergggyMatch } from '../types.ts';

export const VALIDATION_HERO_ID = 1; // Infernus
export const zergggyMatches = purchases as unknown as ZergggyMatch[];
