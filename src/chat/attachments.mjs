export const fileHeader = 'Files I am referring to (read them as needed):';

export function messageParts(value) {
  const text = value || '';
  const start = text.lastIndexOf(fileHeader + '\n- ');
  if (start < 0 || (start && !text.slice(0, start).endsWith('\n\n'))) return { text, files: [] };
  const tail = text.slice(start + fileHeader.length);
  const list = tail.match(/^(?:\n- [^\n]+)+/)?.[0];
  if (!list) return { text, files: [] };
  const rest = tail.slice(list.length);
  if (rest && !rest.startsWith('\n\nSelected code from ')) return { text, files: [] };
  return { text: (text.slice(0, start).trimEnd() + rest).trimStart(), files: list.slice(3).split('\n- ') };
}
