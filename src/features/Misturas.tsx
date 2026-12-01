import { Pencil, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { fmtData } from '../domain/datas';
import {
  CATEGORIAS_ALIMENTO, composicaoMistura, GRUPOS_NUTRIENTES, misturasQueUsam, msSuplemento, NUTRIENTES,
  precoAlimentoNaData, precoSuplemento,
} from '../domain/nutricao';
import type { Alimento, CategoriaAlimento, GmdSazonal, LogSuplemento, Nutrientes, Suplemento } from '../domain/types';
import { novoId, useStore } from '../store/store';
import { Badge, BotaoIcone, brl, Button, Card, confirmar, cx, Erro, Field, Input, Modal, num, NumInput, Select, Tabela, Td, validar, Vazio } from '../ui/kit';

const TIPOS: { id: Suplemento['tipo']; nome: string }[] = [
  { id: 'mineral', nome: 'Mineral' },
  { id: 'proteinado', nome: 'Proteinado' },
  { id: 'proteico-energetico', nome: 'Proteico-energético' },
  { id: 'racao', nome: 'Ração' },
];
const nomeTipo = (t: Suplemento['tipo']) => TIPOS.find((x) => x.id === t)?.nome ?? t;
const nomeCategoria = (c: CategoriaAlimento) => CATEGORIAS_ALIMENTO.find((x) => x.id === c)?.nome ?? c;
const POR_PAGINA = 12;

export function Misturas({ hoje }: { hoje: string }) {
  const { dados: d, upsert, remover } = useStore();
  const [busca, setBusca] = useState('');
  const [status, setStatus] = useState<'todas' | 'ativas' | 'inativas'>('todas');
  const [modalSup, setModalSup] = useState<{ sup: Suplemento | null; modo: Suplemento['modo'] } | null>(null);
  const [logDe, setLogDe] = useState<string | null>(null);

  const lista = useMemo(
    () =>
      d.suplementos
        .filter((s) => (status === 'todas' ? true : status === 'ativas' ? s.ativo : !s.ativo))
        .filter((s) => s.nome.toLowerCase().includes(busca.trim().toLowerCase()))
        .sort((a, b) => Number(b.ativo) - Number(a.ativo) || a.nome.localeCompare(b.nome)),
    [d.suplementos, status, busca],
  );

  const duplicar = (s: Suplemento) => {
    const copia: Suplemento = { ...s, id: novoId(), nome: `${s.nome} (cópia)`, ingredientes: s.ingredientes.map((i) => ({ ...i })) };
    upsert('suplementos', copia);
    registrarLog(upsert, copia, d, 'criação', hoje);
  };

  return (
    <div className="space-y-5">
      <Card
        title="Estratégias de suplementação / misturas"
        action={
          <div className="flex flex-wrap justify-end gap-2">
            <Button onClick={() => setModalSup({ sup: null, modo: 'mistura' })}>+ Nova mistura</Button>
            <Button variant="secundario" onClick={() => setModalSup({ sup: null, modo: 'comercial' })}>+ Produto comercial</Button>
          </div>
        }
      >
        <div className="mb-3 flex flex-wrap gap-2">
          <Input placeholder="Pesquisar estratégia…" value={busca} onChange={(e) => setBusca(e.target.value)} className="max-w-xs" />
          <Select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} className="w-36">
            <option value="todas">Todas</option>
            <option value="ativas">Ativas</option>
            <option value="inativas">Inativas</option>
          </Select>
        </div>
        {lista.length === 0 ? (
          <Vazio>Nenhuma estratégia encontrada.</Vazio>
        ) : (
          <Tabela cab={['Estratégia', 'R$/kg MN', 'R$/ton MN', 'MS %', 'Consumo % PV', 'GMD esperado', '']}>
            {lista.map((s) => {
              const preco = precoSuplemento(s, d, hoje);
              const usado = d.fornecimentos.some((f) => f.suplementoId === s.id);
              return (
                <tr key={s.id} className={cx(!s.ativo && 'opacity-60')}>
                  <Td left>
                    <div className="font-medium text-stone-900">{s.nome}</div>
                    <div className="mt-0.5 flex flex-wrap gap-1">
                      <Badge tom={s.modo === 'mistura' ? 'azul' : 'cinza'}>{s.modo === 'mistura' ? 'Mistura formulada' : 'Produto comercial'}</Badge>
                      <Badge>{nomeTipo(s.tipo)}</Badge>
                      {s.fornecidoEmSacos && <Badge>saco {num(s.pesoSacoKg)} kg</Badge>}
                    </div>
                  </Td>
                  <Td>{brl(preco)}</Td>
                  <Td>{brl(preco * 1000, 0)}</Td>
                  <Td>{num(msSuplemento(s, d, hoje), 1)}</Td>
                  <Td>{num(s.consumoAlvoPctPV, 3)}</Td>
                  <Td>{s.gmdSazonal ? <span title="GMD por estação">sazonal</span> : s.gmdEsperadoKg ? `${num(s.gmdEsperadoKg, 3)} kg` : '—'}</Td>
                  <Td>
                    <div className="flex justify-end gap-1 whitespace-nowrap text-xs">
                      <button
                        className={cx('rounded-full px-2 py-0.5 font-medium ring-1', s.ativo ? 'bg-pasto-50 text-pasto-800 ring-pasto-200' : 'bg-stone-100 text-stone-600 ring-stone-200')}
                        onClick={() => upsert('suplementos', { ...s, ativo: !s.ativo })}
                        title="Ativar / inativar"
                      >
                        {s.ativo ? 'Ativa' : 'Inativa'}
                      </button>
                      <button className="px-1.5 font-medium text-pasto-700" onClick={() => setModalSup({ sup: s, modo: s.modo })}>editar</button>
                      <button className="px-1.5 text-stone-500 hover:text-stone-800" onClick={() => duplicar(s)}>duplicar</button>
                      <button className="px-1.5 text-stone-500 hover:text-stone-800" onClick={() => setLogDe(s.id)}>log</button>
                      <button
                        className="px-1.5 text-stone-400 hover:text-red-600"
                        onClick={() =>
                          confirmar(usado ? `"${s.nome}" tem abastecimentos de cocho registrados, que também serão excluídos. Prefira inativar. Excluir mesmo assim?` : `Excluir "${s.nome}"?`)
                            .then((ok) => ok && remover('suplementos', s.id))
                        }
                      >
                        excluir
                      </button>
                    </div>
                  </Td>
                </tr>
              );
            })}
          </Tabela>
        )}
      </Card>

      <LogNutricional logs={d.logsSuplementos} onFiltrar={setLogDe} filtro={logDe} />

      {modalSup && <ModalEstrategia sup={modalSup.sup} modoInicial={modalSup.modo} hoje={hoje} onClose={() => setModalSup(null)} />}
    </div>
  );
}

