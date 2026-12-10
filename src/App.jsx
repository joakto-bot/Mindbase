// Mindbase app root: the VS Code-style workbench around Claude Code.
import { useStore } from './lib/store.jsx';
import { WorkbenchProvider } from './workbench/wb.jsx';
import Workbench from './workbench/Workbench.jsx';

export default function App() {
  const { state } = useStore();
  if (!state.loaded) {
    return (
      <div className="boot" role="status">
        <img src="/favicon.svg" alt="" width={64} height={64} />
        <span>{state.connected ? 'Loading Mindbase…' : 'Starting Mindbase…'}</span>
      </div>
    );
  }
  return (
    <WorkbenchProvider>
      <Workbench />
    </WorkbenchProvider>
  );
}
