import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../auth/Auth';
import { ErroAPI, nomePapel, rpc, type Papel } from '../store/remoto';
import { Badge, Button, Card, Carregando, cx, Erro, Field, Input, Modal, Select, Tabela, Td, Vazio } from '../ui/kit';

interface FazendaAdm { id: string; nome: string; ativa: boolean; criada_em: string; n_registros: number; ultima_alteracao: string | null; pessoas: string[] }
interface PessoaAdm { id: number; nome: string; usuario: string; papel: Exclude<Papel, 'equipe'>; ativa: boolean; fazendas: string[] }
interface Evento { quando: string; autor: string; acao: string; detalhe: string | null }

/** Cadastro de fazendas e pessoas (só administrador) — mesmo modelo do Mr. Control. */
export function Acesso() {
  const auth = useAuth();
  const [sub, setSub] = useState<'fazendas' | 'pessoas' | 'registro'>('fazendas');
  if (!auth) return <Card title="Acesso"><p className="text-sm text-stone-600">O app está em modo local (sem banco configurado). O controle de acesso aparece quando o banco do Mr. Pasto estiver ligado no config.js.</p></Card>;
  return (
    <div className="space-y-5">
      <div className="inline-flex rounded-xl bg-stone-100 p-1 text-sm">
        {([['fazendas', 'Fazendas'], ['pessoas', 'Pessoas'], ['registro', 'Registro de atividades']] as const).map(([id, nome]) => (
          <button key={id} onClick={() => setSub(id)} className={cx('rounded-lg px-3 py-1.5 font-medium', sub === id ? 'bg-white text-pasto-800 shadow-sm' : 'text-stone-600')}>{nome}</button>
        ))}
      </div>
      {sub === 'fazendas' && <Fazendas />}
      {sub === 'pessoas' && <Pessoas />}
      {sub === 'registro' && <Registro />}
    </div>
  );
}

function useChamada() {
  const auth = useAuth()!;
  return useCallback(async <T,>(fn: string, body: Record<string, unknown> = {}) => {
    try {
      return await rpc<T>(fn, { p_token: auth.sessao.token, ...body });
    } catch (e) {
      if (e instanceof ErroAPI && e.cod === 'sessao') auth.sair();
      throw e;
    }
  }, [auth]);
}

