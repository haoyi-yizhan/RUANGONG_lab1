import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const lab = resolve(fileURLToPath(new URL('..', import.meta.url)));
const repository = resolve(lab, '..');
const workspace = resolve(repository, '../..');

// Only environment paths are replaced; commands, statuses, assertions and counterexamples stay intact.
export function redactOutput(value) {
  let result = String(value || '');
  for (const [path, label] of [
    [lab, 'LAB4'],
    [repository, 'REPOSITORY'],
    [workspace, 'WORKSPACE'],
  ]) {
    const variants = [path, path.replaceAll('\\', '/'), path.replaceAll('\\', '\\\\')];
    for (const variant of variants) result = result.replaceAll(variant, label);
  }
  result = result.replaceAll(process.execPath, 'node');
  return result;
}
