import type { HighScoreEntry, WrestlerId } from './types';

const STORAGE_KEY = 'slamdown00_highscores_v1';
const MAX_ENTRIES = 6;

const DEFAULT_SCORES: HighScoreEntry[] = [
  { initials: 'TTN', score: 19400, wins: 5, wrestlerId: 'titan', date: 1 },
  { initials: 'STB', score: 15200, wins: 4, wrestlerId: 'stonebreaker', date: 2 },
  { initials: 'VPR', score: 11600, wins: 3, wrestlerId: 'viper', date: 3 },
  { initials: 'RLM', score: 8300, wins: 2, wrestlerId: 'relampago', date: 4 },
  { initials: 'KID', score: 4900, wins: 1, wrestlerId: 'stonebreaker', date: 5 },
];

export function loadHighScores(): HighScoreEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [...DEFAULT_SCORES];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return [...DEFAULT_SCORES];
    return parsed
      .filter(
        (e): e is HighScoreEntry =>
          typeof e?.initials === 'string' &&
          typeof e?.score === 'number' &&
          Number.isFinite(e.score)
      )
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_ENTRIES);
  } catch {
    return [...DEFAULT_SCORES];
  }
}

export function isQualifyingScore(score: number): boolean {
  if (score <= 0) return false;
  const list = loadHighScores();
  if (list.length < MAX_ENTRIES) return true;
  return score > list[list.length - 1].score;
}

export function saveHighScore(
  initials: string,
  score: number,
  wins: number,
  wrestlerId: WrestlerId
): HighScoreEntry[] {
  const clean =
    initials
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 3) || 'PLY';
  const list = loadHighScores();
  const next: HighScoreEntry = {
    initials: clean.padEnd(3, ' ').trim() || 'PLY',
    score: Math.round(score),
    wins,
    wrestlerId,
    date: Date.now(),
  };
  const merged = [...list, next]
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_ENTRIES);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
  return merged;
}

export function getTopScore(): number {
  const list = loadHighScores();
  return list[0]?.score ?? 0;
}