export function Fazendas() {
  const chamar = useChamada();
  const auth = useAuth()!;
  const [lista, setLista] = useState<FazendaAdm[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [edit, setEdit] = useState<FazendaAdm | 'nova' | null>(null);
  const carregar = useCallback(() => chamar<FazendaAdm[]>('adm_listar_fazendas').then(setLista).catch((e) => setErro((e as Error).message)), [chamar]);
  useEffect(() => { void carregar(); }, [carregar]);
  return (
    <Card title="Fazendas" action={<Button onClick={() => setEdit('nova')}>+ Cadastrar fazenda</Button>}>
      <p className="mb-3 text-sm text-stone-600">Cada fazenda tem uma <strong>senha da equipe</strong>: quem entra só com ela faz os lançamentos de campo (salga, pesagens, curral, movimentação, estoque e agenda). Trocar essa senha desconecta a equipe na hora.</p>
      <Erro msg={erro} />
      {lista === null ? <Carregando /> : lista.length === 0 ? <Vazio>Nenhuma fazenda cadastrada.</Vazio> : (
        <Tabela cab={['Fazenda', 'Código', 'Pessoas com acesso', 'Registros', 'Última alteração', '']}>
          {lista.map((f) => (
            <tr key={f.id} className={cx(!f.ativa && 'opacity-60')}>
              <Td left><span className="font-medium">{f.nome}</span> {!f.ativa && <Badge>desativada</Badge>}</Td>
              <Td><code className="text-xs">{f.id}</code></Td>
              <Td>{f.pessoas.length ? f.pessoas.join(', ') : '—'}</Td>
              <Td>{f.n_registros.toLocaleString('pt-BR')}</Td>
              <Td>{f.ultima_alteracao ? new Date(f.ultima_alteracao).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—'}</Td>
              <Td><button className="text-xs font-medium text-pasto-700" onClick={() => setEdit(f)}>editar</button></Td>
            </tr>
          ))}
        </Tabela>
      )}
      {edit && <ModalFazenda fazenda={edit === 'nova' ? null : edit} onClose={() => setEdit(null)} onSalvo={async () => { setEdit(null); await carregar(); await auth.atualizarFazendas(); }} />}
    </Card>
  );
}

function ModalFazenda({ fazenda, onClose, onSalvo }: { fazenda: FazendaAdm | null; onClose: () => void; onSalvo: () => void }) {
  const chamar = useChamada();
  const [id, setId] = useState(fazenda?.id ?? '');
  const [nome, setNome] = useState(fazenda?.nome ?? '');
  const [senha, setSenha] = useState('');
  const [ativa, setAtiva] = useState(fazenda?.ativa ?? true);
  const [erro, setErro] = useState<string | null>(null);
  const sugerirCodigo = (n: string) => n.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/^fazenda\s+/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  const salvar = async () => {
    try {
      await chamar('adm_salvar_fazenda', { p_id: id.trim().toLowerCase(), p_nome: nome, p_senha: senha.trim() || null, p_ativa: ativa });
      onSalvo();
    } catch (e) { setErro((e as Error).message); }
  };
  return (
    <Modal open title={fazenda ? `Fazenda — ${fazenda.nome}` : 'Cadastrar fazenda'} onClose={onClose} footer={<><Button variant="secundario" onClick={onClose}>Cancelar</Button><Button onClick={salvar}>Salvar</Button></>}>
      <Field label="Nome da fazenda"><Input value={nome} onChange={(e) => { setNome(e.target.value); if (!fazenda) setId(sugerirCodigo(e.target.value)); }} autoFocus /></Field>
      <Field label="Código" hint="minúsculas, números e hífen — não muda depois"><Input value={id} onChange={(e) => setId(e.target.value)} disabled={!!fazenda} /></Field>
      <Field label={fazenda ? 'Nova senha da equipe (vazio = manter)' : 'Senha da equipe da fazenda'} hint="pelo menos 6 caracteres; diferente das outras fazendas"><Input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="new-password" /></Field>
      {fazenda && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={ativa} onChange={(e) => setAtiva(e.target.checked)} /> Fazenda ativa</label>}
      <Erro msg={erro} />
    </Modal>
  );
}

function Pessoas() {
  const chamar = useChamada();
  const [pessoas, setPessoas] = useState<PessoaAdm[] | null>(null);
  const [fazendas, setFazendas] = useState<FazendaAdm[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [edit, setEdit] = useState<PessoaAdm | 'nova' | null>(null);
  const carregar = useCallback(async () => {
    try {
      const [p, f] = await Promise.all([chamar<PessoaAdm[]>('adm_listar_pessoas'), chamar<FazendaAdm[]>('adm_listar_fazendas')]);
      setPessoas(p); setFazendas(f);
    } catch (e) { setErro((e as Error).message); }
  }, [chamar]);
  useEffect(() => { void carregar(); }, [carregar]);
  const nomeFaz = (id: string) => fazendas.find((f) => f.id === id)?.nome ?? id;
  return (
    <Card title="Pessoas" action={<Button onClick={() => setEdit('nova')}>+ Cadastrar pessoa</Button>}>
      <div className="mb-3 grid gap-2 text-sm text-stone-600 md:grid-cols-3">
        <p><strong>Administrador</strong>: todas as fazendas; cadastra fazendas e pessoas.</p>
        <p><strong>Técnico</strong>: só as fazendas marcadas; edita tudo nelas.</p>
        <p><strong>Capataz</strong>: só as fazendas marcadas; lançamentos de campo.</p>
      </div>
      <Erro msg={erro} />
      {pessoas === null ? <Carregando /> : pessoas.length === 0 ? <Vazio>Nenhuma pessoa cadastrada.</Vazio> : (
        <Tabela cab={['Nome', 'Usuário', 'Papel', 'Fazendas', '']}>
          {pessoas.map((p) => (
            <tr key={p.id} className={cx(!p.ativa && 'opacity-60')}>
              <Td left><span className="font-medium">{p.nome}</span> {!p.ativa && <Badge>desativada</Badge>}</Td>
              <Td><code className="text-xs">{p.usuario}</code></Td>
              <Td><Badge tom={p.papel === 'adm' ? 'azul' : p.papel === 'tecnico' ? 'verde' : 'cinza'}>{nomePapel(p.papel)}</Badge></Td>
              <Td>{p.papel === 'adm' ? 'todas' : p.fazendas.map(nomeFaz).join(', ') || '—'}</Td>
              <Td><button className="text-xs font-medium text-pasto-700" onClick={() => setEdit(p)}>editar</button></Td>
            </tr>
          ))}
        </Tabela>
      )}
      {edit && <ModalPessoa pessoa={edit === 'nova' ? null : edit} fazendas={fazendas} onClose={() => setEdit(null)} onSalvo={async () => { setEdit(null); await carregar(); }} />}
    </Card>
  );
}

function ModalPessoa({ pessoa, fazendas, onClose, onSalvo }: { pessoa: PessoaAdm | null; fazendas: FazendaAdm[]; onClose: () => void; onSalvo: () => void }) {
  const chamar = useChamada();
  const [nome, setNome] = useState(pessoa?.nome ?? '');
  const [usuario, setUsuario] = useState(pessoa?.usuario ?? '');
  const [senha, setSenha] = useState('');
  const [papel, setPapel] = useState<PessoaAdm['papel']>(pessoa?.papel ?? 'tecnico');
  const [ativa, setAtiva] = useState(pessoa?.ativa ?? true);
  const [faz, setFaz] = useState<string[]>(pessoa?.fazendas ?? []);
  const [erro, setErro] = useState<string | null>(null);
  const sugerir = (n: string) => {
    const p = n.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, '').trim().split(/\s+/).filter(Boolean);
    return p.length >= 2 ? `${p[0]}.${p[p.length - 1]}` : p[0] ?? '';
  };
  const salvar = async () => {
    try {
      await chamar('adm_salvar_pessoa', { p_id: pessoa?.id ?? null, p_nome: nome, p_usuario: usuario.trim().toLowerCase(), p_senha: senha || null, p_papel: papel, p_ativa: ativa, p_fazendas: papel === 'adm' ? null : faz });
      onSalvo();
    } catch (e) { setErro((e as Error).message); }
  };
  return (
    <Modal open title={pessoa ? `Pessoa — ${pessoa.nome}` : 'Cadastrar pessoa'} onClose={onClose} footer={<><Button variant="secundario" onClick={onClose}>Cancelar</Button><Button onClick={salvar}>Salvar</Button></>}>
      <Field label="Nome completo"><Input value={nome} onChange={(e) => { setNome(e.target.value); if (!pessoa) setUsuario(sugerir(e.target.value)); }} autoFocus /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Usuário (nome.sobrenome)"><Input value={usuario} onChange={(e) => setUsuario(e.target.value)} autoCapitalize="none" spellCheck={false} /></Field>
        <Field label="Papel">
          <Select value={papel} onChange={(e) => setPapel(e.target.value as PessoaAdm['papel'])}>
            <option value="tecnico">Técnico</option>
            <option value="capataz">Capataz</option>
            <option value="adm">Administrador</option>
          </Select>
        </Field>
      </div>
      <Field label={pessoa ? 'Nova senha (vazio = manter)' : 'Senha inicial'} hint="8+ caracteres (capataz: 6+). A pessoa pode trocar depois."><Input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="new-password" /></Field>
      {papel !== 'adm' && (
        <Field label="Fazendas liberadas">
          <div className="max-h-40 space-y-1 overflow-y-auto rounded-xl border border-stone-200 p-2 text-sm">
            {fazendas.length === 0 ? <span className="text-stone-500">Cadastre uma fazenda primeiro.</span> : fazendas.map((f) => (
              <label key={f.id} className="flex items-center gap-2"><input type="checkbox" checked={faz.includes(f.id)} onChange={(e) => setFaz(e.target.checked ? [...faz, f.id] : faz.filter((x) => x !== f.id))} />{f.nome}</label>
            ))}
          </div>
        </Field>
      )}
      {pessoa && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={ativa} onChange={(e) => setAtiva(e.target.checked)} /> Pessoa ativa (desativar desconecta na hora)</label>}
      <Erro msg={erro} />
    </Modal>
  );
}

function Registro() {
  const chamar = useChamada();
  const auth = useAuth()!;
  const [eventos, setEventos] = useState<Evento[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => { chamar<Evento[]>('registro_fazenda', { p_fazenda: auth.fazendaId }).then(setEventos).catch((e) => setErro((e as Error).message)); }, [chamar, auth.fazendaId]);
  return (
    <Card title="Registro de atividades (cadastros e acessos)">
      <Erro msg={erro} />
      {eventos === null ? <Carregando /> : eventos.length === 0 ? <Vazio>Nada registrado ainda.</Vazio> : (
        <ul className="divide-y divide-stone-100 text-sm">
          {eventos.map((e, i) => (
            <li key={i} className="flex justify-between gap-3 py-1.5">
              <span><strong className="font-medium">{e.autor}</strong> {e.acao}{e.detalhe ? `: ${e.detalhe}` : ''}</span>
              <span className="shrink-0 text-stone-500">{new Date(e.quando).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
