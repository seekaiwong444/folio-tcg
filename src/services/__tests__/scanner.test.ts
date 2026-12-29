import { describe, expect, it } from 'vitest';
import { parseOcrTextToCardInfo, sanitizeExtractedInfo } from '../scanner';

describe('scanner OCR heuristics and structured output sanitization', () => {
  it('identifies Pokémon cards from printed HP and collector fraction', () => {
    const info = parseOcrTextToCardInfo(
      'Charizard HP 120\nStage 2 Flame\nFire Spin 100\nBase Set 004/102'
    );
    expect(info.game).toBe('pokemon');
    expect(info.name).toBe('Charizard');
    expect(info.cardNumber).toBe('004/102');
    expect(info.confidence).toBeGreaterThan(0.75);
  });

  it('identifies Magic: The Gathering cards from set codes and rules text', () => {
    const info = parseOcrTextToCardInfo(
      'Black Lotus {0}\nArtifact\nTap, Sacrifice Black Lotus: Add three mana of any one color to your mana pool.\nLEA 232/295'
    );
    expect(info.game).toBe('mtg');
    expect(info.name).toBe('Black Lotus');
    expect(info.setCode).toBe('LEA');
  });

  it('identifies Yu-Gi-Oh! cards from set prefix and ATK/DEF stats', () => {
    const info = parseOcrTextToCardInfo(
      'Blue-Eyes White Dragon LV 8\n[Dragon / Normal]\nLOB-001 ATK/3000 DEF/2500'
    );
    expect(info.game).toBe('yugioh');
    expect(info.name).toBe('Blue-Eyes White Dragon');
    expect(info.cardNumber).toBe('LOB-001');
  });

  it('identifies One Piece Card Game cards from OP/ST set codes and DON!! / COUNTER markers', () => {
    const info = parseOcrTextToCardInfo(
      'Monkey.D.Luffy COST 10\nCHARACTER Straw Hat Crew\n[On Play] DON!! -10 POWER 12000 COUNTER +0\nOP05-119 SEC'
    );
    expect(info.game).toBe('onepiece');
    expect(info.name).toBe('Monkey.D.Luffy');
    expect(info.cardNumber).toBe('OP05-119');
    expect(info.estimatedFinish).toBe('Manga Rare');

    const unknownOp = parseOcrTextToCardInfo(
      'Portgas.D.Ace COST 7\nCHARACTER Whitebeard Pirates\nPOWER 7000 COUNTER +1000\nOP02-013 SR'
    );
    expect(unknownOp.game).toBe('onepiece');
    expect(unknownOp.cardNumber).toBe('OP02-013');
    expect(unknownOp.setCode).toBe('OP02');
  });

  it('parses unknown non-catalog cards gracefully', () => {
    const info = parseOcrTextToCardInfo(
      'Sunfire Phoenix HP 150\nStage 1\nObsidian Flames 041/197'
    );
    expect(info.game).toBe('pokemon');
    expect(info.name).toContain('Sunfire Phoenix');
    expect(info.cardNumber).toBe('041/197');
  });

  it('sanitizes out-of-range Gemini structured responses safely', () => {
    const clean = sanitizeExtractedInfo({
      name: '  Sol Ring  ',
      game: 'mtg',
      setCode: 'cmd',
      confidence: 4.5,
      estimatedFinish: 'Foil',
    });
    expect(clean.name).toBe('Sol Ring');
    expect(clean.setCode).toBe('CMD');
    expect(clean.confidence).toBe(1);
    expect(clean.estimatedFinish).toBe('Foil');
  });
});
