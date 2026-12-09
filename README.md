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

### 1. `GET /sign?videoId=<playback_id>` (or `GET /:videoId`)

Signs tokens for the specified Mux video playback ID. Supports query parameter (`/sign?videoId=<id>`) or path-based identifier (`/<id>`).

#### Query Parameters

| Parameter | Type   | Required            | Description                                                                                            |
| --------- | ------ | ------------------- | ------------------------------------------------------------------------------------------------------ |
| `videoId` | string | Yes                 | The Mux playback ID of the video to sign (alphanumeric string `/^[A-Za-z0-9]+$/`, max 128 characters). |
| `exp`     | number | When tickets are on | Unix timestamp in seconds (integer) after which the ticket is invalid.                                 |
| `sig`     | string | When tickets are on | 64-character hex HMAC-SHA256 signature (lowercase or uppercase) of `${videoId}.${subject}.${exp}`.     |
| `subject` | string | No                  | Optional opaque caller identifier (trimmed, max 128 chars) for traceability; defaults to empty string. |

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
- **`400 Bad Request`**: Missing, empty, non-alphanumeric, or invalid `videoId` (> 128 chars), or malformed ticket query parameters (`exp` not an integer, `sig` not 64 hex characters, or `subject` > 128 chars).
  ```json
  {
    "error": "videoId must be an alphanumeric string"
  }
  ```
- **`403 Forbidden`**: Ticket enforcement is enabled (`TICKET_SECRET` is set) and the ticket is missing, expired, exceeds `TICKET_MAX_AGE_SECONDS`, or has an invalid signature.
  ```json
  {
    "error": "Invalid or expired ticket"
  }
  ```
- **`405 Method Not Allowed`**: Non-GET/OPTIONS request on `/sign`.
  ```json
  {
    "error": "Method Not Allowed"
  }
  ```
- **`404 Not Found`**: Request path does not match `/sign` or a valid single-segment alphanumeric `videoId` path (unrelated paths like `/favicon.ico` or `/robots.txt` return 404).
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
# Or path-based:
curl -i "https://mux-auth.your-account.workers.dev/002yP12s3xXN9bV8U6Q7dC"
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

| Variable                      | Type      | Required | Default                               | Description                                                                                                                    |
| ----------------------------- | --------- | -------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `MUX_SIGNING_KEY_ID`          | Secret    | Yes      | -                                     | The Mux Signing Key ID (e.g. `24A...`).                                                                                        |
| `MUX_PRIVATE_KEY`             | Secret    | Yes      | -                                     | Base64-encoded or raw PEM RSA private key generated in Mux.                                                                    |
| `TOKEN_TYPES`                 | Plaintext | No       | `playback:v,thumbnail:t,storyboard:s` | Comma-separated `name:audience` token mapping list.                                                                            |
| `TOKEN_EXPIRATION_SECONDS`    | Plaintext | No       | `7200` (2 hours)                      | Token validity duration in seconds.                                                                                            |
| `MUX_PLAYBACK_RESTRICTION_ID` | Plaintext | No       | None                                  | Mux Playback Restriction ID bound to tokens for domain locking.                                                                |
| `CORS_ALLOW_ORIGIN`           | Plaintext | No       | `*`                                   | CORS origin header returned for storefront browser fetches. Production deployments should set this to their storefront origin. |
| `TICKET_SECRET`               | Secret    | No       | None                                  | Enables signed ticket enforcement when set to a non-empty value. When unset or empty, ticket parameters are ignored.           |
| `TICKET_SECRET_PREVIOUS`      | Secret    | No       | None                                  | Optional previous ticket secret accepted alongside `TICKET_SECRET` during key rotation.                                        |
| `TICKET_MAX_AGE_SECONDS`      | Plaintext | No       | None                                  | Optional positive integer cap on how many seconds in the future `exp` may be.                                                  |

### Signed tickets (optional)

Mux Playback Restrictions check the HTTP `Referer` header, which browsers enforce, but non-browser clients (such as `curl` or download scripts) can spoof `Referer`. If a playback ID leaks, anyone could call `/sign?videoId=<playback_id>` directly to mint fresh playback tokens.

Signed tickets add an opt-in HMAC-SHA256 gate to `/sign`. Your storefront or backend (Shopify Liquid, WordPress, Next.js, etc.) signs a short-lived ticket using a shared secret (`TICKET_SECRET`), and the Worker verifies it before minting Mux tokens.

