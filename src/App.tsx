import { lazy, Suspense, useEffect, useState } from 'react';
import { fmtData, hoje as hojeFn } from './domain/datas';
import { Painel } from './features/Painel';
import { nomeDoUsuario, useAuth } from './auth/Auth';
import { useStore } from './store/store';
import { Carregando, cx, Modal, ProtecaoErro, Select } from './ui/kit';
import { ChevronDown } from 'lucide-react';
import { ICONES } from './ui/icones';

// Cada tela é carregada sob demanda: o primeiro carregamento fica leve no celular.
const carregar = <K extends string>(imp: () => Promise<Record<K, React.ComponentType<{ hoje: string }>>>, nome: K) =>
  lazy(() => imp().then((m) => ({ default: m[nome] })).catch(recarregarAposAtualizacao));

/**
 * Se o app ficou aberto enquanto uma versão nova foi publicada, os arquivos antigos das telas
 * deixam de existir. Em vez de quebrar, recarrega a página uma vez para pegar a versão nova.
 */
function recarregarAposAtualizacao(e: unknown): never {
  const k = 'mrpasto-recarregou';
  if (!sessionStorage.getItem(k)) {
    sessionStorage.setItem(k, '1');
    location.reload();
  }
  throw e;
}
const Lotes = carregar(() => import('./features/Lotes'), 'Lotes');
const Animais = carregar(() => import('./features/Animais'), 'Animais');
const Manejo = carregar(() => import('./features/Manejo'), 'Manejo');
const Pastos = carregar(() => import('./features/Pastos'), 'Pastos');
const Cocho = carregar(() => import('./features/Cocho'), 'Cocho');
const Misturas = carregar(() => import('./features/Misturas'), 'Misturas');
const Alimentos = carregar(() => import('./features/Misturas'), 'Alimentos');
const Misturador = carregar(() => import('./features/Misturador'), 'Misturador');
const Estoque = carregar(() => import('./features/Estoque'), 'Estoque');
const Planejamento = carregar(() => import('./features/Planejamento'), 'Planejamento');
const Simulador = carregar(() => import('./features/Simulador'), 'Simulador');
const Acesso = lazy(() => import('./features/Acesso').then((m) => ({ default: m.Acesso })).catch(recarregarAposAtualizacao));
const DadosTab = lazy(() => import('./features/DadosTab').then((m) => ({ default: m.DadosTab })).catch(recarregarAposAtualizacao));

export type Aba = 'painel' | 'lotes' | 'animais' | 'manejo' | 'pastos' | 'cocho' | 'alimentos' | 'misturas' | 'misturador' | 'estoque' | 'planejamento' | 'simulador' | 'dados' | 'acesso';

/** `celular: true` = aparece na barra inferior; as demais ficam no menu "Mais". */
const ABAS: { id: Aba; nome: string; desc: string; icone: React.ComponentType<{ className?: string; strokeWidth?: number }>; grupo: string; celular?: boolean }[] = [
  { id: 'painel', nome: 'Painel zootécnico', desc: 'Um resumo de como está o rebanho e o que precisa de atenção.', icone: ICONES.painel, grupo: 'Visão geral', celular: true },
  { id: 'lotes', nome: 'Lotes', desc: 'Seus lotes, pesagens, ganho de peso e projeções.', icone: ICONES.lotes, grupo: 'Rebanho', celular: true },
  { id: 'animais', nome: 'Gestão individual', desc: 'Cada animal com brinco, chip, peso e histórico.', icone: ICONES.animais, grupo: 'Rebanho' },
  { id: 'manejo', nome: 'Manejo e curral', desc: 'Movimentar, juntar e apartar lotes, e o trabalho de curral.', icone: ICONES.manejo, grupo: 'Rebanho' },
  { id: 'pastos', nome: 'Pastos', desc: 'Pastos, capim, lotação e dias de pastejo.', icone: ICONES.pastos, grupo: 'Nutrição', celular: true },
  { id: 'cocho', nome: 'Salga', desc: 'O que vai para o cocho e o consumo de cada lote.', icone: ICONES.cocho, grupo: 'Nutrição', celular: true },
  { id: 'alimentos', nome: 'Alimentos', desc: 'Ingredientes, composição e preços.', icone: ICONES.alimentos, grupo: 'Estoque e Logística' },
  { id: 'misturas', nome: 'Misturas e estratégias', desc: 'Receitas de suplemento e produtos comerciais.', icone: ICONES.misturas, grupo: 'Estoque e Logística' },
  { id: 'misturador', nome: 'Misturador', desc: 'Quanto colocar de cada ingrediente na batida.', icone: ICONES.misturador, grupo: 'Estoque e Logística' },
  { id: 'estoque', nome: 'Estoque', desc: 'Saldos, entradas, saídas e notas fiscais.', icone: ICONES.estoque, grupo: 'Estoque e Logística' },
  { id: 'planejamento', nome: 'Calendário e planejamento', desc: 'Calendário de manejo e planejamento do ano.', icone: ICONES.planejamento, grupo: 'Planejamento' },
  { id: 'simulador', nome: 'Simulador', desc: 'Teste cenários de compra, venda e suplementação.', icone: ICONES.simulador, grupo: 'Planejamento' },
  { id: 'dados', nome: 'Ajustes e backup', desc: 'Parâmetros da fazenda, estações e cópia de segurança.', icone: ICONES.dados, grupo: 'Fazenda' },
  { id: 'acesso', nome: 'Acesso: fazendas e pessoas', desc: 'Fazendas, pessoas e senhas de acesso.', icone: ICONES.acesso, grupo: 'Fazenda' },
];
/** Cor de cada seção do menu (ícones e título da tela). */
const COR_GRUPO: Record<string, string> = {
  'Visão geral': 'bg-pasto-100 text-pasto-700',
  Rebanho: 'bg-amber-100 text-amber-700',
  'Nutrição': 'bg-lime-100 text-lime-700',
  'Estoque e Logística': 'bg-sky-100 text-sky-700',
  Planejamento: 'bg-violet-100 text-violet-700',
  Fazenda: 'bg-stone-200/70 text-stone-600',
};
const cor = (g: string) => COR_GRUPO[g] ?? 'bg-stone-100 text-stone-600';

