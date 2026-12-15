// Resolve Markdown destinations before sanitization strips Windows drive letters.
export function projectImageUrl(href, project) {
  if (!project?.dir || !href || href.startsWith('//') || href.startsWith('/raw/')) return href;
  let path;
  try {
    path = decodeURIComponent(href.split(/[?#]/, 1)[0]).replaceAll('\\', '/');
  } catch {
    return href;
  }
  path = path.replace(/^file:\/\/\/(?=[a-z]:\/)/i, '').replace(/^file:\/\//i, '');
  const root = project.dir.replaceAll('\\', '/').replace(/\/+$/, '') + '/';
  const windows = /^[a-z]:\//i.test(root);
  if (windows ? path.toLowerCase().startsWith(root.toLowerCase()) : path.startsWith(root)) {
    path = path.slice(root.length);
  } else if (/^(?:\/|[a-z][\w+.-]*:)/i.test(path)) return href;
  const parts = path.split('/').filter(part => part && part !== '.');
  if (!parts.length || parts.includes('..')) return '';
  return '/raw/' + encodeURIComponent(project.id) + '/' + parts.map(encodeURIComponent).join('/');
}
