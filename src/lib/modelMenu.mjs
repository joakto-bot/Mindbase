// The chat's model menu: the project's models grouped by provider, in the order of the providers list.
// Plain JS (no JSX) so server/modelmenu.test.mjs can test it.
const provOf = (e) => e.provider || 'subscription';
const nice = (m) => (/^(opus|sonnet|haiku|fable|default)$/.test(m) ? m[0].toUpperCase() + m.slice(1) : m);

// -> [{ provider: { id, name, kind }, models: [{ provider, model, label }] }]
export function modelMenuSections(projectModels, providers) {
  const pm = projectModels || [];
  return (providers || [])
    .map((p) => ({
      provider: { id: p.id, name: p.name, kind: p.kind },
      models: pm.filter((m) => provOf(m) === p.id).map((m) => ({ provider: p.id, model: m.model, label: nice(m.model) })),
    }))
    .filter((s) => s.models.length);
}
