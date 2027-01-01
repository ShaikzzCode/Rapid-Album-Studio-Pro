import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { SplitImagesWindow } from './components/SplitImagesWindow.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

const isSplitImages =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('split') === 'images';

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary title="RapidAlbum Studio encountered an error">
    {isSplitImages ? <SplitImagesWindow /> : <App />}
  </ErrorBoundary>
);
