import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { Portao, SemFazenda } from './auth/Auth';
import { Fazendas } from './features/Acesso';
import { ConfirmHost, ProtecaoErro } from './ui/kit';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ProtecaoErro>
      <Portao semFazenda={<SemFazenda admin={<Fazendas />} />}>
        <App />
      </Portao>
    </ProtecaoErro>
    <ConfirmHost />
  </StrictMode>,
);

// Funcionamento sem internet (só no app publicado, não no modo de desenvolvimento).
sessionStorage.removeItem('mrpasto-recarregou'); // abriu bem: libera nova recarga automática no futuro
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
