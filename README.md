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

## API Endpoints

### 1. `GET /sign?videoId=<playback_id>`

Signs tokens for the specified Mux video playback ID.

#### Query Parameters

| Parameter | Type   | Required | Description                               |
| --------- | ------ | -------- | ----------------------------------------- |
| `videoId` | string | Yes      | The Mux playback ID of the video to sign. |

#### Responses

- **`200 OK`**: Tokens signed successfully.
  ```json
  {
    "videoId": "002yP12s3xXN9bV8U6Q7dC",
    "tokens": {
      "playback": "eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9...",
      "thumbnail": "eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9...",
      "storyboard": "eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9..."
    }
  }
  ```
- **`400 Bad Request`**: Missing or empty `videoId`.
  ```json
  {
    "error": "Missing required query parameter: videoId"
  }
  ```
- **`405 Method Not Allowed`**: Non-GET/OPTIONS request on `/sign`.
  ```json
  {
    "error": "Method Not Allowed"
  }
  ```
- **`404 Not Found`**: Request path does not match `/sign`.
  ```json
  {
    "error": "Not Found"
  }
  ```
- **`500 Internal Server Error`**: Unexpected runtime error during key decoding or token signing.
  ```json
  {
    "error": "Internal Server Error"
  }
  ```

#### Example cURL

```bash
curl -i "https://mux-auth.your-account.workers.dev/sign?videoId=002yP12s3xXN9bV8U6Q7dC"
```

### 2. `OPTIONS *`

Handles browser CORS preflight requests from storefronts. Returns `200 OK` with headers:

- `Access-Control-Allow-Origin: <CORS_ALLOW_ORIGIN>`
- `Access-Control-Allow-Methods: GET, OPTIONS`
- `Access-Control-Allow-Headers: Content-Type`
- `Access-Control-Max-Age: 86400`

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

## Multi-Account Management & Playback Restrictions CLI

The repository includes a local CLI automation tool (`scripts/sync-restrictions.ts`) that manages Mux Playback Restrictions and extracts Cloudflare Worker deployment variables for multiple client accounts.

All sensitive client YAML files are isolated in `accounts/*.yaml` and strictly ignored by Git.

### 1. Account Configuration Setup

Copy the template file `config.example.yaml` into the gitignored `accounts/` directory:

```bash
cp config.example.yaml accounts/my-store.yaml
```

Populate `accounts/my-store.yaml` with account credentials and allowed domains:

```yaml
account_name: "my-store"

mux:
  token_id: "YOUR_MUX_TOKEN_ID"
  token_secret: "YOUR_MUX_TOKEN_SECRET"
  signing_key_id: "YOUR_MUX_SIGNING_KEY_ID"
  private_key: |
    -----BEGIN RSA PRIVATE KEY-----
    YOUR_PRIVATE_KEY_HERE
    -----END RSA PRIVATE KEY-----

playback_restriction:
  # Leave blank on initial run to automatically create a new restriction in Mux
  id: ""
  allow_no_referrer: false
  allowed_domains:
    - "example.com"
    - "www.example.com"
    - "store.example.com"
```

### 2. Synchronize Restrictions with Mux

Run the restriction sync script targeting your account configuration:

```bash
pnpm run setup:restriction -- --config=accounts/my-store.yaml
```

The CLI tool:

1. Validates account structure and Mux API credentials.
2. Checks whether `playback_restriction.id` already exists:
   - **If empty**: Calls Mux Video API to create a new Playback Restriction with the specified `allowed_domains` and writes the generated restriction ID back into `accounts/my-store.yaml`.
   - **If populated**: Updates the existing Playback Restriction with the current list of allowed domains.
3. Outputs ready-to-copy Cloudflare Worker environment variables for your deployment.

## Shopify Theme Integration

The repository includes a ready-to-use Shopify Liquid snippet (`examples/shopify/mux-video.liquid`) to render authenticated videos on your store.

### Installation

1. Copy `examples/shopify/mux-video.liquid` into your theme's `snippets/` directory as `snippets/mux-video.liquid`.
2. Configure your Worker URL in `config/settings_schema.json` under `settings.mux_worker_url`, or pass `worker_url` directly when rendering the snippet.

### Usage Example

Render the video snippet within any section, block, or template:

```liquid
{% render 'mux-video',
  playback_id: '002yP12s3xXN9bV8U6Q7dC',
  worker_url: 'https://mux-auth.your-account.workers.dev',
  autoplay: false,
  muted: false,
  controls: true,
  extra_classes: 'my-custom-video'
%}
```

### Features

- **Asynchronous Token Minting:** The browser automatically requests tokens from the Cloudflare Worker upon load.
- **Dynamic Attribute Binding:** Injects `playback-token`, `thumbnail-token`, and `storyboard-token` into `<mux-player>`.
- **Loading & Error Handling:** Built-in loader spinner and customizable fallback error message.
- **On-Demand Player Script:** Dynamically loads `@mux/mux-player` custom element from CDN if not already present on the page.

## Deployment Guide

### Prerequisites

- Node.js `22.x` or later
- `pnpm` `10.x` or later
- Cloudflare account with Workers access
- Mux Video account with API Access Tokens & Signing Keys

### Local Development

1. Copy `.dev.vars.example` to `.dev.vars` for local environment testing:
   ```bash
   cp .dev.vars.example .dev.vars
   ```
2. Populate `.dev.vars` with your local Mux signing key ID and private key.
3. Start the local worker development server:
   ```bash
   pnpm dev
   ```

### Deploying to Cloudflare

1. Authenticate with Cloudflare Wrangler:
   ```bash
   pnpm exec wrangler login
   ```
2. Set your production Mux secrets in Cloudflare:
   ```bash
   pnpm exec wrangler secret put MUX_SIGNING_KEY_ID
   pnpm exec wrangler secret put MUX_PRIVATE_KEY
   ```
3. (Optional) Set the Playback Restriction ID obtained from `setup:restriction`:
   ```bash
   pnpm exec wrangler secret put MUX_PLAYBACK_RESTRICTION_ID
   ```
4. Deploy the Worker:
   ```bash
   pnpm run deploy
   ```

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
