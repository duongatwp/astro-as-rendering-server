# Astro SSR Architecture

Server-side rendering with a Node.js routing server, in-memory cache, and local file storage (simulating S3).

## Project structure

- **routing-server/** – Node (Express) server on port 3000: in-memory cache, file storage, proxy to Astro. Uses `cache-manager.js`, `file-storage.js`, and `ttl-config.json` for route TTLs.
- **storage/** – Local file storage at project root: `pages/` (HTML), `cache-metadata/` (TTL/timestamp per URL). Created and used by the routing server.
- **astro-app/** – Astro app with hybrid SSR on port 4321 (React island, e.g. `HeartButton`).

## Run

From the project root (use two terminals).

**Development** (Astro dev server with HMR):

```bash
make install   # once: install dependencies for astro-app and routing-server
make astro     # terminal 1: Astro dev server at http://localhost:4321
make routing   # terminal 2: routing server at http://localhost:3000
```

**Production** (built Astro app as a separate server):

```bash
make install   # once
make build     # build astro-app to astro-app/dist/
make astro-preview   # terminal 1: serve built app at http://localhost:4321 (astro preview)
make routing   # terminal 2: routing server at http://localhost:3000
```

The routing server always proxies to `http://localhost:4321`, so use either `make astro` (dev) or `make astro-preview` (built) in terminal 1. `make test` works with both.

## Use the app

- `http://localhost:3000/` – static home
- `http://localhost:3000/about` – static about
- `http://localhost:3000/blog/post-1` – dynamic blog post (and other `/blog/*` slugs)

All requests go through the routing server; uncached requests are proxied to Astro.

## Cache behavior

- **HTML pages** (e.g. `/`, `/about`, `/blog/post-1`) are cached in memory and on disk. First request is a MISS and is forwarded to Astro; repeat requests show `Cache HIT` or `Storage HIT`. TTLs are read from **routing-server/ttl-config.json** (e.g. `/` 3600s, `/about` 86400s, `/blog/*` 600s, default 300s). Stale file-storage entries are not served; they expire by TTL and the next request is a MISS.
- **Scripts and assets** (JS, CSS, `.map`, favicon, etc.) are proxied to Astro. The routing server has an in-memory asset cache (60s TTL) for non-page URLs; with the current configuration all requests are treated as page requests, so assets are proxied on every request.

## Debug endpoints

- `GET /__cache-stats` – JSON: in-memory cache stats, asset cache stats, storage path.
- `POST /__clear-cache` – clear in-memory caches (pages + assets). Does not delete files in `storage/`.

## Clear disk storage

To remove cached HTML and metadata from disk (and clear in-memory caches if the routing server is running):

```bash
make clear-cache
```

## Test

With both servers running:

```bash
make test
```

Runs `test.sh`: hits `/`, `/blog/post-1` (twice), `/blog/post-2` and prints `X-Cache` headers.
