import { closeSync, fstatSync, openSync, readSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export function latestContext(tail) {
  for (const line of tail.split('\n').reverse()) {
    if (!line.includes('"token_count"')) continue;
    try {
      const { payload } = JSON.parse(line);
      if (payload?.type !== 'token_count') continue;
      const context = payload.info?.last_token_usage?.total_tokens;
      const contextWindow = payload.info?.model_context_window;
      if (Number.isSafeInteger(context) && context >= 0)
        return { context, contextWindow: contextWindow > 0 ? contextWindow : null };
    } catch { /* The CLI may still be writing the final line. */ }
  }
  return null;
}

export function codexContext(id, home) {
  if (!/^[\da-f]{8}-[\da-f]{4}-7[\da-f]{3}-[\da-f]{4}-[\da-f]{12}$/i.test(id)) return null;
  // Codex stores rollouts by local creation date, encoded in the UUIDv7.
  const date = new Date(parseInt(id.replaceAll('-', '').slice(0, 12), 16));
  const pad = n => String(n).padStart(2, '0');
  const dir = join(home || process.env.CODEX_HOME || join(homedir(), '.codex'), 'sessions',
    String(date.getFullYear()), pad(date.getMonth() + 1), pad(date.getDate()));
  try {
    const name = readdirSync(dir).find(n => n.endsWith('-' + id + '.jsonl'));
    if (!name) return null;
    const fd = openSync(join(dir, name), 'r');
    try {
      const size = fstatSync(fd).size;
      const buf = Buffer.alloc(Math.min(size, 512 * 1024));
      const count = readSync(fd, buf, 0, buf.length, size - buf.length);
      return latestContext(buf.toString('utf8', 0, count));
    } finally { closeSync(fd); }
  } catch { return null; }
}
