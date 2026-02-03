import express from 'express';
import NodeCache from 'node-cache';
import { CacheManager } from './cache-manager.js';
import { FileStorage } from './file-storage.js';

const app = express();
const PORT = 3000;
const ASTRO_URL = 'http://localhost:4321';

const cache = new CacheManager();
const storage = new FileStorage('../storage');

// In-memory cache for scripts/assets (JS, CSS, .map, favicon, etc.) so repeat
// requests show HIT instead of MISS. Short TTL so dev server changes are picked up.
const assetCache = new NodeCache({ stdTTL: 60, useClones: false });

/** Only treat as page (cache + file storage); skip for assets and dev URLs. */
function isPageRequest(url) {
  return true;
  // const pathname = url.split('?')[0];
  // if (pathname.startsWith('/@') || pathname.startsWith('/_astro') || pathname.startsWith('/.well-known')) return false;
  // if (/\.[a-z0-9]+$/i.test(pathname)) return false;
  // return true;
}

/** Don't cache blog pages so hydration script URLs stay valid (Vite dev). */
function shouldBypassCache(url) {
  return false;
  // const pathname = url.split('?')[0];
  // return pathname.startsWith('/blog/');
}

app.use(express.json());

app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);
  next();
});

app.get('/__cache-stats', (req, res) => {
  const stats = cache.getStats();
  const assetStats = assetCache.getStats();
  res.json({
    cache: stats,
    assetCache: assetStats,
    storage: { path: storage.baseDir },
  });
});

app.post('/__clear-cache', (req, res) => {
  cache.flush();
  assetCache.flushAll();
  res.json({ message: 'Cache cleared' });
});

app.use(async (req, res, next) => {
  if (req.method !== 'GET') {
    return res.status(404).send('Not Found');
  }
  const url = req.url;

  if (isPageRequest(url) && !shouldBypassCache(url)) {
    const cached = cache.get(url);
    if (cached) {
      console.log(`✓ Cache HIT: ${url}`);
      res.setHeader('X-Cache', 'HIT');
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.send(cached);
    }

    const storedFile = await storage.get(url);
    if (storedFile) {
      console.log(`✓ Storage HIT: ${url}`);
      cache.set(url, storedFile.content, storedFile.ttl);
      res.setHeader('X-Cache', 'STORAGE-HIT');
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.send(storedFile.content);
    }
  }

  // Scripts, assets, source maps: check asset cache (reduces repeated MISS for same URL)
  if (!isPageRequest(url)) {
    const cached = assetCache.get(url);
    if (cached) {
      console.log(`✓ Asset HIT: ${url}`);
      res.setHeader('X-Cache', 'HIT');
      if (cached.contentType) res.setHeader('Content-Type', cached.contentType);
      return res.status(200).send(cached.content);
    }
  }

  console.log(`✗ Cache MISS: ${url} - Forwarding to Astro`);
  try {
    const proxyHeaders = {
      Accept: req.headers.accept || '*/*',
      'Accept-Language': req.headers['accept-language'] || '*',
    };
    const response = await fetch(`${ASTRO_URL}${url}`, { headers: proxyHeaders });
    const content = await response.text();
    const contentType = response.headers.get('content-type') || '';

    if (isPageRequest(url) && !shouldBypassCache(url) && contentType.includes('text/html')) {
      const ttl = cache.getTTLForRoute(url);
      cache.set(url, content, ttl);
      await storage.save(url, content, ttl);
    } else if (!isPageRequest(url)) {
      assetCache.set(url, { content, contentType }, 60);
    }

    res.setHeader('X-Cache', 'MISS');
    res.status(response.status);
    const skipHeaders = new Set(['transfer-encoding', 'connection', 'content-encoding']);
    response.headers.forEach((value, key) => {
      const k = key.toLowerCase();
      if (!skipHeaders.has(k)) res.setHeader(key, value);
    });
    res.send(content);
  } catch (error) {
    console.error(`Error forwarding to Astro: ${error.message}`);
    res.status(500).send('Server Error');
  }
});

app.listen(PORT, () => {
  console.log(`🚀 Routing server running on http://localhost:${PORT}`);
  console.log(`📡 Proxying to Astro server at ${ASTRO_URL}`);
});
