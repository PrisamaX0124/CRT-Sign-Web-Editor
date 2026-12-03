import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const pages = [
  {
    path: 'index.html',
    resources: [
      { attribute: 'href', path: 'style.css' },
      { attribute: 'src', path: 'js/render.js' },
      { attribute: 'src', path: 'js/element-alignment.js' },
      { attribute: 'src', path: 'js/panel.js' },
      { attribute: 'src', path: 'js/interact.js' },
    ],
  },
  {
    path: 'platform.html',
    resources: [{ attribute: 'href', path: 'style.css' }],
  },
];

for (const page of pages) {
  const markup = readFileSync(new URL('../' + page.path, import.meta.url), 'utf8');
  for (const resource of page.resources) {
    test(`${page.path} 按文件内容引用 ${resource.path} 的版本`, () => {
      const source = readFileSync(new URL('../' + resource.path, import.meta.url), 'utf8');
      const contents = Buffer.from(source.replace(/\r\n/g, '\n'));
      const version = createHash('sha1')
        .update(`blob ${contents.length}\0`)
        .update(contents)
        .digest('hex')
        .slice(0, 12);
      const reference = `${resource.attribute}="${resource.path}?v=${version}"`;

      assert.ok(markup.includes(reference), `浏览器可能继续使用旧的 ${resource.path}，应引用 ${reference}`);
    });
  }
}
