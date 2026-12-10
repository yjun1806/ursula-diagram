// The calls to the GitHub API, with the token of the job.

/** A client for `apiUrl` with `token`. Every call throws an Error with `status` when GitHub answers with a failure. */
export function github({ token, apiUrl, fetch = globalThis.fetch }) {
  const request = async (method, path, body) => {
    const response = await fetch(`${apiUrl}${path}`, {
      method,
      headers: {
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
        'user-agent': 'ursula-diagram-action',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw Object.assign(new Error(`${method} ${path}: ${response.status} ${text.slice(0, 200)}`), { status: response.status });
    }
    return response.status === 204 ? null : response.json();
  };
  const pages = async (path, pick = (x) => x) => {
    const all = [];
    for (let page = 1; page <= 30; page++) {
      const items = pick(await request('GET', `${path}${path.includes('?') ? '&' : '?'}per_page=100&page=${page}`));
      all.push(...items);
      if (items.length < 100) break;
    }
    return all;
  };
  const present = (files) => files.filter((f) => f.status !== 'removed').map((f) => f.filename);

  return {
    /** The files a pull request adds or changes. */
    pullFiles: async (repo, number) => present(await pages(`/repos/${repo}/pulls/${number}/files`)),
    /** The files added or changed between two commits. */
    compareFiles: async (repo, base, head) => present(await pages(`/repos/${repo}/compare/${base}...${head}`, (c) => c.files ?? [])),
    /**
     * The comments of the pull request that hold `marker`, those a bot wrote first. Anyone can write the marker in a
     * comment of their own, so the first of these is not always one the token of the job may change.
     */
    findComments: async (repo, number, marker) => {
      const found = (await pages(`/repos/${repo}/issues/${number}/comments`)).filter((c) => (c.body ?? '').includes(marker));
      const bot = (c) => c.user?.type === 'Bot';
      return [...found.filter(bot), ...found.filter((c) => !bot(c))];
    },
    createComment: (repo, number, body) => request('POST', `/repos/${repo}/issues/${number}/comments`, { body }),
    updateComment: (repo, id, body) => request('PATCH', `/repos/${repo}/issues/comments/${id}`, { body }),
  };
}
