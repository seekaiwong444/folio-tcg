import * as XLSX from 'xlsx';
import {
  CARD_CONDITIONS,
  CARD_FINISHES,
  GAME_LABELS,
  GRADING_COMPANIES,
  type BinderRecord,
  type CardCondition,
  type CardFinish,
  type CardRecord,
  type GradingCompany,
  type TcgGame,
} from '../types/tcg';
import { findNextOpenSlot, generateId } from '../db/folioDb';

export interface FlatCardRow {
  Name: string;
  Game: string;
  'Set Code': string;
  'Set Name': string;
  'Card Number': string;
  Rarity: string;
  Finish: string;
  Condition: string;
  'Grading Company': string;
  Grade: string;
  'Cert Number': string;
  Quantity: number;
  'Purchase Price': number | '';
  'Market Value': number | '';
  'Total Value': number | '';
  'Unrealized P/L': number | '';
  Binder: string;
  Sheet: number | '';
  Pocket: number | '';
  Tags: string;
  Notes: string;
}

export function buildFlatCardRows(cards: CardRecord[], binders: BinderRecord[]): FlatCardRow[] {
  const binderMap = new Map(binders.map((b) => [b.id, b.name]));
  return cards.map((c) => {
    const qty = Math.max(1, c.quantity);
    const totalVal = c.marketPrice !== null ? Number((c.marketPrice * qty).toFixed(2)) : '';
    const pnl =
      c.marketPrice !== null && c.purchasePrice !== null
        ? Number(((c.marketPrice - c.purchasePrice) * qty).toFixed(2))
        : '';

    return {
      Name: c.name,
      Game: GAME_LABELS[c.game] || c.game,
      'Set Code': c.setCode,
      'Set Name': c.setName,
      'Card Number': c.cardNumber,
      Rarity: c.rarity,
      Finish: c.finish,
      Condition: c.condition,
      'Grading Company': c.grading.company,
      Grade: c.grading.grade,
      'Cert Number': c.grading.certNumber || '',
      Quantity: qty,
      'Purchase Price': c.purchasePrice !== null ? c.purchasePrice : '',
      'Market Value': c.marketPrice !== null ? c.marketPrice : '',
      'Total Value': totalVal,
      'Unrealized P/L': pnl,
      Binder: c.binderId ? binderMap.get(c.binderId) || '' : '',
      Sheet: c.pageIndex !== null ? c.pageIndex + 1 : '',
      Pocket: c.slotIndex !== null ? c.slotIndex + 1 : '',
      Tags: c.tags.join(', '),
      Notes: c.notes,
    };
  });
}

export interface SetBreakdownRow {
  Game: string;
  'Set Code': string;
  'Set Name': string;
  'Unique Cards': number;
  'Total Copies': number;
  'Graded Slabs': number;
  'Market Value': number;
}

export function buildSetSummaryRows(cards: CardRecord[]): SetBreakdownRow[] {
  const groups = new Map<string, SetBreakdownRow>();
  for (const c of cards) {
    const code = (c.setCode || 'UNSET').toUpperCase();
    const setName = c.setName || 'Unsorted Set';
    const key = `${c.game}:${code}:${setName.toLowerCase()}`;
    const existing = groups.get(key) ?? {
      Game: GAME_LABELS[c.game] || c.game,
      'Set Code': code,
      'Set Name': setName,
      'Unique Cards': 0,
      'Total Copies': 0,
      'Graded Slabs': 0,
      'Market Value': 0,
    };
    const qty = Math.max(1, c.quantity);
    existing['Unique Cards'] += 1;
    existing['Total Copies'] += qty;
    if (c.grading.company !== 'None') existing['Graded Slabs'] += 1;
    existing['Market Value'] = Number(
      (existing['Market Value'] + (c.marketPrice ?? 0) * qty).toFixed(2)
    );
    groups.set(key, existing);
  }
  return Array.from(groups.values()).sort((a, b) => b['Market Value'] - a['Market Value']);
}

/**
 * Generates a real multi-sheet Excel (.xlsx) workbook with Collection, Set Summary, and Binders tabs.
 */
