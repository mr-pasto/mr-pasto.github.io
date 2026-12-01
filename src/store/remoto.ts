/**
 * Conexão com o banco (Supabase, schema "mrpasto") — mesmo modelo do Mr. Control:
 * o app só chama funções (RPC) que conferem a sessão; nenhuma tabela é acessada direto.
 */
import type { Colecao, Dados } from '../domain/types';

declare global {
  interface Window {
    MRP_CFG?: { url?: string; chave?: string };
  }
}

export const BANCO = (() => {
  const c = typeof window !== 'undefined' ? window.MRP_CFG : undefined;
  const url = (c?.url ?? '').trim().replace(/\/+$/, '').replace(/\/rest\/v1$/, '');
  const chave = (c?.chave ?? '').trim();
  return { url, chave, ativo: !!url && !!chave };
})();

export type Papel = 'adm' | 'tecnico' | 'capataz' | 'equipe';

export interface Sessao {
  token: string;
  papel: Papel;
  nome: string | null;
  usuario?: string;
  fazendas: { id: string; nome: string }[];
  lembrar?: boolean;
}

export const nomePapel = (p: Papel) => ({ adm: 'Administrador', tecnico: 'Técnico', capataz: 'Capataz', equipe: 'Equipe da fazenda' })[p];

/** Coleções que capataz e equipe da fazenda podem gravar (igual à regra do banco). */
export const COLECOES_DE_CAMPO: Colecao[] = ['fornecimentos', 'pesagens', 'pesagensAnimais', 'animais', 'alocacoesAnimais', 'ajustes', 'ocupacoes', 'logsLotes', 'avaliacoes', 'movEstoque', 'batidas', 'eventos'];
export const podeGravar = (papel: Papel | null, c: Colecao | 'config') =>
  papel === null || papel === 'adm' || papel === 'tecnico' || (c !== 'config' && COLECOES_DE_CAMPO.includes(c));

export class ErroAPI extends Error {
  constructor(msg: string, public cod: string) { super(msg); }
}

const ERROS: Record<string, string> = {
  codigo_invalido: 'Código da fazenda inválido: use letras minúsculas, números e hífen (ex.: santa-rita).',
  nome_obrigatorio: 'Informe o nome.',
  senha_curta: 'A senha da fazenda precisa ter pelo menos 6 caracteres.',
  senha_repetida: 'Essa senha já é usada por outra fazenda. Escolha outra.',
  senha_equipe_obrigatoria: 'Informe a senha da equipe da fazenda.',
  usuario_invalido_formato: 'O usuário deve ser nome.sobrenome (minúsculas e números, sem acento e sem espaço).',
  usuario_repetido: 'Esse usuário já existe.',
  senha_curta_pessoa: 'A senha precisa ter pelo menos 8 caracteres (capataz: 6).',
  senha_obrigatoria: 'Informe a senha inicial.',
  ultimo_adm: 'É preciso ter pelo menos um administrador ativo.',
  senha_atual_errada: 'A senha atual não confere.',
  papel_invalido: 'Papel inválido.',
  lote_invalido: 'Envio inválido.',
  registro_invalido: 'Registro inválido.',
  registro_grande: 'Um registro está grande demais.',
  anexo_grande: 'Arquivo grande demais (máximo 4 MB).',
  anexos_cheio: 'O espaço de anexos desta fazenda (300 MB) acabou. Exclua anexos antigos.',
  anexo_nao_encontrado: 'O anexo não foi encontrado no servidor.',
};

