import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';

export function useNativeLibrary(wb, loaded, toast) {
  const [inventory, setInventory] = useState(null);
  const [revision, refresh] = useState(0);
  const saving = useRef(false);
  const { project: p, extensions, projectId } = wb;
  useEffect(() => {
    if (!loaded || !window.mbDesktop?.native) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const [plugins, skills] = await Promise.all([api.get('/api/plugins'), api.get('/api/skills')]);
        if (active) setInventory({ plugins: plugins.filter(x => x.installed), skills });
      } catch (error) {
        if (active) toast(error.message, 'error');
      }
    }, 120);
    return () => { active = false; clearTimeout(timer); };
  }, [loaded, revision]);

  useEffect(() => {
    if (!inventory || (p && p.id !== projectId)) return;
    const cfg = p?.config;
    const target = cfg ? { mindbaseAction: 'command', id: 'project.plugins' } : 'projects';
    function row(x, kind, id, enabled, icon) {
      const tokens = x.tokens ?? x.details?.tokens;
      return { label: x.name, icon: enabled ? 'check' : icon, target,
        description: cfg ? (enabled ? 'On' : 'Off') : '',
        tooltip: [x.name, x.description, tokens && '≈ ' + tokens + ' tokens'].filter(Boolean).join('\n'),
        toggle: cfg && { projectId, kind, id, enabled } };
    }
    const order = (a, b) => Number(!!b.toggle?.enabled) - Number(!!a.toggle?.enabled) || a.label.localeCompare(b.label);
    window.mbDesktop.native({ type: 'library', project: p?.name,
      plugins: inventory.plugins.map(x => row(x, 'plugins', x.id, !!cfg?.plugins?.[x.id], 'plug')).sort(order),
      skills: [
        ...inventory.skills.global.map(x => ({ label: x.name, icon: 'globe', description: 'Always on', tooltip: x.description })),
        ...inventory.skills.library.map(x => row(x, 'skills', x.folder, !!cfg?.skills?.includes(x.folder), 'book')).sort(order)
      ],
      addons: extensions.map(x => ({
        label: x.name, icon: x.problems.length ? 'warning' : 'extensions',
        description: x.enabled ? x.version : 'Disabled', tooltip: x.problems[0] || x.description,
        target: { mindbaseAction: 'addon', id: x.id }
      }))
    });
  }, [inventory, p, projectId, extensions]);

  useEffect(() => {
    if (!loaded || !window.mbDesktop?.native) return;
    const reload = () => refresh(n => n + 1);
    async function handle(e) {
      if (e.source !== parent) return;
      const { mindbaseAction, kind, id, enabled } = e.data || {};
      if (mindbaseAction === 'refreshLibrary') return reload();
      if (mindbaseAction !== 'toggleLibrary' || !p || p.id !== projectId || projectId !== e.data.projectId || saving.current) return;
      const { plugins = {}, skills = [] } = p.config;
      let patch;
      if (kind === 'plugins' && inventory?.plugins.some(x => x.id === id) && !!plugins[id] === enabled)
        patch = { plugins: { ...plugins, [id]: !enabled } };
      if (kind === 'skills' && inventory?.skills.library.some(x => x.folder === id) && skills.includes(id) === enabled)
        patch = { skills: enabled ? skills.filter(x => x !== id) : [...skills, id] };
      if (!patch) return;
      saving.current = true;
      try {
        await api.put('/api/projects/' + projectId + '/config', patch);
        await wb.reloadProject();
      } catch (error) {
        toast(error.message, 'error');
      } finally {
        saving.current = false;
      }
    }
    window.addEventListener('message', handle);
    window.addEventListener('libraryChanged', reload);
    return () => {
      window.removeEventListener('message', handle);
      window.removeEventListener('libraryChanged', reload);
    };
  }, [loaded, inventory, p, projectId, wb.reloadProject, toast]);
}