export function exportCollectionToXlsxBuffer(
  cards: CardRecord[],
  binders: BinderRecord[]
): Uint8Array {
  const wb = XLSX.utils.book_new();
  const cardRows = buildFlatCardRows(cards, binders);
  const setRows = buildSetSummaryRows(cards);
  const binderRows = binders.map((b) => ({
    Name: b.name,
    Subtitle: b.subtitle,
    'Game Focus': b.gameFocus === 'mixed' ? 'Multi-TCG' : GAME_LABELS[b.gameFocus],
    'Spine Label': b.spineLabel,
    'Cover Theme': b.coverTheme,
    'Grid Layout': b.gridLayout,
    Sheets: b.pageCount,
    'Card Count': cards.filter((c) => c.binderId === b.id).length,
  }));

  const wsCards = XLSX.utils.json_to_sheet(cardRows);
  const wsSets = XLSX.utils.json_to_sheet(setRows);
  const wsBinders = XLSX.utils.json_to_sheet(binderRows);

  XLSX.utils.book_append_sheet(wb, wsCards, 'Cards Collection');
  XLSX.utils.book_append_sheet(wb, wsSets, 'Card Sets');
  XLSX.utils.book_append_sheet(wb, wsBinders, 'Binders');

  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  return new Uint8Array(out);
}

/**
 * Generates an Excel-compatible UTF-8 BOM CSV string containing all card details.
 */
export function exportCollectionToCsv(cards: CardRecord[], binders: BinderRecord[]): string {
  const rows = buildFlatCardRows(cards, binders);
  const ws = XLSX.utils.json_to_sheet(rows);
  return '\uFEFF' + XLSX.utils.sheet_to_csv(ws);
}

/**
 * Generates clean, human-readable Markdown / Apple Notes / Notion-compatible Notes containing all card details.
 */
export function exportCollectionToNotes(
  cards: CardRecord[],
  binders: BinderRecord[],
  currencySymbol = '$'
): string {
  const binderMap = new Map(binders.map((b) => [b.id, b.name]));
  const totalCopies = cards.reduce((s, c) => s + Math.max(1, c.quantity), 0);
  const totalValue = cards.reduce(
    (s, c) => s + (c.marketPrice ?? 0) * Math.max(1, c.quantity),
    0
  );
  const dateStr = new Date().toISOString().slice(0, 10);

  const lines: string[] = [
    `# FolioTCG Collection Notes (${dateStr})`,
    `Summary: ${cards.length} unique cards | ${totalCopies} total copies | Est. Value: ${currencySymbol}${totalValue.toFixed(2)}`,
    '',
  ];

  // Group by Set
  const bySet = new Map<string, CardRecord[]>();
  for (const card of cards) {
    const label = `${GAME_LABELS[card.game]} — ${card.setCode ? `${card.setCode} ` : ''}${card.setName || 'Unsorted Set'}`;
    const list = bySet.get(label) ?? [];
    list.push(card);
    bySet.set(label, list);
  }

  for (const [setHeading, setCards] of bySet.entries()) {
    lines.push(`## ${setHeading} (${setCards.length} cards)`);
    for (const c of setCards) {
      const gradeStr =
        c.grading.company !== 'None'
          ? `${c.grading.company} ${c.grading.grade}${c.grading.certNumber ? ` #${c.grading.certNumber}` : ''}`
          : 'Raw';
      const binderName = c.binderId ? binderMap.get(c.binderId) || 'Binder' : 'Vault';
      const loc =
        c.binderId && c.pageIndex !== null && c.slotIndex !== null
          ? `${binderName} (Sheet ${c.pageIndex + 1}, Pocket ${c.slotIndex + 1})`
          : binderName;

      lines.push(`- **${c.name}** | Game: ${GAME_LABELS[c.game]} | Set: ${c.setName || '-'} (${c.setCode || '-'}) | #: ${c.cardNumber || '-'} | Rarity: ${c.rarity || '-'} | Finish: ${c.finish} | Cond: ${c.condition} | Grade: ${gradeStr} | Qty: ${c.quantity} | Cost: ${c.purchasePrice !== null ? c.purchasePrice : '-'} | Value: ${c.marketPrice !== null ? c.marketPrice : '-'} | Binder: ${loc} | Tags: ${c.tags.join(', ') || '-'}`);
      if (c.notes) {
        lines.push(`  Note: ${c.notes}`);
      }
    }
    lines.push('');
  }

  return lines.join('\n').trim() + '\n';
}

