import { readFileSync } from 'node:fs';
import { parse } from '../../packages/core/dist/parser/index.js';

const files = process.argv.slice(2);
for (const file of files) {
  const cases = JSON.parse(readFileSync(file, 'utf8'));
  let errors = 0;
  for (const { file: sample, rows } of cases) {
    const source = rows.map((row) => `Q ${row}`).join('\n');
    const parsed = parse(source);
    errors += parsed.errors.length;
    for (const error of parsed.errors) console.log(sample, error.message);
  }
  console.log(file, `${cases.length} scores, ${errors} diagnostics`);
  if (errors) process.exitCode = 1;
}