export async function rpc<T = unknown>(fn: string, body: Record<string, unknown>): Promise<T> {
  if (!BANCO.ativo) throw new ErroAPI('App sem banco configurado (config.js).', 'config');
  const h: Record<string, string> = { 'Content-Type': 'application/json', apikey: BANCO.chave, 'Content-Profile': 'mrpasto', 'Accept-Profile': 'mrpasto' };
  if (BANCO.chave.startsWith('eyJ')) h.Authorization = `Bearer ${BANCO.chave}`;
  let r: Response;
  try {
    r = await fetch(`${BANCO.url}/rest/v1/rpc/${fn}`, { method: 'POST', headers: h, body: JSON.stringify(body) });
  } catch {
    throw new ErroAPI('Sem conexão com a internet.', 'offline');
  }
  const txt = await r.text();
  let j: { message?: string; msg?: string; code?: string } | null = null;
  try { j = txt ? JSON.parse(txt) : null; } catch { /* resposta não-JSON */ }
  if (!r.ok) {
    const m = j?.message || j?.msg || txt || `erro ${r.status}`;
    if (/sessao_expirada/.test(m)) throw new ErroAPI('Sua sessão expirou. Entre de novo.', 'sessao');
    if (/sem_permissao/.test(m)) throw new ErroAPI('Sem permissão para isso. Fale com o técnico ou administrador.', 'permissao');
    if (j?.code === 'PGRST202' || j?.code === 'PGRST106') throw new ErroAPI('O banco ainda não tem o Mr. Pasto instalado: rode supabase/01_mr_pasto.sql (veja o README).', 'banco_antigo');
    for (const k of Object.keys(ERROS).sort((a, b) => b.length - a.length)) if (m.includes(k)) throw new ErroAPI(ERROS[k]!, k);
    if (r.status >= 500 || r.status === 0) throw new ErroAPI('O servidor não respondeu. Tente de novo.', 'offline');
    throw new ErroAPI(`Erro no servidor: ${m}`, 'servidor');
  }
  return j as T;
}

/* ---------- sessão (localStorage se "lembrar", senão só nesta aba) ---------- */
const K = 'mrpasto-';
export const LS = {
  get<T>(k: string): T | null { try { const v = localStorage.getItem(K + k); return v ? JSON.parse(v) : null; } catch { return null; } },
  set(k: string, v: unknown) { try { localStorage.setItem(K + k, JSON.stringify(v)); } catch { /* indisponível */ } },
  del(k: string) { try { localStorage.removeItem(K + k); } catch { /* indisponível */ } },
};
export const SESSAO = {
  get(): Sessao | null {
    const l = LS.get<Sessao>('sessao');
    if (l) return l;
    try { const v = sessionStorage.getItem(`${K}sessao`); return v ? JSON.parse(v) : null; } catch { return null; }
  },
  set(s: Sessao) {
    if (s.lembrar === false) { LS.del('sessao'); try { sessionStorage.setItem(`${K}sessao`, JSON.stringify(s)); } catch { /* */ } }
    else LS.set('sessao', s);
  },
  del() { LS.del('sessao'); try { sessionStorage.removeItem(`${K}sessao`); } catch { /* */ } },
};

/* ---------- cópia no aparelho (IndexedDB: cabe muito mais que o localStorage) ---------- */
export const IDB = (() => {
  const mem: Record<string, unknown> = {};
  let dbp: Promise<IDBDatabase> | null = null;
  const db = () => (dbp ??= new Promise((ok, err) => {
    try {
      const q = indexedDB.open('mrpasto', 1);
      q.onupgradeneeded = () => q.result.createObjectStore('kv');
      q.onsuccess = () => ok(q.result);
      q.onerror = () => err(q.error);
    } catch (e) { err(e); }
  }));
  const tx = async <T>(modo: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest | void): Promise<T | undefined> => {
    const d = await db();
    return new Promise((ok, err) => {
      const t = d.transaction('kv', modo);
      const r = f(t.objectStore('kv'));
      t.oncomplete = () => ok(r ? (r.result as T) : undefined);
      t.onerror = () => err(t.error);
    });
  };
  return {
    async get<T>(k: string): Promise<T | undefined> { try { return await tx<T>('readonly', (s) => s.get(k)); } catch { return mem[k] as T | undefined; } },
    async set(k: string, v: unknown) { mem[k] = v; try { await tx('readwrite', (s) => { s.put(v, k); }); } catch { /* segue em memória */ } },
    async limpar() { for (const k in mem) delete mem[k]; try { await tx('readwrite', (s) => { s.clear(); }); } catch { /* */ } },
  };
})();