function normalizeGame(raw: unknown): TcgGame {
  const s = String(raw || '').toLowerCase().trim();
  if (s.includes('one piece') || s === 'onepiece' || s === 'op' || s === 'opcg') return 'onepiece';
  if (s.includes('pok') || s === 'pkmn') return 'pokemon';
  if (s.includes('magic') || s === 'mtg') return 'mtg';
  if (s.includes('yu-gi') || s.includes('yugioh') || s === 'ygo') return 'yugioh';
  return 'custom';
}

function normalizeFinish(raw: unknown): CardFinish {
  const s = String(raw || '').toLowerCase().trim();
  const match = CARD_FINISHES.find((f) => f.toLowerCase() === s);
  if (match) return match;
  if (s.includes('manga')) return 'Manga Rare';
  if (s.includes('parallel') || s === 'sp') return 'Parallel';
  if (s.includes('alt')) return 'Alt Art';
  if (s.includes('reverse')) return 'Reverse Holo';
  if (s.includes('full')) return 'Full Art';
  if (s.includes('1st')) return '1st Edition';
  if (s.includes('holo')) return 'Holo';
  if (s.includes('foil')) return 'Foil';
  return 'Normal';
}

function normalizeCondition(raw: unknown): CardCondition {
  const s = String(raw || '').toUpperCase().trim();
  if ((CARD_CONDITIONS as string[]).includes(s)) return s as CardCondition;
  if (s.includes('NEAR') || s.includes('MINT')) return 'NM';
  if (s.includes('LIGHT')) return 'LP';
  if (s.includes('MOD')) return 'MP';
  if (s.includes('HEAV')) return 'HP';
  if (s.includes('DAM')) return 'DMG';
  return 'NM';
}

function normalizeGrading(companyRaw: unknown, gradeRaw: unknown, certRaw?: unknown) {
  const s = String(companyRaw || '').toUpperCase().trim();
  const company = (GRADING_COMPANIES as string[]).includes(s)
    ? (s as GradingCompany)
    : 'None';
  const grade = company === 'None' ? '' : String(gradeRaw || '').trim();
  const certNumber = company === 'None' ? undefined : String(certRaw || '').trim() || undefined;
  return { company, grade, certNumber };
}

function parseOptionalNumber(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '' || raw === '-' || raw === '—') return null;
  const cleaned = String(raw).replace(/[$,\s]/g, '');
  const n = Number.parseFloat(cleaned);
  return Number.isFinite(n) ? n : null;
}

function pickField(row: Record<string, unknown>, candidates: string[]): unknown {
  const keys = Object.keys(row);
  for (const cand of candidates) {
    const target = cand.toLowerCase();
    const found = keys.find((k) => k.toLowerCase().trim() === target);
    if (found !== undefined && row[found] !== undefined && row[found] !== '') {
      return row[found];
    }
  }
  return undefined;
}

export interface ImportedRowsResult {
  cards: CardRecord[];
  newBinders: BinderRecord[];
}

