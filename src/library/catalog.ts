import type { TouchPadMode } from '../engine/input';
import type { LibraryGameId } from '../types';

export interface LibraryGameMeta {
  id: LibraryGameId;
  title: string;
  shortTitle: string;
  year: string;
  publisher: string;
  genre: string;
  diskFile: string;
  prgName: string;
  multiplayer: boolean;
  playersBadge: string;
  defaultPad: TouchPadMode;
  accent: string;
  accent2: string;
  badgeText: string;
  monitorLabel: string;
  sidSlug?: string;
}

export const LIBRARY_GAMES: LibraryGameMeta[] = [
  {
    id: 'olympic_games',
    title: 'OLYMPIC GAMES',
    shortTitle: 'OLYMPIC GAMES',
    year: '1984/85',
    publisher: 'EPYX',
    genre: 'SUMMER & WINTER (15 EVENTS)',
    diskFile: 'SUMMER1B / WINTGAM0',
    prgName: 'OLYMPIC GAMES',
    multiplayer: true,
    playersBadge: '1-8P LIVE',
    defaultPad: 'stick',
    accent: '#edf171',
    accent2: '#75cec8',
    badgeText: 'C=',
    monitorLabel: 'COMMODORE 1702 COLOR MONITOR',
  },
  {
    id: 'california_games',
    title: 'CALIFORNIA GAMES',
    shortTitle: 'CALI GAMES',
    year: '1987',
    publisher: 'EPYX',
    genre: '6 SOCAL SPORTS EVENTS',
    diskFile: 'CALIGAM0.D64',
    prgName: 'CALIFORNIA GAMES',
    multiplayer: true,
    playersBadge: '1-8P LIVE',
    defaultPad: 'stick',
    accent: '#ff7e5f',
    accent2: '#38e8d8',
    badgeText: 'CA',
    monitorLabel: 'SOCAL BEACH ARCADE EDITION',
  },
  {
    id: 'boulder_dash',
    title: 'BOULDER DASH',
    shortTitle: 'BOULDER DASH',
    year: '1984',
    publisher: 'FIRST STAR',
    genre: 'CAVE PUZZLE ACTION',
    diskFile: 'BDASH01.T64',
    prgName: 'BOULDER DASH',
    multiplayer: true,
    playersBadge: '1-2P LIVE',
    defaultPad: 'dpad',
    accent: '#f4b942',
    accent2: '#5eead4',
    badgeText: 'BD',
    monitorLabel: 'ROCKFORD MINE MONITOR MK-I',
    sidSlug: 'boulder_dash',
  },
  {
    id: 'bruce_lee',
    title: 'BRUCE LEE',
    shortTitle: 'BRUCE LEE',
    year: '1985',
    publisher: 'DATASOFT',
    genre: 'MARTIAL ARTS PLATFORMER',
    diskFile: 'BRUCEL-I.T64',
    prgName: 'BRUCE LEE',
    multiplayer: true,
    playersBadge: '1-2P LIVE',
    defaultPad: 'dpad',
    accent: '#f5c542',
    accent2: '#dc3545',
    badgeText: 'BL',
    monitorLabel: 'JADE PAGODA ARCADE FRAME',
    sidSlug: 'bruce_lee',
  },
  {
    id: 'bubble_bobble',
    title: 'BUBBLE BOBBLE',
    shortTitle: 'BUBBLE BOBBLE',
    year: '1987',
    publisher: 'FIREBIRD',
    genre: 'CO-OP ARCADE PLATFORMER',
    diskFile: 'BUBBLEBO.T64',
    prgName: 'BUBBLE BOBBLE+',
    multiplayer: true,
    playersBadge: '1-2P LIVE',
    defaultPad: 'dpad',
    accent: '#5ce1ff',
    accent2: '#ff77c8',
    badgeText: 'BB',
    monitorLabel: 'TAITO BUBBLE CABINET CRT',
    sidSlug: 'bubble_bobble',
  },
  {
    id: 'ik_plus',
    title: 'IK+ (KARATE+)',
    shortTitle: 'IK+',
    year: '1987',
    publisher: 'SYSTEM 3',
    genre: '3-FIGHTER KARATE DUEL',
    diskFile: 'IKPLUS.D64',
    prgName: 'IK+',
    multiplayer: true,
    playersBadge: '1-2P LIVE',
    defaultPad: 'stick',
    accent: '#ff9447',
    accent2: '#ffd86b',
    badgeText: 'IK',
    monitorLabel: 'SUNSET DOJO TOURNAMENT CRT',
  },
  {
    id: 'archon',
    title: 'ARCHON',
    shortTitle: 'ARCHON',
    year: '1983',
    publisher: 'ELECTRONIC ARTS',
    genre: 'STRATEGY + ARENA COMBAT',
    diskFile: 'ARCHON1.T64',
    prgName: 'ARCHON+',
    multiplayer: true,
    playersBadge: '1-2P LIVE',
    defaultPad: 'stick',
    accent: '#d9b8ff',
    accent2: '#f3d16c',
    badgeText: 'AR',
    monitorLabel: 'LIGHT & DARK ARCANE BOARD',
  },
  {
    id: 'wizball',
    title: 'WIZBALL',
    shortTitle: 'WIZBALL',
    year: '1987',
    publisher: 'MINDSCAPE',
    genre: 'SURREAL PAINT SHOOTER',
    diskFile: 'WIZBALL.T64',
    prgName: 'WIZBALL USA+',
    multiplayer: true,
    playersBadge: '1-4P LIVE',
    defaultPad: 'stick',
    accent: '#ff66cc',
    accent2: '#4dffb8',
    badgeText: 'WZ',
    monitorLabel: 'SENSIBLE COLOR SPECTRUM LAB',
  },
  {
    id: 'ghostbusters',
    title: 'GHOSTBUSTERS',
    shortTitle: 'GHOSTBUSTERS',
    year: '1984',
    publisher: 'ACTIVISION',
    genre: 'ECTO-1 & PROTON ACTION',
    diskFile: 'GHOSTBU1.T64',
    prgName: 'GHOSTBUSTERS+',
    multiplayer: false,
    playersBadge: '1P ARCADE',
    defaultPad: 'stick',
    accent: '#63ff5c',
    accent2: '#ffe142',
    badgeText: 'GB',
    monitorLabel: 'ECTO-1 PK-ENERGY CONSOLE',
    sidSlug: 'ghostbusters',
  },
  {
    id: 'impossible_mission',
    title: 'IMPOSSIBLE MISSION',
    shortTitle: 'IMP. MISSION',
    year: '1984',
    publisher: 'EPYX',
    genre: 'ESPIONAGE PLATFORMER',
    diskFile: 'IMPMIS1.D64',
    prgName: 'IMP. MISSION+',
    multiplayer: false,
    playersBadge: '1P ARCADE',
    defaultPad: 'dpad',
    accent: '#58f287',
    accent2: '#9fb3c8',
    badgeText: 'IM',
    monitorLabel: 'ATOMBENDER SECURITY TERMINAL',
  },
  {
    id: 'paranoid',
    title: 'PARANOID',
    shortTitle: 'PARANOID',
    year: '1991',
    publisher: 'DIGITAL UGD.',
    genre: 'NEON BREAKOUT ARCADE',
    diskFile: 'PARANOID.D64',
    prgName: 'PARANOID',
    multiplayer: false,
    playersBadge: '1P ARCADE',
    defaultPad: 'stick',
    accent: '#ff4fd8',
    accent2: '#42e8ff',
    badgeText: 'PN',
    monitorLabel: 'CYBER BREAKER LASER DECK',
    sidSlug: 'paranoid',
  },
  {
    id: 'turrican_2',
    title: 'TURRICAN II',
    shortTitle: 'TURRICAN II',
    year: '1991',
    publisher: 'RAINBOW ARTS',
    genre: 'RUN & GUN SCI-FI ACTION',
    diskFile: 'TURRI2D0.D64',
    prgName: 'TURRICAN II+',
    multiplayer: false,
    playersBadge: '1P ARCADE',
    defaultPad: 'dpad',
    accent: '#38d9ff',
    accent2: '#ff8f3a',
    badgeText: 'T2',
    monitorLabel: 'ASSAULT SUIT HUD MK-II',
  },
  {
    id: 'last_ninja_2',
    title: 'LAST NINJA II',
    shortTitle: 'LAST NINJA 2',
    year: '1988',
    publisher: 'SYSTEM 3',
    genre: 'ISOMETRIC NYC ADVENTURE',
    diskFile: 'LNINJA2A.D64',
    prgName: 'LAST NINJA 2+',
    multiplayer: false,
    playersBadge: '1P ARCADE',
    defaultPad: 'stick',
    accent: '#e63946',
    accent2: '#7a8bff',
    badgeText: 'N2',
    monitorLabel: 'BACK WITH A VENGEANCE NYC',
    sidSlug: 'last_ninja_2',
  },
  {
    id: 'elite',
    title: 'ELITE',
    shortTitle: 'ELITE',
    year: '1985',
    publisher: 'FIREBIRD',
    genre: '3D WIREFRAME SPACE SIM',
    diskFile: 'ELITE-E.D64',
    prgName: 'ELITE V1.0+',
    multiplayer: false,
    playersBadge: '1P SIM',
    defaultPad: 'stick',
    accent: '#ffb838',
    accent2: '#55ff99',
    badgeText: 'EL',
    monitorLabel: 'COBRA MK III FLIGHT DECK',
    sidSlug: 'elite',
  },
  {
    id: 'pirates',
    title: "SID MEIER'S PIRATES!",
    shortTitle: 'PIRATES!',
    year: '1987',
    publisher: 'MICROPROSE',
    genre: 'CARIBBEAN NAVAL ADVENTURE',
    diskFile: 'PIRATES!.D64',
    prgName: 'PIRATES!+',
    multiplayer: false,
    playersBadge: '1P ADVENTURE',
    defaultPad: 'stick',
    accent: '#f0c75e',
    accent2: '#4cc9f0',
    badgeText: 'PR',
    monitorLabel: 'SPANISH MAIN CAPTAIN CHART',
  },
  {
    id: 'defender_of_the_crown',
    title: 'DEFENDER OF CROWN',
    shortTitle: 'DEF. OF CROWN',
    year: '1987',
    publisher: 'CINEMAWARE',
    genre: 'MEDIEVAL STRATEGY & JOUST',
    diskFile: 'DOTC-E.D64',
    prgName: 'DEFENDER OTC.+',
    multiplayer: false,
    playersBadge: '1P STRATEGY',
    defaultPad: 'stick',
    accent: '#e63946',
    accent2: '#f4c542',
    badgeText: 'DC',
    monitorLabel: 'ROYAL BANNER CHRONICLE',
    sidSlug: 'dotc',
  },
  {
    id: 'giana_sisters',
    title: 'GREAT GIANA SISTERS',
    shortTitle: 'GIANA SISTERS',
    year: '1987',
    publisher: 'RAINBOW ARTS',
    genre: 'DREAMLAND PLATFORMER',
    diskFile: 'GIANA1.D64',
    prgName: 'GREAT GIANA S.+',
    multiplayer: true,
    playersBadge: '1-2P / LIVE',
    defaultPad: 'dpad',
    accent: '#ff5eb8',
    accent2: '#4de8ff',
    badgeText: 'GS',
    monitorLabel: 'RAINBOW ARTS DREAMLAND CRT',
    sidSlug: 'giana_sisters',
  },
  {
    id: 'maniac_mansion',
    title: 'MANIAC MANSION',
    shortTitle: 'MANIAC MANSION',
    year: '1987',
    publisher: 'LUCASFILM',
    genre: 'SCUMM HORROR ADVENTURE',
    diskFile: 'MANIACD0.D64',
    prgName: 'MANIAC MANSION',
    multiplayer: false,
    playersBadge: '1P SCUMM',
    defaultPad: 'stick',
    accent: '#a8ff47',
    accent2: '#d966ff',
    badgeText: 'MM',
    monitorLabel: 'EDISON MANSION SCUMM DECK',
  },
  {
    id: 'zak_mckracken',
    title: 'ZAK MCKRACKEN',
    shortTitle: 'ZAK MCKRACKEN',
    year: '1988',
    publisher: 'LUCASFILM',
    genre: 'ALIEN SCUMM ADVENTURE',
    diskFile: 'ZAK-I0.D64',
    prgName: 'ZAK MCKRACKEN',
    multiplayer: false,
    playersBadge: '1P SCUMM',
    defaultPad: 'stick',
    accent: '#3cf2d9',
    accent2: '#ff9642',
    badgeText: 'ZM',
    monitorLabel: 'NATIONAL INQUISITOR TERMINAL',
  },
];

