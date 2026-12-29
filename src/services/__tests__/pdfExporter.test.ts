import { describe, expect, it } from 'vitest';
import { createStarterBinders, createStarterCards } from '../../data/sampleData';
import { generateBookletPdf } from '../pdfExporter';

describe('PDF booklet exporter', () => {
  it('generates a valid multi-page Binder Spread PDF in US Letter', async () => {
    const binders = createStarterBinders();
    const cards = createStarterCards();
    const result = await generateBookletPdf({
      binders,
      cards,
      options: {
        binderId: binders[0].id,
        layout: 'binder-spread',
        paperSize: 'letter',
        includeCoverPage: true,
        includePrices: true,
        includeNotes: true,
        artworkMode: 'preferred',
        collectorName: 'Test Archivist',
      },
    });

    expect(result.filename).toContain('binder-spread.pdf');
    expect(result.pageCount).toBeGreaterThanOrEqual(2);
    expect(result.blob.size).toBeGreaterThan(1000);
    const header = await result.blob.slice(0, 5).text();
    expect(header).toBe('%PDF-');
  });

  it('generates a valid Valuation Checklist PDF in A4 without cover page', async () => {
    const binders = createStarterBinders();
    const cards = createStarterCards();
    const result = await generateBookletPdf({
      binders,
      cards,
      options: {
        binderId: 'all',
        layout: 'valuation-checklist',
        paperSize: 'a4',
        includeCoverPage: false,
        includePrices: true,
        includeNotes: true,
        artworkMode: 'official',
        collectorName: 'Test Archivist',
      },
    });

    expect(result.filename).toContain('valuation-checklist.pdf');
    expect(result.pageCount).toBeGreaterThanOrEqual(1);
    const header = await result.blob.slice(0, 5).text();
    expect(header).toBe('%PDF-');
  });
});