function saudacao(nome?: string) {
  const h = new Date().getHours();
  const oi = h < 5 ? 'Boa noite' : h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
  const primeiro = nome?.trim().split(/\s+/)[0];
  return primeiro ? `${oi}, ${primeiro}!` : `${oi}!`;
}

const curto = (a: (typeof ABAS)[number]) => (a.id === 'painel' ? 'Painel' : a.nome.split(' ')[0]!);

export default function App() {
  const { dados } = useStore();
  const auth = useAuth();
  // A aba "Acesso" só aparece para administrador (no modo local, sem banco, aparece com a explicação)
  const abas = ABAS.filter((a) => a.id !== 'acesso' || !auth || auth.sessao.papel === 'adm');
  const GRUPOS = [...new Set(abas.map((a) => a.grupo))];
  const [aba, setAba] = useState<Aba>(() => {
    const h = location.hash.slice(1) as Aba;
    return abas.some((a) => a.id === h) ? h : 'painel';
  });
  const [hoje, setHoje] = useState(hojeFn());
  const [mais, setMais] = useState(false);
  // Grupos do menu começam fechados; abre só o grupo da tela atual. Clicar no título abre/fecha.
  const [abertos, setAbertos] = useState<Set<string>>(() => new Set([abas.find((a) => a.id === aba)?.grupo ?? '']));
  const alternar = (g: string) => setAbertos((s) => { const n = new Set(s); if (n.has(g)) n.delete(g); else n.add(g); return n; });

  // Links com #aba (e o botão voltar) trocam de tela
  useEffect(() => {
    const f = () => { const h = location.hash.slice(1) as Aba; if (abas.some((x) => x.id === h)) setAba(h); };
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, [abas]);

  // Ao chegar numa tela por link ou pelo painel, o grupo dela abre no menu.
  useEffect(() => {
    const g = ABAS.find((a) => a.id === aba)?.grupo;
    if (g) setAbertos((s) => (s.has(g) ? s : new Set(s).add(g)));
  }, [aba]);

  useEffect(() => {
    history.replaceState(null, '', `#${aba}`);
    window.scrollTo({ top: 0 });
  }, [aba]);

  // Vira o dia sozinho se o app ficar aberto de um dia para o outro.
  useEffect(() => {
    const t = setInterval(() => setHoje(hojeFn()), 60_000);
    return () => clearInterval(t);
  }, []);

  const atual = abas.find((a) => a.id === aba) ?? abas[0]!;

  return (
    <div className="min-h-screen bg-creme text-stone-800">
      <AvisoSync />
      {/* Menu lateral (computador) */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-stone-200/60 bg-white lg:flex">
        <div className="flex items-center gap-2.5 px-4 py-4">
          <img src="icone-192.png" alt="" className="h-9 w-9 rounded-xl" />
          <div className="leading-tight">
            <div className="text-[17px] font-extrabold text-pasto-800">Mr. Pasto</div>
            <div className="text-xs text-stone-500">{dados.fazenda.nome}</div>
          </div>
        </div>
        <nav className="flex-1 overflow-y-auto px-2 pb-4" aria-label="Seções">
          {GRUPOS.map((g) => {
            const aberto = abertos.has(g);
            const temAtual = abas.some((a) => a.grupo === g && a.id === aba);
            return (
              <div key={g} className="mt-1">
                <button onClick={() => alternar(g)} aria-expanded={aberto}
                  className={cx('flex w-full items-center justify-between rounded-xl px-2 py-1.5 text-[11px] font-bold uppercase tracking-wider transition hover:bg-creme', temAtual && !aberto ? 'text-pasto-700' : 'text-stone-400')}>
                  {g}
                  <ChevronDown className={cx('h-3.5 w-3.5 transition-transform', aberto ? 'rotate-180' : '')} />
                </button>
                {aberto && abas.filter((a) => a.grupo === g).map((a) => (
                  <button key={a.id} onClick={() => setAba(a.id)} aria-current={aba === a.id ? 'page' : undefined}
                    className={cx('my-0.5 flex w-full items-center gap-2.5 rounded-2xl px-2 py-1.5 text-left text-sm transition', aba === a.id ? 'bg-pasto-50 font-bold text-pasto-800 ring-1 ring-pasto-100' : 'font-medium text-stone-600 hover:bg-creme')}>
                    <span className={cx('flex h-7 w-7 shrink-0 items-center justify-center rounded-xl', cor(g))}><a.icone className="h-4 w-4" strokeWidth={2} /></span>{a.nome}
                  </button>
                ))}
              </div>
            );
          })}
        </nav>
        <div className="border-t border-stone-100 px-3 py-3"><PainelUsuario hoje={hoje} /></div>
      </aside>

      <div className="pb-24 lg:pb-8 lg:pl-64">
        <header className="sticky top-0 z-20 border-b border-stone-200/60 bg-creme/90 backdrop-blur lg:hidden">
          <div className="mx-auto flex max-w-6xl items-center gap-2.5 px-4 py-3">
            <img src="icone-192.png" alt="" className="h-9 w-9 rounded-xl" />
            <div className="leading-tight">
              <div className="font-extrabold text-pasto-800">Mr. Pasto</div>
              <div className="text-xs text-stone-500">{dados.fazenda.nome}</div>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-6xl px-4 py-5 lg:py-7">
          <div key={aba} className="surgir mb-5 flex items-center gap-3">
            <span className={cx('flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl', cor(atual.grupo))}><atual.icone className="h-6 w-6" strokeWidth={2} /></span>
            <div className="min-w-0">
              <h1 className="text-xl font-extrabold leading-tight text-stone-800 sm:text-2xl">{aba === 'painel' ? saudacao(auth?.sessao.nome ?? undefined) : atual.nome}</h1>
              <p className="text-sm text-stone-500">{aba === 'painel' ? `${dados.fazenda.nome} · ${new Date(hoje + 'T12:00').toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}` : atual.desc}</p>
            </div>
          </div>
          <ProtecaoErro chave={aba}>
          <Suspense fallback={<Carregando />}>
            <div key={aba} className="surgir">
            {aba === 'painel' && <Painel hoje={hoje} irPara={setAba} />}
            {aba === 'lotes' && <Lotes hoje={hoje} />}
            {aba === 'animais' && <Animais hoje={hoje} />}
            {aba === 'manejo' && <Manejo hoje={hoje} />}
            {aba === 'pastos' && <Pastos hoje={hoje} />}
            {aba === 'cocho' && <Cocho hoje={hoje} />}
            {aba === 'alimentos' && <Alimentos hoje={hoje} />}
            {aba === 'misturas' && <Misturas hoje={hoje} />}
            {aba === 'misturador' && <Misturador hoje={hoje} />}
            {aba === 'estoque' && <Estoque hoje={hoje} />}
            {aba === 'planejamento' && <Planejamento hoje={hoje} />}
            {aba === 'simulador' && <Simulador hoje={hoje} />}
            {aba === 'dados' && <DadosTab />}
            {aba === 'acesso' && <Acesso />}
            </div>
          </Suspense>
          </ProtecaoErro>
        </main>
      </div>

      {/* Navegação inferior no celular — uso no campo, com uma mão. */}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-stone-200/60 bg-white/95 px-1 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden" aria-label="Seções">
        {abas.filter((a) => a.celular).map((a) => (
          <button key={a.id} onClick={() => setAba(a.id)} className={cx('flex flex-col items-center gap-0.5 py-1.5 text-[11px]', aba === a.id ? 'font-bold text-pasto-700' : 'font-medium text-stone-500')}>
            <span className={cx('flex h-7 w-12 items-center justify-center rounded-full transition', aba === a.id && 'bg-pasto-100')}><a.icone className="h-[21px] w-[21px]" strokeWidth={aba === a.id ? 2.2 : 1.8} /></span>
            {curto(a)}
          </button>
        ))}
        <button onClick={() => setMais(true)} className={cx('flex flex-col items-center gap-0.5 py-1.5 text-[11px]', !atual.celular ? 'font-bold text-pasto-700' : 'font-medium text-stone-500')}>
          <span className={cx('flex h-7 w-12 items-center justify-center rounded-full transition', !atual.celular && 'bg-pasto-100')}><ICONES.mais className="h-[21px] w-[21px]" strokeWidth={!atual.celular ? 2.2 : 1.8} /></span>
          Mais
        </button>
      </nav>
      <Modal open={mais} title="Seções" onClose={() => setMais(false)}>
        <div className="rounded-2xl bg-creme p-3"><PainelUsuario hoje={hoje} /></div>
        {GRUPOS.map((g) => {
          const aberto = abertos.has(g);
          return (
            <div key={g}>
              <button onClick={() => alternar(g)} aria-expanded={aberto} className="flex w-full items-center justify-between rounded-lg py-1.5 text-xs font-semibold uppercase tracking-wider text-stone-500">
                {g}
                <ChevronDown className={cx('h-4 w-4 transition-transform', aberto ? 'rotate-180' : '')} />
              </button>
              {aberto && (
                <div className="mt-1 grid grid-cols-2 gap-2">
                  {abas.filter((a) => a.grupo === g).map((a) => (
                    <button key={a.id} onClick={() => { setAba(a.id); setMais(false); }} className={cx('flex items-center gap-2 rounded-2xl border px-2.5 py-2 text-left text-sm', aba === a.id ? 'border-pasto-300 bg-pasto-50 font-bold text-pasto-800' : 'border-stone-200/80 font-medium text-stone-700')}>
                      <span className={cx('flex h-7 w-7 shrink-0 items-center justify-center rounded-xl', cor(g))}><a.icone className="h-4 w-4" strokeWidth={2} /></span>{a.nome}
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </Modal>
    </div>
  );
}

/** Usuário, fazenda, sincronização, trocar senha e sair. */
function PainelUsuario({ hoje }: { hoje: string }) {
  const auth = useAuth();
  const { status, sincronizar } = useStore();
  if (!auth) return <div className="text-xs text-stone-500">{fmtData(hoje)} · modo local (dados só neste aparelho)</div>;
  const { sessao } = auth;
  return (
    <div className="space-y-2 text-xs">
      {sessao.fazendas.length > 1 && (
        <Select value={auth.fazendaId} onChange={(e) => auth.trocarFazenda(e.target.value)} className="py-1.5 text-xs" aria-label="Fazenda">
          {sessao.fazendas.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
        </Select>
      )}
      <div className="font-medium text-stone-800">{nomeDoUsuario(sessao)}</div>
      <button onClick={sincronizar} className="flex items-center gap-1.5 text-left text-stone-500 hover:text-stone-800" title="Sincronizar agora">
        <span className={cx('h-2 w-2 shrink-0 rounded-full', status.erro ? 'bg-amber-500' : status.pendentes ? 'bg-sky-500' : 'bg-pasto-600', status.sincronizando && 'animate-pulse')} />
        {status.sincronizando ? 'Sincronizando…' : status.erro ? `Sem conexão${status.pendentes ? ` · ${status.pendentes} a enviar` : ''}` : status.pendentes ? `${status.pendentes} alteração(ões) a enviar` : status.ultimaSync ? `Sincronizado ${status.ultimaSync.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : 'Conectando…'}
      </button>
      <div className="flex gap-3">
        {sessao.papel !== 'equipe' && <button className="text-pasto-700 hover:underline" onClick={auth.trocarSenha}>Trocar senha</button>}
        <button className="text-stone-500 hover:text-red-700" onClick={auth.sair}>Sair</button>
      </div>
    </div>
  );
}

/** Faixa de aviso quando há erro de sincronização ou carregamento inicial. */
function AvisoSync() {
  const { status } = useStore();
  if (status.modo === 'local') return null;
  if (!status.pronto) return <div className="fixed inset-x-0 top-0 z-50 bg-sky-600 px-4 py-1.5 text-center text-xs text-white">Carregando os dados da fazenda…</div>;
  if (!status.erro) return null;
  return <div className="fixed inset-x-0 bottom-16 z-40 mx-auto w-fit max-w-[92vw] rounded-xl bg-amber-100 px-3 py-2 text-center text-xs text-amber-900 shadow lg:bottom-4">{status.erro}</div>;
}
