import { describe, expect, it } from 'vitest';
import { config } from '../src/core/config';
import { defaultPrefs, parsePrefs } from '../src/core/prefs';

describe('player settings (S7)', () => {
  const d = defaultPrefs(config);

  it('starts from config, and the system reduced-motion setting turns reduced motion on', () => {
    expect(d.lang).toBe(config.language.default);
    expect(d.captions).toBe(config.accessibility.soundCaptionsDefault);
    expect(d.highContrast).toBe(config.accessibility.highContrastDefault);
    expect(d.sound).toBe(config.sound.enabledDefault);
    expect(d.cameraId).toBe('');
    // Demo recorder: off unless the player switches it on (PRD 4.5).
    expect(d.recorder).toBe(config.recorder.defaultOn);
    expect(d.recorder).toBe(false);
    expect(defaultPrefs(config, true).reducedMotion).toBe(true);
  });

  it('round-trips a saved entry', () => {
    const saved = { ...d, lang: 'ms' as const, highContrast: !d.highContrast, captions: !d.captions, recorder: !d.recorder, cameraId: 'cam-2' };
    expect(parsePrefs(JSON.stringify(saved), d)).toEqual(saved);
  });

  it('falls back field by field on damaged or foreign entries', () => {
    expect(parsePrefs(null, d)).toEqual(d);
    expect(parsePrefs('{not json', d)).toEqual(d);
    expect(parsePrefs('[1,2]', d)).toEqual(d);
    const mixed = parsePrefs(JSON.stringify({ lang: 'fr', sound: 'yes', recorder: 1, highContrast: !d.highContrast, cameraId: 7 }), d);
    expect(mixed).toEqual({ ...d, highContrast: !d.highContrast });
  });
});
