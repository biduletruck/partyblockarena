import { loadSave } from './storage';

export function haptic(ms = 10): void {
  if (!loadSave().haptics) return;
  try {
    navigator.vibrate?.(ms);
  } catch {
    // Vibration is best-effort.
  }
}
