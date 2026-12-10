// Runs the command bundled in this repository on the text of one block.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/** The command, built from the sources and committed: no install and no build in the job. */
export const COMMAND = fileURLToPath(new URL('../skills/ursula/scripts/ursula.mjs', import.meta.url));

/** Draws `source` with `options`. Returns { code, stdout, stderr }; `code` is null when the command did not end. */
export function draw(source, options) {
  const out = spawnSync(process.execPath, [COMMAND, ...options], {
    input: source,
    encoding: 'utf8',
    timeout: 60000,
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, NO_COLOR: '1' },
  });
  return { code: out.status, stdout: out.stdout ?? '', stderr: out.stderr ?? (out.error ? String(out.error) : '') };
}
