import NodeCache from 'node-cache';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export class CacheManager {
  constructor() {
    this.cache = new NodeCache({
      stdTTL: 300,
      checkperiod: 60,
      useClones: false,
    });

    this.loadTTLConfig();
  }

  loadTTLConfig() {
    try {
      const configPath = path.join(__dirname, 'ttl-config.json');
      const config = fs.readFileSync(configPath, 'utf-8');
      this.ttlConfig = JSON.parse(config);
    } catch {
      this.ttlConfig = { default: { ttl: 300 } };
    }
  }

  getTTLForRoute(url) {
    for (const [pattern, config] of Object.entries(this.ttlConfig.routes || {})) {
      if (this.matchPattern(url, pattern)) {
        return config.ttl;
      }
    }
    return this.ttlConfig.default?.ttl ?? 300;
  }

  matchPattern(url, pattern) {
    const regex = new RegExp('^' + pattern.replace(/\*/g, '.*') + '$');
    return regex.test(url);
  }

  get(key) {
    return this.cache.get(key);
  }

  set(key, value, ttl) {
    this.cache.set(key, value, ttl);
  }

  delete(key) {
    this.cache.del(key);
  }

  flush() {
    this.cache.flushAll();
  }

  getStats() {
    return this.cache.getStats();
  }
}
