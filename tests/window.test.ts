import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { config } from '../src/core/config';
import { isAppOrigin, windowOptions } from '../src/main/window-options';

describe('window security', () => {
  const opts = windowOptions(config, '/app/preload.js', '#000');

  it('isolates the renderer from Node', () => {
    expect(opts.webPreferences.contextIsolation).toBe(true);
    expect(opts.webPreferences.nodeIntegration).toBe(false);
    expect(opts.webPreferences.webSecurity).toBe(true);
  });

  it('uses the configured size and minimum', () => {
    expect([opts.width, opts.height, opts.minWidth, opts.minHeight]).toEqual([
      config.window.width, config.window.height, config.window.minWidth, config.window.minHeight,
    ]);
  });

  it('grants media only to the app folder', () => {
    expect(isAppOrigin('file:///app/renderer/index.html', 'file:///app/renderer')).toBe(true);
    expect(isAppOrigin('https://example.com/', 'file:///app/renderer')).toBe(false);
  });

  it('ships a CSP that allows SDK blob workers and nothing remote', () => {
    const html = readFileSync(resolve(__dirname, '../src/renderer/index.html'), 'utf8');
    const csp = /Content-Security-Policy" content="([^"]+)"/.exec(html)?.[1] ?? '';
    expect(csp).toContain("worker-src 'self' blob:");
    expect(csp).toContain("default-src 'self'");
    expect(csp).not.toMatch(/https?:/);
  });
});

describe('permission handler', () => {
  it('grants only media, only to the app pages', async () => {
    const { allowPermission } = await import('../src/main/window-options');
    expect(allowPermission('media', 'file:///app/renderer/index.html', 'file:///app/renderer')).toBe(true);
    expect(allowPermission('geolocation', 'file:///app/renderer/index.html', 'file:///app/renderer')).toBe(false);
    expect(allowPermission('media', 'https://example.com/', 'file:///app/renderer')).toBe(false);
    // Demo recorder (PRD 4.5): window capture for the app's own page only.
    expect(allowPermission('display-capture', 'file:///app/renderer/index.html', 'file:///app/renderer')).toBe(true);
    expect(allowPermission('display-capture', 'https://example.com/', 'file:///app/renderer')).toBe(false);
    expect(allowPermission('notifications', 'file:///app/renderer/index.html', 'file:///app/renderer')).toBe(false);
  });
});
