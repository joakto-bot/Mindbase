// Memory editor tab: the project memory with all its layouts; tab.input.view picks the layout, tab.input.note the
// note to open (from the side bar).
import MemoryView from '../components/MemoryView.jsx';

export default function MemoryEditor({ project, tab }) {
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <MemoryView project={project} initialView={tab.input?.view} initialNote={tab.input?.note} />
    </div>
  );
}
