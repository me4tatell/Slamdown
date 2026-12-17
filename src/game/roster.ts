import type { WrestlerId, WrestlerRosterDef } from './types';

export const RING_HALF = 4.15;
export const RING_PLAYER_BOUND = 3.72;

export const ROSTER: WrestlerRosterDef[] = [
  {
    id: 'stonebreaker',
    name: 'STONEBREAKER',
    shortName: 'STN-BRK',
    epithet: 'THE BRAWLER',
    finisherName: 'JAWBREAKER STUNNER',
    finisherKind: 'stunner',
    style: {
      heightScale: 1.0,
      widthScale: 1.04,
      headGear: 'baldGoatee',
      torsoGear: 'vest',
      tights: 'trunks',
      elbowPad: 'none',
      kneePads: true,
    },
    ratings: { power: 9, speed: 7, tough: 9 },
    stats: {
      maxHp: 110,
      walkSpeed: 4.35,
      runSpeed: 7.45,
      damageMult: 1.05,
      momentumMult: 1.05,
    },
    palette: {
      skin: '#e8b38c',
      trunks: '#1d222c',
      trim: '#facc15',
      boots: '#12161f',
      hair: '#3b2b20',
      accent: '#facc15',
      tape: '#f1f5f9',
      pad: '#181d27',
      hudPrimary: '#facc15',
      hudSecondary: '#38bdf8',
    },
  },
  {
    id: 'titan',
    name: 'THE TITAN',
    shortName: 'TITAN',
    epithet: 'MAIN EVENTER',
    finisherName: 'TITAN BOTTOM',
    finisherKind: 'titanBottom',
    style: {
      heightScale: 1.05,
      widthScale: 1.08,
      headGear: 'buzzShades',
      torsoGear: 'bare',
      tights: 'trunks',
      elbowPad: 'right',
      kneePads: true,
    },
    ratings: { power: 9, speed: 8, tough: 8 },
    stats: {
      maxHp: 108,
      walkSpeed: 4.5,
      runSpeed: 7.75,
      damageMult: 1.04,
      momentumMult: 1.12,
    },
    palette: {
      skin: '#c4865a',
      trunks: '#111827',
      trim: '#38bdf8',
      boots: '#0f172a',
      hair: '#18181b',
      accent: '#38bdf8',
      tape: '#e2e8f0',
      pad: '#1e293b',
      hudPrimary: '#38bdf8',
      hudSecondary: '#fbbf24',
    },
  },
  {
    id: 'relampago',
    name: 'EL RELÁMPAGO',
    shortName: 'RELAMP',
    epithet: 'HIGH FLYER',
    finisherName: 'METEOR CUTTER',
    finisherKind: 'meteorCutter',
    style: {
      heightScale: 0.94,
      widthScale: 0.93,
      headGear: 'luchaMask',
      torsoGear: 'bare',
      tights: 'longTights',
      elbowPad: 'both',
      kneePads: false,
    },
    ratings: { power: 7, speed: 10, tough: 7 },
    stats: {
      maxHp: 98,
      walkSpeed: 5.05,
      runSpeed: 8.65,
      damageMult: 0.96,
      momentumMult: 1.16,
    },
    palette: {
      skin: '#d99e73',
      trunks: '#0284c7',
      trim: '#facc15',
      boots: '#f8fafc',
      hair: '#0284c7',
      accent: '#fbbf24',
      tape: '#ffffff',
      pad: '#e0f2fe',
      hudPrimary: '#0ea5e9',
      hudSecondary: '#fde047',
    },
  },
  {
    id: 'viper',
    name: 'IRON VIPER',
    shortName: 'VIPER',
    epithet: 'THE MONSTER',
    finisherName: 'CHOKESLAM',
    finisherKind: 'chokeslam',
    style: {
      heightScale: 1.1,
      widthScale: 1.14,
      headGear: 'viperMaskMohawk',
      torsoGear: 'singlet',
      tights: 'longTights',
      elbowPad: 'both',
      kneePads: true,
    },
    ratings: { power: 10, speed: 6, tough: 10 },
    stats: {
      maxHp: 120,
      walkSpeed: 4.05,
      runSpeed: 7.05,
      damageMult: 1.12,
      momentumMult: 0.96,
    },
    palette: {
      skin: '#dfb090',
      trunks: '#b91c1c',
      trim: '#111827',
      boots: '#111827',
      hair: '#dc2626',
      accent: '#ef4444',
      tape: '#991b1b',
      pad: '#1f2937',
      hudPrimary: '#ef4444',
      hudSecondary: '#f97316',
    },
  },
];

export function getWrestlerDef(id: WrestlerId): WrestlerRosterDef {
  return ROSTER.find((w) => w.id === id) ?? ROSTER[0];
}

export function getOpponentOrder(playerId: WrestlerId): WrestlerRosterDef[] {
  const others = ROSTER.filter((w) => w.id !== playerId);
  const mirror = getWrestlerDef(playerId);
  // Make an "ALTER EGO" mirror champion variant for round 4+
  const shadowMirror: WrestlerRosterDef = {
    ...mirror,
    name: `DARK ${mirror.name.replace(/^THE |^EL /, '')}`,
    shortName: 'SHADOW',
    epithet: 'UNDISPUTED CHAMP',
    palette: {
      ...mirror.palette,
      trunks: '#581c87',
      trim: '#fbbf24',
      accent: '#f43f5e',
      hudPrimary: '#f43f5e',
      hudSecondary: '#fbbf24',
    },
  };
  return [...others, shadowMirror];
}

export function getRoundTitle(round: number): string {
  switch (round) {
    case 1:
      return 'OPENING BOUT';
    case 2:
      return '#1 CONTENDER';
    case 3:
      return 'INTERCONTINENTAL';
    case 4:
      return 'WORLD CHAMPIONSHIP';
    default:
      return `TITLE DEFENSE #${round - 4}`;
  }
}
