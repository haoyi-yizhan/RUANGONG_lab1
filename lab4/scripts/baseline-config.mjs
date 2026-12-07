import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { writeFileSync } from 'node:fs';
import { ESLint } from '../../lab3/node_modules/eslint/lib/api.js';
const require = createRequire(new URL('../../lab3/package.json', import.meta.url));
let source = execFileSync('git', ['show', '280148d:lab3/eslint.config.mjs'], { encoding: 'utf8' });
writeFileSync('analyze/baseline/eslint.config.mjs.txt', source);
for (const name of ['@eslint/js', '@stylistic/eslint-plugin', 'globals']) {
  source = source.replace(`from '${name}'`, `from '${pathToFileURL(require.resolve(name)).href}'`);
}
const config = (await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`)).default;
const lint = new ESLint({ cwd: resolve('../lab3'), overrideConfigFile: true, overrideConfig: config });
const effective = await lint.calculateConfigForFile('src/queries.mjs');
const report = await lint.lintText('export function probe() { return MISSING_LAB4; }\n', { filePath: 'src/queries.mjs' });
writeFileSync('analyze/ESLint/baseline-config.json', JSON.stringify({
  gitBaseline: '280148d', noUndef: effective.rules['no-undef'] || null, probe: report[0].messages,
}, null, 2) + '\n');
console.log('Baseline no-undef enabled:', Boolean(effective.rules['no-undef']));
