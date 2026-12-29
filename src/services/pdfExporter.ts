import { jsPDF } from 'jspdf';
import {
  GAME_LABELS,
  GRID_CONFIG,
  getCardDisplayImage,
  type BinderRecord,
  type BookletExportOptions,
  type CardRecord,
  type TcgGame,
} from '../types/tcg';

const COVER_ACCENT_RGB: Record<BinderRecord['coverTheme'], [number, number, number]> = {
  oxblood: [112, 36, 36],
  forest: [31, 68, 52],
  navy: [28, 46, 74],
  linen: [148, 126, 94],
  obsidian: [38, 34, 32],
  ochre: [164, 114, 42],
};

function resolveArtworkSrc(card: CardRecord, mode: BookletExportOptions['artworkMode']): string | undefined {
  if (mode === 'official') return card.officialImageUrl || card.scannedImageDataUrl;
  if (mode === 'scanned') return card.scannedImageDataUrl || card.officialImageUrl;
  return getCardDisplayImage(card);
}

async function imageUrlToJpegDataUrl(src?: string, timeoutMs = 2500): Promise<string | null> {
  if (!src) return null;
  if (src.startsWith('data:image/jpeg') || src.startsWith('data:image/jpg')) return src;
  if (typeof document === 'undefined' || typeof Image === 'undefined') return null;
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) return null;

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      const timer = setTimeout(() => reject(new Error('Image load timed out')), timeoutMs);
      el.crossOrigin = 'anonymous';
      el.onload = () => {
        clearTimeout(timer);
        resolve(el);
      };
      el.onerror = () => {
        clearTimeout(timer);
        reject(new Error('Image load failed'));
      };
      el.src = src;
    });
    const maxW = 420;
    const scale = Math.min(1, maxW / Math.max(img.naturalWidth || 1, 1));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.85);
  } catch {
    return null;
  }
}

