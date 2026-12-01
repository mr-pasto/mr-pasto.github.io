import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { avisar } from '../ui/kit';
import { aplicarRegistros, COLECOES, diferencas, ErroAPI, IDB, marcarTudo, podeGravar, rpc, type Marcas, type Papel, type Registro } from './remoto';
import type { Colecao, Dados, Parametros } from '../domain/types';
import { dadosDemo, dadosVazios, PARAMETROS_PADRAO } from './demo';

/**
 * Persistência atrás de uma interface: localStorage no modo local; no modo com banco, a sincronização abaixo
 * sem mexer nas telas. Para multiusuário de verdade, troque esta implementação por
 * uma que fale com um backend com autenticação (nunca guarde senhas no navegador).
 */
export interface Repositorio {
  carregar(): Dados | null;
  salvar(d: Dados): void;
}

const CHAVE = 'mrpasto:v1';
export const VERSAO_ATUAL = 3;

export const repositorioLocal: Repositorio = {
  carregar() {
    try {
      const raw = localStorage.getItem(CHAVE);
      return raw ? migrar(JSON.parse(raw)) : null;
    } catch {
      return null;
    }
  },
  salvar(d) {
    try {
      localStorage.setItem(CHAVE, JSON.stringify(d));
    } catch {
      /* armazenamento indisponível (aba anônima, cota cheia) — segue em memória */
    }
  },
};

/** Migrações de esquema: cada versão nova ganha um passo aqui. */
export function migrar(raw: unknown): Dados {
  const d = raw as Partial<Dados>;
  if (!d || typeof d !== 'object' || !Array.isArray(d.lotes)) throw new Error('Arquivo não parece um backup do Mr. Pasto.');
  const base = dadosVazios();
  const out = {
    ...base,
    ...d,
    parametros: { ...PARAMETROS_PADRAO, ...(d.parametros ?? {}) },
    versao: VERSAO_ATUAL,
  } as Dados;
  // v1 → v2: banco de alimentos, misturas formuladas e log das estratégias
  out.alimentos = (d.alimentos ?? []).map((a) => ({ ...a, precos: a.precos ?? [], nutrientes: a.nutrientes ?? {} }));
  out.logsSuplementos = d.logsSuplementos ?? [];
  out.suplementos = (d.suplementos ?? []).map((s) => ({
    ...s,
    modo: s.modo ?? 'comercial',
    ingredientes: s.ingredientes ?? [],
    fornecidoEmSacos: s.fornecidoEmSacos ?? true,
    ativo: s.ativo ?? true,
  }));
  // v2 → v3: pastos com vários capins, água, cocho e piquetes; lotes com estratégia e dados comerciais
  out.pastos = (d.pastos ?? []).map((p) => {
    const antigo = p as typeof p & { capim?: string };
    return {
      ...p,
      fazenda: p.fazenda ?? out.fazenda.nome,
      capins: p.capins ?? (antigo.capim ? [{ nome: antigo.capim, proporcao: 100 }] : []),
      tipoAgua: p.tipoAgua ?? 'bebedouro',
      metrosCocho: p.metrosCocho ?? 0,
      piquetes: p.piquetes ?? [],
    };
  });
  out.lotes = (d.lotes ?? []).map((l) => ({ ...l, estrategias: l.estrategias ?? [] }));
  for (const k of ['logsLotes', 'animais', 'alocacoesAnimais', 'pesagensAnimais', 'itensEstoque', 'movEstoque', 'batidas', 'planejamentos', 'eventos', 'cenarios'] as const) {
    (out as unknown as Record<string, unknown[]>)[k] = (d[k] as unknown[] | undefined) ?? [];
  }
  return out;
}

export const novoId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

type Item<C extends Colecao> = Dados[C][number];

export interface StatusSync {
  modo: 'local' | 'remoto';
  pronto: boolean;
  pendentes: number;
  sincronizando: boolean;
  ultimaSync: Date | null;
  erro: string | null;
}

interface Store {
  dados: Dados;
  status: StatusSync;
  papel: Papel | null;
  /** O usuário pode gravar nesta coleção? (equipe e capataz só lançam dados de campo) */
  pode(c: Colecao | 'config'): boolean;
  sincronizar(): void;
  upsert<C extends Colecao>(c: C, item: Item<C>): void;
  /** Grava muitos registros de uma vez (importações): uma única atualização de estado. */
  upsertVarios(lotes: { [C in Colecao]?: Item<C>[] }): void;
  remover(c: Colecao, id: string): void;
  setParametros(p: Partial<Parametros>): void;
  setFazenda(f: Dados['fazenda']): void;
  substituir(d: Dados): void;
  /** Conexão para anexos (null = modo local). */
  conexao: { fazendaId: string; token: string } | null;
}

