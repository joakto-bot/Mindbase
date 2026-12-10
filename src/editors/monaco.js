// Monaco (the editor of VS Code) with its language workers and Mindbase themes matching Dark/Light Modern.
import * as monaco from 'monaco-editor';
import { themeById } from '../lib/themes.js';
import EditorWorker from 'monaco-editor/editor/editor.worker.js?worker';
import JsonWorker from 'monaco-editor/language/json/json.worker.js?worker';
import CssWorker from 'monaco-editor/language/css/css.worker.js?worker';
import HtmlWorker from 'monaco-editor/language/html/html.worker.js?worker';
import TsWorker from 'monaco-editor/language/typescript/ts.worker.js?worker';

self.MonacoEnvironment = {
  getWorker(_, label) {
    if (label === 'json') return new JsonWorker();
    if (label === 'css' || label === 'scss' || label === 'less') return new CssWorker();
    if (label === 'html' || label === 'handlebars' || label === 'razor') return new HtmlWorker();
    if (label === 'typescript' || label === 'javascript') return new TsWorker();
    return new EditorWorker();
  },
};

monaco.editor.defineTheme('mb-dark', {
  base: 'vs-dark',
  inherit: true,
  rules: [],
  colors: {
    'editor.background': '#1f1f1f',
    'editor.foreground': '#cccccc',
    'editorLineNumber.foreground': '#6e7681',
    'editorLineNumber.activeForeground': '#cccccc',
    'editor.lineHighlightBorder': '#282828',
    'editorGutter.background': '#1f1f1f',
    'editorWidget.background': '#202020',
    'editorWidget.border': '#313131',
    'editorIndentGuide.background1': '#404040',
    'editorStickyScroll.background': '#1f1f1f',
    'minimap.background': '#1f1f1f',
    'scrollbarSlider.background': '#79797966',
    focusBorder: '#0078d4',
  },
});
monaco.editor.defineTheme('mb-light', {
  base: 'vs',
  inherit: true,
  rules: [],
  colors: {
    'editor.background': '#ffffff',
    'editor.foreground': '#3b3b3b',
    'editorLineNumber.foreground': '#6e7681',
    'editorLineNumber.activeForeground': '#171184',
    'editorWidget.background': '#f8f8f8',
    'editorWidget.border': '#e5e5e5',
    focusBorder: '#005fb8',
  },
});

// Plain JavaScript gets the same checks as in VS Code: syntax errors, not strict type errors.
monaco.languages.typescript?.javascriptDefaults?.setDiagnosticsOptions({ noSemanticValidation: true, noSyntaxValidation: false });
monaco.languages.typescript?.javascriptDefaults?.setCompilerOptions({ allowJs: true, allowNonTsExtensions: true, target: 99, jsx: 2, module: 99 });
monaco.languages.typescript?.typescriptDefaults?.setCompilerOptions({ allowNonTsExtensions: true, target: 99, jsx: 2, module: 99, moduleResolution: 2, esModuleInterop: true });
monaco.languages.typescript?.typescriptDefaults?.setDiagnosticsOptions({ noSemanticValidation: true });

// Styles other than Dark/Light Modern get an editor theme built from their CSS colours and syntax palette.
function styleTheme(id) {
  const t = themeById(id);
  const cs = getComputedStyle(document.documentElement);
  const v = (n) => cs.getPropertyValue(n).trim() || undefined;
  const x = t.syntax || {};
  const rules = [
    x.keyword && { token: 'keyword', foreground: x.keyword },
    x.string && { token: 'string', foreground: x.string },
    x.comment && { token: 'comment', foreground: x.comment, fontStyle: 'italic' },
    x.number && { token: 'number', foreground: x.number },
    x.type && { token: 'type', foreground: x.type },
    x.type && { token: 'tag', foreground: x.type },
    x.fn && { token: 'identifier.function', foreground: x.fn },
    x.keyword && { token: 'attribute.name', foreground: x.keyword },
    x.string && { token: 'attribute.value', foreground: x.string },
    x.variable && { token: 'identifier', foreground: x.variable },
    x.variable && { token: 'delimiter', foreground: x.variable },
  ].filter(Boolean);
  const name = `mb-style-${t.id}`;
  monaco.editor.defineTheme(name, {
    base: t.scheme === 'light' ? 'vs' : 'vs-dark',
    inherit: true,
    rules,
    colors: {
      'editor.background': v('--wb-bg'),
      'editor.foreground': v('--wb-fg'),
      'editorLineNumber.foreground': v('--wb-faint'),
      'editorLineNumber.activeForeground': v('--wb-fg-strong'),
      'editor.lineHighlightBorder': v('--wb-hover'),
      'editor.selectionBackground': v('--wb-select'),
      'editorCursor.foreground': v('--accent'),
      'editorGutter.background': v('--wb-bg'),
      'editorWidget.background': v('--wb-widget'),
      'editorWidget.border': v('--wb-widget-border'),
      'editorStickyScroll.background': v('--wb-bg'),
      'minimap.background': v('--wb-bg'),
      focusBorder: v('--focus'),
    },
  });
  return name;
}

export function syncTheme() {
  const root = document.documentElement;
  if (root.dataset.style) monaco.editor.setTheme(styleTheme(root.dataset.style));
  else monaco.editor.setTheme(root.dataset.theme === 'light' ? 'mb-light' : 'mb-dark');
}
new MutationObserver(syncTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-style'] });
syncTheme();

export default monaco;
