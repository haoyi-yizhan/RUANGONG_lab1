import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, relative } from 'node:path';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const repository = fileURLToPath(new URL('../../../../', import.meta.url));
const base = 'fc91f1c974c5e322b45d2c811892ac8007d5fe72';
const files = ['src', 'public', 'scripts', 'tests'].flatMap((directory) =>
  readdirSync(join(root, directory), { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(root, directory, entry.name)),
);
files.push(
  ...[
    'package.json',
    'package-lock.json',
    'eslint.config.mjs',
    '.prettierrc.json',
    '.prettierignore',
    '启动系统.cmd',
  ].map((name) => join(root, name)),
);
files.push(join(repository, '.gitignore'));
const records = files.sort().map((filename) => {
  const data = readFileSync(filename);
  const path = relative(repository, filename).replaceAll('\\', '/');
  const previous = execFileSync('git', ['show', `${base}:${path}`], {
    cwd: repository,
    maxBuffer: 8 * 1024 * 1024,
  });
  const source = data.toString('utf8');
  const lines = source.split(/\r?\n/u).length - (source.endsWith('\n') ? 1 : 0);
  return {
    file: path,
    lines,
    sha256: createHash('sha256').update(data).digest('hex'),
    unchangedFromBase: data.equals(previous),
    reviewMode: path.endsWith('package-lock.json')
      ? 'generated dependency lock: configuration and provenance review; not dependency source audit'
      : 'authored implementation, tooling, tests, or configuration reviewed in section reports',
  };
});
// Git on Windows may convert LF to CRLF in a working tree. No conversion is applied here:
// byte comparisons intentionally report such differences rather than hiding them.
writeFileSync(
  new URL('../verification/source-manifest.json', import.meta.url),
  `${JSON.stringify({ base, generatedAt: new Date().toISOString(), files: records }, null, 2)}\n`,
);
console.log(
  JSON.stringify(
    {
      files: records.length,
      physicalLines: records.reduce((n, file) => n + file.lines, 0),
      byteDifferences: records.filter((file) => !file.unchangedFromBase).map((file) => file.file),
    },
    null,
    2,
  ),
);
