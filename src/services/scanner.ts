import { GoogleGenAI } from '@google/genai';
import { LOCAL_CATALOG_INDEX } from '../data/sampleData';
import type {
  CardCondition,
  CardFinish,
  ExtractedCardInfo,
  ScanEnginePreference,
  ScanResult,
  TcgGame,
} from '../types/tcg';
import { searchMultiTcgCatalog } from './tcgCatalog';

const CARD_SCAN_JSON_SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    game: { type: 'string', enum: ['onepiece', 'pokemon', 'mtg', 'yugioh', 'custom'] },
    setName: { type: 'string' },
    setCode: { type: 'string' },
    cardNumber: { type: 'string' },
    rarity: { type: 'string' },
    estimatedFinish: {
      type: 'string',
      enum: ['Normal', 'Foil', 'Holo', 'Reverse Holo', 'Full Art', '1st Edition', 'Alt Art', 'Parallel', 'Manga Rare'],
    },
    estimatedCondition: {
      type: 'string',
      enum: ['NM', 'LP', 'MP', 'HP', 'DMG'],
    },
    confidence: { type: 'number' },
    detectedText: { type: 'string' },
  },
  required: ['name', 'game', 'confidence'],
};

export async function checkServerGeminiStatus(): Promise<{
  serverGeminiAvailable: boolean;
  model?: string;
}> {
  try {
    const res = await fetch('/api/scan/status');
    if (!res.ok) return { serverGeminiAvailable: false };
    return (await res.json()) as { serverGeminiAvailable: boolean; model?: string };
  } catch {
    return { serverGeminiAvailable: false };
  }
}

/**
 * Loads a File, Blob, or URL into a compressed JPEG Data URL optimized for scanning & IndexedDB.
 */
export async function normalizeCardImageToDataUrl(
  source: File | Blob | string,
  maxWidth = 720
): Promise<string> {
  if (typeof source === 'string' && source.startsWith('data:image/')) {
    return source;
  }

  let objectUrl: string;
  let shouldRevoke = false;
  if (typeof source === 'string') {
    objectUrl = source;
  } else {
    objectUrl = URL.createObjectURL(source);
    shouldRevoke = true;
  }

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode card image.'));
      el.src = objectUrl;
    });

    const scale = Math.min(1, maxWidth / Math.max(img.naturalWidth || 1, 1));
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL('image/jpeg', 0.88);
  } finally {
    if (shouldRevoke) URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Captures the 2.5:3.5 centered card reticle region from a live camera <video> element.
 */
export function captureCardFromVideo(video: HTMLVideoElement): string {
  const vw = video.videoWidth || 1280;
  const vh = video.videoHeight || 720;

  // Compute centered 2.5:3.5 card crop occupying ~78% of the limiting dimension
  const targetAspect = 2.5 / 3.5;
  let cropH = Math.round(vh * 0.8);
  let cropW = Math.round(cropH * targetAspect);
  if (cropW > vw * 0.84) {
    cropW = Math.round(vw * 0.84);
    cropH = Math.round(cropW / targetAspect);
  }

  const sx = Math.max(0, Math.round((vw - cropW) / 2));
  const sy = Math.max(0, Math.round((vh - cropH) / 2));

  const outW = 550;
  const outH = 770;
  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');
  ctx.drawImage(video, sx, sy, cropW, cropH, 0, 0, outW, outH);
  return canvas.toDataURL('image/jpeg', 0.9);
}

function splitDataUrl(dataUrl: string): { mimeType: string; base64: string } {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) {
    return { mimeType: 'image/jpeg', base64: dataUrl };
  }
  return { mimeType: match[1], base64: match[2] };
}