#### Message format

Sign the UTF-8 string `${videoId}.${subject}.${exp}` with HMAC-SHA256 keyed by `TICKET_SECRET` and encode the digest as 64 hex characters:

- With `subject`: `002yP12s3xXN9bV8U6Q7dC.customer-123.1735689600`
- Without `subject`: `002yP12s3xXN9bV8U6Q7dC..1735689600`

Verification succeeds only when:

1. `exp` is an integer strictly greater than the current Unix timestamp in seconds.
2. If `TICKET_MAX_AGE_SECONDS` is set, `exp` is no more than `TICKET_MAX_AGE_SECONDS` seconds in the future.
3. The computed HMAC-SHA256 hex digest matches `sig` (case-insensitive, constant-time comparison).

All ticket failures return `403 Forbidden` with `{ "error": "Invalid or expired ticket" }`.

#### Zero-downtime rollout order

1. Deploy the Worker with `TICKET_SECRET` unset (existing requests continue to work unchanged, and ticket parameters are ignored).
2. Update your storefront or backend integration to generate and send `exp`, `sig`, and optional `subject` on `/sign` requests.
3. Configure `ticket.secret` in your account YAML (`accounts/<store>.yaml`) and run `pnpm run deploy:account` (or run `wrangler secret put TICKET_SECRET`) to enable enforcement.

#### Secret rotation

1. Generate a secure 32-byte hexadecimal secret:
   ```bash
   openssl rand -hex 32
   ```
2. Add `previous_secret` to your account YAML `ticket:` block with your currently active secret.
3. Set `secret` in your account YAML to the newly generated secret value and deploy with `pnpm run deploy:account -- --config=accounts/<store>.yaml`. Both secrets are now accepted by the Worker.
4. Update your storefront or backend integration to sign tickets with the new secret.
5. Once all previously issued tickets have expired (typically within 24-25 hours), remove `previous_secret` from your account YAML and re-deploy. The deployment script automatically checks whether `TICKET_SECRET_PREVIOUS` exists on the remote Worker via `wrangler secret list` and deletes it via `wrangler secret delete TICKET_SECRET_PREVIOUS` (skipped on `--dry-run`), logging confirmation.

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

# Optional Signed Ticket Authentication (HMAC verification)
# Generate a 32-byte hex secret with: openssl rand -hex 32
# ticket:
#   secret: "YOUR_TICKET_SECRET_HMAC_KEY"
#   # previous_secret: "" # Optional for zero-downtime key rotation
#   # Must be greater than storefront ticket lifetime (Shopify theme uses 86400) to allow for clock skew
#   max_age_seconds: 90000 # Optional maximum future ticket validity in seconds

# Optional Per-Account Worker Configuration Overrides (passed to wrangler deploy via --var)
# worker:
#   token_expiration_seconds: 3600
#   cors_allow_origin: "https://store.example.com"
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

Cloudflare Worker secrets and deployments are scoped per Worker name. When managing multiple stores or accounts via `accounts/*.yaml`, each store gets its own isolated Worker (named `mux-video-<account_name>`) without modifying `wrangler.toml` or committing private client identifiers to Git.

#### 1. Multi-Account Deployment (Recommended)

1. Authenticate with Cloudflare Wrangler:
   ```bash
   pnpm exec wrangler login
   ```
2. (Optional) Run restriction setup to create or update playback restrictions in Mux:
   ```bash
   pnpm run setup:restriction -- --config=accounts/my-store.yaml
   ```
3. Deploy the account-specific Worker and automatically sync secrets:

   ```bash
   pnpm run deploy:account -- --config=accounts/my-store.yaml
   ```

   **Note:** The `--config` parameter is required and must target an account configuration inside `accounts/`. Passing `config.example.yaml` is prohibited to prevent accidental placeholder deployments.

   This single non-interactive command:
   - Registers/updates the isolated Worker (`mux-video-my-store`) in Cloudflare.
   - Automatically passes optional `worker:` configuration overrides (`token_expiration_seconds`, `cors_allow_origin`) to `wrangler deploy` via `--var KEY:VALUE`.
   - Automatically synchronizes all YAML secrets (`MUX_SIGNING_KEY_ID`, `MUX_PRIVATE_KEY`, optional `MUX_PLAYBACK_RESTRICTION_ID`, and optional ticket secrets `TICKET_SECRET`, `TICKET_SECRET_PREVIOUS`, `TICKET_MAX_AGE_SECONDS`) directly to the Worker via `wrangler secret bulk`.
   - Automatically detects and prunes stale `TICKET_SECRET_PREVIOUS` from the Worker when `previous_secret` is omitted from configuration.

