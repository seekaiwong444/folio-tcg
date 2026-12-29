import { describe, expect, it } from 'vitest';
import { createStarterBinders, createStarterCards } from '../../data/sampleData';
import {
  exportCollectionToCsv,
  exportCollectionToNotes,
  exportCollectionToXlsxBuffer,
  parseNotesText,
  parseSpreadsheetBuffer,
} from '../spreadsheetNotes';

describe('spreadsheet and notes import/export', () => {
  it('round-trips all card details through multi-sheet Excel (.xlsx)', () => {
    const binders = createStarterBinders();
    const cards = createStarterCards();

    const xlsxBytes = exportCollectionToXlsxBuffer(cards, binders);
    expect(xlsxBytes.byteLength).toBeGreaterThan(2000);

    const imported = parseSpreadsheetBuffer(xlsxBytes, [], []);
    expect(imported.cards.length).toBe(cards.length);

    const luffy = imported.cards.find((c) => c.cardNumber === 'OP05-119');
    expect(luffy).toBeDefined();
    expect(luffy?.game).toBe('onepiece');
    expect(luffy?.finish).toBe('Manga Rare');
    expect(luffy?.grading.company).toBe('PSA');
    expect(luffy?.grading.grade).toBe('10');
    expect(luffy?.marketPrice).toBe(2850);
    expect(luffy?.notes).toContain('Gear 5');
    expect(imported.newBinders.some((b) => b.name.includes('Grand Line'))).toBe(true);
  });

  it('round-trips UTF-8 CSV exports cleanly', () => {
    const binders = createStarterBinders();
    const cards = createStarterCards();
    const csv = exportCollectionToCsv(cards, binders);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('Monkey.D.Luffy');
    expect(csv).toContain('OP05-119');

    const buf = new TextEncoder().encode(csv);
    const imported = parseSpreadsheetBuffer(buf, binders, []);
    expect(imported.cards.length).toBe(cards.length);
  });

  it('round-trips structured Markdown Notes and parses quick plain-text One Piece notes', () => {
    const binders = createStarterBinders();
    const cards = createStarterCards();
    const notes = exportCollectionToNotes(cards, binders, '$');
    expect(notes).toContain('# FolioTCG Collection Notes');
    expect(notes).toContain('**Monkey.D.Luffy**');
    expect(notes).toContain('OP05-119');

    const importedStructured = parseNotesText(notes, [], []);
    expect(importedStructured.cards.length).toBe(cards.length);
    const zoro = importedStructured.cards.find((c) => c.cardNumber === 'OP01-025');
    expect(zoro?.game).toBe('onepiece');
    expect(zoro?.finish).toBe('Parallel');

    const quickNotes = 'Shanks OP01-120 $95\nPortgas.D.Ace OP02-013 $42.50';
    const importedQuick = parseNotesText(quickNotes, binders, cards);
    expect(importedQuick.cards.length).toBe(2);
    expect(importedQuick.cards[0].game).toBe('onepiece');
    expect(importedQuick.cards[0].cardNumber).toBe('OP01-120');
    expect(importedQuick.cards[0].marketPrice).toBe(95);
  });
});