const Ctx = createContext<Store | null>(null);

export interface ConexaoRemota {
  fazendaId: string;
  fazendaNome: string;
  token: string;
  papel: Papel;
  onSessaoExpirada: () => void;
}

const LOTE_ENVIO = 500;

export function StoreProvider({ children, repo = repositorioLocal, remoto }: { children: ReactNode; repo?: Repositorio; remoto?: ConexaoRemota }) {
  const [dados, setDados] = useState<Dados>(() => (remoto ? dadosVazios() : repo.carregar() ?? dadosDemo()));
  const [status, setStatus] = useState<StatusSync>({ modo: remoto ? 'remoto' : 'local', pronto: !remoto, pendentes: 0, sincronizando: false, ultimaSync: null, erro: null });
  const papel = remoto?.papel ?? null;

  // ---- sincronização com o banco ----
  // "visto": última versão já comparada; mudanças locais = diferença entre ela e a atual,
  // tirando o que veio do servidor (marcado). Nada disso roda dentro de atualizador de estado.
  const visto = useRef<Dados>(dados);
  const atual = useRef<Dados>(dados);
  const marcas = useRef<Marcas>({ objetos: new WeakSet(), excluidos: new Set() });
  const pend = useRef(new Map<string, Registro>());
  const versao = useRef(0);
  const enviando = useRef(false);
  const puxando = useRef<Promise<void> | null>(null);
  const timerEnvio = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timerCache = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cacheKey = remoto ? `faz:${remoto.fazendaId}` : '';
  atual.current = dados;
  const remotoRef = useRef(remoto);
  remotoRef.current = remoto;

  const atualizaStatus = useCallback((p: Partial<StatusSync>) => setStatus((s) => ({ ...s, ...p, pendentes: pend.current.size })), []);

  const salvarCache = useCallback(() => {
    if (!remotoRef.current) return;
    if (timerCache.current) clearTimeout(timerCache.current);
    timerCache.current = setTimeout(() => {
      IDB.set(cacheKey, { dados: atual.current, versao: versao.current, pendentes: [...pend.current.entries()] });
    }, 1200);
  }, [cacheKey]);

  const tratarErro = useCallback((e: unknown) => {
    const err = e instanceof ErroAPI ? e : new ErroAPI(String(e), 'servidor');
    if (err.cod === 'sessao') remotoRef.current?.onSessaoExpirada();
    atualizaStatus({ sincronizando: false, erro: err.cod === 'offline' ? 'Sem conexão — os lançamentos ficam guardados no aparelho e são enviados quando a internet voltar.' : err.message });
    return err;
  }, [atualizaStatus]);

  const puxar = useCallback(async (tudo = false): Promise<void> => {
    const rm = remotoRef.current;
    if (!rm) return;
    if (puxando.current && !tudo) return puxando.current; // um download por vez
    const tarefa = (async () => {
      try {
        atualizaStatus({ sincronizando: true });
        if (tudo) versao.current = 0;
        const primeira = versao.current === 0;
        let mais = true;
        const recebidos: Registro[] = [];
        let desde = versao.current;
        while (mais) {
          const r = await rpc<{ registros: Registro[]; versao: number; mais: boolean }>('carregar', { p_token: rm.token, p_fazenda: rm.fazendaId, p_desde: desde });
          recebidos.push(...r.registros);
          desde = r.versao;
          mais = r.mais;
        }
        versao.current = desde;
        const ignorar = new Set(pend.current.keys());
        const mk = marcas.current;
        setDados((prev) => {
          const partida = tudo ? { ...dadosVazios(), fazenda: { nome: rm.fazendaNome, cidade: '' } } : prev;
          if (tudo) {
            marcarTudo(partida, mk);
            // o que some ao recarregar do zero é exclusão vinda do servidor, não do usuário
            for (const c of COLECOES) for (const x of prev[c] as { id: string }[]) mk.excluidos.add(`${c}|${x.id}`);
          }
          let n = aplicarRegistros(partida, recebidos, ignorar, mk);
          if (primeira) { n = migrar(n); marcarTudo(n, mk); }
          return n;
        });
        atualizaStatus({ sincronizando: false, ultimaSync: new Date(), erro: null, pronto: true });
        salvarCache();
      } catch (e) {
        tratarErro(e);
        atualizaStatus({ pronto: true });
      } finally {
        puxando.current = null;
      }
    })();
    puxando.current = tarefa;
    return tarefa;
  }, [atualizaStatus, salvarCache, tratarErro]);

  const enviar = useCallback(async () => {
    const rm = remotoRef.current;
    if (!rm || enviando.current || pend.current.size === 0) return;
    enviando.current = true;
    atualizaStatus({ sincronizando: true });
    try {
      while (pend.current.size > 0) {
        const lote = [...pend.current.entries()].slice(0, LOTE_ENVIO);
        await rpc('salvar', { p_token: rm.token, p_fazenda: rm.fazendaId, p_mudancas: lote.map(([, r]) => r) });
        for (const [k, r] of lote) if (pend.current.get(k) === r) pend.current.delete(k); // só tira se não mudou de novo
        salvarCache();
      }
      atualizaStatus({ sincronizando: false, ultimaSync: new Date(), erro: null });
    } catch (e) {
      const err = tratarErro(e);
      if (err.cod === 'permissao') {
        // Mudança recusada pelo banco: descarta a fila e volta à versão do servidor
        pend.current.clear();
        enviando.current = false;
        avisar(`${err.message} A alteração foi desfeita.`);
        await puxar(true);
        return;
      }
      if (err.cod === 'offline') {
        if (timerEnvio.current) clearTimeout(timerEnvio.current);
        timerEnvio.current = setTimeout(() => void enviar(), 20_000);
      }
    } finally {
      enviando.current = false;
    }
  }, [atualizaStatus, salvarCache, tratarErro, puxar]);

  // Abre a fazenda: cópia do aparelho na hora, depois a versão do banco
  useEffect(() => {
    const rm = remotoRef.current;
    if (!rm) return;
    let vivo = true;
    (async () => {
      const cache = await IDB.get<{ dados: Dados; versao: number; pendentes: [string, Registro][] }>(cacheKey);
      if (!vivo) return;
      const d = cache ? migrar(cache.dados) : { ...dadosVazios(), fazenda: { nome: rm.fazendaNome, cidade: '' } };
      marcarTudo(d, marcas.current);
      if (cache) {
        versao.current = cache.versao;
        pend.current = new Map(cache.pendentes);
      }
      setDados(d);
      if (cache) atualizaStatus({ pronto: true });
      await puxar();
      void enviar();
    })();
    const t = setInterval(() => { void enviar(); void puxar(); }, 60_000);
    const foco = () => { void enviar(); void puxar(); };
    window.addEventListener('focus', foco);
    window.addEventListener('online', foco);
    return () => { vivo = false; clearInterval(t); window.removeEventListener('focus', foco); window.removeEventListener('online', foco); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cacheKey]);

  // Cada alteração local vira mudança na fila (envio agrupado, meio segundo depois)
  useEffect(() => {
    if (!remotoRef.current) { repo.salvar(dados); return; }
    if (dados === visto.current) return;
    const mk = marcas.current;
    let novas = 0;
    for (const r of diferencas(visto.current, dados)) {
      const k = `${r.c}|${r.id}`;
      if (r.x ? mk.excluidos.delete(k) : r.d !== null && typeof r.d === 'object' && mk.objetos.has(r.d)) continue; // veio do servidor
      pend.current.set(k, r);
      novas++;
    }
    visto.current = dados;
    mk.excluidos.clear(); // exclusões do servidor já refletidas nesta comparação
    atualizaStatus({});
    salvarCache();
    if (novas > 0) {
      if (timerEnvio.current) clearTimeout(timerEnvio.current);
      timerEnvio.current = setTimeout(() => void enviar(), 500);
    }
  }, [dados, repo, atualizaStatus, salvarCache, enviar]);

  const pode = useCallback((c: Colecao | 'config') => podeGravar(papel, c), [papel]);
  const bloquear = useCallback((c: Colecao | 'config') => {
    if (podeGravar(papel, c)) return false;
    avisar('Seu acesso permite lançamentos de campo (salga, pesagens, curral, movimentações, estoque e agenda). Cadastros e alterações de estratégia são feitos pelo técnico ou administrador.');
    return true;
  }, [papel]);

  const upsert = useCallback(<C extends Colecao>(c: C, item: Item<C>) => {
    if (bloquear(c)) return;
    setDados((d) => {
      const lista = d[c] as Item<C>[];
      const i = lista.findIndex((x) => x.id === item.id);
      const nova = i >= 0 ? lista.map((x, k) => (k === i ? item : x)) : [...lista, item];
      return { ...d, [c]: nova };
    });
  }, [bloquear]);

  const upsertVarios = useCallback((lotes: { [C in Colecao]?: Item<C>[] }) => {
    const cols = (Object.keys(lotes) as Colecao[]).filter((c) => (lotes[c]?.length ?? 0) > 0);
    if (cols.some((c) => bloquear(c))) return;
    setDados((d) => {
      const n = { ...d } as Dados;
      for (const c of cols) {
        const novos = lotes[c] as { id: string }[];
        const porId = new Map(novos.map((x) => [x.id, x]));
        const lista = (d[c] as { id: string }[]).map((x) => { const y = porId.get(x.id); if (y) porId.delete(x.id); return y ?? x; });
        (n as unknown as Record<string, unknown>)[c] = [...lista, ...porId.values()];
      }
      return n;
    });
  }, [bloquear]);

  // Exclusão em cascata: nada de registros órfãos apontando para IDs que não existem.
  const remover = useCallback((c: Colecao, id: string) => {
    if (bloquear(c)) return;
    setDados((d) => {
      const n: Dados = { ...d, [c]: (d[c] as { id: string }[]).filter((x) => x.id !== id) };
      if (c === 'lotes') {
        n.pesagens = d.pesagens.filter((x) => x.loteId !== id);
        n.ajustes = d.ajustes.filter((x) => x.loteId !== id);
        n.ocupacoes = d.ocupacoes.filter((x) => x.loteId !== id);
        n.logsLotes = d.logsLotes.filter((x) => x.loteId !== id);
        n.alocacoesAnimais = d.alocacoesAnimais.filter((x) => x.loteId !== id);
        n.planejamentos = d.planejamentos.filter((x) => x.loteId !== id);
        n.eventos = d.eventos.filter((x) => x.loteId !== id);
      }
      if (c === 'animais') {
        n.alocacoesAnimais = d.alocacoesAnimais.filter((x) => x.animalId !== id);
        n.pesagensAnimais = d.pesagensAnimais.filter((x) => x.animalId !== id);
      }
      if (c === 'itensEstoque') n.movEstoque = d.movEstoque.filter((x) => x.itemId !== id);
      // O item de estoque continua (com o extrato), só deixa de estar ligado ao alimento/produto excluído.
      if (c === 'alimentos' && d.itensEstoque.some((x) => x.alimentoId === id))
        n.itensEstoque = d.itensEstoque.map((x) => (x.alimentoId === id ? { ...x, alimentoId: undefined } : x));
      if (c === 'suplementos' && d.itensEstoque.some((x) => x.suplementoId === id))
        n.itensEstoque = d.itensEstoque.map((x) => (x.suplementoId === id ? { ...x, suplementoId: undefined } : x));
      if (c === 'fornecimentos' || c === 'batidas') {
        const tipo = c === 'fornecimentos' ? 'fornecimento' : 'batida';
        n.movEstoque = d.movEstoque.filter((x) => !(x.origem?.tipo === tipo && x.origem.id === id));
      }
      if (c === 'pastos') {
        n.avaliacoes = d.avaliacoes.filter((x) => x.pastoId !== id);
        const fornRemovidos = new Set(d.fornecimentos.filter((x) => x.pastoId === id).map((x) => x.id));
        n.fornecimentos = d.fornecimentos.filter((x) => x.pastoId !== id);
        n.movEstoque = d.movEstoque.filter((x) => !(x.origem?.tipo === 'fornecimento' && fornRemovidos.has(x.origem.id)));
        n.ocupacoes = d.ocupacoes.filter((x) => x.pastoId !== id);
      }
      if (c === 'suplementos') {
        n.fornecimentos = d.fornecimentos.filter((x) => x.suplementoId !== id);
        n.logsSuplementos = d.logsSuplementos.filter((x) => x.suplementoId !== id);
      }
      return n;
    });
  }, [bloquear]);

  const value = useMemo<Store>(
    () => ({
      dados,
      status,
      papel,
      pode,
      sincronizar: () => { void enviar(); void puxar(); },
      upsert,
      upsertVarios,
      remover,
      setParametros: (p) => { if (!bloquear('config')) setDados((d) => ({ ...d, parametros: { ...d.parametros, ...p } })); },
      setFazenda: (f) => { if (!bloquear('config')) setDados((d) => ({ ...d, fazenda: f })); },
      substituir: (nd) => { if (!bloquear('config')) setDados(nd); },
      conexao: remoto ? { fazendaId: remoto.fazendaId, token: remoto.token } : null,
    }),
    [dados, status, papel, pode, upsert, upsertVarios, remover, bloquear, enviar, puxar, remoto?.fazendaId, remoto?.token],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore fora do StoreProvider');
  return s;
}
