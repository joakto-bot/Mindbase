// Preloaded in the isolated API test process only. Leave Git and npm real.
import cp from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import { writeFileSync, existsSync } from 'node:fs';

if (process.argv[2] === 'fixture-cli') {
  const lines = createInterface({ input: process.stdin });
  const reply = x => console.log(JSON.stringify(x));
  if (process.argv.includes('stream-json')) {
    let n = 0;
    for await (const line of lines) {
      const content = JSON.parse(line).message.content;
      let text = 'ok';
      if (content.includes('Autopilot · implement')) {
        if (!existsSync('paused.txt')) {
          writeFileSync('paused.txt', 'paused');
          text = '[BLOCKED]';
        } else {
          writeFileSync('package.json', JSON.stringify({scripts:{test:'node -v'}}));
          writeFileSync('app.js', 'export default true;');
        }
      }
      reply({type:'assistant',message:{content:[{type:'text',text}]}});
      reply({type:'result',subtype:'success',modelUsage:{sonnet:{inputTokens:10 * ++n,outputTokens:n}}});
    }
  } else {
    let input = '';
    for await (const line of lines) input += line;
    reply({result: JSON.stringify(input.includes('Review the patch') ? {findings:[]} : {provider:'subscription',model:'sonnet',why:'fixture'})});
  }
} else if (process.env.MINDBASE_API_FIXTURE === '1') {
  const spawn = cp.spawn;
  cp.spawn = (cmd, args, opts) => cmd === 'claude'
    ? spawn(process.execPath, [fileURLToPath(import.meta.url), 'fixture-cli', ...args], opts)
    : spawn(cmd, args, opts);
  syncBuiltinESMExports();
}
