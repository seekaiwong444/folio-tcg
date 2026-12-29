import { describe, expect, it } from 'vitest';
import { searchLocalCatalog, searchMultiTcgCatalog } from '../tcgCatalog';

describe('multi-TCG catalog search', () => {
  it('ranks exact local matches first and filters by game', () => {
    const pkmn = searchLocalCatalog('Charizard', 'pokemon');
    expect(pkmn.length).toBeGreaterThan(0);
    expect(pkmn[0].name).toBe('Charizard');
    expect(pkmn.every((c) => c.game === 'pokemon')).toBe(true);

    const mtg = searchLocalCatalog('Black Lotus', 'mtg');
    expect(mtg[0].name).toBe('Black Lotus');
    expect(mtg[0].setCode).toBe('LEA');
  });

  it('falls back cleanly offline when remote lookups are disabled', async () => {
    const matches = await searchMultiTcgCatalog('Blue-Eyes', 'yugioh', { includeRemote: false });
    expect(matches.length).toBeGreaterThan(0);
    expect(matches[0].name).toBe('Blue-Eyes White Dragon');

    const opMatches = await searchMultiTcgCatalog('Luffy', 'onepiece', { includeRemote: false });
    expect(opMatches.length).toBeGreaterThan(0);
    expect(opMatches[0].name).toBe('Monkey.D.Luffy');
    expect(opMatches[0].cardNumber).toBe('OP05-119');
  });
});