export function sanitizeExtractedInfo(
  raw: Partial<ExtractedCardInfo>,
  fallbackGame: TcgGame = 'custom'
): ExtractedCardInfo {
  const validGames: TcgGame[] = ['onepiece', 'pokemon', 'mtg', 'yugioh', 'custom'];
  const validFinishes: CardFinish[] = [
    'Normal',
    'Foil',
    'Holo',
    'Reverse Holo',
    'Full Art',
    '1st Edition',
    'Alt Art',
    'Parallel',
    'Manga Rare',
  ];
  const validConditions: CardCondition[] = ['NM', 'LP', 'MP', 'HP', 'DMG'];

  const game = validGames.includes(raw.game as TcgGame) ? (raw.game as TcgGame) : fallbackGame;
  const estimatedFinish = validFinishes.includes(raw.estimatedFinish as CardFinish)
    ? (raw.estimatedFinish as CardFinish)
    : 'Normal';
  const estimatedCondition = validConditions.includes(raw.estimatedCondition as CardCondition)
    ? (raw.estimatedCondition as CardCondition)
    : 'NM';

  return {
    name: (raw.name || '').trim() || 'Unidentified Card',
    game,
    setName: (raw.setName || '').trim(),
    setCode: (raw.setCode || '').trim().toUpperCase(),
    cardNumber: (raw.cardNumber || '').trim(),
    rarity: (raw.rarity || '').trim() || 'Rare',
    estimatedFinish,
    estimatedCondition,
    confidence:
      typeof raw.confidence === 'number' && Number.isFinite(raw.confidence)
        ? Math.max(0, Math.min(1, raw.confidence))
        : 0.6,
    detectedText: (raw.detectedText || '').trim(),
  };
}

/**
 * Pure parser turning raw OCR text into structured TCG card signals.
 * Exported directly so automated unit tests can verify One Piece, Pokémon, MTG, and Yu-Gi-Oh! heuristics.
 */