function materializeImportedRecords(
  rawRows: Array<Record<string, unknown>>,
  existingBinders: BinderRecord[],
  existingCards: CardRecord[]
): ImportedRowsResult {
  const now = new Date().toISOString();
  const workingBinders = [...existingBinders];
  const newBinders: BinderRecord[] = [];
  const workingCards = [...existingCards];
  const createdCards: CardRecord[] = [];

  for (const row of rawRows) {
    const nameRaw = pickField(row, ['name', 'card name', 'card', 'title']);
    const name = String(nameRaw || '').trim();
    if (!name) continue;

    const cardNumber = String(
      pickField(row, ['card number', 'number', 'card #', '#', 'collector #', 'code']) || ''
    ).trim();
    const rawGame = pickField(row, ['game', 'tcg', 'franchise']);
    let game = normalizeGame(rawGame);
    if (!rawGame && /^(?:OP|ST|EB|PRB)\d{2}-\d{3}$/i.test(cardNumber)) {
      game = 'onepiece';
    }

    const setCode = String(
      pickField(row, ['set code', 'setcode', 'expansion code']) ||
        (cardNumber.includes('-') ? cardNumber.split('-')[0] : '')
    )
      .trim()
      .toUpperCase();
    const setName = String(
      pickField(row, ['set name', 'set', 'expansion']) || (setCode ? `${setCode} Set` : '')
    ).trim();
    const rarity = String(pickField(row, ['rarity']) || 'Rare').trim();
    const finish = normalizeFinish(pickField(row, ['finish', 'edition', 'foil', 'variant']));
    const condition = normalizeCondition(pickField(row, ['condition', 'cond']));

    // Support either split Grading Company + Grade or combined "PSA 10"
    let gradingCompany = pickField(row, ['grading company', 'grader', 'grading']);
    let gradeVal = pickField(row, ['grade', 'slab grade']);
    const certVal = pickField(row, ['cert number', 'cert', 'cert #']);
    if (typeof gradingCompany === 'string' && !gradeVal && /^(PSA|BGS|CGC|SGC)\s+[\d.]+/i.test(gradingCompany)) {
      const parts = gradingCompany.trim().split(/\s+/);
      gradingCompany = parts[0];
      gradeVal = parts[1];
    }
    const grading = normalizeGrading(gradingCompany, gradeVal, certVal);

    const qtyParsed = parseOptionalNumber(pickField(row, ['quantity', 'qty', 'count']));
    const quantity = qtyParsed !== null && qtyParsed >= 1 ? Math.round(qtyParsed) : 1;
    const purchasePrice = parseOptionalNumber(
      pickField(row, ['purchase price', 'cost', 'buy price', 'paid'])
    );
    const marketPrice = parseOptionalNumber(
      pickField(row, ['market value', 'market price', 'value', 'price'])
    );

    const tagsRaw = String(pickField(row, ['tags', 'tag', 'labels']) || '');
    const tags = tagsRaw
      .split(/[,;]+/)
      .map((t) => t.trim())
      .filter((t) => t.length > 0 && t !== '-');

    const notes = String(pickField(row, ['notes', 'note', 'archivist notes', 'comments']) || '').trim();

    // Optional binder placement by name
    const binderNameRaw = String(pickField(row, ['binder', 'binder name', 'folio']) || '')
      .replace(/\s*\(Sheet\s+\d+,\s*Pocket\s+\d+\)\s*$/i, '')
      .trim();

    let binderId: string | null = null;
    let pageIndex: number | null = null;
    let slotIndex: number | null = null;

    if (binderNameRaw && binderNameRaw.toLowerCase() !== 'vault' && binderNameRaw !== '-') {
      let targetBinder = workingBinders.find(
        (b) => b.name.toLowerCase() === binderNameRaw.toLowerCase()
      );
      if (!targetBinder) {
        targetBinder = {
          id: generateId('binder'),
          name: binderNameRaw,
          subtitle: `Imported ${GAME_LABELS[game]} folio`,
          gameFocus: game,
          coverTheme: game === 'onepiece' ? 'navy' : 'oxblood',
          coverTexture: 'leather',
          spineLabel: binderNameRaw.toUpperCase().slice(0, 22),
          gridLayout: '3x3',
          pageCount: 2,
          createdAt: now,
          updatedAt: now,
        };
        workingBinders.push(targetBinder);
        newBinders.push(targetBinder);
      }

      const openSlot = findNextOpenSlot(targetBinder, workingCards);
      binderId = targetBinder.id;
      pageIndex = openSlot.pageIndex;
      slotIndex = openSlot.slotIndex;
      if (openSlot.needsNewPage) {
        targetBinder.pageCount = Math.max(targetBinder.pageCount, pageIndex + 1);
      }
    }

    const card: CardRecord = {
      id: generateId('card'),
      name,
      game,
      setName,
      setCode,
      cardNumber,
      rarity,
      finish,
      condition,
      grading,
      quantity,
      purchasePrice,
      marketPrice,
      tags,
      notes,
      preferredImage: 'official',
      binderId,
      pageIndex,
      slotIndex,
      createdAt: now,
      updatedAt: now,
    };

    createdCards.push(card);
    workingCards.push(card);
  }

  return { cards: createdCards, newBinders };
}

/**
 * Parses an Excel (.xlsx / .xls) or CSV (.csv) ArrayBuffer into CardRecords and optional new Binders.
 */
