import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import 'katex/dist/katex.min.css';
import './styles/borv-tokens.css';
import App from './App';
import { installEmojiDisplayGuard } from './utils/emoji';

const LazyAdminApp = lazy(() => import('./admin/AdminApp'));
const isAdminRoute = /^\/(?:bi\/)?admin(?:\/|$)/.test(window.location.pathname);
installEmojiDisplayGuard(document.body);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {isAdminRoute ? (
      <Suspense
        fallback={
          <div className="min-h-screen w-full flex items-center justify-center text-[14px] font-semibold" style={{ background: '#EEF2F9', color: '#4B5263' }}>
            正在加载管理后台…
          </div>
        }
      >
        <LazyAdminApp />
      </Suspense>
    ) : (
      <App />
    )}
  </StrictMode>
);
