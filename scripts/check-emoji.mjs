import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const emoji = /\p{Emoji_Presentation}(?!\uFE0E)|\p{Emoji}\uFE0F|[#*0-9]\u20E3/u;
function check(path) {
  if (emoji.test(readFileSync(path, 'utf8'))) {
    console.error('页面资源含有 Emoji：', path);
    process.exitCode = 1;
  }
}
for (const root of ['src', 'public']) {
  for (const name of readdirSync(root, { recursive: true })) {
    if (/\.(tsx?|jsx?|css|html|svg|json)$/.test(name)) check(join(root, name));
  }
}
check('index.html');
