import { describe, expect, it } from 'vitest';
import { config } from '../src/core/config';
import { TideTracker } from '../src/core/tide';
import { cardFiles } from '../src/main/card-save';

// Smallest valid PNG header bytes are enough: main checks the signature, it does not decode the image.
const pngBytes = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from('rest-of-png')]);
const png = `data:image/png;base64,${pngBytes.toString('base64')}`;
const when = new Date(2026, 11, 18, 21, 5);
const card = new TideTracker(config).card({ level: 'l1', plankton: 4 }, when);

describe('Save card (S6)', () => {
  it('names the PNG and JSON buntal-card-<YYYYMMDD-HHMM> and keeps the bytes', () => {
    const f = cardFiles({ png, card }, config.card, when);
    expect(f?.png.name).toBe('buntal-card-20261218-2105.png');
    expect(f?.json.name).toBe('buntal-card-20261218-2105.json');
    expect(Buffer.from(f!.png.data).equals(pngBytes)).toBe(true);
    expect(JSON.parse(Buffer.from(f!.json.data).toString('utf8')).plankton).toBe(4);
  });

  it('refuses anything that is not a PNG plus a card, or that is too big', () => {
    expect(cardFiles(null, config.card, when)).toBeNull();
    expect(cardFiles({ png: 'data:image/jpeg;base64,AAAA', card }, config.card, when)).toBeNull();
    expect(cardFiles({ png: `data:image/png;base64,${Buffer.from('GIF89a-not-png').toString('base64')}`, card }, config.card, when)).toBeNull();
    expect(cardFiles({ png, card: { ...card, level: 'l9' } }, config.card, when)).toBeNull();
    expect(cardFiles({ png, card }, { ...config.card, maxPngBytes: 4 }, when)).toBeNull();
    expect(cardFiles({ png, card }, { ...config.card, maxJsonBytes: 10 }, when)).toBeNull();
  });
});
