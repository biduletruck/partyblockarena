export type Lang = 'fr' | 'en';

export interface SaveData {
  best: number;
  coins: number;
  lang: Lang;
  sound: boolean;
  haptics: boolean;
  /** Stable anonymous identity used to reclaim the same account on the server. */
  deviceId: string;
  pseudo: string;
  avatar: number;
  tutorialSeen: boolean;
}

const KEY = 'blockparty.save.v1';

function detectLang(): Lang {
  const raw = typeof navigator !== 'undefined' ? (navigator.language ?? '') : '';
  return raw.toLowerCase().startsWith('fr') ? 'fr' : 'en';
}

function defaults(): SaveData {
  return {
    best: 0,
    coins: 0,
    lang: detectLang(),
    sound: true,
    haptics: true,
    deviceId: '',
    pseudo: '',
    avatar: 0,
    tutorialSeen: false,
  };
}

let cache: SaveData | null = null;

export function loadSave(): SaveData {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SaveData>;
      if (parsed.lang !== 'fr' && parsed.lang !== 'en') delete parsed.lang;
      cache = { ...defaults(), ...parsed };
      return cache;
    }
  } catch {
    // Corrupted or unavailable storage: fall back to defaults.
  }
  cache = defaults();
  return cache;
}

export function updateSave(patch: Partial<SaveData>): SaveData {
  const next = { ...loadSave(), ...patch };
  cache = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Private mode / quota: keep the in-memory value.
  }
  return next;
}
