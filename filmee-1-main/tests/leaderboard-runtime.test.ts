// Vite/Vitest resolve extensionless imports that native Node ESM rejects.
// Execute emitted server code in Node to cover the production startup path.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL, URL as NodeURL } from 'node:url';
import ts from 'typescript';
import { expect, it } from 'vitest';

it('loads the compiled leaderboard API in native Node ESM', () => {
    const root = fileURLToPath(new NodeURL('../', import.meta.url));
    const out = mkdtempSync(join(tmpdir(), 'filmee-leaderboard-runtime-'));
    try {
        writeFileSync(join(out, 'package.json'), JSON.stringify({ type: 'module' }));
        for (const file of ['api/leaderboard', 'server/leaderboard', 'utils/leaderboardContest']) {
            mkdirSync(join(out, file.split('/')[0]), { recursive: true });
            const source = readFileSync(join(root, `${file}.ts`), 'utf8');
            const emitted = ts.transpileModule(source, {
                compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
            }).outputText;
            writeFileSync(join(out, `${file}.js`), emitted);
        }
        const entry = pathToFileURL(join(out, 'api/leaderboard.js')).href;
        const script = `
            import handler from ${JSON.stringify(entry)};
            let status;
            const response = { setHeader() {}, status(code) { status = code; return this; }, json(body) {
                if (status !== 405 || body.error !== 'Method not allowed') throw Error('Unexpected handler response');
            } };
            await handler({ method: 'POST' }, response);
            console.log('Native API runtime passed');
        `;
        expect(execFileSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8', timeout: 5_000 })).toContain('Native API runtime passed');
    } finally { rmSync(out, { recursive: true, force: true }); }
});
