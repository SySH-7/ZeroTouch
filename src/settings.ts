import type { ViewMode } from './game';

export type Quality = 'performance' | 'balanced' | 'high';
export type Settings = {
  view: ViewMode;
  quality: Quality;
  volume: number;
  sensitivity: number;
  showStatus: boolean;
  showDebug: boolean;
  previewSize: 'off' | 'small' | 'large';
};

const key = 'zerotouch.preferences.v1';
const defaults: Settings = {
  view: 'arcade', quality: 'balanced', volume: 0.52, sensitivity: 1,
  showStatus: true, showDebug: false, previewSize: 'small',
};

export function readSettings(): Settings {
  try {
    const stored = JSON.parse(localStorage.getItem(key) ?? '{}');
    if (typeof stored !== 'object' || !stored) return { ...defaults };
    return {
      view: stored.view === 'immersive' ? 'immersive' : 'arcade',
      quality: stored.quality === 'high' || stored.quality === 'performance' ? stored.quality : defaults.quality,
      volume: typeof stored.volume === 'number' && stored.volume >= 0 && stored.volume <= 1 ? stored.volume : defaults.volume,
      sensitivity: typeof stored.sensitivity === 'number' && stored.sensitivity >= 0.65 && stored.sensitivity <= 1.65 ? stored.sensitivity : 1,
      showStatus: stored.showStatus !== false,
      showDebug: stored.showDebug === true,
      previewSize: stored.previewSize === 'off' || stored.previewSize === 'large' ? stored.previewSize : 'small',
    };
  } catch {
    return { ...defaults };
  }
}

export function saveSettings(settings: Settings) {
  try { localStorage.setItem(key, JSON.stringify(settings)); } catch {
    // Keep this session playable when browser storage is unavailable.
  }
}
