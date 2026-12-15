const { ipcRenderer } = require('electron');
const origin = process.argv.find(s => s.startsWith('--mindbase-origin='))?.split('=')[1];
// Configure VSCodium before its module scripts run. Preserve a separate origin per webview.
const observer = new MutationObserver(() => {
  const meta = document.getElementById('vscode-workbench-web-configuration');
  if (!meta) return;
  observer.disconnect();
  const config = JSON.parse(meta.dataset.settings);
  config.webviewEndpoint = 'http://{{uuid}}.localhost:' + new URL(origin).port + '/';
  meta.dataset.settings = JSON.stringify(config);
});
observer.observe(document, { childList: true, subtree: true });
const allowed = new Set(['init','project','new-window','pick-folder','reload','devtools','quit','zoom','take-open-request','login-item']);
let channel;
window.addEventListener('message', e => {
  if (e.origin !== origin || e.data !== 'mindbase-connect' || !e.ports[0]) return;
  channel?.close();
  const port = channel = e.ports[0];
  port.onmessage = async ({ data: { id, method, arg } }) => {
    if (method === 'ready') return ipcRenderer.send('mb:ready');
    if (!allowed.has(method)) return;
    try {
      port.postMessage({ id, result: await ipcRenderer.invoke('mb:' + method, arg) });
    } catch (error) {
      port.postMessage({ id, error: error.message });
    }
  };
});
ipcRenderer.on('mb:open-request', (_, request) => channel?.postMessage({ request }));
