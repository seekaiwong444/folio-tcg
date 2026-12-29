import { defineConfig } from 'vitest/config';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { GoogleGenAI } from '@google/genai';

const CARD_SCAN_SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string', description: 'Exact printed name of the trading card' },
    game: {
      type: 'string',
      enum: ['pokemon', 'mtg', 'yugioh', 'onepiece', 'custom'],
      description: 'Trading card game this card belongs to',
    },
    setName: { type: 'string', description: 'Expansion or set name if identifiable' },
    setCode: { type: 'string', description: 'Short set code like OP05, ST01, LEA, LOB, BASE, SV01' },
    cardNumber: { type: 'string', description: 'Printed collector number such as OP05-119, 004/102, or LOB-001' },
    rarity: { type: 'string', description: 'Rarity such as SEC, SR, Leader, Manga Rare, Holo Rare, Mythic Rare, Ultra Rare' },
    estimatedFinish: {
      type: 'string',
      enum: ['Normal', 'Foil', 'Holo', 'Reverse Holo', 'Full Art', '1st Edition', 'Alt Art', 'Parallel', 'Manga Rare'],
    },
    estimatedCondition: {
      type: 'string',
      enum: ['NM', 'LP', 'MP', 'HP', 'DMG'],
    },
    confidence: { type: 'number', description: 'Confidence between 0 and 1' },
    detectedText: { type: 'string', description: 'Key printed lines visible on the card' },
  },
  required: ['name', 'game', 'confidence'],
};

function geminiScanMiddlewarePlugin(): Plugin {
  return {
    name: 'folio-tcg-gemini-scan-middleware',
    configureServer(server) {
      server.middlewares.use('/api/scan/status', (_req, res) => {
        const hasKey = Boolean(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY);
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ serverGeminiAvailable: hasKey, model: 'gemini-helium' }));
      });

      server.middlewares.use('/api/scan', async (req, res, next) => {
        if (req.method !== 'POST') return next();
        const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
        if (!apiKey) {
          res.statusCode = 503;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'Server GEMINI_API_KEY is not configured.' }));
          return;
        }

        try {
          const chunks: Buffer[] = [];
          for await (const chunk of req) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          }
          const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
            imageBase64?: string;
            mimeType?: string;
            gameHint?: string;
          };

          if (!body.imageBase64) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'Missing imageBase64 payload.' }));
            return;
          }

          const ai = new GoogleGenAI({ apiKey });
          const hintClause =
            body.gameHint && body.gameHint !== 'auto'
              ? `The collector suspects this card belongs to: ${body.gameHint}.`
              : 'Identify whether the card is Pokémon TCG, Magic: The Gathering, Yu-Gi-Oh!, or a Custom card.';

          const interaction = await ai.interactions.create({
            model: 'gemini-helium',
            input: [
              {
                type: 'text',
                text: `You are an expert trading card grader and archivist. Examine this card photo carefully and return structured metadata. ${hintClause} Extract the exact card name, set name, set code, printed collector number, rarity, finish, visible condition, and a confidence score between 0 and 1.`,
              },
              {
                type: 'image',
                data: body.imageBase64,
                mime_type: body.mimeType || 'image/jpeg',
              },
            ],
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: CARD_SCAN_SCHEMA,
            },
            store: false,
          });

          const rawText = interaction.output_text ?? '{}';
          const parsed = JSON.parse(rawText);
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: true, model: 'gemini-helium', result: parsed }));
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({
              error: err instanceof Error ? err.message : 'Gemini scan request failed.',
            })
          );
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), geminiScanMiddlewarePlugin()],
  build: {
    target: 'esnext',
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: [],
  },
});
