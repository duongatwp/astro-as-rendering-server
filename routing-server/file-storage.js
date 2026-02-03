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

    if (!existsSync(filepath)) {
      return null;
    }

    try {
      const content = await fs.readFile(filepath, 'utf-8');
      let metadata = { ttl: 300, timestamp: Date.now() };

      if (existsSync(metadataPath)) {
        const metadataContent = await fs.readFile(metadataPath, 'utf-8');
        metadata = JSON.parse(metadataContent);
      }

      const age = Date.now() - metadata.timestamp;
      if (age > metadata.ttl * 1000) {
        return null;
      }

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

    const metadata = {
      url,
      ttl,
      timestamp: Date.now(),
      savedAt: new Date().toISOString(),
    };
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