export function getLibraryGame(id: LibraryGameId): LibraryGameMeta {
  return LIBRARY_GAMES.find((g) => g.id === id) ?? LIBRARY_GAMES[0];
}

/**
 * Dynamically adapts the entire outer Web UI (cabinet bezel, backdrop, topbar title,
 * badge, monitor label, and accent LEDs) to match the active game!
 * Keeps Main Library Hub & Olympic Games 100% authentic Commodore 64 style.
 */
export function applyGameTheme(gameId: LibraryGameId | 'c64_hub'): void {
  const appEl = document.getElementById('app');
  const titleEl = document.querySelector('.c64-brand h1');
  const badgeEl = document.querySelector('.c64-badge');
  const modelEl = document.querySelector('.crt-model');

  if (gameId === 'c64_hub' || gameId === 'olympic_games') {
    appEl?.setAttribute('data-theme', 'c64');
    if (badgeEl) badgeEl.textContent = 'C=';
    if (titleEl) {
      titleEl.innerHTML =
        gameId === 'c64_hub'
          ? 'COMMODORE 64 <span>20 C64 CLASSICS</span>'
          : 'COMMODORE 64 <span>EPYX GAMES</span>';
    }
    if (modelEl) modelEl.textContent = 'COMMODORE 1702 COLOR MONITOR';
    return;
  }

  const meta = getLibraryGame(gameId);
  appEl?.setAttribute('data-theme', meta.id);
  if (badgeEl) badgeEl.textContent = meta.badgeText;
  if (titleEl) {
    titleEl.innerHTML = `${meta.shortTitle} <span>${meta.year} ${meta.publisher}</span>`;
  }
  if (modelEl) modelEl.textContent = meta.monitorLabel;
}

const HS_PREFIX = 'c64_lib_hs_';
export function loadHighScore(gameId: LibraryGameId, fallback = 0): number {
  try {
    const raw = window.localStorage.getItem(HS_PREFIX + gameId);
    const n = raw ? Number(raw) : fallback;
    return Number.isFinite(n) && n > fallback ? n : fallback;
  } catch {
    return fallback;
  }
}

export function saveHighScore(gameId: LibraryGameId, score: number): boolean {
  const prev = loadHighScore(gameId, 0);
  if (score > prev) {
    try {
      window.localStorage.setItem(HS_PREFIX + gameId, String(Math.round(score)));
    } catch {
      // ignore storage quota
    }
    return true;
  }
  return false;
}
