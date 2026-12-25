import { Home } from './pages/Home';
import { CloudAccess } from './components/auth/CloudAccess';

export function App() {
  const mode = import.meta.env.VITE_APP_MODE;
  const explicitDevDemo = import.meta.env.DEV && (
    new URLSearchParams(window.location.search).get('simulator') === '1' ||
    new URLSearchParams(window.location.search).get('demo') === '1' ||
    new URLSearchParams(window.location.search).has('preview')
  );
  if (explicitDevDemo || mode === 'demo' || (import.meta.env.DEV && !mode)) return <Home />;
  if (mode === 'cloud') return <CloudAccess />;
  return <main className="private-access"><div className="private-access-inner"><h1>Setup required</h1><p>Invalid app mode. Contact the app owner.</p></div></main>;
}