function formatMoney(value: number | null | undefined, currency: string): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `${currency}${value.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function drawArchivalFrame(doc: jsPDF, pageW: number, pageH: number): void {
  doc.setDrawColor(194, 174, 140);
  doc.setLineWidth(0.35);
  doc.rect(8, 8, pageW - 16, pageH - 16);
  doc.setDrawColor(220, 206, 184);
  doc.setLineWidth(0.18);
  doc.rect(10.5, 10.5, pageW - 21, pageH - 21);
}

function drawCoverPage(
  doc: jsPDF,
  pageW: number,
  pageH: number,
  title: string,
  subtitle: string,
  cards: CardRecord[],
  accentRgb: [number, number, number],
  options: BookletExportOptions,
  currency: string
): void {
  // Warm parchment backdrop
  doc.setFillColor(249, 245, 237);
  doc.rect(0, 0, pageW, pageH, 'F');

  // Spine accent band on left
  doc.setFillColor(...accentRgb);
  doc.rect(0, 0, 16, pageH, 'F');

  // Gold foil hairline
  doc.setDrawColor(196, 154, 84);
  doc.setLineWidth(0.6);
  doc.line(16, 0, 16, pageH);
  doc.rect(24, 16, pageW - 36, pageH - 32);

  // Header emblem
  doc.setTextColor(...accentRgb);
  doc.setFont('times', 'bold');
  doc.setFontSize(11);
  doc.text('FOLIOTCG  •  ARCHIVAL COLLECTION BOOKLET', pageW / 2 + 6, 40, { align: 'center' });

  doc.setDrawColor(196, 154, 84);
  doc.setLineWidth(0.3);
  doc.line(54, 46, pageW - 42, 46);

  // Title & subtitle
  doc.setTextColor(30, 24, 20);
  doc.setFont('times', 'bold');
  doc.setFontSize(30);
  const titleLines = doc.splitTextToSize(title, pageW - 68) as string[];
  doc.text(titleLines, pageW / 2 + 6, 80, { align: 'center' });

  doc.setTextColor(96, 84, 72);
  doc.setFont('times', 'italic');
  doc.setFontSize(13);
  const subLines = doc.splitTextToSize(subtitle, pageW - 76) as string[];
  doc.text(subLines, pageW / 2 + 6, 84 + titleLines.length * 12, { align: 'center' });

  // Summary metrics plaque
  const totalCopies = cards.reduce((acc, c) => acc + Math.max(1, c.quantity), 0);
  const totalMarket = cards.reduce((acc, c) => acc + (c.marketPrice ?? 0) * Math.max(1, c.quantity), 0);
  const gradedCount = cards.filter((c) => c.grading.company !== 'None').length;

  const boxY = 132;
  const boxX = 36;
  const boxW = pageW - 60;
  doc.setFillColor(242, 235, 222);
  doc.setDrawColor(196, 154, 84);
  doc.setLineWidth(0.4);
  doc.roundedRect(boxX, boxY, boxW, 42, 3, 3, 'FD');

  const cols = options.includePrices ? 4 : 3;
  const colW = boxW / cols;
  const metrics = [
    { label: 'UNIQUE CARDS', value: String(cards.length) },
    { label: 'TOTAL COPIES', value: String(totalCopies) },
    { label: 'GRADED SLABS', value: String(gradedCount) },
    ...(options.includePrices
      ? [{ label: 'EST. PORTFOLIO', value: formatMoney(totalMarket, currency) }]
      : []),
  ];

  metrics.forEach((m, idx) => {
    const cx = boxX + colW * idx + colW / 2;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(120, 102, 82);
    doc.text(m.label, cx, boxY + 14, { align: 'center' });

    doc.setFont('times', 'bold');
    doc.setFontSize(15);
    doc.setTextColor(28, 22, 18);
    doc.text(m.value, cx, boxY + 29, { align: 'center' });
  });

  // Breakdown by TCG
  const countsByGame = new Map<TcgGame, number>();
  for (const c of cards) {
    countsByGame.set(c.game, (countsByGame.get(c.game) ?? 0) + Math.max(1, c.quantity));
  }

  let listY = 194;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(120, 102, 82);
  doc.text('COLLECTION INDEX BY GAME', boxX, listY);
  listY += 8;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  for (const [game, count] of countsByGame.entries()) {
    doc.setTextColor(36, 30, 26);
    doc.text(GAME_LABELS[game], boxX, listY);
    doc.setTextColor(102, 88, 72);
    doc.text(`${count} ${count === 1 ? 'card' : 'cards'}`, boxX + boxW, listY, { align: 'right' });
    doc.setDrawColor(224, 214, 198);
    doc.line(boxX, listY + 2.5, boxX + boxW, listY + 2.5);
    listY += 9.5;
  }

  // Footer colophon
  const dateStr = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  doc.setFont('times', 'italic');
  doc.setFontSize(10);
  doc.setTextColor(110, 96, 82);
  doc.text(
    `Cataloged by ${options.collectorName || 'Archivist'}  •  Exported ${dateStr}`,
    pageW / 2 + 6,
    pageH - 28,
    { align: 'center' }
  );
}

export async function generateBookletPdf(params: {
  binders: BinderRecord[];
  cards: CardRecord[];
  options: BookletExportOptions;
  currencySymbol?: string;
}): Promise<{ blob: Blob; filename: string; pageCount: number }> {
  const { binders, cards, options } = params;
  const currency = params.currencySymbol || '$';
  const format = options.paperSize === 'a4' ? 'a4' : 'letter';

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format,
  });

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();

  const targetBinder =
    options.binderId === 'all' ? null : binders.find((b) => b.id === options.binderId) ?? null;

  const scopedCards = targetBinder
    ? cards
        .filter((c) => c.binderId === targetBinder.id)
        .sort((a, b) => {
          const pa = a.pageIndex ?? 999;
          const pb = b.pageIndex ?? 999;
          if (pa !== pb) return pa - pb;
          return (a.slotIndex ?? 999) - (b.slotIndex ?? 999);
        })
    : [...cards].sort((a, b) => a.name.localeCompare(b.name));

  const title =
    options.customTitle?.trim() ||
    (targetBinder ? targetBinder.name : 'Complete Collection Booklet');
  const subtitle = targetBinder
    ? targetBinder.subtitle || `${GRID_CONFIG[targetBinder.gridLayout].label} Collector Folio`
    : `${binders.length} Binders • Multi-TCG Archival Catalog`;
  const accentRgb = targetBinder ? COVER_ACCENT_RGB[targetBinder.coverTheme] : COVER_ACCENT_RGB.oxblood;

  // Preload image data URLs in parallel for crisp embedding
  const imageCache = new Map<string, string | null>();
  await Promise.all(
    scopedCards.map(async (card) => {
      const src = resolveArtworkSrc(card, options.artworkMode);
      const jpeg = await imageUrlToJpegDataUrl(src);
      imageCache.set(card.id, jpeg);
    })
  );

  let isFirstPage = true;
  if (options.includeCoverPage) {
    drawCoverPage(doc, pageW, pageH, title, subtitle, scopedCards, accentRgb, options, currency);
    isFirstPage = false;
  }

  if (options.layout === 'binder-spread') {
    const gridLayout = targetBinder?.gridLayout ?? '3x3';
    const { cols, rows, perPage } = GRID_CONFIG[gridLayout];

    // Group cards into binder pages
    const pageGroups: Array<Array<CardRecord | null>> = [];
    if (targetBinder) {
      const highestPage = scopedCards.reduce((m, c) => Math.max(m, c.pageIndex ?? 0), 0);
      const totalPages = Math.max(targetBinder.pageCount, highestPage + 1, 1);
      for (let p = 0; p < totalPages; p++) {
        const slots: Array<CardRecord | null> = Array.from({ length: perPage }, () => null);
        for (const card of scopedCards) {
          if (card.pageIndex === p && card.slotIndex !== null && card.slotIndex < perPage) {
            slots[card.slotIndex] = card;
          }
        }
        // Always include page 0; skip trailing completely blank pages beyond last populated page
        if (p === 0 || slots.some(Boolean)) {
          pageGroups.push(slots);
        }
      }
    } else {
      const totalPages = Math.max(1, Math.ceil(scopedCards.length / perPage));
      for (let p = 0; p < totalPages; p++) {
        const slice: Array<CardRecord | null> = scopedCards.slice(p * perPage, (p + 1) * perPage);
        while (slice.length < perPage) slice.push(null);
        pageGroups.push(slice);
      }
    }

    const marginX = 16;
    const headerY = 18;
    const gridTop = 26;
    const gridBottom = pageH - 18;
    const gapX = 5;
    const gapY = 6;
    const usableW = pageW - marginX * 2;
    const usableH = gridBottom - gridTop;
    const cellW = (usableW - gapX * (cols - 1)) / cols;
    const cellH = (usableH - gapY * (rows - 1)) / rows;

    pageGroups.forEach((slots, pageIdx) => {
      if (!isFirstPage) doc.addPage();
      isFirstPage = false;

      doc.setFillColor(252, 249, 243);
      doc.rect(0, 0, pageW, pageH, 'F');
      drawArchivalFrame(doc, pageW, pageH);

      // Running header
      doc.setFont('times', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(34, 28, 24);
      doc.text(title, marginX, headerY);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(120, 106, 92);
      doc.text(`Sheet ${pageIdx + 1} of ${pageGroups.length}  •  ${gridLayout.toUpperCase()}`, pageW - marginX, headerY, {
        align: 'right',
      });

      slots.forEach((card, slotIdx) => {
        const r = Math.floor(slotIdx / cols);
        const c = slotIdx % cols;
        const x = marginX + c * (cellW + gapX);
        const y = gridTop + r * (cellH + gapY);

        // Archival pocket outline
        doc.setFillColor(246, 241, 232);
        doc.setDrawColor(208, 196, 178);
        doc.setLineWidth(0.3);
        doc.roundedRect(x, y, cellW, cellH, 2.2, 2.2, 'FD');

        if (!card) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(7.5);
          doc.setTextColor(178, 166, 150);
          doc.text(`Pocket ${slotIdx + 1}`, x + cellW / 2, y + cellH / 2, { align: 'center' });
          return;
        }

        const captionH = 12;
        const imgPad = 2.2;
        const availW = cellW - imgPad * 2;
        const availH = cellH - captionH - imgPad * 2;
        const cardAspect = 2.5 / 3.5;
        let drawW = availW;
        let drawH = drawW / cardAspect;
        if (drawH > availH) {
          drawH = availH;
          drawW = drawH * cardAspect;
        }
        const imgX = x + (cellW - drawW) / 2;
        const imgY = y + imgPad + (availH - drawH) / 2;

        const imgData = imageCache.get(card.id);
        if (imgData) {
          try {
            doc.addImage(imgData, 'JPEG', imgX, imgY, drawW, drawH);
          } catch {
            // Fallback archival frame
            doc.setFillColor(232, 224, 210);
            doc.rect(imgX, imgY, drawW, drawH, 'F');
          }
        } else {
          doc.setFillColor(232, 224, 210);
          doc.rect(imgX, imgY, drawW, drawH, 'F');
          doc.setFont('times', 'bold');
          doc.setFontSize(8);
          doc.setTextColor(70, 58, 48);
          doc.text(card.name.slice(0, 18), x + cellW / 2, imgY + drawH / 2, { align: 'center' });
        }

        // Caption strip
        const capY = y + cellH - captionH + 3.2;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.2);
        doc.setTextColor(26, 22, 18);
        const truncName = card.name.length > 22 ? `${card.name.slice(0, 20)}…` : card.name;
        doc.text(truncName, x + 2.4, capY);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.4);
        doc.setTextColor(106, 94, 82);
        const gradeBadge =
          card.grading.company !== 'None'
            ? `${card.grading.company} ${card.grading.grade}`
            : card.condition;
        const metaLeft = `${card.setCode || card.game.toUpperCase()} ${card.cardNumber} • ${gradeBadge}`;
        doc.text(metaLeft.slice(0, 28), x + 2.4, capY + 4.2);

        if (options.includePrices && card.marketPrice !== null) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(6.8);
          doc.setTextColor(...accentRgb);
          doc.text(formatMoney(card.marketPrice, currency), x + cellW - 2.4, capY + 4.2, {
            align: 'right',
          });
        }
      });

      // Page footer
      doc.setFont('times', 'italic');
      doc.setFontSize(8);
      doc.setTextColor(134, 120, 106);
      doc.text('FolioTCG Archival Booklet', pageW / 2, pageH - 11.5, { align: 'center' });
    });
  } else {
    // Layout B: Valuation Checklist / Trade-Show Catalog
    const marginX = 14;
    const rowH = 18;
    const tableTop = 32;
    const bottomLimit = pageH - 22;

    const startChecklistPage = (pageNum: number) => {
      if (!isFirstPage) doc.addPage();
      isFirstPage = false;

      doc.setFillColor(252, 249, 243);
      doc.rect(0, 0, pageW, pageH, 'F');
      drawArchivalFrame(doc, pageW, pageH);

      doc.setFont('times', 'bold');
      doc.setFontSize(13);
      doc.setTextColor(28, 22, 18);
      doc.text(`${title} — Valuation Checklist`, marginX, 20);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(114, 100, 86);
      doc.text(`Page ${pageNum}`, pageW - marginX, 20, { align: 'right' });

      // Table column headers
      doc.setFillColor(238, 230, 216);
      doc.rect(marginX, 24, pageW - marginX * 2, 7, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(64, 54, 44);
      doc.text('✓', marginX + 2.5, 28.6);
      doc.text('CARD & SET', marginX + 20, 28.6);
      doc.text('FINISH / GRADE', marginX + 96, 28.6);
      doc.text('QTY', marginX + 134, 28.6, { align: 'center' });
      if (options.includePrices) {
        doc.text('MARKET', pageW - marginX - 2, 28.6, { align: 'right' });
      }
    };

    let checklistPage = 1;
    startChecklistPage(checklistPage);
    let y = tableTop;

    for (const card of scopedCards) {
      if (y + rowH > bottomLimit) {
        checklistPage += 1;
        startChecklistPage(checklistPage);
        y = tableTop;
      }

      // Checkbox square
      doc.setDrawColor(148, 134, 118);
      doc.setLineWidth(0.35);
      doc.rect(marginX + 1.8, y + 5.5, 4.2, 4.2);

      // Mini thumbnail
      const imgData = imageCache.get(card.id);
      if (imgData) {
        try {
          doc.addImage(imgData, 'JPEG', marginX + 8.5, y + 1.2, 9.5, 13.4);
        } catch {
          doc.setFillColor(232, 224, 210);
          doc.rect(marginX + 8.5, y + 1.2, 9.5, 13.4, 'F');
        }
      } else {
        doc.setFillColor(232, 224, 210);
        doc.rect(marginX + 8.5, y + 1.2, 9.5, 13.4, 'F');
      }

      // Card title + set line
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(26, 22, 18);
      doc.text(card.name.slice(0, 38), marginX + 20, y + 6.2);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(102, 90, 78);
      const setLine = `${GAME_LABELS[card.game]} • ${card.setName || card.setCode} ${card.cardNumber ? `#${card.cardNumber}` : ''}`;
      doc.text(setLine.slice(0, 48), marginX + 20, y + 10.6);

      if (options.includeNotes && card.notes) {
        doc.setFont('times', 'italic');
        doc.setFontSize(6.8);
        doc.setTextColor(130, 118, 104);
        doc.text(card.notes.slice(0, 56), marginX + 20, y + 14.5);
      }

      // Finish & Condition / Grade
      const gradeStr =
        card.grading.company !== 'None'
          ? `${card.grading.company} ${card.grading.grade}`
          : card.condition;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(46, 38, 32);
      doc.text(`${card.finish} • ${gradeStr}`, marginX + 96, y + 8.2);
      if (card.tags.length > 0) {
        doc.setFontSize(6.8);
        doc.setTextColor(126, 108, 86);
        doc.text(card.tags.slice(0, 3).join(', '), marginX + 96, y + 12.6);
      }

      // Quantity
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(32, 26, 22);
      doc.text(`×${card.quantity}`, marginX + 134, y + 9, { align: 'center' });

      // Price
      if (options.includePrices) {
        const lineTotal = card.marketPrice !== null ? card.marketPrice * Math.max(1, card.quantity) : null;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(...accentRgb);
        doc.text(formatMoney(lineTotal, currency), pageW - marginX - 2, y + 9, { align: 'right' });
      }

      // Row rule
      doc.setDrawColor(226, 218, 204);
      doc.setLineWidth(0.2);
      doc.line(marginX, y + rowH - 1, pageW - marginX, y + rowH - 1);
      y += rowH;
    }

    // Grand total bar
    if (options.includePrices) {
      const grandTotal = scopedCards.reduce(
        (acc, c) => acc + (c.marketPrice ?? 0) * Math.max(1, c.quantity),
        0
      );
      const totalCopies = scopedCards.reduce((acc, c) => acc + Math.max(1, c.quantity), 0);
      const totalY = Math.min(y + 6, pageH - 18);
      doc.setFillColor(238, 230, 216);
      doc.roundedRect(marginX, totalY - 5, pageW - marginX * 2, 10, 1.5, 1.5, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(30, 24, 20);
      doc.text(
        `TOTAL: ${scopedCards.length} unique titles (${totalCopies} copies)`,
        marginX + 3,
        totalY + 1.4
      );
      doc.setTextColor(...accentRgb);
      doc.text(formatMoney(grandTotal, currency), pageW - marginX - 3, totalY + 1.4, {
        align: 'right',
      });
    }
  }

  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'folio-booklet';
  const filename = `${slug}-${options.layout}.pdf`;
  const blob = doc.output('blob');

  return {
    blob,
    filename,
    pageCount: doc.getNumberOfPages(),
  };
}
