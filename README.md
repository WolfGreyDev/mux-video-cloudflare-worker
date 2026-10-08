# Mux Video Authentication Cloudflare Worker

A generic Cloudflare Worker to sign Mux Video playback tokens at the edge, enforcing domain locking across authorized store domains via Mux Playback Restrictions.

## Tech Stack

- **Runtime:** Cloudflare Workers (Edge Runtime)
- **Language:** TypeScript 5.x / 7.x (`ESNext` target, bundler resolution)
- **Video SDK:** `@mux/ts`
- **Tooling:** `oxlint`, `oxfmt`, `wrangler`, `vitest`, `husky`, `lint-staged`

## Architecture

- **Edge Token Signing:** The Worker handles `GET /sign?videoId=XYZ`, validates the request, and signs short-lived (2h default) RS256 JWT tokens with dynamic audience mappings (`playback`, `thumbnail`, `storyboard`).
- **Domain Locking:** Injects `playback_restriction_id` into minted tokens. Mux CDN verifies the HTTP `Referer` against the restriction's allowed domains during media chunk delivery.
- **Multi-Account YAML:** Local, gitignored configurations (`accounts/*.yaml`) manage Mux API credentials and domain lists per client without hardcoding secrets in worker code.

## Scripts

- `pnpm dev` - Start local Cloudflare Worker development server
- `pnpm test` - Run test suite with Vitest
- `pnpm run test:coverage` - Run tests enforcing 100% code coverage
- `pnpm run lint` - Run `oxlint` static code analysis
- `pnpm run format` - Check code formatting with `oxfmt`
- `pnpm run format:fix` - Format code with `oxfmt`
- `pnpm run typecheck` - Run TypeScript type checking
- `pnpm run setup:restriction` - Sync domain restrictions with Mux API
- `pnpm run deploy` - Deploy worker to Cloudflare
