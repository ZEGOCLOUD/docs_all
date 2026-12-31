// 只运行目标分支中的此脚本。PR 内容只作为数据处理。
const fs = require('node:fs');
const { setTimeout: sleep } = require('node:timers/promises');

const MARKER = '<!-- agent-review -->';
const MAX_DIFF_BYTES = 48 * 1024;
const MAX_COMMENT = 60000;
const isDoc = path => /\.mdx?$/i.test(path);

async function request(url, options, { timeout = 30000, retry = true } = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(url, {
        ...options, redirect: 'error', signal: AbortSignal.timeout(timeout),
      });
      if (!response.ok) {
        const error = new Error(`HTTP ${response.status}`);
        error.status = response.status;
        throw error;
      }
      return await response.json();
    } catch (error) {
      const transient = [408, 429, 500, 502, 503, 504].includes(error.status)
        || error instanceof TypeError || error.name === 'TimeoutError';
      if (!retry || attempt >= 2 || !transient) throw error;
      await sleep(1000 * 2 ** attempt);
    }
  }
}

// 拆分超长 hunk 时重新计算行号，避免把代码块开头的 +++ 当成文件头。
function splitPatch(file) {
  const path = prefix => {
    const value = prefix + file.filename;
    return /[\s"\\]/.test(value) ? JSON.stringify(value) : value;
  };
  const before = path('a/');
  const after = path('b/');
  const header = `diff --git ${before} ${after}\n--- ${file.status === 'added' ? '/dev/null' : before}\n+++ ${after}\n`;
  const parts = [];
  let oldLine, newLine, oldSize = 0, newSize = 0, bytes = 0, body = '';
  let added = 0, deleted = 0, hasAddition = false;
  function flush() {
    if (hasAddition) {
      const from = oldSize ? oldLine : oldLine - 1;
      parts.push(header + `@@ -${from},${oldSize} +${newLine},${newSize} @@\n` + body);
    }
    hasAddition = false;
    oldLine += oldSize;
    newLine += newSize;
    oldSize = newSize = bytes = 0;
    body = '';
  }
  const limit = MAX_DIFF_BYTES - Buffer.byteLength(header) - 80;
  for (const line of file.patch.split('\n')) {
    const hunk = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (hunk) {
      if (body) flush();
      oldLine = Number(hunk[1]) + Number(hunk[2] === '0');
      newLine = Number(hunk[3]) + Number(hunk[4] === '0');
      continue;
    }
    if (!line || line.startsWith('\\')) continue;
    if (oldLine == null || !' +-'.includes(line[0])) return [];
    const length = Buffer.byteLength(line) + 1;
    if (length > limit) return [];
    if (bytes + length > limit) flush();
    body += line + '\n';
    bytes += length;
    if (line[0] !== '+') oldSize++;
    if (line[0] !== '-') newSize++;
    if (line[0] === '+') {
      hasAddition = true;
      added++;
    }
    if (line[0] === '-') deleted++;
  }
  flush();
  return added === file.additions && deleted === file.deletions ? parts : [];
}

function batches(files) {
  const skipped = [], chunks = [];
  let diff = '', size = 0;
  for (const file of files) {
    if (!isDoc(file.filename) || file.status === 'removed' || file.additions === 0) continue;
    const parts = file.patch ? splitPatch(file) : [];
    if (!parts.length) skipped.push(file.filename);
    for (const part of parts) {
      const length = Buffer.byteLength(part);
      if (size + length > MAX_DIFF_BYTES) {
        chunks.push(diff);
        diff = '';
        size = 0;
      }
      diff += part;
      size += length;
    }
  }
  if (diff) chunks.push(diff);
  return { chunks, skipped };
}

async function review(event, env = process.env) {
  const pr = event.pull_request;
  if (!pr || pr.draft || pr.base.ref !== 'main' || pr.state !== 'open') return;
  const repo = env.GITHUB_REPOSITORY;
  const api = (env.GITHUB_API_URL || 'https://api.github.com').replace(/\/+$/, '');
  const github = (path, method = 'GET', body) => request(`${api}/repos/${repo}/${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
    },
    body: body && JSON.stringify(body),
  }, { retry: method !== 'POST' });

  const pull = `pulls/${pr.number}`;
  const comments = `issues/${pr.number}/comments`;
  async function current() {
    const latest = await github(pull);
    if (latest.state === 'open' && !latest.draft && latest.base.ref === 'main'
        && latest.head.sha === pr.head.sha) return latest;
    console.log('PR 已更新或退出审核范围，丢弃旧任务。');
  }
  const start = await current();
  if (!start) return;
  const files = [];
  for (let page = 1; page <= 30; page++) {
    const list = await github(`${pull}/files?per_page=100&page=${page}`);
    files.push(...list);
    if (list.length < 100 || files.length >= start.changed_files) break;
  }
  const { chunks, skipped } = batches(files);
  const missing = Math.max(0, start.changed_files - files.length);
  const incomplete = missing || skipped.length;
  let existing;
  for (let page = 1; ; page++) {
    const list = await github(`${comments}?per_page=100&page=${page}`);
    existing = list.find(c => c.user?.login === 'github-actions[bot]' && c.body?.includes(MARKER));
    if (existing || list.length < 100) break;
  }
  if (!chunks.length && !incomplete && !existing) return;
  const latest = await current();
  if (!latest || latest.base.sha !== start.base.sha) return;

  const results = [];
  const deadline = Date.now() + 10 * 60_000;
  let warning = '';
  if (missing) warning += `\n> 文件列表不完整，另有 ${missing} 个文件未检查。`;
  if (skipped.length) {
    const names = skipped.slice(0, 8).map(s => s.replace(/[`\r\n@]/g, '_')).join('、');
    warning += `\n> ${skipped.length} 个文档缺少完整补丁或单行过长，已跳过：\n> \`${names}\``;
  }
  if (chunks.length && !env.REVIEW_SERVICE_URL) {
    warning += '\n> 目标仓库未配置 REVIEW_SERVICE_URL，请配置审核服务后重新运行。';
  } else if (chunks.length) {
    try {
      const endpoint = new URL(env.REVIEW_SERVICE_URL);
      if (endpoint.protocol !== 'https:' || endpoint.search || endpoint.hash || endpoint.username || endpoint.password) throw Error();
      endpoint.pathname = endpoint.pathname.replace(/\/+$/, '') + '/review';
      const headers = { 'Content-Type': 'application/json' };
      if (env.REVIEW_API_TOKEN) headers.Authorization = `Bearer ${env.REVIEW_API_TOKEN}`;
      for (const diff of chunks) {
        const remaining = deadline - Date.now();
        if (remaining < 6000) throw new Error('审核时间不足');
        const result = await request(endpoint, {
          method: 'POST', headers,
          body: JSON.stringify({
            repository: repo, pr_number: pr.number, pr_url: pr.html_url,
            base_ref: pr.base.ref, base_sha: start.base.sha, head_sha: pr.head.sha,
            action: event.action, diff,
          }),
        }, { timeout: Math.min(180000, Math.floor((remaining - 4000) / 3)) });
        const text = typeof result?.markdown === 'string' && result.markdown.replaceAll(MARKER, '').trim();
        if (!text) throw new Error('审核服务未返回正文');
        results.push(chunks.length > 1 ? `#### 第 ${results.length + 1} 批\n\n${text}` : text);
      }
    } catch (error) {
      warning += `\n> 第 ${results.length + 1} 批起未完成审核，请检查服务配置或重新运行工作流。`;
      console.warn('::warning::审核服务调用失败', error.status || error.name);
    }
  }
  if (!chunks.length && !incomplete) results.push('当前 PR 没有新增或修改的文档文本。');
  if (warning) console.warn('::warning::文档审核覆盖不完整，请查看 PR 评论。');
  const title = warning ? '文档审核未完成' : '文档审核提示';
  let body = `${MARKER}\n### ${title} · \`${pr.head.sha.slice(0, 12)}\`\n`;
  if (chunks.length) body += `已返回 ${results.length}/${chunks.length} 批结果。仅供参考，不阻塞合并。\n`;
  body += warning + '\n\n' + results.join('\n\n---\n\n');
  if (body.length > MAX_COMMENT) body = body.slice(0, MAX_COMMENT) + '\n\n> 评论过长，后续内容已截断。';
  const final = await current();
  if (!final || final.base.sha !== start.base.sha) return;
  if (existing) await github(`issues/comments/${existing.id}`, 'PATCH', { body });
  else await github(comments, 'POST', { body });
}

module.exports = { review, batches, MAX_DIFF_BYTES };
if (require.main === module) {
  review(JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'))).catch(error => {
    console.error('::error::无法完成 GitHub 文档审核', error.status || error.name);
    process.exitCode = 1;
  });
}
