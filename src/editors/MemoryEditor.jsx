// Memory editor tab: the project memory with all its visualisations; tab.input.view picks the start view.
import MemoryView from '../components/MemoryView.jsx';

export default function MemoryEditor({ project, tab }) {
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <MemoryView project={project} initialView={tab.input?.view} />
    </div>
  );
}
