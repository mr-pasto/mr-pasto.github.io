import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { StoreProvider } from '../store/store';
import { BANCO, ErroAPI, IDB, LS, nomePapel, rpc, SESSAO, type Sessao } from '../store/remoto';
import { Button, Card, Erro, Field, Input, Modal } from '../ui/kit';

interface Auth {
  sessao: Sessao;
  fazendaId: string;
  trocarFazenda(id: string): void;
  sair(): void;
  trocarSenha(): void;
  atualizarFazendas(): Promise<void>;
}
const Ctx = createContext<Auth | null>(null);
/** null no modo local (app sem banco configurado). */
export const useAuth = () => useContext(Ctx);

/**
 * Porta de entrada: sem banco configurado, o app roda em modo local (dados no aparelho);
 * com banco, exige login — igual ao Mr. Control e ao Mr. Report.
 */
export function Portao({ children, semFazenda }: { children: ReactNode; semFazenda: ReactNode }) {
  const [sessao, setSessao] = useState<Sessao | null>(() => (BANCO.ativo ? SESSAO.get() : null));
  const [fazendaId, setFazendaId] = useState<string>(() => LS.get<string>('fazenda') ?? '');
  const [msgLogin, setMsgLogin] = useState<string | null>(null);
  const [senhaAberta, setSenhaAberta] = useState(false);

  const sessaoCaiu = useCallback(() => {
    SESSAO.del();
    setSessao(null);
    setMsgLogin('Sua sessão expirou ou o acesso mudou. Entre de novo.');
  }, []);

  const atualizarFazendas = useCallback(async () => {
    if (!sessao) return;
    try {
      const l = await rpc<Sessao['fazendas']>('minhas_fazendas', { p_token: sessao.token });
      const n = { ...sessao, fazendas: l };
      SESSAO.set(n);
      setSessao(n);
    } catch (e) {
      if (e instanceof ErroAPI && e.cod === 'sessao') sessaoCaiu();
    }
  }, [sessao, sessaoCaiu]);

  // Ao abrir, confere as fazendas liberadas (acesso dado ou retirado vale sem sair)
  useEffect(() => { void atualizarFazendas(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [sessao?.token]);

  if (!BANCO.ativo) return <StoreProvider>{children}</StoreProvider>;
  if (!sessao) return <Login msg={msgLogin} onEntrar={(s) => { setMsgLogin(null); SESSAO.set(s); setSessao(s); }} />;

  const fazenda = sessao.fazendas.find((f) => f.id === fazendaId) ?? sessao.fazendas[0];
  const auth: Auth = {
    sessao,
    fazendaId: fazenda?.id ?? '',
    trocarFazenda: (id) => { LS.set('fazenda', id); setFazendaId(id); },
    sair: async () => {
      const tok = sessao.token;
      SESSAO.del();
      setSessao(null);
      await IDB.limpar();
      rpc('sair', { p_token: tok }).catch(() => {});
    },
    trocarSenha: () => setSenhaAberta(true),
    atualizarFazendas,
  };

  return (
    <Ctx.Provider value={auth}>
      {fazenda ? (
        <StoreProvider key={fazenda.id} remoto={{ fazendaId: fazenda.id, fazendaNome: fazenda.nome, token: sessao.token, papel: sessao.papel, onSessaoExpirada: sessaoCaiu }}>
          {children}
        </StoreProvider>
      ) : (
        semFazenda
      )}
      {senhaAberta && <ModalSenha token={sessao.token} onClose={() => setSenhaAberta(false)} onSessao={sessaoCaiu} />}
    </Ctx.Provider>
  );
}

function Login({ msg, onEntrar }: { msg: string | null; onEntrar: (s: Sessao) => void }) {
  const [usuario, setUsuario] = useState(() => LS.get<string>('ultimo-usuario') ?? '');
  const [senha, setSenha] = useState('');
  const [lembrar, setLembrar] = useState(() => LS.get<boolean>('lembrar') !== false);
  const [erro, setErro] = useState<string | null>(msg);
  const [entrando, setEntrando] = useState(false);

  const entrar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!senha) return;
    const u = usuario.trim().toLowerCase();
    setEntrando(true);
    setErro(null);
    try {
      const r = await rpc<Sessao & { erro?: string }>(u ? 'entrar_usuario' : 'entrar', u ? { p_usuario: u, p_senha: senha, p_lembrar: lembrar } : { p_senha: senha, p_lembrar: lembrar });
      if (r.erro) throw new ErroAPI(r.erro === 'muitas_tentativas' ? 'Muitas tentativas erradas. Espere 15 minutos e tente de novo.' : u ? 'Usuário ou senha não reconhecidos.' : 'Senha não reconhecida.', 'senha');
      LS.set('lembrar', lembrar);
      if (lembrar && u) LS.set('ultimo-usuario', u);
      else LS.del('ultimo-usuario');
      onEntrar({ ...r, lembrar });
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setEntrando(false);
    }
  };

  return (
    <div className="grid min-h-screen place-items-center bg-creme px-4">
      <form onSubmit={entrar} className="surgir w-full max-w-sm rounded-[28px] border border-stone-200/70 bg-white p-7 shadow-xl shadow-pasto-900/5" autoComplete="on">
        <div className="mb-4 flex items-center gap-3">
          <img src="icone-192.png" alt="" className="h-12 w-12 rounded-2xl" />
          <div>
            <h1 className="text-2xl font-extrabold text-pasto-800">Mr. Pasto</h1>
            <p className="text-sm text-stone-500">Que bom ter você por aqui!</p>
          </div>
        </div>
        <p className="mb-4 text-sm text-stone-600">
          Capatazes, técnicos e administradores: usuário (nome.sobrenome) e senha própria.<br />
          Equipe da fazenda: deixe o usuário em branco e use a senha da fazenda.
        </p>
        <div className="space-y-3">
          <Field label="Usuário (opcional)"><Input value={usuario} onChange={(e) => setUsuario(e.target.value)} autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder="nome.sobrenome" autoFocus={!usuario} /></Field>
          <Field label="Senha"><Input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="current-password" required autoFocus={!!usuario} /></Field>
          <label className="flex items-center gap-2 text-sm text-stone-700">
            <input type="checkbox" checked={lembrar} onChange={(e) => setLembrar(e.target.checked)} /> Lembrar de mim <span className="text-xs text-stone-400">(fica conectado neste aparelho)</span>
          </label>
          <Button type="submit" className="w-full py-2.5" disabled={entrando}>{entrando ? 'Entrando…' : 'Entrar'}</Button>
          <Erro msg={erro} />
        </div>
      </form>
    </div>
  );
}

