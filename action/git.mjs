// The git commands, run in the checkout of the job.
import { spawnSync } from 'node:child_process';

/** The identity GitHub shows as github-actions[bot]. */
export const BOT = { name: 'github-actions[bot]', email: '41898282+github-actions[bot]@users.noreply.github.com' };

/** git in `cwd`: every method returns { ok, stdout, stderr }. */
export function git(cwd) {
  const run = (...args) => {
    const out = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    return { ok: out.status === 0, stdout: out.stdout ?? '', stderr: out.stderr ?? (out.error ? String(out.error) : '') };
  };
  return {
    /** The files git tracks, or null outside a checkout. */
    tracked: () => {
      const out = run('ls-files', '-z');
      return out.ok ? out.stdout.split('\0').filter(Boolean) : null;
    },
    /** The branch that is checked out, or null when HEAD is detached. */
    branch: () => {
      const out = run('symbolic-ref', '-q', '--short', 'HEAD');
      return out.ok ? out.stdout.trim() : null;
    },
    /** Stages `paths` and says whether that leaves anything to commit. */
    stage: (paths) => {
      const added = run('add', '--', ...paths);
      if (!added.ok) return added;
      // Exit 1 of `diff --quiet` means the staged files differ from HEAD.
      return { ...added, changed: !run('diff', '--cached', '--quiet', '--', ...paths).ok };
    },
    commit: (message, paths) =>
      run('-c', `user.name=${BOT.name}`, '-c', `user.email=${BOT.email}`, 'commit', '-m', message, '--', ...paths),
    push: (branch) => run('push', 'origin', `HEAD:refs/heads/${branch}`),
  };
}