/* ---------- conversão registros ↔ Dados ---------- */
export interface Registro { c: string; id: string; d: unknown; x?: boolean }

export const COLECOES: Colecao[] = [
  'pastos', 'avaliacoes', 'lotes', 'ajustes', 'pesagens', 'ocupacoes', 'alimentos', 'suplementos', 'logsSuplementos', 'fornecimentos',
  'logsLotes', 'animais', 'alocacoesAnimais', 'pesagensAnimais', 'itensEstoque', 'movEstoque', 'batidas', 'planejamentos', 'eventos', 'cenarios',
];

/** Marcas do que veio do servidor: o detector de mudanças locais ignora esses objetos. */
export interface Marcas {
  objetos: WeakSet<object>;
  excluidos: Set<string>;
}

export function marcarTudo(d: Dados, m: Marcas) {
  m.objetos.add(d.fazenda);
  m.objetos.add(d.parametros);
  for (const c of COLECOES) for (const x of d[c] as object[]) m.objetos.add(x);
}

/** Aplica registros vindos do banco sobre os dados (substitui/inclui/exclui por id). Pode rodar mais de uma vez sem efeito colateral. */
export function aplicarRegistros(d: Dados, regs: Registro[], ignorar: Set<string>, marcas: Marcas): Dados {
  if (regs.length === 0) return d;
  const n: Dados = { ...d };
  const mapas = new Map<string, Map<string, unknown>>();
  for (const r of regs) {
    const chave = `${r.c}|${r.id}`;
    if (ignorar.has(chave)) continue; // mudança local ainda não enviada vence
    if (r.c === 'config') {
      if (r.x || !r.d) continue;
      if (r.id === 'fazenda') { n.fazenda = r.d as Dados['fazenda']; marcas.objetos.add(n.fazenda); }
      if (r.id === 'parametros') { n.parametros = { ...n.parametros, ...(r.d as Dados['parametros']) }; marcas.objetos.add(n.parametros); }
      continue;
    }
    if (!COLECOES.includes(r.c as Colecao)) continue;
    let m = mapas.get(r.c);
    if (!m) {
      m = new Map((n[r.c as Colecao] as { id: string }[]).map((x) => [x.id, x]));
      mapas.set(r.c, m);
    }
    if (r.x) {
      if (m.delete(r.id)) marcas.excluidos.add(chave);
    } else {
      m.set(r.id, r.d);
      if (r.d && typeof r.d === 'object') marcas.objetos.add(r.d);
    }
  }
  for (const [c, m] of mapas) (n as unknown as Record<string, unknown[]>)[c] = [...m.values()];
  return n;
}

/** Diferença entre duas versões dos dados (comparação por referência — atualizações são imutáveis). */
export function diferencas(a: Dados, b: Dados): Registro[] {
  const out: Registro[] = [];
  if (a.fazenda !== b.fazenda) out.push({ c: 'config', id: 'fazenda', d: b.fazenda });
  if (a.parametros !== b.parametros) out.push({ c: 'config', id: 'parametros', d: b.parametros });
  for (const c of COLECOES) {
    const la = a[c] as { id: string }[];
    const lb = b[c] as { id: string }[];
    if (la === lb) continue;
    const ma = new Map(la.map((x) => [x.id, x]));
    const ids = new Set<string>();
    for (const x of lb) {
      ids.add(x.id);
      if (ma.get(x.id) !== x) out.push({ c, id: x.id, d: x });
    }
    for (const x of la) if (!ids.has(x.id)) out.push({ c, id: x.id, d: null, x: true });
  }
  return out;
}
