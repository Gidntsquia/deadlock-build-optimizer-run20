// Personalization: a light touch from the user's own match history.
// It only sets how many late-game items the build plans for.
import type { UserSnapshot } from './types.ts';

export interface PersonalInsight {
  matches: number;
  medianMinutes: number;
  lateSlots: number;
  heroMatches: number;
  heroWinRate: number | null;
  text: string;
}

export const SHORT_GAME_MIN = 28;
export const LONG_GAME_MIN = 36;

export function personalInsight(user: UserSnapshot, heroId: number, heroName: string): PersonalInsight | null {
  const recent = user.matches.slice(0, 200); // newest first
  if (recent.length < 10) return null;
  const durations = recent.map((m) => m[1]).sort((a, b) => a - b);
  const mid = Math.floor(durations.length / 2);
  const medianS = durations.length % 2 ? durations[mid] : (durations[mid - 1] + durations[mid]) / 2;
  const medianMinutes = medianS / 60;
  const lateSlots = medianMinutes < SHORT_GAME_MIN ? 3 : medianMinutes > LONG_GAME_MIN ? 5 : 4;
  const onHero = user.matches.filter((m) => m[0] === heroId);
  const heroWinRate = onHero.length ? onHero.filter((m) => m[2] === 1).length / onHero.length : null;
  const why =
    lateSlots === 3 ? 'your games end early, so the late game is trimmed to 3 items'
    : lateSlots === 5 ? 'your games run long, so the late game is extended to 5 items'
    : 'that is a typical length, so the late game keeps the standard 4 items';
  const heroText = onHero.length
    ? ` You have ${onHero.length} ${heroName} matches (${Math.round((heroWinRate ?? 0) * 100)}% won).`
    : ` No ${heroName} matches in your history yet.`;
  return {
    matches: recent.length,
    medianMinutes,
    lateSlots,
    heroMatches: onHero.length,
    heroWinRate,
    text: `Your median match over your last ${recent.length} standard games is ${medianMinutes.toFixed(1)} min: ${why}.${heroText}`,
  };
}
