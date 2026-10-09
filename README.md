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

## Token Signing Engine

The signing engine (`src/signer.ts`) utilizes `@mux/ts` Web Crypto RS256 token signing. It maps configured audience codes (`v`, `t`, `s`, `d`, `g`) to Mux sign types and attaches restriction claims:

### JWT Structure

- **Header:**
  ```json
  {
    "alg": "RS256",
    "typ": "JWT"
  }
  ```
- **Payload Claims:**
  - `sub`: Mux Video playback ID (e.g. `002yP12s3xXN9bV8U6Q7dC`)
  - `aud`: Audience identifier (`v` for video, `t` for thumbnail, `s` for storyboard)
  - `kid`: Mux signing key ID (e.g. `signing-key-test-id`)
  - `exp`: Unix timestamp (current time + expiration seconds)
  - `playback_restriction_id` _(optional)_: Mux playback restriction ID enforcing domain locking

## Configuration

The Worker is configured dynamically via environment variables and Cloudflare Worker secrets.

### Environment Variables & Secrets

| Variable                      | Type      | Required | Default                               | Description                                                     |
| ----------------------------- | --------- | -------- | ------------------------------------- | --------------------------------------------------------------- |
| `MUX_SIGNING_KEY_ID`          | Secret    | Yes      | -                                     | The Mux Signing Key ID (e.g. `24A...`).                         |
| `MUX_PRIVATE_KEY`             | Secret    | Yes      | -                                     | Base64-encoded or raw PEM RSA private key generated in Mux.     |
| `TOKEN_TYPES`                 | Plaintext | No       | `playback:v,thumbnail:t,storyboard:s` | Comma-separated `name:audience` token mapping list.             |
| `TOKEN_EXPIRATION_SECONDS`    | Plaintext | No       | `7200` (2 hours)                      | Token validity duration in seconds.                             |
| `MUX_PLAYBACK_RESTRICTION_ID` | Plaintext | No       | None                                  | Mux Playback Restriction ID bound to tokens for domain locking. |
| `CORS_ALLOW_ORIGIN`           | Plaintext | No       | `*`                                   | CORS origin header returned for storefront browser fetches.     |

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
