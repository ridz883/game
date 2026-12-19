const PROFILE_KEY = 'strikefront_profile_v1';
const SETTINGS_KEY = 'strikefront_settings_v1';

export const RANKS = [
  { code: 'TR', name: 'TRAINEE', minExp: 0 },
  { code: 'PVT', name: 'PRIVATE', minExp: 500 },
  { code: 'CPL', name: 'CORPORAL', minExp: 1400 },
  { code: 'SGT', name: 'SERGEANT', minExp: 2800 },
  { code: 'LT', name: 'LIEUTENANT', minExp: 5000 },
  { code: 'CPT', name: 'CAPTAIN', minExp: 8500 },
  { code: 'MAJ', name: 'MAJOR', minExp: 14000 },
  { code: 'GEN', name: 'GENERAL', minExp: 22000 }
];

const DEFAULT_PROFILE = {
  nickname: 'OPERATOR',
  exp: 0,
  credits: 1000,
  kills: 0,
  deaths: 0,
  headshots: 0,
  matches: 0,
  wins: 0,
  selectedPrimary: 'm4a1'
};

const DEFAULT_SETTINGS = {
  graphics: 'medium',
  sensitivity: 1.0,
  adsSensitivity: 0.5,
  volume: 80,
  aimAssist: true,
  botDifficulty: 'normal'
};

export function getProfile() {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    return raw ? { ...DEFAULT_PROFILE, ...JSON.parse(raw) } : { ...DEFAULT_PROFILE };
  } catch {
    return { ...DEFAULT_PROFILE };
  }
}

export function saveProfile(profile) {
  localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
}

export function resetProfile() {
  localStorage.removeItem(PROFILE_KEY);
  return { ...DEFAULT_PROFILE };
}

export function getSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    return raw ? { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } : { ...DEFAULT_SETTINGS };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export function getRankInfo(exp) {
  let current = RANKS[0];
  let next = RANKS[1];
  for (let i = 0; i < RANKS.length; i++) {
    if (exp >= RANKS[i].minExp) {
      current = RANKS[i];
      next = RANKS[i + 1] || null;
    }
  }
  const progress = next
    ? Math.min(100, ((exp - current.minExp) / (next.minExp - current.minExp)) * 100)
    : 100;
  return { current, next, progress };
}

export function addMatchResult({ kills, deaths, headshots, won }) {
  const profile = getProfile();
  const prevRank = getRankInfo(profile.exp).current.name;

  const earnedExp = kills * 35 + headshots * 25 + (won ? 200 : 75);
  const earnedCredits = kills * 15 + headshots * 10 + (won ? 150 : 50);

  profile.kills += kills;
  profile.deaths += deaths;
  profile.headshots += headshots;
  profile.matches += 1;
  if (won) profile.wins += 1;
  profile.exp += earnedExp;
  profile.credits += earnedCredits;

  saveProfile(profile);

  const newRank = getRankInfo(profile.exp).current.name;
  return {
    profile,
    earnedExp,
    earnedCredits,
    rankedUp: newRank !== prevRank ? newRank : null
  };
}
