import { createRoot } from 'react-dom/client';
import '@vscode/codicons/dist/codicon.css';
import '@xterm/xterm/css/xterm.css';
import './styles/tokens.css';
import './styles/controls.css';
import './styles/workbench.css';
import './styles/chat.css';
import './styles/legacy.css';
import './styles/themes.css';
import { StoreProvider } from './lib/store.jsx';
import App from './App.jsx';

createRoot(document.getElementById('root')).render(
  <StoreProvider>
    <App />
  </StoreProvider>,
);
