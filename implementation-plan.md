# Astro SSR Architecture - Local Implementation Plan

## Overview
This document outlines the implementation of a server-side rendering architecture using Astro framework with a Node.js routing function and local file storage to simulate the production environment.

---

## Current implementation status (synced to codebase)

**Implemented**:
- Routing server (Express) on port 3000 with in-memory cache, file storage, and proxy to Astro via `fetch()` (no separate `proxy.js`).
- `CacheManager` (TTL from `ttl-config.json`), `FileStorage` (pages + cache-metadata), inline proxy logic in `server.js`.
- Astro app: `output: 'server'`, `@astrojs/node` standalone, `@astrojs/react`, pages index, about, blog/[slug], React island (e.g. HeartButton).
- Debug: `GET /__cache-stats` (cache + assetCache + storage path), `POST /__clear-cache` (clears in-memory page + asset caches).
- Makefile: `install`, `astro`, `astro-preview`, `build`, `routing`, `test`, `clear-cache`. Test script: `test.sh`.
- Production run: `make build` then `make astro-preview` (serves built app on 4321); routing server unchanged.

**Deviations from plan**:
- No `proxy.js`; proxy is implemented inline in `server.js` using `fetch()`.
- `routing-server/package.json`: no `http-proxy-middleware`; uses `express`, `node-cache`, `morgan` (morgan present but not used in server).
- In-memory **asset cache** (NodeCache, 60s TTL) for non-page URLs; currently all requests are treated as page requests so asset cache is unused.
- `CacheManager.loadTTLConfig()` is synchronous (`fs.readFileSync`); `getTTLForRoute` uses `default?.ttl ?? 300`.
- `FileStorage.urlToFilePath` handles `url === '/' || url === ''` and trailing slash; metadata per URL in `cache-metadata/{path}.json` (not single metadata.json).
- Disk clear: `make clear-cache` removes `storage/pages`, `storage/cache-metadata`, `storage/static` and optionally clears in-memory caches if routing server is running.

---

## Architecture Components

### 1. Routing Function (Node.js Server)
**Port**: 3000  
**Purpose**: Acts as the main entry point, handles caching, and routes requests

**Responsibilities**:
- Receive all client requests
- Check in-memory cache for cached responses
- Check local file storage for pre-rendered static files
- Forward requests to Astro rendering server if needed
- Store rendered responses in cache and file storage
- Apply TTL-based cache invalidation

**Key Features**:
- In-memory cache (using `node-cache` or similar)
- File system operations for local storage
- HTTP proxy to Astro server
- Cache-Control header management
- Request logging and metrics

---

### 2. Local File Storage
**Location**: `./storage/`  
**Purpose**: Simulates S3 bucket for static assets and pre-rendered pages

**Directory Structure** (current: metadata per URL in cache-metadata/):
```
storage/
├── static/          # Static assets (images, CSS, JS)
├── pages/           # Pre-rendered HTML pages
│   ├── index.html
│   ├── about.html
│   └── blog/
│       └── post-1.html
└── cache-metadata/  # TTL and timestamp per URL
    ├── index.json
    └── blog/
        └── post-1.json
```

**File Naming Convention**:
- URL `/` → `pages/index.html`
- URL `/about` → `pages/about.html`
- URL `/blog/post-1` → `pages/blog/post-1.html`

---

### 3. Astro Rendering Server
**Port**: 4321 (default Astro dev server)  
**Purpose**: Handle server-side rendering for dynamic content

**Configuration**:
- SSR mode enabled (`output: 'server'` or `output: 'hybrid'`)
- API routes for dynamic data
- Static assets served from Astro's public directory

**Routing Strategy**:
```javascript
// astro.config.mjs
export default defineConfig({
  output: 'hybrid', // or 'server'
  adapter: node({
    mode: 'standalone'
  })
});
```

**Page Types**:
- **Static pages**: Pre-rendered at build time → stored in local storage
- **Dynamic pages**: Rendered on-demand → cached after first render
- **API routes**: Always processed by Astro server

