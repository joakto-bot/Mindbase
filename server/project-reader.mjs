import { createInterface } from 'node:readline';
import { findFiles } from './file-finder.mjs';
import { realpath, open } from 'node:fs/promises';
import { resolve, relative, isAbsolute, sep } from 'node:path';

const root = await realpath(process.argv[2]);
const finder = {
  name: 'find_files',
  description: 'Rank up to 20 project paths by filename, partial path or keywords. Skips hidden and generated folders. Cached for 15 seconds.',
  annotations: { readOnlyHint: true },
  inputSchema: { type: 'object', required: ['query'], properties: { query: { type: 'string', minLength: 1 } } },
};
const lineNumber = { type: 'integer', minimum: 1 };
const tool = {
  name: 'read_files',
  description: 'Read up to 8 UTF-8 project files together. Optional inclusive 1-based start/end lines. Returns numbered lines, up to 16000 characters per file.',
  annotations: { readOnlyHint: true },
  inputSchema: { type: 'object', required: ['files'], properties: {
    files: { type: 'array', minItems: 1, maxItems: 8, items: {
      type: 'object', required: ['path'], properties: {
        path: { type: 'string' }, start: lineNumber, end: lineNumber,
      },
    } },
  } },
};

async function read(entry) {
  const { path, start = 1, end = Number.MAX_SAFE_INTEGER } = entry || {};
  try {
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 1 || end < start)
      throw Error('Invalid line range');
    if (typeof path !== 'string' || isAbsolute(path) || path.includes(':') || path.split(/[\\/]/).includes('..'))
      throw Error('Use a project-relative path');
    const target = await realpath(resolve(root, path));
    const local = relative(root, target);
    if (isAbsolute(local) || local === '..' || local.startsWith('..' + sep)) throw Error('Outside project');
    const handle = await open(target, 'r');
    try {
      const stat = await handle.stat();
      if (!stat.isFile() || stat.size > 8 * 1024 * 1024) throw Error('Expected file up to 8 MiB');
      const data = await handle.readFile('utf8');
      if (data.includes('\0')) throw Error('Binary file');
      let output = path + '\n', n = 0;
      for (const match of data.matchAll(/[^\r\n]*(?:\r\n?|\n|$)/g)) {
        if (!match[0] || ++n > end) break;
        if (n < start) continue;
        const row = n + ': ' + match[0];
        if (output.length + row.length > 16000)
          return output + row.slice(0, 16000 - output.length) + '\n[truncated at line ' + n + ']';
        output += row;
      }
      return output;
    } finally { await handle.close(); }
  } catch (error) {
    return String(path) + ': ' + (error.code || error.message);
  }
}

for await (const line of createInterface({ input: process.stdin })) {
  let request;
  try { request = JSON.parse(line); } catch { continue; }
  if (request?.id == null) continue;
  const { id, method, params } = request;
  const reply = { jsonrpc: '2.0', id };
  if (method === 'initialize') reply.result = {
    protocolVersion: params.protocolVersion, capabilities: { tools: {} },
    serverInfo: { name: 'mindbase_files', version: '1.0.0' },
  };
  else if (method === 'ping') reply.result = {};
  else if (method === 'tools/list') reply.result = { tools: [finder, tool] };
  else if (method === 'tools/call' && params?.name === finder.name) {
    const query = params.arguments?.query;
    if (typeof query !== 'string' || !query.trim()) reply.error = { code: -32602, message: 'Expected query' };
    else reply.result = { content: [{ type: 'text', text: JSON.stringify(await findFiles(root, query.trim())) }] };
  }
  else if (method === 'tools/call') {
    const files = params?.arguments?.files;
    if (params?.name !== tool.name || !Array.isArray(files) || !files.length || files.length > 8)
      reply.error = { code: -32602, message: 'Expected read_files with 1–8 files' };
    else reply.result = { content: (await Promise.all(files.map(read))).map(text => ({ type: 'text', text })) };
  } else reply.error = { code: -32601, message: 'Unknown method' };
  console.log(JSON.stringify(reply));
}
