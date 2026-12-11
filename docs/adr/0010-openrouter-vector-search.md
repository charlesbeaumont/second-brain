# ADR-0010: Hybrid semantic vector search via Based vector prop and OpenRouter

- **Status:** Accepted
- **Date:** 2026-12-03
- **Scope:** Architecture

## Context

Keyword search misses synonyms and cross-language queries across Charles's mixed Dutch and English captures (e.g., searching "pricing" should surface Dutch notes about order forms and SKUs). Based natively supports `vector` fields and cosine-similarity search without external infrastructure.

## Decision

- Add `embedding: { type: 'vector', size: 1536, baseType: 'float32' }` and `hasEmbedding: 'boolean'` on `snippet` in `based.schema.ts`.
- Generate embeddings server-side using OpenRouter's OpenAI-compatible endpoint (`https://openrouter.ai/api/v1/embeddings`, model `openai/text-embedding-3-small`) with `OPENROUTER_API_KEY` loaded via `based.secrets.ts` from gitignored `.env` (never committed, disabled in `test` env).
- Compute embeddings asynchronously after `capture-snippet` and body edits so user capture stays `<20ms` and degrades cleanly when offline; provide `backfill-embeddings` for existing snippets.
- In the unified `SearchBar`, render exact `<1ms` keyword/tag matches immediately and merge debounced (`250ms`) Based vector-search hits underneath in a quiet `Related (semantic)` section.

## Consequences

- Zero extra npm dependencies and negligible cost (~$0.0005 for ~550 snippets).
- Bilingual Dutch/English semantic recall works inside the existing unified search bar while preserving instant `<1ms` keyword filtering.
- Semantic queries require network access to OpenRouter (gracefully falling back to keyword search when offline).

## Revisit when

Offline semantic search becomes a hard requirement (switch the embedding generator in `functions/embeddings.ts` to a local model while keeping the same Based vector schema/search path).
