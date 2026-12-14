// Copies app/ to dist/ and stamps the build sha (R6) into the meta tag and the footer.
// BUILD_SHA from the environment wins (CI); otherwise the current git HEAD.
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';

const sha = process.env.BUILD_SHA || execSync('git rev-parse HEAD').toString().trim();
if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error(`not a git sha: ${sha}`);
rmSync('dist', { recursive: true, force: true });
cpSync('app', 'dist', { recursive: true });
const html = readFileSync('dist/index.html', 'utf8').replaceAll('__BUILD_SHA__', sha);
writeFileSync('dist/index.html', html);
console.log(`dist/ built for ${sha}`);
