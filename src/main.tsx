import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { SplitImagesWindow } from './components/SplitImagesWindow.tsx';
import './index.css';

const isSplitImages =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('split') === 'images';

createRoot(document.getElementById('root')!).render(
  isSplitImages ? <SplitImagesWindow /> : <App />
);
