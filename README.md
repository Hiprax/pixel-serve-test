# Pixel Serve Integration Test

A comprehensive integration test and visual demo application for the [`pixel-serve-server`](https://www.npmjs.com/package/pixel-serve-server) and [`pixel-serve-client`](https://www.npmjs.com/package/pixel-serve-client) packages.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)
[![CI](https://github.com/Hiprax/pixel-serve-test/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Hiprax/pixel-serve-test/actions/workflows/ci.yml)
[![CodeQL](https://github.com/Hiprax/pixel-serve-test/actions/workflows/codeql.yml/badge.svg?branch=main)](https://github.com/Hiprax/pixel-serve-test/actions/workflows/codeql.yml)

## Structure

```text
pixel-serve-test/
├── package.json             # Workspace root (npm workspaces)
├── server/                  # Express server using pixel-serve-server
│   ├── package.json
│   ├── tsconfig.json        # Type-checks src/ and test/
│   ├── tsconfig.build.json  # Builds src/ only
│   ├── vitest.config.ts
│   ├── src/
│   │   ├── app.ts           # createApp(): middleware, configuration and routes
│   │   └── index.ts         # Starts the app (PORT, HOST) and shuts it down
│   ├── test/
│   │   ├── integration.test.ts    # Requests to the app and the linked pixel-serve-server
│   │   └── client-bundle.test.ts  # Production build of the client
│   └── public/
│       ├── images/          # Public test images
│       └── private/         # Private user folders
│           ├── user1/
│           └── user2/
└── client/                  # React app using pixel-serve-client
    ├── package.json
    ├── tsconfig.json
    ├── tsconfig.node.json
    ├── vite.config.ts
    ├── index.html
    └── src/
        ├── main.tsx
        ├── App.tsx
        ├── App.css
        ├── index.css
        └── vite-env.d.ts
```

## Setup

You need Node.js 20.19+ or 22.12+, because of Vite. The server alone runs on Node.js 20.10 and newer.

1. **Clone the three repositories into one folder.** The app links the two packages from the folders beside it.

```bash
mkdir pixel-serve && cd pixel-serve
git clone https://github.com/Hiprax/pixel-serve-server.git
git clone https://github.com/Hiprax/pixel-serve-client.git
git clone https://github.com/Hiprax/pixel-serve-test.git
```

2. **Install and build both packages:**

```bash
cd pixel-serve-server && npm ci && npm run build && cd ..
cd pixel-serve-client && npm ci && npm run build && cd ..
```

3. **Install the dependencies of the test app:**

```bash
cd pixel-serve-test
npm install
```

The app uses the `dist/` folder of each package, so build a package again after you change it.

## Running the Test

Run these commands in `pixel-serve-test`.

### Option 1: Run Both Together (Recommended)

```bash
npm run dev
```

This starts both the server (port 3001) and client (port 5173) concurrently.

### Option 2: Run Separately

In terminal 1:

```bash
npm run dev:server
```

In terminal 2:

```bash
npm run dev:client
```

## Checks

Run these in `pixel-serve-test` before you push:

```bash
npm run type-check
npm run build
npm test
```

CI does not run `npm test`, so run it yourself. It sends requests to the server app, which uses the linked `pixel-serve-server`, and checks a production build of the client. Build both packages first. One test fetches an image from `picsum.photos` and is skipped when that host cannot be reached.

## Access

- **Client UI:** [http://localhost:5173](http://localhost:5173)
- **Server Info:** [http://localhost:3001/api/info](http://localhost:3001/api/info)
- **Health Check:** [http://localhost:3001/api/health](http://localhost:3001/api/health)
- **Image Endpoint:** [http://localhost:3001/api/pixel/serve](http://localhost:3001/api/pixel/serve)

## Test Sections

The test UI covers 12 scenarios across all features:

| #   | Section             | Description                                                                    |
| --- | ------------------- | ------------------------------------------------------------------------------ |
| 1   | **Basic Usage**     | Simple image rendering with auto format optimization                           |
| 2   | **Local Images**    | Server-side local image serving and avatar display                             |
| 3   | **Formats**         | Output formats (JPEG, PNG, WebP, AVIF) and progressive enhancement             |
| 4   | **Sizes & Quality** | Dimension variants and quality level comparisons                               |
| 5   | **Avatars**         | Avatar mode with circular skeleton loaders and fallbacks                       |
| 6   | **Background**      | Hero banners, feature cards, and magazine layouts with overlays                |
| 7   | **Direct**          | Bypassing the backend for direct URLs, data URIs, and CDN images               |
| 8   | **Private**         | Private folder access with userId-based directories and fallbacks              |
| 9   | **Network**         | Fetching and processing external images with host validation                   |
| 10  | **Gallery**         | Responsive grid, lazy loading, and masonry layout patterns                     |
| 11  | **Helpers**         | `buildPixelUrl()` and `buildPixelSources()` function demonstrations            |
| 12  | **Errors**          | Graceful fallbacks for missing images, blocked hosts, path traversal, and more |

## Server Configuration

The test server is configured with:

| Setting                    | Value                                                                            |
| -------------------------- | -------------------------------------------------------------------------------- |
| **Base directory**         | `./public/images`                                                                |
| **Private directory**      | `./public/private/{userId}`                                                      |
| **Internal website host**  | `localhost` (matches any port; requests whose `src` hostname is `localhost` are read from disk instead of fetched) |
| **Allowed external hosts** | `images.unsplash.com`, `picsum.photos`, `*.picsum.photos`, `placekitten.com`, `via.placeholder.com` |
| **Image bounds**           | 16-2000px                                                                        |
| **Default quality**        | 80                                                                               |
| **Cache**                  | Public images 1 hour (`public, max-age=3600`); private images are checked before each use (`private, no-cache`) |
| **ETag**                   | Enabled                                                                          |
| **Request timeout**        | 10 seconds                                                                       |
| **Max download size**      | 10MB                                                                             |

## Demo Security Baseline

The server ships with a small set of production-flavored defaults so the demo doubles as a teaching example:

- **`helmet`** — Applies standard security response headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options`, `Referrer-Policy`, etc.) and a strict Content-Security-Policy: `default-src 'none'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`. Its routes send only images and JSON, so the policy does not affect the page of the demo client, which Vite serves. A server that also sends HTML needs a policy that fits its pages.
- **`express-rate-limit`** — Caps each client IP at 200 requests/minute. Image processing is CPU-heavy, so this protects the event loop against accidental request storms while staying permissive enough for the gallery demo to refresh freely.
- **`CORS_ORIGIN` env override** — The allowed CORS origin defaults to `http://localhost:5173` but can be overridden with the `CORS_ORIGIN` environment variable. Multiple origins may be supplied as a comma-separated list, e.g. `CORS_ORIGIN="http://localhost:5173,https://demo.example.com"`.

## Adding Test Images

Place test images in:

- `server/public/images/` - For public images
- `server/public/private/user1/` - For user1's private images
- `server/public/private/user2/` - For user2's private images

## Troubleshooting

**Server won't start:**

- Make sure `pixel-serve-server` is built (`npm run build` in the package directory)
- Check if port 3001 is available

**Client can't connect:**

- Ensure the server is running first
- The client proxies `/api` requests to the server via Vite proxy

**Images not loading:**

- Verify image files exist in the correct directories
- Look at the `Cache-Control` header of the response: `max-age=60` marks a placeholder. The server sends one when it cannot use the image, and logs nothing.

## License

MIT