---

## Request Flow Implementation

### Flow Diagram
```
Client Request
    ↓
Routing Function (Node Server :3000)
    ↓
Check In-Memory Cache
    ↓ (miss)
Check Local File Storage
    ↓ (miss)
Forward to Astro Server (:4321)
    ↓
Render Response
    ↓
Store in Cache + File Storage
    ↓
Return to Client
```

### Detailed Flow

#### Step 1: Client Request
```javascript
// Client makes request
fetch('http://localhost:3000/blog/my-post')
```

#### Step 2: Routing Function Processing
```javascript
// Pseudo-code for routing logic
async function handleRequest(req, res) {
  const url = req.url;
  
  // 1. Check in-memory cache
  const cached = cache.get(url);
  if (cached && !isExpired(cached)) {
    return res.send(cached.content);
  }
  
  // 2. Check file storage
  const filePath = urlToFilePath(url);
  if (fs.existsSync(filePath)) {
    const content = fs.readFileSync(filePath, 'utf-8');
    cache.set(url, { content, timestamp: Date.now() });
    return res.send(content);
  }
  
  // 3. Forward to Astro server
  const response = await fetch(`http://localhost:4321${url}`);
  const content = await response.text();
  
  // 4. Store in cache and file storage
  cache.set(url, { content, timestamp: Date.now() });
  saveToFileStorage(filePath, content);
  
  return res.send(content);
}
```

#### Step 3: Astro Server Rendering
- Astro processes the request
- Executes component logic
- Fetches data if needed
- Returns rendered HTML

---

## Cache Strategy

### In-Memory Cache
```javascript
// Configuration
const cache = new NodeCache({
  stdTTL: 300,        // 5 minutes default TTL
  checkperiod: 60,    // Check for expired keys every 60 seconds
  useClones: false    // Don't clone data for performance
});
```

### TTL Configuration
```json
{
  "routes": {
    "/": { "ttl": 3600, "strategy": "cache-first" },
    "/blog/*": { "ttl": 600, "strategy": "stale-while-revalidate" },
    "/api/*": { "ttl": 0, "strategy": "network-only" },
    "/about": { "ttl": 86400, "strategy": "cache-first" }
  },
  "default": {
    "ttl": 300,
    "strategy": "cache-first"
  }
}
```

### Cache Strategies

1. **cache-first**: Serve from cache if available, otherwise fetch and cache
2. **network-first**: Always try network, fallback to cache on failure
3. **stale-while-revalidate**: Serve stale cache, update in background
4. **network-only**: Always bypass cache (for dynamic content)

---

## Project Structure

```
project-root/
├── Makefile                 # install, astro, astro-preview, build, routing, test, clear-cache
├── test.sh                  # Cache test script (X-Cache headers)
├── README.md
├── implementation-plan.md  # This document
│
├── routing-server/           # Node.js routing function (no separate proxy module)
│   ├── server.js            # Main server: cache, storage, inline proxy via fetch()
│   ├── cache-manager.js     # In-memory cache + TTL from ttl-config.json
│   ├── file-storage.js      # File system: pages/, cache-metadata/
│   ├── ttl-config.json      # TTL configuration
│   └── package.json
│
├── storage/                  # Local file storage (simulates S3)
│   ├── static/
│   ├── pages/
│   └── cache-metadata/
│
├── astro-app/               # Astro rendering server
│   ├── src/
│   │   ├── pages/
│   │   │   ├── index.astro
│   │   │   ├── about.astro
│   │   │   └── blog/
│   │   │       └── [slug].astro
│   │   └── components/      # e.g. HeartButton.tsx (React island)
│   ├── public/
│   ├── astro.config.mjs     # output: 'server', adapter: node standalone
│   └── package.json
└── ...
```

---

## Implementation Steps

### Phase 1: Setup Astro Project
```bash
# Create Astro project
npm create astro@latest astro-app
cd astro-app

# Install dependencies
npm install
npm install @astrojs/node