export function parseSpreadsheetBuffer(
  buffer: ArrayBuffer | Uint8Array,
  existingBinders: BinderRecord[],
  existingCards: CardRecord[]
): ImportedRowsResult {
  const wb = XLSX.read(buffer, { type: 'array' });
  const firstSheetName =
    wb.SheetNames.find((n) => n.toLowerCase().includes('card')) || wb.SheetNames[0];
  if (!firstSheetName) {
    throw new Error('Spreadsheet does not contain any sheets.');
  }
  const sheet = wb.Sheets[firstSheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  if (rawRows.length === 0) {
    throw new Error('No card rows found in the uploaded spreadsheet.');
  }
  return materializeImportedRecords(rawRows, existingBinders, existingCards);
}

/**
 * Parses structured FolioTCG Markdown Notes or plain-text card notes (pipe-separated or simple lines) into cards.
 */
export function parseNotesText(
  text: string,
  existingBinders: BinderRecord[],
  existingCards: CardRecord[]
): ImportedRowsResult {
  const lines = text.split(/\r?\n/);
  const rows: Array<Record<string, unknown>> = [];
  let currentSetHeading = '';

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('# ') || line.startsWith('Summary:')) continue;

    if (line.startsWith('## ')) {
      currentSetHeading = line.replace(/^##\s+/, '').replace(/\s*\(\d+\s+cards?\)\s*$/i, '').trim();
      continue;
    }

    if (/^note:\s*/i.test(line) && rows.length > 0) {
      const noteText = line.replace(/^note:\s*/i, '').trim();
      const prev = rows[rows.length - 1];
      prev.Notes = prev.Notes ? `${prev.Notes} ${noteText}` : noteText;
      continue;
    }

    // Bullet item or plain line: "- **Monkey.D.Luffy** | Game: One Piece Card Game | Set: ... | #: OP05-119 ..."
    const stripped = line.replace(/^[-*•]\s*/, '').trim();
    if (!stripped) continue;

    if (stripped.includes('|')) {
      const parts = stripped.split('|').map((p) => p.trim());
      const row: Record<string, unknown> = {};
      const titlePart = parts[0].replace(/^\*\*(.+)\*\*$/, '$1').trim();
      if (titlePart.includes(':')) {
        const [k, ...rest] = titlePart.split(':');
        row[k.trim()] = rest.join(':').trim();
      } else {
        row.Name = titlePart;
      }
      for (const segment of parts.slice(1)) {
        const colonIdx = segment.indexOf(':');
        if (colonIdx === -1) continue;
        const key = segment.slice(0, colonIdx).trim();
        const val = segment.slice(colonIdx + 1).trim();
        if (key.toLowerCase() === 'set') {
          const m = val.match(/^(.+?)\s*\(([^)]+)\)$/);
          if (m) {
            row['Set Name'] = m[1].trim();
            row['Set Code'] = m[2].trim();
          } else {
            row['Set Name'] = val;
          }
        } else {
          row[key] = val;
        }
      }
      rows.push(row);
    } else {
      // Quick plain note line like "Monkey.D.Luffy OP05-119 $2850" or "Roronoa Zoro - OP01-025"
      const opCode = stripped.match(/\b((?:OP|ST|EB|PRB)\d{2}-\d{3})\b/i);
      const priceMatch = stripped.match(/\$(\d+(?:\.\d{1,2})?)/);
      const cleanTitle = stripped
        .replace(/\b((?:OP|ST|EB|PRB)\d{2}-\d{3})\b/gi, '')
        .replace(/\$\d+(?:\.\d{1,2})?/g, '')
        .replace(/[-–—]+$/, '')
        .trim();
      if (cleanTitle.length >= 2) {
        rows.push({
          Name: cleanTitle,
          Game: opCode ? 'One Piece Card Game' : currentSetHeading || 'One Piece Card Game',
          'Card Number': opCode ? opCode[1].toUpperCase() : '',
          'Set Code': opCode ? opCode[1].split('-')[0].toUpperCase() : '',
          'Set Name': currentSetHeading || '',
          'Market Value': priceMatch ? priceMatch[1] : '',
        });
      }
    }
  }

  if (rows.length === 0) {
    throw new Error('Could not find any card entries in the notes text.');
  }
  return materializeImportedRecords(rows, existingBinders, existingCards);
}
