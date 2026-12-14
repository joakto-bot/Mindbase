const list = document.querySelector('#tools');
const errorBox = document.getElementById('error');
const summary = document.querySelector('#summary');

async function call(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: body ? { 'content-type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = res.status === 204 ? null : await res.json();
  if (!res.ok) throw new Error(data?.error || `Request failed (${res.status})`);
  return data;
}

function showError(err) {
  errorBox.textContent = err ? err.message : '';
  errorBox.hidden = !err;
}

function el(tag, props = {}, ...kids) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
}

function row(tool) {
  const status = tool.lentTo ? `Out with ${tool.lentTo}` : 'Available';
  const li = el('li', { className: tool.lentTo ? 'out' : '' },
    el('div', { className: 'info' },
      el('strong', { textContent: tool.name }),
      el('span', { className: 'meta', textContent: [tool.category, status].filter(Boolean).join(' · ') }),
      tool.notes ? el('span', { className: 'notes', textContent: tool.notes }) : ''),
  );
  const actions = el('div', { className: 'actions' });
  if (tool.lentTo) {
    actions.append(el('button', { textContent: 'Returned', onclick: () => act(() => call('POST', `/api/tools/${tool.id}/return`)) }));
  } else {
    const member = el('input', { placeholder: 'Member name', ariaLabel: `Lend ${tool.name} to` });
    actions.append(member, el('button', { textContent: 'Lend', onclick: () => act(() => call('POST', `/api/tools/${tool.id}/lend`, { member: member.value })) }));
  }
  actions.append(
    el('button', { textContent: 'Rename', className: 'quiet', onclick: () => {
      const name = prompt('New name', tool.name);
      if (name !== null) act(() => call('PUT', `/api/tools/${tool.id}`, { name }));
    } }),
    el('button', { textContent: 'Delete', className: 'quiet', onclick: () => {
      if (confirm(`Delete ${tool.name}?`)) act(() => call('DELETE', `/api/tools/${tool.id}`));
    } }),
  );
  li.append(actions);
  return li;
}

async function load() {
  const tools = await call('GET', '/api/tools');
  const out = tools.filter((t) => t.lentTo).length;
  summary.textContent = `${tools.length} tools, ${out} out on loan`;
  list.replaceChildren(...tools.map(row));
}

async function act(fn) {
  try { await fn(); showError(null); } catch (err) { showError(err); }
  await load().catch(showError);
}

document.querySelector('#add').addEventListener('submit', (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  if (!(form instanceof HTMLFormElement)) return;
  const body = Object.fromEntries(new FormData(form));
  act(async () => { await call('POST', '/api/tools', body); form.reset(); });
});

load().catch(showError);