# Configure for SSR
# Edit astro.config.mjs
```

**astro.config.mjs** (current: output `server`, React integration):
```javascript
import { defineConfig } from 'astro/config';
import node from '@astrojs/node';
import react from '@astrojs/react';

export default defineConfig({
  output: 'server',
  adapter: node({ mode: 'standalone' }),
  server: { port: 4321, host: true },
  integrations: [react()],
});
```

### Phase 2: Create Sample Pages

**src/pages/index.astro**:
```astro
---
export const prerender = true; // Static page
---
<html>
  <head><title>Home</title></head>
  <body>
    <h1>Welcome to Astro SSR Demo</h1>
    <p>This is a pre-rendered static page</p>
  </body>
</html>
```

**src/pages/blog/[slug].astro**:
```astro
---
export const prerender = false; // Dynamic page

const { slug } = Astro.params;
const posts = {
  'post-1': { title: 'First Post', content: 'Hello World' },
  'post-2': { title: 'Second Post', content: 'Astro is awesome' }
};
const post = posts[slug];
---
<html>
  <head><title>{post?.title}</title></head>
  <body>
    <h1>{post?.title}</h1>
    <p>{post?.content}</p>
    <p>Generated at: {new Date().toISOString()}</p>
  </body>
</html>
```

### Phase 3: Build Routing Server

**routing-server/package.json** (current: no http-proxy-middleware; proxy is inline fetch in server.js):
```json
{
  "name": "routing-server",
  "version": "1.0.0",
  "type": "module",
  "dependencies": {
    "express": "^4.18.2",
    "node-cache": "^5.1.2",
    "morgan": "^1.10.0"
  }
}
```

**routing-server/server.js** (current: inline proxy via fetch; asset cache for non-page URLs; GET-only; debug endpoints):
```javascript
import express from 'express';
import NodeCache from 'node-cache';
import { CacheManager } from './cache-manager.js';
import { FileStorage } from './file-storage.js';

const app = express();
const PORT = 3000;
const ASTRO_URL = 'http://localhost:4321';

const cache = new CacheManager();
const storage = new FileStorage('../storage');
const assetCache = new NodeCache({ stdTTL: 60, useClones: false });

app.use(express.json());
app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);
  next();
});

app.get('/__cache-stats', (req, res) => {
  res.json({ cache: cache.getStats(), assetCache: assetCache.getStats(), storage: { path: storage.baseDir } });
});
app.post('/__clear-cache', (req, res) => {
  cache.flush();
  assetCache.flushAll();
  res.json({ message: 'Cache cleared' });
});

// Main routing: in-memory cache → file storage → proxy to Astro via fetch()
app.use(async (req, res, next) => {
  if (req.method !== 'GET') return res.status(404).send('Not Found');
  const url = req.url;
  const cached = cache.get(url);
  if (cached) {
    res.setHeader('X-Cache', 'HIT');
    return res.setHeader('Content-Type', 'text/html; charset=utf-8').send(cached);
  }
  const storedFile = await storage.get(url);
  if (storedFile) {
    cache.set(url, storedFile.content, storedFile.ttl);
    res.setHeader('X-Cache', 'STORAGE-HIT');
    return res.setHeader('Content-Type', 'text/html; charset=utf-8').send(storedFile.content);
  }
  try {
    const response = await fetch(`${ASTRO_URL}${url}`, { headers: { Accept: req.headers.accept, 'Accept-Language': req.headers['accept-language'] } });
    const content = await response.text();
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('text/html')) {
      const ttl = cache.getTTLForRoute(url);
      cache.set(url, content, ttl);
      await storage.save(url, content, ttl);
    }
    res.setHeader('X-Cache', 'MISS');
    response.headers.forEach((value, key) => { if (!['transfer-encoding','connection','content-encoding'].includes(key.toLowerCase())) res.setHeader(key, value); });
    res.status(response.status).send(content);
  } catch (error) {
    res.status(500).send('Server Error');
  }
});

