import { connectDesktop } from './desktop.js';

connectDesktop().then(() => import('./main.jsx')).catch(error => {
  document.getElementById('root').textContent = error.message;
});
