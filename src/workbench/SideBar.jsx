// Primary side bar: shows the view chosen in the activity bar.
import { useWB } from './wb.jsx';
import { BUILTIN_VIEWS } from './ActivityBar.jsx';
import ExplorerView from '../views/ExplorerView.jsx';
import SearchView from '../views/SearchView.jsx';
import SourceControlView from '../views/SourceControlView.jsx';
import ChatsView from '../views/ChatsView.jsx';
import MemorySideView from '../views/MemorySideView.jsx';
import ProjectsView from '../views/ProjectsView.jsx';
import AutomationsSideView from '../views/AutomationsSideView.jsx';
import ExtensionsView from '../views/ExtensionsView.jsx';
import WebviewHost from './Webview.jsx';

export default function SideBar({ onNewProject }) {
  const wb = useWB();
  const v = wb.layout.view;
  const builtin = BUILTIN_VIEWS.find((x) => x.id === v);
  const ext = !builtin && wb.contrib.activity.find((a) => a.key === v);

  if (ext) {
    return (
      <>
        <div className="pane-title">{ext.title}</div>
        <div className="pane-body">
          <WebviewHost key={ext.key} kind="view" ext={ext.ext} viewId={ext.id} url={ext.url} />
        </div>
      </>
    );
  }
  switch (builtin?.id || 'explorer') {
    case 'search':
      return <SearchView />;
    case 'scm':
      return <SourceControlView />;
    case 'chats':
      return <ChatsView />;
    case 'memory':
      return <MemorySideView />;
    case 'automations':
      return <AutomationsSideView />;
    case 'projects':
      return <ProjectsView onNewProject={onNewProject} />;
    case 'extensions':
      return <ExtensionsView />;
    default:
      return <ExplorerView onNewProject={onNewProject} />;
  }
}