app.listen(PORT, () => {
  console.log(`🚀 Routing server running on http://localhost:${PORT}`);
  console.log(`📡 Proxying to Astro server at ${ASTRO_URL}`);
});
```

**routing-server/cache-manager.js** (current: sync loadTTLConfig, path via __dirname, default?.ttl ?? 300):
```javascript
import NodeCache from 'node-cache';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export class CacheManager {
  constructor() {
    this.cache = new NodeCache({ stdTTL: 300, checkperiod: 60, useClones: false });
    this.loadTTLConfig();
  }

  loadTTLConfig() {
    try {
      const configPath = path.join(__dirname, 'ttl-config.json');
      this.ttlConfig = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
    } catch {
      this.ttlConfig = { default: { ttl: 300 } };
    }
  }

  getTTLForRoute(url) {
    for (const [pattern, config] of Object.entries(this.ttlConfig.routes || {})) {
      if (this.matchPattern(url, pattern)) return config.ttl;
    }
    return this.ttlConfig.default?.ttl ?? 300;
  }

  matchPattern(url, pattern) {
    return new RegExp('^' + pattern.replace(/\*/g, '.*') + '$').test(url);
  }

  get(key) { return this.cache.get(key); }
  set(key, value, ttl) { this.cache.set(key, value, ttl); }
  delete(key) { this.cache.del(key); }
  flush() { this.cache.flushAll(); }
  getStats() { return this.cache.getStats(); }
}
```

**routing-server/file-storage.js**:
```javascript
import fs from 'fs/promises';
import path from 'path';
import { existsSync } from 'fs';

export class FileStorage {
  constructor(baseDir) {
    this.baseDir = path.resolve(baseDir);
    this.pagesDir = path.join(this.baseDir, 'pages');
    this.metadataDir = path.join(this.baseDir, 'cache-metadata');
    this.init();
  }
  
  async init() {
    await fs.mkdir(this.pagesDir, { recursive: true });
    await fs.mkdir(this.metadataDir, { recursive: true });
  }
  
  urlToFilePath(url) {
    let filepath = url === '/' || url === '' ? '/index' : url.split('?')[0];
    filepath = filepath.replace(/\/$/, '') || '/index';
    return path.join(this.pagesDir, `${filepath}.html`);
  }

  urlToMetadataPath(url) {
    let filepath = url === '/' || url === '' ? '/index' : url.split('?')[0];
    filepath = filepath.replace(/\/$/, '') || '/index';
    return path.join(this.metadataDir, `${filepath}.json`);
  }

  async get(url) {
    const filepath = this.urlToFilePath(url);
    const metadataPath = this.urlToMetadataPath(url);
    if (!existsSync(filepath)) return null;
    try {
      const content = await fs.readFile(filepath, 'utf-8');
      let metadata = { ttl: 300, timestamp: Date.now() };
      if (existsSync(metadataPath)) {
        const metadataContent = await fs.readFile(metadataPath, 'utf-8');
        metadata = JSON.parse(metadataContent);
      }
      const age = Date.now() - metadata.timestamp;
      if (age > metadata.ttl * 1000) return null;
      return { content, ttl: metadata.ttl };
    } catch {
      return null;
    }
  }

  async save(url, content, ttl = 300) {
    const filepath = this.urlToFilePath(url);
    const metadataPath = this.urlToMetadataPath(url);
    await fs.mkdir(path.dirname(filepath), { recursive: true });
    await fs.mkdir(path.dirname(metadataPath), { recursive: true });
    await fs.writeFile(filepath, content, 'utf-8');
    const metadata = { url, ttl, timestamp: Date.now(), savedAt: new Date().toISOString() };
    await fs.writeFile(metadataPath, JSON.stringify(metadata, null, 2), 'utf-8');
  }

