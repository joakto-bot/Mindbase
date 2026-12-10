// Downloads the local embedding model once (run as a short-lived background process by the app).
import { warm, status } from './embed.mjs';

const ok = await warm();
process.stdout.write(JSON.stringify({ ok: !!ok, ...status() }) + '\n');
process.exit(ok ? 0 : 1);
