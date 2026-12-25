/**
 * 按文件内容刷新 index.html 与 platform.html 中的 ?v= 缓存版本号（Git blob SHA-1 前 12 位）。
 * 用法：node gen-resource-versions.mjs
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

function blobHash(file) {
  const src = readFileSync(new URL('./' + file, import.meta.url), 'utf8');
  const buf = Buffer.from(src.replace(/\r\n/g, '\n'));
  return createHash('sha1').update(`blob ${buf.length}\0`).update(buf).digest('hex').slice(0, 12);
}

for (const css of ['style.css', 'mobile-lite.css']) {
  const url = new URL('./' + css, import.meta.url);
  const original = readFileSync(url, 'utf8');
  const updated = original.replace(/(url\(")([^"]+?)\?v=[^"]+("\))/g, (match, prefix, path, suffix) => {
    if (!existsSync(new URL('./' + path, import.meta.url))) return match;
    if (/\.(png|jpg|jpeg|webp)$/i.test(path)) return match;
    return `${prefix}${path}?v=${blobHash(path)}${suffix}`;
  });
  if (updated !== original) {
    writeFileSync(url, updated, 'utf8');
    console.log('已更新版本号:', css);
  }
}

for (const html of ['index.html', 'platform.html']) {
  const url = new URL('./' + html, import.meta.url);
  const original = readFileSync(url, 'utf8');
  const updated = original
    .replace(/((?:src|href|data-transfer-href)=")([^"]+?)\?v=[^"]+(")/g, (match, prefix, path, suffix) => {
      if (path.startsWith('vendor/') || !existsSync(new URL('./' + path, import.meta.url))) return match;
      if (/\.(png|jpg|jpeg|webp)$/i.test(path)) return match;
      return `${prefix}${path}?v=${blobHash(path)}${suffix}`;
    })
    .replace(/(')([^']+?)\?v=[0-9a-f]+(')/g, (match, prefix, path, suffix) => {
      if (path.startsWith('vendor/') || !existsSync(new URL('./' + path, import.meta.url))) return match;
      if (/\.(png|jpg|jpeg|webp)$/i.test(path)) return match;
      return `${prefix}${path}?v=${blobHash(path)}${suffix}`;
    });
  if (updated !== original) {
    writeFileSync(url, updated, 'utf8');
    console.log('已更新版本号:', html);
  }
}