  async delete(url) {
    const filepath = this.urlToFilePath(url);
    const metadataPath = this.urlToMetadataPath(url);
    try {
      if (existsSync(filepath)) await fs.unlink(filepath);
      if (existsSync(metadataPath)) await fs.unlink(metadataPath);
    } catch (_) {}
  }
}
```

**routing-server/ttl-config.json**:
```json
{
  "routes": {
    "/": { "ttl": 3600, "strategy": "cache-first" },
    "/about": { "ttl": 86400, "strategy": "cache-first" },
    "/blog/*": { "ttl": 600, "strategy": "stale-while-revalidate" },
    "/api/*": { "ttl": 0, "strategy": "network-only" }
  },
  "default": {
    "ttl": 300,
    "strategy": "cache-first"
  }
}
```

### Phase 4: Testing

**Test Script (test.sh)**:
```bash
#!/bin/bash

echo "Testing Astro SSR Architecture"
echo "==============================="

# Test 1: Static page (should be cached)
echo -e "\n1. Testing static page (/)..."
curl -s http://localhost:3000/ -I | grep X-Cache

# Test 2: Blog post (dynamic)
echo -e "\n2. Testing dynamic page (/blog/post-1)..."
curl -s http://localhost:3000/blog/post-1 -I | grep X-Cache

# Test 3: Same blog post again (should be cached)
echo -e "\n3. Testing same page again (should be cached)..."
sleep 1
curl -s http://localhost:3000/blog/post-1 -I | grep X-Cache

# Test 4: Different blog post
echo -e "\n4. Testing different post (/blog/post-2)..."
curl -s http://localhost:3000/blog/post-2 -I | grep X-Cache

echo -e "\n✓ Tests complete"
```

---

## Running the System

From project root. Use two terminals.

### Development (Astro dev server)
```bash
make install   # once: astro-app + routing-server deps
make astro     # terminal 1: Astro dev at http://localhost:4321
make routing   # terminal 2: routing server at http://localhost:3000
```

### Production (built Astro app as separate server)
```bash
make install
make build     # astro-app → astro-app/dist/
make astro-preview   # terminal 1: serve built app at http://localhost:4321
make routing   # terminal 2: routing server at http://localhost:3000
```

### Access and test
```bash
# Browser or curl
curl http://localhost:3000/
curl http://localhost:3000/blog/post-1

# Run test script (both servers must be running)
make test
```

---

## Monitoring & Debugging

### Debug endpoints (current)
- **GET /__cache-stats** – JSON: `cache` (page cache stats), `assetCache` (asset cache stats), `storage.path`.
- **POST /__clear-cache** – clears in-memory page cache and asset cache. Does not delete files in `storage/`.

### Clear disk storage
```bash
make clear-cache   # removes storage/pages, storage/cache-metadata, storage/static; clears in-memory caches if routing server is running
```

### Logs
- Request logs with timestamps
- Cache hit/miss indicators (Cache HIT, Storage HIT, Cache MISS)
- TTL expiration: file-storage entries not served when expired (no log; next request is MISS)

---

## Performance Considerations

1. **Memory Usage**: Monitor cache size, implement size limits if needed
2. **File System**: Use async operations, handle errors gracefully
3. **TTL Strategy**: Balance freshness vs performance
4. **Concurrent Requests**: Handle multiple requests to same uncached resource
5. **Error Handling**: Fallback strategies when Astro server is unavailable

---

## Next Steps & Extensions

1. **Add Redis**: Replace in-memory cache with Redis for distributed caching
2. **Add S3**: Replace local file storage with actual S3 bucket
3. **CDN Integration**: Add CloudFront or similar CDN layer
4. **Stale-While-Revalidate**: Implement advanced cache strategies
5. **Analytics**: Track cache hit rates, response times
6. **Auto-Invalidation**: Webhook-based cache clearing
7. **Compression**: Gzip/Brotli for stored files
8. **Security**: Add rate limiting, authentication

---

## Conclusion

This implementation provides a solid foundation for understanding how Astro SSR works with caching and file storage. The local setup simulates a production environment and can be easily migrated to cloud infrastructure (AWS Lambda + S3, Vercel, Netlify, etc.).