export function parseOcrTextToCardInfo(
  rawText: string,
  gameHint: TcgGame | 'auto' = 'auto',
  fileNameHint?: string
): ExtractedCardInfo {
  const cleanedLines = rawText
    .split(/\r?\n/)
    .map((line) => line.replace(/[|_~`]+/g, ' ').replace(/\s+/g, ' ').trim())
    .filter((line) => line.length >= 2);

  const fullText = `${cleanedLines.join(' ')} ${fileNameHint || ''}`;
  const lower = fullText.toLowerCase();

  // 1. Detect game from printed card markers (check One Piece codes before Yu-Gi-Oh!)
  let detectedGame: TcgGame = gameHint !== 'auto' ? gameHint : 'custom';
  const opCodeMatch = fullText.match(/\b((?:OP|ST|EB|PRB)\d{2}-\d{3})\b/i);
  const ygoCodeMatch = opCodeMatch ? null : fullText.match(/\b([A-Z]{2,5}-[A-Z]{0,2}\d{3})\b/);
  const pkmnNumMatch = fullText.match(/\b(\d{1,3}\/\d{2,3})\b/);
  const mtgSetMatch = fullText.match(/\b(LEA|LEB|2ED|WWK|MH2|LTR|DOM|NEO|ONE)\b/i);

  if (gameHint === 'auto') {
    if (
      opCodeMatch ||
      /don!!|counter\s*\+\d{3,4}|straw hat crew|power\s*\d{4,5}|\b(?:leader|character|event|stage)\b.*\bcost\s*\d+/i.test(
        fullText
      )
    ) {
      detectedGame = 'onepiece';
    } else if (
      ygoCodeMatch ||
      /atk\s*\/?\s*\d{3,4}|def\s*\/?\s*\d{3,4}|\[(?:dragon|spellcaster|warrior|fiend)/i.test(fullText)
    ) {
      detectedGame = 'yugioh';
    } else if (
      /\bhp\s*\d{2,3}\b|stage\s*[12]|basic\s*[•·-]|pok[eé]mon|energy/i.test(fullText) ||
      pkmnNumMatch
    ) {
      detectedGame = 'pokemon';
    } else if (
      /mana pool|planeswalker|instant|sorcery|artifact|creature|tap,|legendary|\{[0-9wubrg]+\}/i.test(
        fullText
      ) ||
      mtgSetMatch
    ) {
      detectedGame = 'mtg';
    }
  }

  // 2. Check for strong match against known local catalog titles / card numbers
  let matchedCatalog = LOCAL_CATALOG_INDEX.find((entry) => {
    const nameMatch = lower.includes(entry.name.toLowerCase());
    const numMatch = entry.cardNumber && lower.includes(entry.cardNumber.toLowerCase());
    return nameMatch || (numMatch && (detectedGame === 'custom' || detectedGame === entry.game));
  });

  // Also check slug hint if OCR text is sparse (e.g., user picked a named photo)
  if (!matchedCatalog && fileNameHint) {
    const slugNorm = fileNameHint.toLowerCase().replace(/[^a-z0-9]+/g, ' ');
    matchedCatalog = LOCAL_CATALOG_INDEX.find((entry) => {
      const tokens = entry.name.toLowerCase().split(/[\s.,]+/).filter((t) => t.length >= 4);
      return tokens.some((t) => slugNorm.includes(t));
    });
  }

  if (matchedCatalog) {
    return {
      name: matchedCatalog.name,
      game: matchedCatalog.game,
      setName: matchedCatalog.setName,
      setCode: matchedCatalog.setCode,
      cardNumber: matchedCatalog.cardNumber,
      rarity: matchedCatalog.rarity,
      estimatedFinish:
        matchedCatalog.game === 'onepiece' && matchedCatalog.rarity === 'SEC'
          ? 'Manga Rare'
          : matchedCatalog.game === 'onepiece' && matchedCatalog.rarity === 'SR'
            ? 'Parallel'
            : matchedCatalog.rarity.toLowerCase().includes('holo')
              ? 'Holo'
              : matchedCatalog.rarity.toLowerCase().includes('mythic')
                ? 'Foil'
                : 'Normal',
      estimatedCondition: 'NM',
      confidence: rawText.trim().length > 8 ? 0.88 : 0.72,
      detectedText: cleanedLines.slice(0, 5).join(' · '),
    };
  }

  // 3. Extract best candidate title from the top lines of OCR output
  const candidateTitle =
    cleanedLines
      .slice(0, 4)
      .map((line) =>
        line
          .replace(/\bHP\s*\d+\b/gi, '')
          .replace(/\bCOST\s*\d+\b/gi, '')
          .replace(/\bLV\.?\s*\d+\b/gi, '')
          .replace(/\{[0-9WUBRGX]+\}/gi, '')
          .replace(/[^a-zA-Z0-9.,'\- ]+/g, '')
          .trim()
      )
      .find((line) => line.length >= 3 && /[a-zA-Z]{3,}/.test(line)) || 'Scanned Trading Card';

  const cardNumber = opCodeMatch?.[1]?.toUpperCase() || ygoCodeMatch?.[1] || pkmnNumMatch?.[1] || '';
  const setCode =
    opCodeMatch?.[1]?.split('-')[0]?.toUpperCase() ||
    ygoCodeMatch?.[1]?.split('-')[0] ||
    mtgSetMatch?.[1]?.toUpperCase() ||
    '';

  return {
    name: candidateTitle,
    game: detectedGame,
    setName: setCode ? `${setCode} Set` : '',
    setCode,
    cardNumber,
    rarity: /mythic/i.test(fullText)
      ? 'Mythic Rare'
      : /ultra/i.test(fullText)
        ? 'Ultra Rare'
        : /holo|★/i.test(fullText)
          ? 'Holo Rare'
          : 'Rare',
    estimatedFinish: /1st\s*edition/i.test(fullText)
      ? '1st Edition'
      : /holo/i.test(fullText)
        ? 'Holo'
        : /foil/i.test(fullText)
          ? 'Foil'
          : 'Normal',
    estimatedCondition: 'NM',
    confidence: cleanedLines.length >= 2 ? 0.68 : 0.42,
    detectedText: cleanedLines.slice(0, 5).join(' · '),
  };
}

async function runGeminiServerScan(
  dataUrl: string,
  gameHint: TcgGame | 'auto'
): Promise<ExtractedCardInfo> {
  const { mimeType, base64 } = splitDataUrl(dataUrl);
  const res = await fetch('/api/scan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imageBase64: base64, mimeType, gameHint }),
  });
  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || `Server Gemini scan failed (${res.status}).`);
  }
  const json = (await res.json()) as { result: Partial<ExtractedCardInfo> };
  return sanitizeExtractedInfo(json.result, gameHint === 'auto' ? 'custom' : gameHint);
}

async function runGeminiClientScan(
  dataUrl: string,
  apiKey: string,
  gameHint: TcgGame | 'auto'
): Promise<ExtractedCardInfo> {
  const { mimeType, base64 } = splitDataUrl(dataUrl);
  const ai = new GoogleGenAI({ apiKey });
  const hintClause =
    gameHint !== 'auto'
      ? `The collector expects this card is from: ${gameHint}.`
      : 'Identify whether the card is Pokémon TCG, Magic: The Gathering, Yu-Gi-Oh!, or a Custom card.';

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: [
      {
        type: 'text',
        text: `You are an expert trading card archivist. Examine this trading card photo and return strict JSON metadata. ${hintClause} Extract exact name, game, setName, setCode, cardNumber, rarity, estimatedFinish, estimatedCondition, confidence (0 to 1), and detectedText.`,
      },
      {
        type: 'image',
        data: base64,
        mime_type: mimeType,
      },
    ],
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: CARD_SCAN_JSON_SCHEMA,
    },
    store: false,
  });

  const parsed = JSON.parse(interaction.output_text ?? '{}') as Partial<ExtractedCardInfo>;
  return sanitizeExtractedInfo(parsed, gameHint === 'auto' ? 'custom' : gameHint);
}

async function runTesseractOcrScan(
  dataUrl: string,
  gameHint: TcgGame | 'auto',
  fileNameHint?: string
): Promise<{ extracted: ExtractedCardInfo; usedTesseract: boolean; warning?: string }> {
  try {
    const { createWorker } = await import('tesseract.js');
    const worker = await createWorker('eng');
    try {
      const {
        data: { text },
      } = await worker.recognize(dataUrl);
      const extracted = parseOcrTextToCardInfo(text, gameHint, fileNameHint);
      return { extracted, usedTesseract: true };
    } finally {
      await worker.terminate();
    }
  } catch {
    // Graceful heuristic fallback if WASM/worker network fetch is offline
    const extracted = parseOcrTextToCardInfo('', gameHint, fileNameHint);
    return {
      extracted,
      usedTesseract: false,
      warning: 'Local OCR worker was unavailable offline; used fast catalog heuristics. You can edit any field below.',
    };
  }
}

export async function scanCardImage(params: {
  source: File | Blob | string;
  fileNameHint?: string;
  gameHint?: TcgGame | 'auto';
  enginePreference: ScanEnginePreference;
  clientGeminiApiKey?: string;
  serverGeminiAvailable?: boolean;
}): Promise<ScanResult> {
  const start = performance.now();
  const gameHint = params.gameHint ?? 'auto';
  const scannedImageDataUrl = await normalizeCardImageToDataUrl(params.source);

  let extracted: ExtractedCardInfo | null = null;
  let engineUsed: ScanResult['engineUsed'] = 'tesseract-ocr';
  let warning: string | undefined;

  const allowGemini = params.enginePreference === 'auto' || params.enginePreference === 'gemini';

  if (allowGemini && params.serverGeminiAvailable) {
    try {
      extracted = await runGeminiServerScan(scannedImageDataUrl, gameHint);
      engineUsed = 'gemini-server';
    } catch (err) {
      warning = `Server Gemini Vision unavailable (${err instanceof Error ? err.message : 'error'}); fell back to local OCR.`;
    }
  }

  if (!extracted && allowGemini && params.clientGeminiApiKey?.trim()) {
    try {
      extracted = await runGeminiClientScan(
        scannedImageDataUrl,
        params.clientGeminiApiKey.trim(),
        gameHint
      );
      engineUsed = 'gemini-client';
    } catch (err) {
      warning = `Client Gemini Vision call failed (${err instanceof Error ? err.message : 'error'}); fell back to local OCR.`;
    }
  }

  if (!extracted) {
    const ocrOutcome = await runTesseractOcrScan(
      scannedImageDataUrl,
      gameHint,
      params.fileNameHint
    );
    extracted = ocrOutcome.extracted;
    engineUsed = ocrOutcome.usedTesseract ? 'tesseract-ocr' : 'heuristic';
    if (ocrOutcome.warning) {
      warning = warning ? `${warning} ${ocrOutcome.warning}` : ocrOutcome.warning;
    }
  }

  // Enrich with multi-TCG catalog lookup (live public APIs + local archival index)
  const searchQuery = extracted.name !== 'Scanned Trading Card' ? extracted.name : extracted.cardNumber;
  const matches = await searchMultiTcgCatalog(
    searchQuery,
    extracted.game === 'custom' ? 'all' : extracted.game
  );

  // If catalog returned a top match with strong similarity, hydrate missing fields
  if (matches.length > 0 && !extracted.setName) {
    const top = matches[0];
    extracted = {
      ...extracted,
      setName: extracted.setName || top.setName,
      setCode: extracted.setCode || top.setCode,
      cardNumber: extracted.cardNumber || top.cardNumber,
      rarity: extracted.rarity || top.rarity,
    };
  }

  return {
    extracted,
    matches,
    engineUsed,
    scannedImageDataUrl,
    durationMs: Math.round(performance.now() - start),
    warning,
  };
}