function ModalSenha({ token, onClose, onSessao }: { token: string; onClose: () => void; onSessao: () => void }) {
  const [atual, setAtual] = useState('');
  const [nova, setNova] = useState('');
  const [conf, setConf] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const salvar = async () => {
    if (nova !== conf) return setErro('A confirmação não confere com a nova senha.');
    try {
      await rpc('trocar_senha', { p_token: token, p_atual: atual, p_nova: nova });
      setOk(true);
      setErro(null);
    } catch (e) {
      if (e instanceof ErroAPI && e.cod === 'sessao') return onSessao();
      setErro((e as Error).message);
    }
  };
  return (
    <Modal open title="Trocar minha senha" onClose={onClose} footer={ok ? <Button onClick={onClose}>Fechar</Button> : <><Button variant="secundario" onClick={onClose}>Cancelar</Button><Button onClick={salvar}>Trocar senha</Button></>}>
      {ok ? <p className="text-sm text-pasto-700">Senha alterada. Os outros aparelhos foram desconectados.</p> : (
        <>
          <Field label="Senha atual"><Input type="password" value={atual} onChange={(e) => setAtual(e.target.value)} autoComplete="current-password" autoFocus /></Field>
          <Field label="Nova senha" hint="pelo menos 8 caracteres (capataz: 6)"><Input type="password" value={nova} onChange={(e) => setNova(e.target.value)} autoComplete="new-password" /></Field>
          <Field label="Repita a nova senha"><Input type="password" value={conf} onChange={(e) => setConf(e.target.value)} autoComplete="new-password" /></Field>
          <Erro msg={erro} />
        </>
      )}
    </Modal>
  );
}

/** Cartão com usuário, fazenda, sincronização e sair — vai no menu lateral e no "Mais" do celular. */
export function nomeDoUsuario(s: Sessao) {
  return `${s.nome || nomePapel(s.papel)} · ${nomePapel(s.papel)}`;
}

export function SemFazenda({ admin }: { admin: ReactNode }) {
  const auth = useAuth();
  if (!auth) return null;
  return (
    <div className="mx-auto max-w-4xl space-y-5 px-4 py-8">
      <Card title="Mr. Pasto" action={<Button variant="fantasma" onClick={auth.sair}>Sair</Button>}>
        <p className="text-sm text-stone-600">
          {auth.sessao.papel === 'adm'
            ? 'Nenhuma fazenda cadastrada ainda. Cadastre a primeira abaixo e ela aparece para você na hora.'
            : 'Nenhuma fazenda liberada para você ainda. Fale com o administrador.'}
        </p>
      </Card>
      {auth.sessao.papel === 'adm' && admin}
    </div>
  );
}
