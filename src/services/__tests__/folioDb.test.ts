import { describe, expect, it } from 'vitest';
import {
  clearAllCollectionData,
  exportBackupJson,
  findNextOpenSlot,
  importBackupJson,
  initializeFolioData,
  moveCardToSlot,
  putBinder,
  putCard,
  reflowBinderCardsForLayout,
  resetToDemoData,
  validateBackupPayload,
} from '../../db/folioDb';

describe('folioDb persistence and binder slot logic', () => {
  it('initializes starter showcase binders and cards', async () => {
    const data = await initializeFolioData();
    expect(data.binders.length).toBeGreaterThanOrEqual(2);
    expect(data.cards.length).toBeGreaterThanOrEqual(9);
  });

  it('finds the next open pocket slot, swaps cards, and reflows cleanly across grid layouts', async () => {
    const { binders, cards } = await resetToDemoData();
    const highlights = binders.find((b) => b.id === 'binder-archival-highlights')!;
    const nextSlot = findNextOpenSlot(highlights, cards);
    // Starter binder has 6 cards in slots 0..5 on page 0
    expect(nextSlot.pageIndex).toBe(0);
    expect(nextSlot.slotIndex).toBe(6);

    const cardA = cards.find((c) => c.binderId === highlights.id && c.slotIndex === 0)!;
    const cardB = cards.find((c) => c.binderId === highlights.id && c.slotIndex === 1)!;

    const afterSwap = await moveCardToSlot(cardA.id, highlights.id, 0, 1);
    const updatedA = afterSwap.cards.find((c) => c.id === cardA.id)!;
    const updatedB = afterSwap.cards.find((c) => c.id === cardB.id)!;
    expect(updatedA.slotIndex).toBe(1);
    expect(updatedB.slotIndex).toBe(0);

    // Reflow 6 cards from 3x3 to 2x2 (4 per page): page 0 gets 4 cards, page 1 gets 2 cards
    const afterReflow = await reflowBinderCardsForLayout(highlights.id, '2x2');
    const sheet0 = afterReflow.cards.filter((c) => c.binderId === highlights.id && c.pageIndex === 0);
    const sheet1 = afterReflow.cards.filter((c) => c.binderId === highlights.id && c.pageIndex === 1);
    expect(sheet0.length).toBe(4);
    expect(sheet1.length).toBe(2);
  });

  it('round-trips JSON backup export, validation, and import', async () => {
    await resetToDemoData();
    const extraBinder = await putBinder({
      id: 'binder-test-roundtrip',
      name: 'Test Roundtrip Folio',
      subtitle: 'Unit test binder',
      gameFocus: 'pokemon',
      coverTheme: 'navy',
      coverTexture: 'linen',
      spineLabel: 'TEST',
      gridLayout: '2x2',
      pageCount: 2,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    await putCard({
      id: 'card-test-roundtrip',
      name: 'Umbreon VMAX',
      game: 'pokemon',
      setName: 'Evolving Skies',
      setCode: 'EVS',
      cardNumber: '215/203',
      rarity: 'Secret Rare',
      finish: 'Alt Art',
      condition: 'NM',
      grading: { company: 'PSA', grade: '10' },
      quantity: 1,
      purchasePrice: 450,
      marketPrice: 920,
      tags: ['Favorite'],
      notes: 'Moonbreon',
      preferredImage: 'official',
      binderId: extraBinder.id,
      pageIndex: 0,
      slotIndex: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    const exported = await exportBackupJson();
    const validated = validateBackupPayload(JSON.parse(JSON.stringify(exported)));
    expect(validated.binders.some((b) => b.id === 'binder-test-roundtrip')).toBe(true);
    expect(validated.cards.some((c) => c.name === 'Umbreon VMAX')).toBe(true);

    const cleared = await clearAllCollectionData();
    expect(cleared.cards.length).toBe(0);

    const restored = await importBackupJson(validated, 'replace');
    expect(restored.cards.some((c) => c.name === 'Umbreon VMAX')).toBe(true);
  });
});
