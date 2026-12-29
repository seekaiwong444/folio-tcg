# FolioTCG — Archival Trading Card Scanner & Collection Booklet

FolioTCG is a multi-TCG trading card collection manager and printable booklet studio built with React, TypeScript, Vite, and IndexedDB.

## Features

- **Multi-TCG Support (One Piece Card Game Ready)**: First-class support for **One Piece Card Game** (`OP`/`ST`/`EB`/`PRB` set codes, `Parallel` & `Manga Rare` finishes, Grand Line starter binder), plus Pokémon TCG, Magic: The Gathering, Yu-Gi-Oh!, and custom cards.
- **Scanner Studio**: Capture or upload card photos (camera live capture, drag-and-drop photo upload, batch scanning, and offline/OCR matching) to add cards directly into binder pockets or your Vault.
- **Tactile Binder Spreads**: Customizable archival binders (`2×2`, `3×3`, `4×3` pocket grids), drag-and-drop pocket reorganization, holographic tilt accents, and cover themes.
- **Card Dashboard (Card Sets & Card Fields)**:
  - Portfolio KPIs (Card Sets, Unique Cards & Copies, Graded Slabs, Est. Market Value, Unrealized P/L)
  - Visual **Card Sets** breakdown with portfolio share bars and click-to-filter
  - **Card Fields Analytics** (`Finish / Variant`, `Rarity`, `Condition`, `Grading Slab`, `Game`, `Tags`) and Field Completeness Audit
  - **All Card Fields Matrix** spreadsheet view
- **Excel Spreadsheet & Notes Import / Export**:
  - Export all 21 card details to multi-sheet **Excel (`.xlsx`)** (`Cards Collection`, `Card Sets`, `Binders`), UTF-8 BOM **CSV (`.csv`)**, or structured **Markdown / Apple Notes (`.md` / clipboard)**.
  - Import from `.xlsx`, `.xls`, `.csv`, or pasted Markdown/plain-text notes with live preview, One Piece set-code auto-detection, auto-created binders, and Merge/Replace modes.
- **Printable PDF Booklet Studio**: Export Binder Spreads or Trade-Show Valuation Checklists in US Letter or A4.

## Getting Started

```bash
npm install
npm run dev
```

## Testing & Production Build

```bash
npm test
npm run build
```
