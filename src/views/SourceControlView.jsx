// Source control: git status of the project and two-way GitHub sync.
import { useWB } from '../workbench/wb.jsx';
import { IconBtn } from '../workbench/parts.jsx';
import GitPanel from '../components/GitPanel.jsx';

export default function SourceControlView() {
  const wb = useWB();
  return (
    <>
      <div className="pane-title">
        Source Control
        <span className="actions">{wb.projectId && <IconBtn icon="sync" title="Sync with GitHub" onClick={() => wb.runCommand('git.sync')} />}</span>
      </div>
      <div className="pane-body">
        {wb.project ? (
          <div style={{ padding: '4px 12px 16px 20px' }}>
            <GitPanel project={wb.project} compact />
          </div>
        ) : (
          <div className="view-empty">Open a project to manage its repository.</div>
        )}
      </div>
    </>
  );
}
