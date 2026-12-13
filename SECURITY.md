# Security Policy

## Security Architecture

- **Local-first data:** Live notes and OpenRouter semantic embeddings remain local in `~/Library/Application Support/SecondBrain/db` on macOS.
- **Keychain secret storage:** Sync credentials, optional E2EE encryption keys, and OpenRouter API keys are stored encrypted in **macOS Keychain** (`com.charlesbeaumont.second-brain`) and **iOS Keychain** (`kSecAttrAccessibleAfterFirstUnlock`), never committed to git.
- **Optional zero-knowledge E2EE:** When an Encryption Key is configured in Settings, every op payload synced to Cloudflare D1 is encrypted client-side with **AES-256-GCM** (random 96-bit nonce per op, wire format `enc:v1:<base64(nonce || ciphertext || tag)>`).
- **Localhost Origin lock:** `functions/authorize/index.ts` fails closed to an explicit function allowlist and rejects cross-origin browser requests from external origins.
- **Cloudflare Worker hardening:** Constant-time SHA-256 Bearer comparison (`BRAIN_TOKEN` + optional `BRAIN_TOKEN_PREVIOUS` for zero-downtime rotation), 256 KB body size cap, strict payload validation, HSTS, and `nosniff`.

## Reporting a Vulnerability

Please report security issues privately via GitHub Security Advisories on this repository rather than opening a public issue.
