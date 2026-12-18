// Player settings (PRD 4.1 S7): language, reduced motion, high contrast, sound, sound captions, the chosen camera and
// the demo recorder (PRD 4.5, off by default).
// Pure: the renderer keeps them in localStorage; this module only builds defaults and checks what comes back, so a
// damaged or old entry falls back to defaults field by field instead of breaking the app.
import type { GameConfig } from './config';
import { isLang, type Lang } from './i18n';

export interface Prefs {
  lang: Lang;
  reducedMotion: boolean;
  highContrast: boolean;
  sound: boolean;
  captions: boolean;
  /** Demo recorder: records the app window and the session tape to Videos/Buntal while a session runs. */
  recorder: boolean;
  /** MediaDeviceInfo.deviceId of the chosen camera; empty = the system's default camera. */
  cameraId: string;
}

/** Defaults come from config; `systemReducedMotion` is the OS setting (prefers-reduced-motion), which wins when on. */
export function defaultPrefs(cfg: GameConfig, systemReducedMotion = false): Prefs {
  const a = cfg.accessibility;
  return {
    lang: isLang(cfg.language.default) ? cfg.language.default : 'en',
    reducedMotion: a.reducedMotionDefault || systemReducedMotion,
    highContrast: a.highContrastDefault,
    sound: cfg.sound.enabledDefault,
    captions: a.soundCaptionsDefault,
    recorder: cfg.recorder.defaultOn,
    cameraId: '',
  };
}

/** Reads a stored JSON string; every field that is missing or of the wrong type keeps its default. */
export function parsePrefs(raw: string | null, defaults: Prefs): Prefs {
  if (!raw) return { ...defaults };
  let o: Record<string, unknown>;
  try {
    const v: unknown = JSON.parse(raw);
    if (!v || typeof v !== 'object' || Array.isArray(v)) return { ...defaults };
    o = v as Record<string, unknown>;
  } catch {
    return { ...defaults };
  }
  const bool = (k: keyof Prefs): boolean => (typeof o[k] === 'boolean' ? (o[k] as boolean) : (defaults[k] as boolean));
  return {
    lang: typeof o.lang === 'string' && isLang(o.lang) ? o.lang : defaults.lang,
    reducedMotion: bool('reducedMotion'),
    highContrast: bool('highContrast'),
    sound: bool('sound'),
    captions: bool('captions'),
    recorder: bool('recorder'),
    cameraId: typeof o.cameraId === 'string' && o.cameraId.length <= 512 ? o.cameraId : defaults.cameraId,
  };
}