/* ====================== Log ====================== */

function registrarLog(
  upsert: ReturnType<typeof useStore>['upsert'],
  s: Suplemento,
  d: ReturnType<typeof useStore>['dados'],
  acao: LogSuplemento['acao'],
  hoje: string,
) {
  const resumo =
    s.modo === 'mistura'
      ? s.ingredientes.map((i) => `${d.alimentos.find((a) => a.id === i.alimentoId)?.nome ?? '?'} ${num(i.inclusaoMSPct, 1)}%`).join(' · ')
      : 'Produto comercial';
  upsert('logsSuplementos', {
    id: novoId(),
    suplementoId: s.id,
    quando: new Date().toISOString(),
    acao,
    nome: s.nome,
    precoKgMN: precoSuplemento(s, d, hoje),
    msPct: msSuplemento(s, d, hoje),
    consumoAlvoPctPV: s.consumoAlvoPctPV,
    resumo,
  });
}

function LogNutricional({ logs, filtro, onFiltrar }: { logs: LogSuplemento[]; filtro: string | null; onFiltrar: (id: string | null) => void }) {
  const { dados: d, remover } = useStore();
  const [aberto, setAberto] = useState(false);
  const visiveis = logs.filter((l) => !filtro || l.suplementoId === filtro).sort((a, b) => b.quando.localeCompare(a.quando));
  const nomeFiltro = filtro ? d.suplementos.find((s) => s.id === filtro)?.nome : null;
  const mostrar = aberto || !!filtro;
  return (
    <Card
      title="Log nutricional (alterações nas estratégias)"
      action={
        <div className="flex items-center gap-2">
          {nomeFiltro && <Badge tom="azul">{nomeFiltro} <button className="ml-1" onClick={() => onFiltrar(null)} aria-label="Limpar filtro">✕</button></Badge>}
          <Button variant="fantasma" onClick={() => (filtro ? onFiltrar(null) : setAberto(!aberto))}>{mostrar ? 'Recolher' : `Ver (${logs.length})`}</Button>
        </div>
      }
    >
      {!mostrar ? (
        <p className="text-sm text-stone-500">Cada criação ou edição de estratégia fica registrada com preço, MS e composição do momento.</p>
      ) : visiveis.length === 0 ? (
        <Vazio>Nenhuma alteração registrada.</Vazio>
      ) : (
        <ul className="divide-y divide-stone-100 text-sm">
          {visiveis.slice(0, 50).map((l) => (
            <li key={l.id} className="flex items-start justify-between gap-3 py-2">
              <div>
                <div className="font-medium text-stone-900">
                  {l.nome} <Badge tom={l.acao === 'criação' ? 'verde' : 'cinza'}>{l.acao}</Badge>
                </div>
                <div className="text-xs text-stone-500">
                  {brl(l.precoKgMN)}/kg MN · MS {num(l.msPct, 1)}% · consumo {num(l.consumoAlvoPctPV, 3)}% PV
                </div>
                <div className="text-xs text-stone-500">{l.resumo}</div>
              </div>
              <div className="flex shrink-0 items-center gap-2 text-xs text-stone-500">
                {new Date(l.quando).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
                <button className="text-stone-300 hover:text-red-600" onClick={() => confirmar('Excluir este registro do log?').then((ok) => ok && remover('logsSuplementos', l.id))} aria-label="Excluir registro">✕</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/* ====================== Estratégia ====================== */

function ModalEstrategia({ sup, modoInicial, hoje, onClose }: { sup: Suplemento | null; modoInicial: Suplemento['modo']; hoje: string; onClose: () => void }) {
  const { dados: d, upsert } = useStore();
  const [f, setF] = useState<Suplemento>(
    sup ?? {
      id: novoId(), nome: '', tipo: modoInicial === 'mistura' ? 'proteinado' : 'mineral', modo: modoInicial,
      precoKgMN: NaN, msPct: 90, nutrientes: {}, ingredientes: [], consumoAlvoPctPV: 0.1, gmdEsperadoKg: NaN,
      fornecidoEmSacos: true, pesoSacoKg: 30, ativo: true,
    },
  );
  const [pesoRef, setPesoRef] = useState(400);
  const [erro, setErro] = useState<string | null>(null);
  const set = <K extends keyof Suplemento>(k: K, v: Suplemento[K]) => setF((x) => ({ ...x, [k]: v }));
  const comp = f.modo === 'mistura' ? composicaoMistura(f.ingredientes, d.alimentos, hoje) : null;
  const preco = comp ? comp.precoKgMN : f.precoKgMN;
  const ms = comp ? comp.msPct : f.msPct;
  const nutri: Nutrientes = comp ? comp.nutrientes : (f.nutrientes ?? {});
  const consumoMNkg = (pesoRef * f.consumoAlvoPctPV) / 100;

  const setIng = (i: number, patch: Partial<Suplemento['ingredientes'][number]>) =>
    set('ingredientes', f.ingredientes.map((x, k) => (k === i ? { ...x, ...patch } : x)));

  const ajustar100 = () => {
    const soma = f.ingredientes.reduce((s, i) => s + (Number.isFinite(i.inclusaoMSPct) ? i.inclusaoMSPct : 0), 0);
    if (soma <= 0) return;
    set('ingredientes', f.ingredientes.map((i) => ({ ...i, inclusaoMSPct: Math.round(((i.inclusaoMSPct || 0) / soma) * 10000) / 100 })));
  };

  const salvar = () => {
    const e = validar([
      [f.nome.trim() !== '', 'Informe o nome da estratégia.'],
      [!d.suplementos.some((s) => s.id !== f.id && s.nome.trim().toLowerCase() === f.nome.trim().toLowerCase()), 'Já existe uma estratégia com esse nome.'],
      [f.consumoAlvoPctPV > 0 && f.consumoAlvoPctPV <= 2, 'Consumo-alvo em % do PV entre 0 e 2 (ex.: mineral 0,03; proteinado 0,1).'],
      [!f.fornecidoEmSacos || f.pesoSacoKg > 0, 'Informe o peso do saco.'],
      [f.modo === 'comercial' ? f.precoKgMN > 0 : true, 'Informe o preço por kg.'],
      [f.modo === 'comercial' ? f.msPct > 0 && f.msPct <= 100 : true, 'MS deve estar entre 0 e 100%.'],
      [f.modo === 'mistura' ? f.ingredientes.length > 0 : true, 'Adicione pelo menos um ingrediente.'],
      [f.modo === 'mistura' ? f.ingredientes.every((i) => i.alimentoId && i.inclusaoMSPct > 0) : true, 'Escolha o alimento e a inclusão de todos os ingredientes.'],
      [f.modo === 'mistura' ? new Set(f.ingredientes.map((i) => i.alimentoId)).size === f.ingredientes.length : true, 'Há alimento repetido na mistura.'],
      [f.modo === 'mistura' ? Math.abs((comp?.somaInclusao ?? 0) - 100) < 0.05 : true, `A soma das inclusões deve dar 100% (está em ${num(comp?.somaInclusao ?? 0, 2)}%). Use "Ajustar para 100%".`],
      [!f.gmdSazonal || Object.values(f.gmdSazonal).every((v) => v >= 0 && v < 2.5), 'GMD por estação fora da faixa (0–2,5 kg).'],
    ]);
    if (e) return setErro(e);
    const final: Suplemento = {
      ...f,
      nome: f.nome.trim(),
      gmdEsperadoKg: Number.isFinite(f.gmdEsperadoKg) ? f.gmdEsperadoKg : undefined,
      ...(f.modo === 'mistura' ? { precoKgMN: 0, msPct: 0, nutrientes: undefined } : { ingredientes: [] }),
    };
    upsert('suplementos', final);
    registrarLog(upsert, final, d, sup ? 'edição' : 'criação', hoje);
    onClose();
  };

  return (
    <Modal open title={sup ? `Editar — ${sup.nome}` : f.modo === 'mistura' ? 'Nova mistura formulada' : 'Novo produto comercial'} onClose={onClose} largo
      footer={<><Button variant="secundario" onClick={onClose}>Cancelar</Button><Button onClick={salvar}>Salvar estratégia</Button></>}>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="col-span-2"><Field label="Nome da estratégia"><Input value={f.nome} onChange={(e) => set('nome', e.target.value)} autoFocus /></Field></div>
        <Field label="Tipo">
          <Select value={f.tipo} onChange={(e) => set('tipo', e.target.value as Suplemento['tipo'])}>
            {TIPOS.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
          </Select>
        </Field>
        <Field label="Composição">
          <Select value={f.modo} onChange={(e) => set('modo', e.target.value as Suplemento['modo'])}>
            <option value="mistura">Mistura formulada</option>
            <option value="comercial">Produto comercial pronto</option>
          </Select>
        </Field>
      </div>

      {f.modo === 'mistura' ? (
        <section className="rounded-2xl border border-stone-200 p-3">
          <div className="mb-2 flex items-center justify-between">
            <h4 className="text-sm font-semibold text-stone-800">Ingredientes da mistura</h4>
            <div className="flex gap-2">
              <Button variant="fantasma" onClick={ajustar100}>Ajustar para 100%</Button>
              <Button variant="secundario" onClick={() => set('ingredientes', [...f.ingredientes, { alimentoId: '', inclusaoMSPct: NaN }])}>+ Ingrediente</Button>
            </div>
          </div>
          {d.alimentos.length === 0 && <p className="mb-2 text-sm text-amber-700">Cadastre alimentos no banco de alimentos antes de formular.</p>}
          <div className="-mx-1 overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm tabular-nums">
              <thead>
                <tr className="text-left text-xs text-stone-500">
                  <th className="px-1 py-1 font-medium">Alimento</th>
                  <th className="px-1 py-1 text-right font-medium">Inclusão % MS</th>
                  <th className="px-1 py-1 text-right font-medium">MS %</th>
                  <th className="px-1 py-1 text-right font-medium">R$/kg MN</th>
                  <th className="px-1 py-1 text-right font-medium">% na MN</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {f.ingredientes.map((ing, i) => {
                  const a = d.alimentos.find((x) => x.id === ing.alimentoId);
                  const mn = comp?.partesMN.find((p) => p.alimentoId === ing.alimentoId);
                  return (
                    <tr key={i}>
                      <td className="px-1 py-1">
                        <Select value={ing.alimentoId} onChange={(e) => setIng(i, { alimentoId: e.target.value })}>
                          <option value="">Selecione…</option>
                          {d.alimentos.map((al) => <option key={al.id} value={al.id}>{al.nome}</option>)}
                        </Select>
                      </td>
                      <td className="w-28 px-1 py-1"><NumInput value={ing.inclusaoMSPct} onChange={(v) => setIng(i, { inclusaoMSPct: v })} className="text-right" /></td>
                      <td className="px-1 py-1 text-right text-stone-600">{a ? num(a.msPct, 1) : '—'}</td>
                      <td className="px-1 py-1 text-right text-stone-600">{a ? brl(precoAlimentoNaData(a, hoje)) : '—'}</td>
                      <td className="px-1 py-1 text-right text-stone-600">{mn ? num(mn.inclusaoMNPct, 1) : '—'}</td>
                      <td className="px-1 py-1 text-right"><button className="text-stone-300 hover:text-red-600" onClick={() => set('ingredientes', f.ingredientes.filter((_, k) => k !== i))} aria-label="Remover ingrediente">✕</button></td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t border-stone-200 text-sm font-medium">
                  <td className="px-1 py-1.5">Total</td>
                  <td className={cx('px-1 py-1.5 text-right', Math.abs((comp?.somaInclusao ?? 0) - 100) < 0.05 ? 'text-pasto-700' : 'text-red-700')}>{num(comp?.somaInclusao ?? 0, 2)}%</td>
                  <td colSpan={4} />
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      ) : (
        <section className="grid grid-cols-2 gap-3">
          <Field label="Preço do produto (R$/kg MN)"><NumInput value={f.precoKgMN} onChange={(v) => set('precoKgMN', v)} /></Field>
          <Field label="Matéria seca (%)"><NumInput value={f.msPct} onChange={(v) => set('msPct', v)} /></Field>
        </section>
      )}

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Field label="Consumo-alvo (% PV, MN)" hint="mineral 0,02–0,04 · proteinado 0,1 · PE 0,3–0,5"><NumInput value={f.consumoAlvoPctPV} onChange={(v) => set('consumoAlvoPctPV', v)} /></Field>
        <Field label="Fornecido em sacos?">
          <Select value={f.fornecidoEmSacos ? 's' : 'n'} onChange={(e) => set('fornecidoEmSacos', e.target.value === 's')}>
            <option value="s">Sim</option>
            <option value="n">Não (granel)</option>
          </Select>
        </Field>
        {f.fornecidoEmSacos && <Field label="Peso do saco (kg)"><NumInput value={f.pesoSacoKg} onChange={(v) => set('pesoSacoKg', v)} /></Field>}
        <Field label="Situação">
          <Select value={f.ativo ? 's' : 'n'} onChange={(e) => set('ativo', e.target.value === 's')}>
            <option value="s">Ativa (disponível no cocho)</option>
            <option value="n">Inativa</option>
          </Select>
        </Field>
      </section>

      <GmdCampos f={f} set={set} />

      <section className="rounded-2xl bg-stone-50 p-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-semibold text-stone-800">Resumo {f.modo === 'mistura' && <span className="font-normal text-stone-500">(preços de {fmtData(hoje)})</span>}</h4>
          <label className="flex items-center gap-2 text-xs text-stone-600">
            Animal de referência
            <NumInput value={pesoRef} onChange={setPesoRef} className="w-20 py-1" /> kg
          </label>
        </div>
        <div className="grid grid-cols-2 gap-2 text-sm md:grid-cols-5">
          <Resumo k="R$/kg MN" v={brl(preco)} />
          <Resumo k="R$/ton MN" v={brl(preco * 1000, 0)} />
          <Resumo k="MS global" v={`${num(ms, 1)}%`} />
          <Resumo k="Consumo MN / MS" v={`${num(consumoMNkg * 1000)} / ${num(consumoMNkg * (ms / 100) * 1000)} g`} />
          <Resumo k="Custo/cab/dia" v={brl(consumoMNkg * preco, 3)} />
        </div>
        {comp && comp.aditivos.length > 0 && <p className="mt-2 text-xs text-stone-600">Aditivos: {comp.aditivos.join(', ')}</p>}
      </section>

      <FichaNutricional
        nutri={nutri}
        editavel={f.modo === 'comercial'}
        onChange={(k, v) => set('nutrientes', { ...(f.nutrientes ?? {}), [k]: Number.isFinite(v) ? v : undefined })}
        titulo={f.modo === 'mistura' ? 'Ficha nutricional proporcional (base MS)' : 'Composição do produto (base MS, opcional)'}
      />
      <Erro msg={erro} />
    </Modal>
  );
}

function GmdCampos({ f, set }: { f: Suplemento; set: <K extends keyof Suplemento>(k: K, v: Suplemento[K]) => void }) {
  const sazonal = !!f.gmdSazonal;
  const g = f.gmdSazonal;
  const setG = (k: keyof GmdSazonal, v: number) => g && set('gmdSazonal', { ...g, [k]: v });
  return (
    <section className="rounded-2xl border border-stone-200 p-3">
      <div className="mb-2 flex items-center justify-between">
        <h4 className="text-sm font-semibold text-stone-800">GMD esperado com esta estratégia</h4>
        <Select value={sazonal ? 's' : 'f'} className="w-44" onChange={(e) =>
          set('gmdSazonal', e.target.value === 's' ? { aguas: f.gmdEsperadoKg || 0.6, transicaoAguasSeca: 0.45, seca: 0.3, transicaoSecaAguas: 0.4 } : undefined)}>
          <option value="f">Valor único</option>
          <option value="s">Por estação do ano</option>
        </Select>
      </div>
      {sazonal && g ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Field label="Águas (kg/dia)"><NumInput value={g.aguas} onChange={(v) => setG('aguas', v)} /></Field>
          <Field label="Transição águas→seca"><NumInput value={g.transicaoAguasSeca} onChange={(v) => setG('transicaoAguasSeca', v)} /></Field>
          <Field label="Seca (kg/dia)"><NumInput value={g.seca} onChange={(v) => setG('seca', v)} /></Field>
          <Field label="Transição seca→águas"><NumInput value={g.transicaoSecaAguas} onChange={(v) => setG('transicaoSecaAguas', v)} /></Field>
        </div>
      ) : (
        <div className="max-w-xs"><Field label="GMD (kg/dia)" hint="opcional"><NumInput value={f.gmdEsperadoKg ?? NaN} onChange={(v) => set('gmdEsperadoKg', v)} /></Field></div>
      )}
    </section>
  );
}

function Resumo({ k, v }: { k: string; v: string }) {
  return (
    <div className="rounded-xl bg-white px-3 py-2 ring-1 ring-stone-200">
      <div className="text-xs text-stone-500">{k}</div>
      <div className="font-semibold tabular-nums text-stone-900">{v}</div>
    </div>
  );
}

function FichaNutricional({ nutri, editavel, onChange, titulo }: { nutri: Nutrientes; editavel: boolean; onChange: (k: keyof Nutrientes, v: number) => void; titulo: string }) {
  const [aberto, setAberto] = useState(!editavel);
  return (
    <section className="rounded-2xl border border-stone-200 p-3">
      <button className="flex w-full items-center justify-between text-left text-sm font-semibold text-stone-800" onClick={() => setAberto(!aberto)}>
        {titulo} <span className="text-stone-400">{aberto ? '▾' : '▸'}</span>
      </button>
      {aberto && (
        <div className="mt-3 space-y-3">
          {GRUPOS_NUTRIENTES.map((g) => (
            <div key={g}>
              <div className="mb-1 text-xs font-medium uppercase tracking-wide text-stone-400">{g}</div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
                {NUTRIENTES.filter((n) => n.grupo === g).map((n) =>
                  editavel ? (
                    <Field key={n.key} label={`${n.nome} (${n.unidade})`}>
                      <NumInput value={nutri[n.key] ?? NaN} onChange={(v) => onChange(n.key, v)} className="py-1.5" />
                    </Field>
                  ) : (
                    <div key={n.key} className="flex justify-between rounded-lg bg-stone-50 px-2.5 py-1.5 text-xs">
                      <span className="text-stone-600">{n.nome}</span>
                      <span className="tabular-nums text-stone-900">{nutri[n.key] ? `${num(nutri[n.key]!, n.unidade === '%' ? 2 : 1)} ${n.unidade}` : '—'}</span>
                    </div>
                  ),
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/* ====================== Banco de alimentos ====================== */

/** Aba própria de alimentos (matérias-primas), separada das misturas. */
export function Alimentos({ hoje }: { hoje: string }) {
  return <BancoAlimentos hoje={hoje} />;
}


function BancoAlimentos({ hoje }: { hoje: string }) {
  const { dados: d, upsert, remover } = useStore();
  const [busca, setBusca] = useState('');
  const [cat, setCat] = useState<CategoriaAlimento | ''>('');
  const [pagina, setPagina] = useState(0);
  const [editando, setEditando] = useState<Alimento | null | 'novo'>(null);
  const [reajCat, setReajCat] = useState<CategoriaAlimento | 'todas'>('todas');
  const [reajPct, setReajPct] = useState(NaN);
  const [reajData, setReajData] = useState(hoje);
  const [msg, setMsg] = useState<string | null>(null);

  const filtrados = d.alimentos
    .filter((a) => (!cat || a.categoria === cat) && a.nome.toLowerCase().includes(busca.trim().toLowerCase()))
    .sort((a, b) => a.nome.localeCompare(b.nome));
  const paginas = Math.max(1, Math.ceil(filtrados.length / POR_PAGINA));
  const pag = Math.min(pagina, paginas - 1);
  const visiveis = filtrados.slice(pag * POR_PAGINA, (pag + 1) * POR_PAGINA);

  const excluirAlimento = async (a: Alimento) => {
    const usos = misturasQueUsam(a.id, d.suplementos);
    if (usos.length) return void confirmar(`"${a.nome}" está em ${usos.map((u) => u.nome).join(', ')}. Retire-o dessas misturas antes de excluir.`);
    const noEstoque = d.itensEstoque.find((i) => i.alimentoId === a.id);
    if (await confirmar(`Excluir "${a.nome}" do banco de alimentos?${noEstoque ? ` O item de estoque "${noEstoque.nome}" continua, mas deixa de estar ligado a ele.` : ''}`)) remover('alimentos', a.id);
  };

  /** Reajuste em lote: cria uma nova vigência (o histórico de preços é preservado). */
  const reajustar = async () => {
    if (!Number.isFinite(reajPct) || reajPct === 0) return setMsg('Informe o percentual de reajuste (ex.: 5 ou -3).');
    if (reajPct <= -100) return setMsg('Reajuste inválido.');
    const alvo = d.alimentos.filter((a) => reajCat === 'todas' || a.categoria === reajCat);
    if (alvo.length === 0) return setMsg('Nenhum alimento nessa categoria.');
    const ok = await confirmar(`Reajustar em ${reajPct > 0 ? '+' : ''}${num(reajPct, 2)}% o preço de ${alvo.length} alimento(s), com vigência a partir de ${fmtData(reajData)}?`);
    if (!ok) return;
    for (const a of alvo) {
      const novo = Math.round(precoAlimentoNaData(a, reajData) * (1 + reajPct / 100) * 10000) / 10000;
      upsert('alimentos', { ...a, precos: [...a.precos.filter((p) => p.data !== reajData), { data: reajData, precoKgMN: novo }] });
    }
    setMsg(`${alvo.length} alimento(s) reajustado(s). As misturas já usam os novos preços a partir de ${fmtData(reajData)}.`);
    setReajPct(NaN);
  };

  return (
    <Card title="Banco de alimentos" action={<Button variant="secundario" onClick={() => setEditando('novo')}>+ Novo alimento</Button>}>
      <div className="mb-3 flex flex-wrap items-end gap-2">
        <Input placeholder="Pesquisar alimento…" value={busca} onChange={(e) => { setBusca(e.target.value); setPagina(0); }} className="max-w-xs" />
        <Select value={cat} onChange={(e) => { setCat(e.target.value as CategoriaAlimento | ''); setPagina(0); }} className="w-48">
          <option value="">Todas as categorias</option>
          {CATEGORIAS_ALIMENTO.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </Select>
      </div>

      <div className="mb-4 flex flex-wrap items-end gap-2 rounded-2xl bg-stone-50 p-3">
        <span className="w-full text-xs font-semibold text-stone-600">Reajuste de preço em lote</span>
        <Select value={reajCat} onChange={(e) => setReajCat(e.target.value as typeof reajCat)} className="w-48">
          <option value="todas">Todos os alimentos</option>
          {CATEGORIAS_ALIMENTO.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </Select>
        <div className="flex items-center gap-1"><NumInput value={reajPct} onChange={setReajPct} className="w-24" placeholder="%" /> <span className="text-sm text-stone-500">%</span></div>
        <div className="flex items-center gap-1 text-sm text-stone-500">a partir de <Input type="date" value={reajData} onChange={(e) => setReajData(e.target.value)} className="w-40" /></div>
        <Button onClick={reajustar}>Aplicar reajuste</Button>
        {msg && <span className="w-full text-sm text-stone-700">{msg}</span>}
      </div>

      {d.alimentos.length === 0 ? (
        <Vazio>Cadastre seu primeiro alimento.</Vazio>
      ) : visiveis.length === 0 ? (
        <Vazio>Nenhum alimento corresponde à pesquisa.</Vazio>
      ) : (
        <Tabela cab={['Alimento', 'Preço vigente (R$/kg)', 'MS %', 'PB %', 'NDT %', 'Usado em', '']}>
          {visiveis.map((a) => {
            const usos = misturasQueUsam(a.id, d.suplementos);
            return (
              <tr key={a.id} className="cursor-pointer hover:bg-stone-50" onClick={() => setEditando(a)}>
                <Td left>
                  <div className="font-medium text-stone-900">{a.nome}</div>
                  <div className="text-xs text-stone-500">{nomeCategoria(a.categoria)}{a.aditivo ? ` · ${a.aditivo}` : ''}</div>
                </Td>
                <Td>{brl(precoAlimentoNaData(a, hoje))}{a.precos.length > 0 && <div className="text-xs text-stone-400">{a.precos.length} vigência(s)</div>}</Td>
                <Td>{num(a.msPct, 1)}</Td>
                <Td>{a.nutrientes.pb ? num(a.nutrientes.pb, 1) : '—'}</Td>
                <Td>{a.nutrientes.ndt ? num(a.nutrientes.ndt, 1) : '—'}</Td>
                <Td>{usos.length ? `${usos.length} mistura(s)` : '—'}</Td>
                <Td>
                  <span className="inline-flex gap-0.5">
                    <BotaoIcone titulo="Editar alimento e preços" onClick={() => setEditando(a)}><Pencil className="h-4 w-4" /> Editar</BotaoIcone>
                    <BotaoIcone titulo="Excluir alimento" perigo onClick={() => excluirAlimento(a)}><Trash2 className="h-4 w-4" /></BotaoIcone>
                  </span>
                </Td>
              </tr>
            );
          })}
        </Tabela>
      )}
      {paginas > 1 && (
        <div className="mt-3 flex items-center justify-end gap-2 text-sm">
          <Button variant="secundario" disabled={pag === 0} onClick={() => setPagina(pag - 1)}>Anterior</Button>
          <span className="text-stone-500">{pag + 1} de {paginas}</span>
          <Button variant="secundario" disabled={pag >= paginas - 1} onClick={() => setPagina(pag + 1)}>Próxima</Button>
        </div>
      )}
      {editando && <ModalAlimento alimento={editando === 'novo' ? null : editando} hoje={hoje} onClose={() => setEditando(null)} />}
    </Card>
  );
}

function ModalAlimento({ alimento, hoje, onClose }: { alimento: Alimento | null; hoje: string; onClose: () => void }) {
  const { dados: d, upsert, remover } = useStore();
  const [f, setF] = useState<Alimento>(alimento ?? { id: novoId(), nome: '', categoria: 'energetico', precoKgMN: NaN, msPct: NaN, nutrientes: {}, precos: [] });
  const [novaData, setNovaData] = useState(hoje);
  const [novoPreco, setNovoPreco] = useState(NaN);
  const [erro, setErro] = useState<string | null>(null);
  const set = <K extends keyof Alimento>(k: K, v: Alimento[K]) => setF((x) => ({ ...x, [k]: v }));
  const usos = alimento ? misturasQueUsam(alimento.id, d.suplementos) : [];

  const addPreco = () => {
    if (!(novoPreco > 0)) return setErro('Informe o novo preço.');
    set('precos', [...f.precos.filter((p) => p.data !== novaData), { data: novaData, precoKgMN: novoPreco }].sort((a, b) => a.data.localeCompare(b.data)));
    setNovoPreco(NaN);
    setErro(null);
  };

  const salvar = () => {
    const e = validar([
      [f.nome.trim() !== '', 'Informe o nome do alimento.'],
      [!d.alimentos.some((a) => a.id !== f.id && a.nome.trim().toLowerCase() === f.nome.trim().toLowerCase()), 'Já existe um alimento com esse nome.'],
      [f.precoKgMN > 0, 'Informe o preço-base (R$/kg MN).'],
      [f.msPct > 0 && f.msPct <= 100, 'MS deve estar entre 0 e 100%.'],
      [f.precos.every((p) => p.precoKgMN > 0), 'Todas as vigências precisam de preço maior que zero.'],
    ]);
    if (e) return setErro(e);
    upsert('alimentos', { ...f, nome: f.nome.trim(), aditivo: f.aditivo?.trim() || undefined });
    onClose();
  };

  const excluir = async () => {
    if (!alimento) return;
    if (usos.length) return setErro(`Este alimento está em ${usos.map((u) => u.nome).join(', ')}. Retire-o das misturas antes de excluir.`);
    if (await confirmar(`Excluir "${alimento.nome}"?`)) { remover('alimentos', alimento.id); onClose(); }
  };

  return (
    <Modal open largo title={alimento ? alimento.nome : 'Novo alimento'} onClose={onClose}
      footer={<>{alimento && <Button variant="perigo" className="mr-auto" onClick={excluir}>Excluir</Button>}<Button variant="secundario" onClick={onClose}>Cancelar</Button><Button onClick={salvar}>Salvar</Button></>}>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="col-span-2"><Field label="Nome do alimento"><Input value={f.nome} onChange={(e) => set('nome', e.target.value)} autoFocus /></Field></div>
        <Field label="Categoria">
          <Select value={f.categoria} onChange={(e) => set('categoria', e.target.value as CategoriaAlimento)}>
            {CATEGORIAS_ALIMENTO.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </Select>
        </Field>
        <Field label="Aditivo" hint="opcional"><Input value={f.aditivo ?? ''} onChange={(e) => set('aditivo', e.target.value)} /></Field>
        <Field label="Preço-base (R$/kg MN)" hint="usado antes da 1ª vigência"><NumInput value={f.precoKgMN} onChange={(v) => set('precoKgMN', v)} /></Field>
        <Field label="Matéria seca (%)"><NumInput value={f.msPct} onChange={(v) => set('msPct', v)} /></Field>
        <div className="col-span-2 flex items-end text-sm text-stone-600">Preço vigente hoje: <strong className="ml-1 text-stone-900">{Number.isFinite(f.precoKgMN) ? brl(precoAlimentoNaData(f, hoje)) : '—'}</strong></div>
      </div>

      <section className="rounded-2xl border border-stone-200 p-3">
        <h4 className="mb-2 text-sm font-semibold text-stone-800">Histórico de preços (vigências)</h4>
        {f.precos.length === 0 ? (
          <p className="mb-2 text-sm text-stone-500">Sem vigências: o preço-base vale para todas as datas.</p>
        ) : (
          <ul className="mb-2 divide-y divide-stone-100 text-sm">
            {[...f.precos].reverse().map((p) => (
              <li key={p.data} className="flex items-center justify-between py-1">
                <span>a partir de {fmtData(p.data)}</span>
                <span className="flex items-center gap-2 tabular-nums">
                  R$ <NumInput value={p.precoKgMN} onChange={(v) => set('precos', f.precos.map((x) => (x.data === p.data ? { ...x, precoKgMN: v } : x)))} className="w-28" aria-label={`Preço a partir de ${fmtData(p.data)}`} />
                  <BotaoIcone titulo="Excluir vigência" perigo onClick={() => set('precos', f.precos.filter((x) => x.data !== p.data))}><Trash2 className="h-4 w-4" /></BotaoIcone>
                </span>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Início da vigência"><Input type="date" value={novaData} onChange={(e) => setNovaData(e.target.value)} /></Field>
          <Field label="Preço (R$/kg MN)"><NumInput value={novoPreco} onChange={setNovoPreco} className="w-32" /></Field>
          <Button variant="secundario" onClick={addPreco}>Adicionar preço</Button>
        </div>
      </section>

      <FichaNutricional nutri={f.nutrientes} editavel onChange={(k, v) => set('nutrientes', { ...f.nutrientes, [k]: Number.isFinite(v) ? v : undefined })} titulo="Composição nutricional (base MS)" />
      {usos.length > 0 && <p className="text-xs text-stone-500">Usado em: {usos.map((u) => u.nome).join(', ')}. Alterações de preço e composição refletem nessas misturas.</p>}
      <Erro msg={erro} />
    </Modal>
  );
}

