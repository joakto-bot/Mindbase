// Shared helpers: paths, JSON files, frontmatter, running the claude CLI.
import { readFileSync, writeFileSync, mkdirSync, existsSync, renameSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { spawn } from 'node:child_process';

export const HOME = homedir();
export const CLAUDE_DIR = join(HOME, '.claude');
export const PLUGINS_DIR = join(CLAUDE_DIR, 'plugins');
export const GLOBAL_SKILLS_DIR = join(CLAUDE_DIR, 'skills');
export const DATA_DIR = process.env.MINDBASE_DATA_DIR || join(HOME, '.mindbase');
export const LIBRARY_DIR = join(DATA_DIR, 'skills');
export const CACHE_DIR = join(DATA_DIR, 'cache');

for (const d of [DATA_DIR, LIBRARY_DIR, CACHE_DIR]) mkdirSync(d, { recursive: true });

export function readJson(file, fallback) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

// Atomic write so a crash never leaves half a config file behind.
export function writeJson(file, value) {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8');
  renameSync(tmp, file);
}

export function readText(file, fallback = '') {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return fallback;
  }
}

// Minimal YAML-ish frontmatter parser: scalars, inline [a, b] lists and "- item" lists.
export function parseFrontmatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  if (!m) return { data: {}, body: text };
  const data = {};
  let lastKey = null;
  for (const raw of m[1].split(/\r?\n/)) {
    const line = raw.replace(/\s+$/, '');
    if (!line.trim()) continue;
    const item = /^\s+-\s+(.*)$/.exec(line);
    if (item && lastKey) {
      if (!Array.isArray(data[lastKey])) data[lastKey] = [];
      data[lastKey].push(unquote(item[1]));
      continue;
    }
    const kv = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
    if (!kv) continue;
    lastKey = kv[1];
    const v = kv[2];
    if (v.startsWith('[') && v.endsWith(']')) {
      data[lastKey] = v.slice(1, -1).split(',').map((s) => unquote(s.trim())).filter(Boolean);
    } else {
      data[lastKey] = unquote(v);
    }
  }
  return { data, body: text.slice(m[0].length) };
}

function unquote(s) {
  return s.replace(/^["']|["']$/g, '');
}

export function slugify(s) {
  return String(s)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ł/g, 'l')
    .replace(/Ł/g, 'L')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'project';
}

// Run the claude CLI to completion; resolves with stdout text. Used for short, non-interactive jobs.
export function runClaude(args, { cwd = HOME, input, timeoutMs = 180000, env = process.env } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn('claude', args, { cwd, env, windowsHide: true });
    let out = '';
    let err = '';
    const timer = setTimeout(() => {
      p.kill();
      reject(new Error(`claude ${args[0]}: timed out`));
    }, timeoutMs);
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    p.on('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
    p.on('exit', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(out);
      else reject(new Error((err || out).trim().slice(0, 800) || `claude exited with code ${code}`));
    });
    if (input !== undefined) p.stdin.end(input);
    else p.stdin.end();
  });
}

// The JSON object in a model's answer: reads the CLI's --output-format json envelope, then the first {...} in the text.
export function parseJsonAnswer(out) {
  let text = out;
  try {
    const j = JSON.parse(out);
    text = j.result ?? j.text ?? out;
  } catch {
    // plain text output
  }
  const m = /\{[\s\S]*\}/.exec(String(text));
  if (!m) throw new Error('The answer had no JSON');
  return JSON.parse(m[0]);
}

export function ensureDir(d) {
  if (!existsSync(d)) mkdirSync(d, { recursive: true });
  return d;
}

export const nowIso = () => new Date().toISOString();
