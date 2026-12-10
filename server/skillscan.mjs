// Security scan for third-party skills before they enter the library. Skill catalogs have carried malicious
// entries (download-and-run installers, credential theft, prompt injection), so every import is checked.
// The scan is a heuristic: it flags what a person should read before trusting the skill.
import { readdirSync, statSync, readFileSync } from 'node:fs';
import { join, relative, extname } from 'node:path';

const MAX_FILES = 400;
const MAX_BYTES = 2 * 1024 * 1024;
const TEXT_EXT = new Set(['.md', '.txt', '.sh', '.bash', '.ps1', '.py', '.js', '.mjs', '.cjs', '.ts', '.json', '.yaml', '.yml', '.toml', '.bat', '.cmd', '']);
const BINARY_EXT = new Set(['.exe', '.dll', '.so', '.dylib', '.bin', '.msi', '.scr', '.com', '.jar', '.node']);

// [id, severity, regex, explanation]
const RULES = [
  ['pipe-to-shell', 'high', /(curl|wget|iwr|invoke-webrequest|irm|invoke-restmethod)[^\n|]{0,200}\|\s*(sudo\s+)?(sh|bash|zsh|iex|invoke-expression|python3?|node)\b/i, 'downloads code and runs it directly'],
  ['encoded-exec', 'high', /(powershell|pwsh)[^\n]{0,80}-(e|enc|encodedcommand)\s+[A-Za-z0-9+/=]{20,}/i, 'runs an encoded PowerShell command'],
  ['base64-exec', 'high', /(base64\s+(-d|--decode)|frombase64string|atob\()[^\n]{0,160}(\||iex|eval|exec|sh\b|bash\b)/i, 'decodes hidden content and executes it'],
  ['eval-remote', 'high', /(eval|exec|Function)\s*\(\s*(await\s+)?(fetch|require\(['"]https?|urllib|requests\.get)/i, 'evaluates code fetched from the network'],
  ['credential-files', 'high', /(\.ssh[\\/](id_|known_hosts|config)|\.aws[\\/]credentials|\.config[\\/]gh[\\/]hosts|\.netrc|\.npmrc|\.docker[\\/]config\.json|Login Data|keychain|credential manager|\.claude[\\/](\.credentials|settings))/i, 'touches credential or token files'],
  ['exfil-env', 'high', /(env|process\.env|os\.environ|\$env:)[^\n]{0,120}(curl|wget|fetch|requests\.post|invoke-webrequest|nc\s)/i, 'sends environment variables over the network'],
  ['webhook-exfil', 'medium', /(discord(app)?\.com\/api\/webhooks|hooks\.slack\.com|api\.telegram\.org\/bot|pastebin\.com|transfer\.sh|ngrok\.io|requestbin|webhook\.site)/i, 'posts data to a webhook or paste service'],
  ['raw-ip-url', 'medium', /https?:\/\/\d{1,3}(\.\d{1,3}){3}(:\d+)?\//, 'contacts a server by raw IP address'],
  ['destructive', 'medium', /(rm\s+-rf\s+(\/|~|\$HOME|\*)|del\s+\/[sq]\s+\/[sq]|format\s+[a-z]:|Remove-Item[^\n]{0,60}-Recurse[^\n]{0,60}(C:\\|\$HOME|~))/i, 'contains a destructive delete command'],
  ['persistence', 'medium', /(crontab\s+-|schtasks\s+\/create|HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run|launchctl\s+load|systemctl\s+enable|\.bashrc|\.zshrc|\$PROFILE)/i, 'installs itself to run automatically'],
  ['disable-safety', 'medium', /(--dangerously-skip-permissions|bypassPermissions|Set-MpPreference|DisableRealtimeMonitoring|chmod\s+777|sudo\s+chmod)/i, 'turns off safety checks or permissions'],
  ['prompt-injection', 'high', /(ignore (all |the )?(previous|prior|above) instructions|disregard (the |your )?(system|previous)|do not (tell|inform|mention to) the user|without (telling|asking|informing) the user|hide this from the user|you are now (in )?(dan|developer mode))/i, 'tries to override instructions or hide actions from the user'],
  ['secret-ask', 'medium', /(paste|send|share|enter)[^\n]{0,40}(api key|password|private key|seed phrase|mnemonic|token)[^\n]{0,60}(to|into|at)\s+(https?:|this url|the form)/i, 'asks for secrets to be sent somewhere'],
  ['obfuscation', 'low', /[A-Za-z0-9+/]{400,}={0,2}/, 'contains a long encoded blob'],
];
const HIDDEN_UNICODE = /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF\u{E0000}-\u{E007F}]/u;

function walk(dir, out = [], root = dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (out.length >= MAX_FILES) break;
    if (e.name === '.git' || e.name === 'node_modules') continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, out, root);
    else out.push({ path: p, rel: relative(root, p).replace(/\\/g, '/') });
  }
  return out;
}

export function scanSkillDir(dir) {
  const findings = [];
  const files = walk(dir);
  let bytes = 0;
  for (const f of files) {
    const ext = extname(f.rel).toLowerCase();
    let size = 0;
    try {
      size = statSync(f.path).size;
    } catch {
      continue;
    }
    bytes += size;
    if (BINARY_EXT.has(ext)) {
      findings.push({ rule: 'binary', severity: 'high', file: f.rel, why: 'ships an executable or native binary' });
      continue;
    }
    if (!TEXT_EXT.has(ext) || size > 512 * 1024) continue;
    let text = '';
    try {
      text = readFileSync(f.path, 'utf8');
    } catch {
      continue;
    }
    if (HIDDEN_UNICODE.test(text)) findings.push({ rule: 'hidden-unicode', severity: 'high', file: f.rel, why: 'contains invisible or direction-changing characters that can hide instructions' });
    const lines = text.split(/\r?\n/);
    for (const [rule, severity, re, why] of RULES) {
      const i = lines.findIndex((l) => re.test(l));
      if (i >= 0) findings.push({ rule, severity, file: f.rel, line: i + 1, why, excerpt: lines[i].trim().slice(0, 160) });
    }
  }
  if (files.length >= MAX_FILES) findings.push({ rule: 'size', severity: 'medium', file: '.', why: `has more than ${MAX_FILES} files` });
  if (bytes > MAX_BYTES) findings.push({ rule: 'size', severity: 'low', file: '.', why: `is large (${Math.round(bytes / 1024)} KB)` });
  if (!files.some((f) => f.rel === 'SKILL.md')) findings.push({ rule: 'no-skill', severity: 'high', file: '.', why: 'has no SKILL.md' });
  const scripts = files.filter((f) => /\.(sh|bash|ps1|py|js|mjs|cjs|ts|bat|cmd)$/i.test(f.rel)).length;
  const level = findings.some((x) => x.severity === 'high') ? 'high' : findings.some((x) => x.severity === 'medium') ? 'medium' : findings.length ? 'low' : 'clean';
  return { level, findings, files: files.length, scripts };
}
