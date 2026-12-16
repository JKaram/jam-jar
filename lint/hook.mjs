import path from 'node:path';

const LINTED = /\.(c|m)?(j|t)sx?$/;

const input = JSON.parse(await new Response(process.stdin).text());
const file = input.tool_response?.filePath ?? input.tool_input?.file_path;
const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();

if (!file || !LINTED.test(file) || path.relative(root, file).startsWith('..')) process.exit(0);

let ESLint;
try {
  ({ ESLint } = await import(path.join(root, 'node_modules/eslint/lib/api.js')));
} catch {
  console.error('No-comments lint skipped: run `npm install` in the repo root.');
  process.exit(1);
}

const eslint = new ESLint({ cwd: root });
if (await eslint.isPathIgnored(file)) process.exit(0);

const results = await eslint.lintFiles([file]);
if (results.every((result) => result.errorCount === 0)) process.exit(0);

const formatter = await eslint.loadFormatter('stylish');
console.error(await formatter.format(results));
console.error('Fix these before moving on. This repo allows no code comments: say it with names and structure instead.');
process.exit(2);
