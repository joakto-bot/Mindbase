const vscode = require('vscode');
const { commands, window, workspace, Uri } = vscode;

exports.activate = context => {
  const origin = process.env.MINDBASE_WORKBENCH_URL;
  if (!origin) return;
  const host = process.env.MINDBASE_SEARCH_HOST;
  if (host) commands.executeCommand('setContext', 'mindbase.rustActive', true);
  async function searchProject(input) {
    if (!host) return;
    const run = require('node:util').promisify(require('node:child_process').execFile);
    const root = workspace.workspaceFolders?.[0]?.uri;
    if (!root) return window.showInformationMessage('Open a folder first.');
    const query = typeof input === 'string' ? input : await window.showInputBox({ prompt: 'Find exact text in project files' });
    if (!query) return;
    try {
      const { stdout } = await run(host, ['search', root.fsPath, query], { windowsHide: true, timeout: 30000 });
      const results = stdout.split(/\r?\n/).filter(Boolean).map(row => {
        const [path, line, column, preview] = JSON.parse(row);
        return { label: path + ':' + (line + 1), description: preview, path, line, column };
      });
      if (!results.length) return window.showInformationMessage('No matches in searchable files.');
      const hit = await window.showQuickPick(results, { matchOnDescription: true, title: 'Search results (up to 200)' });
      if (!hit) return;
      const start = new vscode.Position(hit.line, hit.column);
      await window.showTextDocument(Uri.joinPath(root, ...hit.path.split(/[\\/]/)), {
        selection: new vscode.Range(start, start.translate(0, query.length))
      });
    } catch {
      window.showErrorMessage('Project search failed or timed out.');
    }
  }
  let panel, ready, pending, lastPath;
  const rows = { tools: [], folders: [], projectChats: [], quickChats: [], library: [
    { label: 'Plugin Catalog', icon: 'library', target: 'catalog' },
    { label: 'Import Skills', icon: 'cloud-download', target: 'skills' },
    { label: 'Marketplace Sources', icon: 'repo', target: 'sources' },
    { label: 'AI Settings', icon: 'gear', target: 'aiSettings' },
  ], plugins: [], skills: [], addons: [] };
  const libraryLinks = rows.library;
  const refresh = new vscode.EventEmitter();
  context.subscriptions.push(refresh, commands.registerCommand('mindbase.navigate', data => show(data)));
  for (const id of Object.keys(rows)) {
    const tree = window.createTreeView('mindbase.' + id, { treeDataProvider: {
      onDidChangeTreeData: refresh.event,
      getChildren: row => row ? row.children || [] : rows[id],
      getTreeItem(row) {
        const item = new vscode.TreeItem(row.label, !row.children ? vscode.TreeItemCollapsibleState.None :
          row.priority ? vscode.TreeItemCollapsibleState.Expanded : vscode.TreeItemCollapsibleState.Collapsed);
        if (row.uid) item.id = row.uid;
        else if (row.children) item.id = 'group:' + row.label;
        if (row.chat) item.contextValue = row.chat.status === 'ended' ? 'mindbase.chat' : 'mindbase.liveChat';
        item.iconPath = new vscode.ThemeIcon(row.icon);
        item.description = row.description;
        item.tooltip = row.tooltip;
        if (row.toggle) item.contextValue = row.toggle.enabled ? 'mindbase.on' : 'mindbase.off';
        if (row.target) item.command = { command: 'mindbase.navigate', title: row.label, arguments: [row.target] };
        return item;
      }
    } });
    context.subscriptions.push(tree);
    if (['library', 'plugins', 'skills', 'addons'].includes(id)) {
      context.subscriptions.push(tree.onDidChangeVisibility(({ visible }) => {
        if (visible && ready) panel?.webview.postMessage({ mindbaseAction: 'refreshLibrary' });
      }));
    }
  }
  const icons = { chat: 'comment-discussion', memory: 'circuit-board', designer: 'symbol-color',
    plan: 'checklist', automations: 'watch', catalog: 'extensions', research: 'search',
    loop: 'sync', multi: 'organization', settings: 'gear', projects: 'folder-opened' };
  for (const { command, title } of context.extension.packageJSON.contributes.commands) {
    const target = command.split('.')[1];
    if (icons[target]) rows.tools.push({ target, label: title, icon: icons[target] });
  }
  const shortcuts = rows.tools.slice();
  function updateTools(msg) {
    const groups = new Map();
    function add(category, label, mindbaseAction, id, icon) {
      if (!groups.has(category)) groups.set(category, []);
      groups.get(category).push({ label, icon, target: { mindbaseAction, id } });
    }
    for (const t of msg.editors || []) add('Open Mindbase Views', t.title, 'editor', t.id, 'window');
    for (const c of msg.commands) add(c.category || 'General', c.title, 'command', c.id, 'run');
    for (const v of msg.views) add('Extension Views', v.title, 'view', v.key, 'layout-sidebar-left');
    for (const p of msg.panels) add('Extension Panels', p.title, 'panel', p.key, 'layout-panel');
    rows.tools = [...shortcuts, ...Array.from(groups, ([label, children]) => ({ label, children, icon: 'folder' }))];
    refresh.fire();
  }
  async function pickTool() {
    const items = rows.tools.flatMap(row => row.children
      ? row.children.map(child => ({ label: child.label, description: row.label, target: child.target }))
      : [{ label: row.label, target: row.target }]);
    if (host) items.unshift({ label: 'Search Project in Rust', target: 'rustSearch' });
    const choice = await window.showQuickPick(items, { title: 'Mindbase', placeHolder: 'Search all Mindbase tools', matchOnDescription: true });
    if (choice?.target === 'rustSearch') return searchProject();
    if (choice) show(choice.target);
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
      if (msg.type === 'library') {
        rows.library = [msg.project
          ? { label: msg.project, icon: 'folder-opened', description: 'Configure', target: { mindbaseAction: 'command', id: 'project.plugins' } }
          : { label: 'Open Project', icon: 'folder-opened', target: 'projects' }, ...libraryLinks];
        for (const id of ['plugins', 'skills', 'addons']) rows[id] = msg[id];
        refresh.fire();
      }
      if (msg.type === 'tools') updateTools(msg);
      if (msg.type === 'sidebar') {
        const waiting = msg.sessions.filter(s => s.status === 'permission').length;
        const running = msg.sessions.filter(s => s.status === 'running').length;
        button.text = '$(layers) Mindbase' + (waiting ? '  $(bell) ' + waiting + ' waiting' : running ? '  $(sync~spin) ' + running + ' running' : '');
        rows.folders = msg.projects.map(p => ({ label: p.name, icon: p.id === msg.id ? 'folder-opened' : 'folder',
          target: { mindbaseAction: 'switchProject', id: p.id } }));
        const project = msg.id !== 'quick';
        void commands.executeCommand('setContext', 'mindbase.hasProject', project);
        rows.projectChats = chatRows(project ? msg.sessions : [], msg.id, 'newProjectChat');
        rows.quickChats = chatRows(project ? msg.quick || [] : msg.sessions, 'quick', 'newQuickChat');
        refresh.fire();
      }
      if (msg.type === 'ready') { ready = true; flush(); }
      if (msg.type === 'explorer') await commands.executeCommand('workbench.view.explorer');
      if (host && msg.type === 'rustSearch' && typeof msg.query === 'string')
        return commands.executeCommand('mindbase.rustSearch', msg.query);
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
  function chatRows(sessions, id, create) {
    if (!sessions.length) return [{ label: id === 'quick' ? 'New Quick Chat' : 'New Project Chat',
      icon: 'add', target: id === 'quick' ? { mindbaseAction: 'command', id: 'claude.quickChat' } : create }];
    const nodes = new Map(sessions.map(s => [s.key, {
      uid: id + ':' + s.key, label: s.title || 'Chat', chat: s,
      icon: s.status === 'permission' ? 'bell' : s.status === 'running' ? 'sync~spin' : s.parent ? 'robot' : s.active ? 'comment-discussion' : 'comment',
      description: [s.active && 'Current', s.parent && 'Agent', s.status === 'permission' ? 'Waiting for you' : s.status === 'running' ? 'Working' : s.status === 'waiting' ? 'Paused' : '',
        s.turns && s.turns + (s.turns === 1 ? ' turn' : ' turns')].filter(Boolean).join(' · '),
      target: { mindbaseAction: 'switchChat', id, key: s.key }
    }]));
    const roots = [];
    for (const node of nodes.values()) {
      const parent = nodes.get(node.chat.parent);
      if (parent) (parent.children ||= []).push(node);
      else roots.push(node);
    }
    function summarize(node) {
      const children = node.children || [];
      const s = node.chat;
      node.priority = s.active ? 4 : ({ permission: 3, running: 2, waiting: 1 }[s.status] || 0);
      let total = 0, working = 0, waiting = 0;
      for (const child of children) {
        const stats = summarize(child);
        total += stats.total;
        working += stats.working;
        waiting += stats.waiting;
        node.priority = Math.max(node.priority, child.priority);
      }
      children.sort((a, b) => b.priority - a.priority || a.chat.lane - b.chat.lane);
      if (total) node.description = [total + (total === 1 ? ' agent' : ' agents'), working && working + ' working',
        waiting && waiting + ' need input', node.description].filter(Boolean).join(' · ');
      node.tooltip = [node.label, node.description].filter(Boolean).join('\n');
      return { total: total + 1, working: working + Number(s.status === 'running'), waiting: waiting + Number(s.status === 'permission') };
    }
    roots.forEach(summarize);
    return roots.sort((a, b) => b.priority - a.priority);
  }
  const actions = {
    'mindbase.rustSearch': searchProject,
    'mindbase.allTools': pickTool,
    'mindbase.chatGrid': () => show({ mindbaseAction: 'chatGrid' }),
    'mindbase.newQuickChat': () => show({ mindbaseAction: 'command', id: 'claude.quickChat' }),
    'mindbase.findChat': async () => {
      const flatten = list => list.flatMap(row => row.chat ? [row, ...flatten(row.children || [])] : []);
      const options = flatten([...rows.projectChats, ...rows.quickChats]).map(row => ({
        label: row.label, description: row.target.id === 'quick' ? 'Quick Chats' : 'Project Chats', target: row.target
      }));
      const selected = await window.showQuickPick(options, { placeHolder: 'Search chats' });
      if (selected) show(selected.target);
    },
    'mindbase.chatEditor': row => show({ ...row.target, mindbaseAction: 'chatEditor', title: row.label }),
    'mindbase.stopChat': row => show({ ...row.target, mindbaseAction: 'stopChat' }),
    'mindbase.renameChat': async row => {
      const title = await window.showInputBox({ prompt: 'Rename chat', value: row.label });
      if (title?.trim()) show({ ...row.target, mindbaseAction: 'renameChat', title: title.trim() });
    }
  };
  for (const { command } of context.extension.packageJSON.contributes.commands)
    context.subscriptions.push(commands.registerCommand(command, actions[command] || (
      ['mindbase.enableItem', 'mindbase.disableItem'].includes(command)
        ? row => row?.toggle && show({ mindbaseAction: 'toggleLibrary', ...row.toggle })
        : () => show(command.split('.')[1]))));
  const menuKeys = new Set(Object.values(require('./menus.json')).flat().filter(Boolean).map(entry => entry[1]));
  for (const id of menuKeys) {
    if (!id.startsWith('@')) context.subscriptions.push(commands.registerCommand('mindbase.menu.' + id,
      () => show({ mindbaseAction: 'command', id })));
  }
  const button = window.createStatusBarItem(vscode.StatusBarAlignment.Left, 1000);
  button.command = 'mindbase.allTools';
  button.tooltip = 'Search all Mindbase tools';
  button.text = '$(layers) Mindbase';
  button.show();
  context.subscriptions.push(button);
  void commands.executeCommand('workbench.action.closeAuxiliaryBar');
  show('open');
  commands.executeCommand('mindbase.tools.focus', { preserveFocus: true });
};