##### Deployment Control Flags

- **`--skip-secrets` (or `--no-secrets`)**: Deploys worker code only without modifying Cloudflare secrets (ideal for fast CI/CD code updates).
  ```bash
  pnpm run deploy:account -- --config=accounts/my-store.yaml --skip-secrets
  ```
- **`--secrets-only`**: Updates secrets in Cloudflare without recompiling or deploying worker code (useful for updating credentials or restriction IDs).
  ```bash
  pnpm run deploy:account -- --config=accounts/my-store.yaml --secrets-only
  ```
- **`--dry-run`**: Previews secret keys that would be synchronized and runs a dry-run code bundle without modifying Cloudflare:
  ```bash
  pnpm run deploy:account -- --config=accounts/my-store.yaml --dry-run
  ```

#### 2. Single-Worker Deployment

For single-store setups utilizing the default worker name defined in `wrangler.toml`:

1. Authenticate with Cloudflare:
   ```bash
   pnpm exec wrangler login
   ```
2. Set your production secrets:
   ```bash
   pnpm exec wrangler secret put MUX_SIGNING_KEY_ID
   pnpm exec wrangler secret put MUX_PRIVATE_KEY
   pnpm exec wrangler secret put MUX_PLAYBACK_RESTRICTION_ID
   pnpm exec wrangler secret put TICKET_SECRET
   ```
3. Deploy the Worker:
   ```bash
   pnpm run deploy
   ```

#### 3. Backward Compatibility & Migration Guide

##### Existing Deployments Remain Untouched

- **Default Deploy Continues Working:** `wrangler.toml` declares `name = "mux-video-cloudflare-worker"`. Existing CI/CD pipelines or single-store setups running `pnpm run deploy` continue deploying to that exact worker with its existing secrets and routes.

##### Migrating from a Single Generic Worker to Per-Account Workers

Cloudflare Worker secrets and deployments are strictly scoped to the worker name in Cloudflare. When migrating an existing client from the default worker (`mux-video-cloudflare-worker`) to an isolated worker (`mux-video-<account_name>`):

1. **Configure Account YAML:** Create `accounts/<store>.yaml` with your client's `account_name` (e.g. `account_name: "my-store"`). The script resolves the worker name to `mux-video-my-store`.
2. **Deploy and Auto-Sync Secrets:** Run `deploy:account`. The deployment script automatically registers the new worker and syncs credentials from the YAML in one step:
   ```bash
   pnpm run deploy:account -- --config=accounts/my-store.yaml
   ```
3. **Update Storefront URL:** Update your Shopify theme setting or frontend configuration (`worker_url`) to point to `https://mux-video-my-store.<subdomain>.workers.dev`.
4. **Decommission:** Once traffic cutover is verified, the legacy worker can be retired or left intact.

##### In-Place Updates for Existing Workers

If you want to use the `deploy:account` script while updating your existing `mux-video-cloudflare-worker` without changing storefront URLs:

- Set `account_name: "cloudflare-worker"` in your account YAML.
- The script formats `mux-video-` + `cloudflare-worker` $\rightarrow$ `mux-video-cloudflare-worker`, deploying in-place and syncing secrets over the existing worker.

## Scripts

- `pnpm dev` - Start local Cloudflare Worker development server
- `pnpm test` - Run test suite with Vitest
- `pnpm run test:coverage` - Run tests enforcing 100% code coverage
- `pnpm run lint` - Run `oxlint` static code analysis
- `pnpm run format` - Check code formatting with `oxfmt`
- `pnpm run format:fix` - Format code with `oxfmt`
- `pnpm run typecheck` - Run TypeScript type checking
- `pnpm run setup:restriction` - Sync domain restrictions with Mux API
- `pnpm run deploy` - Deploy default worker to Cloudflare
- `pnpm run deploy:account` - Deploy account-specific worker (`mux-video-<account_name>`) and auto-sync secrets from YAML
