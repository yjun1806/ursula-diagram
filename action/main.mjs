// The entrance of the action (`runs.main` in action.yml). The work is in run.mjs.
import { draw } from './draw.mjs';
import { git } from './git.mjs';
import { github } from './github.mjs';
import { annotation } from './report.mjs';
import { run } from './run.mjs';

const env = process.env;
const cwd = env.GITHUB_WORKSPACE || process.cwd();
const failOnError = (env['INPUT_FAIL-ON-ERROR'] ?? '').trim().toLowerCase() === 'true';

try {
  const result = await run({
    env,
    cwd,
    api: github({ token: (env.INPUT_TOKEN ?? '').trim(), apiUrl: env.GITHUB_API_URL || 'https://api.github.com' }),
    git: git(cwd),
    draw,
    print: (line) => console.log(line),
  });
  process.exitCode = result.code;
} catch (err) {
  // A fault of the action itself is reported, and fails the job only when the job asked to fail on errors.
  console.log(annotation(failOnError ? 'error' : 'warning', { title: 'ursula-diagram' }, `The action stopped: ${err?.stack ?? err}`));
  process.exitCode = failOnError ? 1 : 0;
}
