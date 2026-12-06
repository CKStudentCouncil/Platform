import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * Every import of a module in this repository has to point at a file that exists. `vue-tsc` types any
 * `*.vue` import through a shim, so a page that is renamed or moved is not reported by `yarn typecheck`
 * and only breaks the build. This finds those before the build does, and also catches a stale alias.
 */

const root = resolve(import.meta.dirname, '..');
const aliases: Record<string, string> = {
  'app/': root,
  'src/': join(root, 'src'),
  'boot/': join(root, 'src', 'boot'),
  'components/': join(root, 'src', 'components'),
  'layouts/': join(root, 'src', 'layouts'),
  'pages/': join(root, 'src', 'pages'),
};
const EXTENSIONS = ['', '.ts', '.vue', '.js', '.mjs', '/index.ts', '/index.js'];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|vue)$/.test(entry) ? [path] : [];
  });
}

function importsOf(file: string): string[] {
  const text = readFileSync(file, 'utf8');
  const specifiers = [...text.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map((match) => match[1]!);
  return specifiers.filter((specifier) => specifier.startsWith('.') || Object.keys(aliases).some((prefix) => specifier.startsWith(prefix)));
}

function resolveSpecifier(from: string, specifier: string): string {
  if (specifier.startsWith('.')) return resolve(dirname(from), specifier);
  const prefix = Object.keys(aliases).find((candidate) => specifier.startsWith(candidate))!;
  return join(aliases[prefix]!, specifier.slice(prefix.length));
}

const exists = (base: string) => EXTENSIONS.some((extension) => existsSync(base + extension) && statSync(base + extension).isFile());

describe('imports within the repository', () => {
  const files = [...sourceFiles(join(root, 'src')), ...sourceFiles(join(root, 'shared'))].filter((file) => !file.endsWith('.test.ts'));
  const cases = files.flatMap((file) => importsOf(file).map((specifier) => [relative(root, file).replaceAll('\\', '/'), specifier, file] as const));

  it('finds the imports to check', () => {
    expect(files.length).toBeGreaterThan(50);
    expect(cases.length).toBeGreaterThan(200);
  });

  it('all resolve to a file', () => {
    const broken = cases
      .filter(([, specifier, file]) => !exists(resolveSpecifier(file, specifier)))
      .map(([name, specifier]) => `${name} imports '${specifier}'`);
    expect(broken).toEqual([]);
  });
});
