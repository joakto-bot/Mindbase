const vscode = require('vscode');
const { commands, window, workspace, Uri } = vscode;

exports.activate = context => {
  const origin = process.env.MINDBASE_WORKBENCH_URL;
  if (!origin) return;
  let panel, ready, pending, lastPath;
  const rows = { tools: [], folders: [], chats: [] };
  const refresh = new vscode.EventEmitter();
  context.subscriptions.push(refresh, commands.registerCommand('mindbase.navigate', data => show(data)));
  for (const id of Object.keys(rows)) {
    context.subscriptions.push(window.registerTreeDataProvider('mindbase.' + id, {
      onDidChangeTreeData: refresh.event,
      getChildren: () => rows[id],
      getTreeItem(row) {
        const item = new vscode.TreeItem(row.label);
        item.iconPath = new vscode.ThemeIcon(row.icon);
        item.description = row.description;
        item.command = { command: 'mindbase.navigate', title: row.label, arguments: [row.target] };
        return item;
      }
    }));
  }
  const icons = { chat: 'comment-discussion', memory: 'circuit-board', designer: 'symbol-color',
    plan: 'checklist', automations: 'watch', catalog: 'extensions', research: 'search',
    loop: 'sync', multi: 'organization', settings: 'gear', projects: 'folder-opened' };
  for (const { command, title } of context.extension.packageJSON.contributes.commands) {
    const target = command.split('.')[1];
    if (icons[target]) rows.tools.push({ target, label: title, icon: icons[target] });
  }
  function projectFile(editor) {
    const root = workspace.workspaceFolders?.[0];
    if (!editor || !root || workspace.getWorkspaceFolder(editor.document.uri)?.uri.toString() !== root.uri.toString()) return;
    return workspace.asRelativePath(editor.document.uri, false);
  }
  function updateContext(editor) {
    if (!editor) return;
    lastPath = projectFile(editor);
    if (ready && panel) panel.webview.postMessage({ mindbaseAction: 'context', path: lastPath });
  }
  context.subscriptions.push(window.onDidChangeActiveTextEditor(updateContext));
  updateContext(window.activeTextEditor);
  function show(action) {
    if (['ask', 'explain', 'fix'].includes(action)) {
      const editor = window.activeTextEditor;
      const path = projectFile(editor);
      if (!path) return window.showInformationMessage('Open a file in the current Mindbase project first.');
      const { selection, document } = editor;
      pending = { mindbaseAction: 'selection', editor: { intent: action, path,
        text: document.getText(selection), from: selection.start.line + 1, to: selection.end.line + 1 } };
    } else if (action !== 'open') pending = typeof action === 'string' ? { mindbaseAction: action } : action;
    if (panel) {
      panel.reveal();
      flush();
      return;
    }
    ready = false;
    panel = window.createWebviewPanel('mindbase', 'Mindbase', vscode.ViewColumn.Active,
      { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [] });
    panel.onDidDispose(() => { panel = undefined; });
    panel.webview.onDidReceiveMessage(async msg => {
      if (msg.type === 'sidebar') {
        rows.folders = msg.projects.map(p => ({ label: p.name, icon: p.id === msg.id ? 'folder-opened' : 'folder',
          target: { mindbaseAction: 'switchProject', id: p.id } }));
        rows.chats = msg.sessions.map(s => ({ label: s.title || 'Chat', icon: 'comment',
          description: s.status, target: { mindbaseAction: 'switchChat', key: s.key, id: msg.id } }));
        refresh.fire();
      }
      if (msg.type === 'ready') { ready = true; flush(); }
      if (msg.type === 'explorer') await commands.executeCommand('workbench.view.explorer');
      if (msg.type !== 'file') return;
      const root = workspace.workspaceFolders?.[0]?.uri;
      if (!root || typeof msg.path !== 'string' || /(^|[\\/])\.\.([\\/]|$)|:/.test(msg.path)) return;
      const uri = Uri.joinPath(root, msg.path.replaceAll('\\', '/'));
      const pos = new vscode.Position(Math.max(0, (msg.line || 1)-1), Math.max(0, (msg.col || 1)-1));
      await commands.executeCommand('vscode.open', uri, { preview: !!msg.preview, selection: new vscode.Range(pos,pos) });
    });
    panel.webview.html = `<!doctype html><style>body{padding:0}iframe{position:fixed;inset:0;width:100%;height:100%;border:none}</style>
      <iframe title="Mindbase" allow="clipboard-read; clipboard-write" src="${origin}/?workbench"></iframe>
      <script>
      const api = acquireVsCodeApi(), frame = document.querySelector('iframe');
      addEventListener('message', e => {
        if (e.source === frame.contentWindow && e.origin === '${origin}') api.postMessage(e.data);
        else if (e.data?.mindbaseAction) frame.contentWindow.postMessage(e.data, '${origin}');
      });
      </script>`;
  }
  function flush() {
    if (ready) panel.webview.postMessage({ mindbaseAction: 'context', path: lastPath });
    if (ready && pending) {
      panel.webview.postMessage(pending);
      pending = undefined;
    }
  }
  for (const { command } of context.extension.packageJSON.contributes.commands)
    context.subscriptions.push(commands.registerCommand(command, () => show(command.split('.')[1])));
  const button = window.createStatusBarItem(vscode.StatusBarAlignment.Left, 1000);
  button.command = 'mindbase.open';
  button.text = '$(comment-discussion) Mindbase';
  button.show();
  context.subscriptions.push(button);
  show('open');
};
