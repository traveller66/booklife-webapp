/* eslint-disable security/detect-non-literal-fs-filename -- this test walks the source tree it lives in */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Every query must bind its values with $1, $2, … and never splice them into
 * the SQL text. This test reads the source of every repository (and the
 * db/ helpers) and fails on the patterns that would do that. It runs on an
 * empty features/ folder today so the rule is enforced from the first
 * repository onwards.
 */
const serverDir = join(__dirname, '..');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
  });
}

/**
 * The first argument of every `.query(...)` call in a file: the text from the
 * opening parenthesis to the first comma or closing parenthesis at depth 0.
 * A small scanner, not a regex, so it cannot backtrack badly.
 */
function sqlArguments(text: string): string[] {
  const found: string[] = [];
  let from = 0;
  for (;;) {
    const at = text.indexOf('.query', from);
    if (at < 0) return found;
    from = at + 1;
    let i = at + '.query'.length;
    if (text.charAt(i) === '<') i = text.indexOf('>', i) + 1; // skip a type argument
    while (text.charAt(i) === ' ' || text.charAt(i) === '\n') i++;
    if (text.charAt(i) !== '(') continue;
    const start = i + 1;
    let depth = 0;
    for (let j = i; j < text.length; j++) {
      const ch = text.charAt(j);
      if (ch === '(' || ch === '[' || ch === '{') depth++;
      else if (ch === ')' || ch === ']' || ch === '}') depth--;
      if ((ch === ',' && depth === 1) || depth === 0) {
        found.push(text.slice(start, j).trim());
        from = j;
        break;
      }
    }
  }
}

const queryCallers = sourceFiles(serverDir).filter((file) =>
  /\.query\(|\.query</.test(readFileSync(file, 'utf8')),
);

describe('SQL hygiene', () => {
  it('finds the files that run queries', () => {
    expect(queryCallers.length).toBeGreaterThanOrEqual(1); // db/health.ts at least
  });

  it('never interpolates a value into SQL text', () => {
    for (const file of queryCallers) {
      const text = readFileSync(file, 'utf8');
      for (const sql of sqlArguments(text)) {
        // A template literal with ${...} inside it, or a string glued to something.
        expect(sql, `${file}: ${sql.slice(0, 60)}`).not.toMatch(/\$\{/);
        expect(sql, `${file}: ${sql.slice(0, 60)}`).not.toMatch(/['"`]\s*\+/);
      }
      // An escaped-by-hand value is a red flag too.
      expect(text, file).not.toMatch(/escapeLiteral|escapeIdentifier/);
    }
  });

  it('keeps SQL out of route handlers and services', () => {
    for (const file of queryCallers) {
      expect(file, 'SQL belongs in a *.repository.ts or src/server/db/').toMatch(
        /\.repository\.ts$|[\\/]db[\\/]/,
      );
    }
  });
});
