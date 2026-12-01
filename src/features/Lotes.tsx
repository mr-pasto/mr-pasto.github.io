import { useMemo, useState } from 'react';
import { animaisDoLote } from '../domain/animais';
import { diasEntre, fmtData } from '../domain/datas';
import { entradaDoLote, fichaDiariaLote, projetar } from '../domain/economia';
import { moverLote } from '../domain/operacoes';
import type { AjusteCabecas, Categoria, Lote } from '../domain/types';
import { cabecasNaData, estrategiaVigente, gmdReal, gmdUltimoPeriodo, KG_POR_ARROBA, KG_POR_UA, ocupacaoNaData, pesoEstimado, ultimaPesagem } from '../domain/zootecnia';
import { cargaNoPasto } from '../domain/pastos';
import { aplicarAlteracoes, logLote } from '../store/acoes';
import { novoId, useStore } from '../store/store';
import { GraficoPeso } from '../ui/GraficoPeso';
import { Badge, brl, Button, Card, confirmar, cx, Erro, Field, Input, Modal, num, NumInput, Select, Stat, Tabela, Td, validar, Vazio } from '../ui/kit';

type ModalTipo = null | 'lote' | 'pesagem' | 'mover' | 'ajuste' | 'estrategia';

export function Lotes({ hoje }: { hoje: string }) {
  const { dados: d, remover } = useStore();
  const [selId, setSelId] = useState<string | null>(d.lotes.find((l) => !l.encerrado)?.id ?? null);
  const [modal, setModal] = useState<ModalTipo>(null);
  const [editando, setEditando] = useState<Lote | null>(null);
  const [busca, setBusca] = useState('');
  const [parceiro, setParceiro] = useState('');
  const [estrategia, setEstrategia] = useState('');
  const [situacao, setSituacao] = useState<'ativos' | 'encerrados' | 'todos'>('ativos');
  const sel = d.lotes.find((l) => l.id === selId) ?? null;
  const parceiros = [...new Set(d.lotes.map((l) => l.parceiro).filter(Boolean) as string[])].sort();

  const linhas = useMemo(
    () =>
      d.lotes
        .filter((l) => (situacao === 'todos' ? true : situacao === 'ativos' ? !l.encerrado : !!l.encerrado))
        .filter((l) => l.nome.toLowerCase().includes(busca.trim().toLowerCase()))
        .filter((l) => (parceiro === '' ? true : parceiro === '__sem' ? !l.parceiro : l.parceiro === parceiro))
        .filter((l) => {
          const e = estrategiaVigente(l, hoje);
          return estrategia === '' ? true : estrategia === '__sem' ? !e : e === estrategia;
        })
        .map((l) => {
          const oc = ocupacaoNaData(l.id, d.ocupacoes, hoje);
          const pasto = d.pastos.find((p) => p.id === oc?.pastoId);
          return {
            l,
            cab: cabecasNaData(l, d.ajustes, hoje),
            peso: pesoEstimado(l, d.pesagens, hoje),
            gmd: gmdReal(l, d.pesagens),
            pasto,
            diasPasto: oc ? diasEntre(oc.inicio, hoje) : null,
            sup: d.suplementos.find((s) => s.id === estrategiaVigente(l, hoje)),
            ult: ultimaPesagem(l.id, d.pesagens),
          };
        }),
    [d, hoje, busca, parceiro, estrategia, situacao],
  );
  const totCab = linhas.reduce((s, x) => s + x.cab, 0);
  const pesoGeral = totCab > 0 ? linhas.reduce((s, x) => s + x.cab * x.peso, 0) / totCab : 0;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-3">
        <Stat label="Total de cabeças" value={num(totCab)} hint="lotes filtrados" />
        <Stat label="Peso médio geral" value={`${num(pesoGeral)} kg`} hint="ponderado por cabeça" />
        <Stat label="Lotes" value={linhas.length} hint={`${d.lotes.filter((l) => !l.encerrado).length} ativos no total`} />
      </div>

      <Card title="Cadastro e gestão de lotes" action={<Button onClick={() => { setEditando(null); setModal('lote'); }}>+ Novo lote</Button>}>
        <div className="mb-3 grid grid-cols-2 gap-2 md:grid-cols-4">
          <Input placeholder="Buscar lote…" value={busca} onChange={(e) => setBusca(e.target.value)} />
          <Select value={parceiro} onChange={(e) => setParceiro(e.target.value)}>
            <option value="">Todos os parceiros</option>
            <option value="__sem">Sem parceiro</option>
            {parceiros.map((p) => <option key={p} value={p}>{p}</option>)}
          </Select>
          <Select value={estrategia} onChange={(e) => setEstrategia(e.target.value)}>
            <option value="">Todas as estratégias</option>
            <option value="__sem">Sem estratégia</option>
            {d.suplementos.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
          </Select>
          <Select value={situacao} onChange={(e) => setSituacao(e.target.value as typeof situacao)}>
            <option value="ativos">Ativos</option>
            <option value="encerrados">Encerrados</option>
            <option value="todos">Todos</option>
          </Select>
        </div>
        {linhas.length === 0 ? (
          <Vazio>Nenhum lote corresponde aos filtros.</Vazio>
        ) : (
          <Tabela cab={['Lote', 'Cab.', 'Peso hoje*', 'GMD real', 'Estratégia', 'Pasto', 'Dias no pasto']}>
            {linhas.map(({ l, cab, peso, gmd, pasto, diasPasto, sup }) => (
              <tr key={l.id} onClick={() => setSelId(l.id)} className={cx('cursor-pointer hover:bg-stone-50', selId === l.id && 'bg-pasto-50/60')}>
                <Td left>
                  <div className="font-medium text-stone-900">{l.nome}</div>
                  <div className="text-xs text-stone-500"><span className="capitalize">{l.categoria}</span>{l.idadeMeses ? ` · ${l.idadeMeses} meses` : ''}{l.parceiro ? ` · ${l.parceiro}` : ''}{l.encerrado && ' · encerrado'}</div>
                </Td>
                <Td>{num(cab)}</Td>
                <Td>{num(peso)} kg</Td>
                <Td>
                  {gmd === null ? <span className="text-stone-400">—</span> : (
                    <span className={cx(gmd < l.gmdPrevistoKg * 0.8 ? 'text-red-700' : gmd >= l.gmdPrevistoKg ? 'text-pasto-700' : 'text-amber-700')}>{num(gmd, 3)}</span>
                  )}
                </Td>
                <Td>{sup?.nome ?? <span className="text-stone-400">—</span>}</Td>
                <Td>{pasto?.nome ?? (l.encerrado ? '—' : <Badge tom="amarelo">sem pasto</Badge>)}</Td>
                <Td>{diasPasto ?? '—'}</Td>
              </tr>
            ))}
          </Tabela>
        )}
        <p className="mt-2 text-xs text-stone-400">* Peso hoje = última pesagem + GMD × dias desde então.</p>
      </Card>

      {sel && (
        <DetalheLote
          lote={sel}
          hoje={hoje}
          onAcao={(m) => setModal(m)}
          onEditar={() => { setEditando(sel); setModal('lote'); }}
          onExcluir={() =>
            confirmar(`Excluir o lote "${sel.nome}" e todo o histórico dele?`).then((ok) => { if (ok) { remover('lotes', sel.id); setSelId(null); } })
          }
        />
      )}

      <LogLotes />

      {modal === 'lote' && <ModalLote lote={editando} hoje={hoje} onClose={() => setModal(null)} onSalvo={(id) => setSelId(id)} />}
      {sel && modal === 'pesagem' && <ModalPesagem lote={sel} hoje={hoje} onClose={() => setModal(null)} />}
      {sel && modal === 'mover' && <ModalMover lote={sel} hoje={hoje} onClose={() => setModal(null)} />}
      {sel && modal === 'ajuste' && <ModalAjuste lote={sel} hoje={hoje} onClose={() => setModal(null)} />}
      {sel && modal === 'estrategia' && <ModalEstrategiaLote lote={sel} hoje={hoje} onClose={() => setModal(null)} />}
    </div>
  );
}

function DetalheLote({ lote, hoje, onAcao, onEditar, onExcluir }: { lote: Lote; hoje: string; onAcao: (m: ModalTipo) => void; onEditar: () => void; onExcluir: () => void }) {
  const { dados: d, remover } = useStore();
  const gR = gmdReal(lote, d.pesagens);
  const gU = gmdUltimoPeriodo(lote, d.pesagens);
  const proj = useMemo(() => projetar(entradaDoLote(lote, d, hoje)), [lote, d, hoje]);
  const ficha = useMemo(() => fichaDiariaLote(lote, d, hoje), [lote, d, hoje]);
  const oc = ocupacaoNaData(lote.id, d.ocupacoes, hoje);
  const pasto = d.pastos.find((p) => p.id === oc?.pastoId);
  const carga = pasto ? cargaNoPasto(pasto.id, d, hoje) : null;
  const animais = animaisDoLote(lote.id, d, hoje);
  const historico = [
    ...d.pesagens.filter((p) => p.loteId === lote.id).map((p) => ({ id: p.id, col: 'pesagens' as const, data: p.data, txt: `${p.tipo === 'calculada' ? 'Média recalculada' : 'Pesagem'}: ${num(p.pesoMedioKg, 1)} kg (${p.cabecasPesadas} cab.)` })),
    ...d.ajustes.filter((a) => a.loteId === lote.id).map((a) => ({ id: a.id, col: 'ajustes' as const, data: a.data, txt: `${a.delta > 0 ? '+' : ''}${a.delta} cab. — ${a.motivo}${a.obs ? ` (${a.obs})` : ''}` })),
    ...d.ocupacoes.filter((o) => o.loteId === lote.id).map((o) => ({ id: o.id, col: 'ocupacoes' as const, data: o.inicio, txt: `Entrada no pasto ${d.pastos.find((p) => p.id === o.pastoId)?.nome ?? '?'}${o.fim ? ` (saiu ${fmtData(o.fim)})` : ''}` })),
  ].sort((a, b) => b.data.localeCompare(a.data));

  return (
    <Card
      title={lote.nome}
      action={
        <div className="flex flex-wrap justify-end gap-2">
          <Button onClick={() => onAcao('pesagem')}>Pesagem</Button>
          <Button variant="secundario" onClick={() => onAcao('mover')}>Mudar de pasto</Button>
          <Button variant="secundario" onClick={() => onAcao('estrategia')}>Estratégia</Button>
          <Button variant="secundario" onClick={() => onAcao('ajuste')}>Ajustar rebanho</Button>
          <Button variant="fantasma" onClick={onEditar}>Editar</Button>
          <Button variant="fantasma" className="text-red-700" onClick={onExcluir}>Excluir</Button>
        </div>
      }
    >
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Cabeças" value={num(ficha.cab)} hint={`entrou com ${lote.cabecasEntrada}${animais.length ? ` · ${animais.length} identificados` : ''}`} />
        <Stat label="GMD real (regressão)" value={gR === null ? '—' : `${num(gR, 3)} kg`} hint={`previsto ${num(lote.gmdPrevistoKg, 3)} · último período ${gU === null ? '—' : num(gU, 3)}`} tone={gR === null ? undefined : gR >= lote.gmdPrevistoKg ? 'bom' : gR < lote.gmdPrevistoKg * 0.8 ? 'ruim' : 'alerta'} />
        <Stat label="Chega ao alvo em" value={Number.isFinite(proj.diasRestantes) ? `${num(proj.diasRestantes)} dias` : '—'} hint={`${lote.pesoAlvoKg} kg`} />
        <Stat label="Custo da @ produzida" value={brl(proj.custoArrobaProduzida, 0)} hint={`margem proj. ${brl(proj.margemCab, 0)}/cab`} tone={proj.margemCab > 0 ? 'bom' : 'ruim'} />
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-3">
        <Bloco titulo="I. Informações do lote">
          <Linha k="Número de animais" v={num(ficha.cab)} />
          <Linha k="Peso de entrada" v={`${num(lote.pesoEntradaKg)} kg em ${fmtData(lote.dataEntrada)}`} />
          <Linha k="Peso projetado hoje" v={`${num(ficha.peso)} kg`} />
          <Linha k="Idade na entrada" v={lote.idadeMeses ? `${lote.idadeMeses} meses` : '—'} />
          <Linha k="Origem / parceiro" v={[lote.origem, lote.parceiro].filter(Boolean).join(' · ') || '—'} />
          <Linha k="Estratégia nutricional" v={ficha.suplemento?.nome ?? '—'} />
        </Bloco>
        <Bloco titulo="II. Localização e ocupação">
          <Linha k="Pasto atual" v={pasto ? `${pasto.nome} (${pasto.retiro})` : '—'} />
          <Linha k="Tempo no pasto" v={oc ? `${diasEntre(oc.inicio, hoje)} dias (desde ${fmtData(oc.inicio)})` : '—'} />
          <Linha k="Área do pasto" v={pasto ? `${num(pasto.areaHa, 1)} ha` : '—'} />
          <Linha k="Lotação do pasto" v={pasto && carga && pasto.areaHa > 0 ? `${num(carga.ua / pasto.areaHa, 2)} UA/ha` : "—"} />
          <Linha k="UA do lote" v={num((ficha.cab * ficha.peso) / KG_POR_UA, 1)} />
        </Bloco>
        <Bloco titulo="III. Financeiro e custo operacional">
          <Linha k="Custo por cabeça" v={brl(lote.custoAquisicaoCab, 0)} />
          {lote.precoArrobaCompra ? <Linha k="Preço da @ na compra" v={brl(lote.precoArrobaCompra, 0)} /> : null}
          <Linha k="Investimento total" v={brl(ficha.investimentoTotal, 0)} />
          <Linha k="Ingestão de suplemento" v={ficha.suplemento ? `${num(ficha.consumoMNkgCab * 1000)} g MN/cab/dia` : 'sem estratégia'} />
          <Linha k="Diária por cabeça" v={brl(ficha.diariaCab, 3)} />
          <Linha k="Diária do lote" v={brl(ficha.diariaLote)} />
        </Bloco>
      </div>

      <div className="mt-4 rounded-xl border border-stone-100 p-2">
        <GraficoPeso lote={lote} pesagens={d.pesagens} hoje={hoje} />
      </div>
      <h3 className="mt-4 mb-2 text-sm font-semibold text-stone-800">Histórico</h3>
      <ul className="divide-y divide-stone-100 text-sm">
        <li className="flex justify-between py-1.5"><span className="text-stone-700">Entrada: {lote.cabecasEntrada} cab. com {num(lote.pesoEntradaKg)} kg</span><span className="text-stone-500">{fmtData(lote.dataEntrada)}</span></li>
        {lote.estrategias.map((e) => (
          <li key={e.inicio + e.suplementoId} className="flex justify-between py-1.5"><span className="text-stone-700">Estratégia: {d.suplementos.find((s) => s.id === e.suplementoId)?.nome ?? '?'}</span><span className="text-stone-500">{fmtData(e.inicio)}</span></li>
        ))}
        {historico.map((h) => (
          <li key={h.id} className="flex items-center justify-between gap-2 py-1.5">
            <span className="text-stone-700">{h.txt}</span>
            <span className="flex items-center gap-2 text-stone-500">
              {fmtData(h.data)}
              <button aria-label="Excluir registro" className="text-xs text-stone-300 hover:text-red-600" onClick={() => confirmar('Excluir este registro?').then((ok) => ok && remover(h.col, h.id))}>✕</button>
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Bloco({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-stone-50 p-3">
      <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-stone-500">{titulo}</h4>
      <dl className="space-y-1 text-sm">{children}</dl>
    </div>
  );
}
function Linha({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-stone-500">{k}</dt>
      <dd className="text-right tabular-nums text-stone-900">{v}</dd>
    </div>
  );
}

function LogLotes() {
  const { dados: d } = useStore();
  const [aberto, setAberto] = useState(false);
  const logs = [...d.logsLotes].sort((a, b) => b.quando.localeCompare(a.quando));
  return (
    <Card title="Log de lotes e movimentações" action={<Button variant="fantasma" onClick={() => setAberto(!aberto)}>{aberto ? 'Recolher' : `Ver (${logs.length})`}</Button>}>
      {!aberto ? (
        <p className="text-sm text-stone-500">Criações, edições, movimentações, unificações e apartações ficam registradas aqui.</p>
      ) : logs.length === 0 ? (
        <Vazio>Nenhum histórico registrado ainda.</Vazio>
      ) : (
        <ul className="divide-y divide-stone-100 text-sm">
          {logs.slice(0, 100).map((l) => (
            <li key={l.id} className="flex justify-between gap-3 py-1.5">
              <span><Badge>{l.acao}</Badge> <strong className="font-medium">{d.lotes.find((x) => x.id === l.loteId)?.nome ?? '?'}</strong> — {l.texto}</span>
              <span className="shrink-0 text-stone-500">{fmtData(l.data)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function ModalLote({ lote, hoje, onClose, onSalvo }: { lote: Lote | null; hoje: string; onClose: () => void; onSalvo: (id: string) => void }) {
  const { dados: d, upsert } = useStore();
  const [f, setF] = useState<Lote>(lote ?? { id: novoId(), nome: '', categoria: 'garrote', dataEntrada: hoje, cabecasEntrada: NaN, pesoEntradaKg: NaN, custoAquisicaoCab: NaN, gmdPrevistoKg: 0.5, pesoAlvoKg: 480, estrategias: [] });
  const [porArroba, setPorArroba] = useState(!!lote?.precoArrobaCompra || !lote);
  const [retiro, setRetiro] = useState('');
  const [pastoId, setPastoId] = useState('');
  const [supId, setSupId] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const set = <K extends keyof Lote>(k: K, v: Lote[K]) => setF((x) => ({ ...x, [k]: v }));
  const rendEnt = d.parametros.rendimentoCarcacaEntradaPct;
  const custoPorArroba = (f.pesoEntradaKg * rendEnt) / 100 / KG_POR_ARROBA * (f.precoArrobaCompra ?? NaN);
  const parceiros = [...new Set(d.lotes.map((l) => l.parceiro).filter(Boolean) as string[])];
  const retiros = [...new Set(d.pastos.map((p) => p.retiro))].sort();

  const salvar = () => {
    const custo = porArroba ? custoPorArroba : f.custoAquisicaoCab;
    const e = validar([
      [f.nome.trim() !== '', 'Informe o nome do lote.'],
      [f.cabecasEntrada > 0 && Number.isInteger(f.cabecasEntrada), 'Número de cabeças deve ser inteiro e maior que zero.'],
      [f.pesoEntradaKg > 0, 'Informe o peso médio de entrada.'],
      [porArroba ? (f.precoArrobaCompra ?? 0) > 0 : f.custoAquisicaoCab >= 0, porArroba ? 'Informe o preço da @ na compra.' : 'Informe o custo de aquisição (0 se for cria própria).'],
      [f.gmdPrevistoKg > 0 && f.gmdPrevistoKg < 2.5, 'GMD previsto fora da faixa (0–2,5 kg).'],
      [f.pesoAlvoKg > f.pesoEntradaKg, 'Peso-alvo deve ser maior que o de entrada.'],
    ]);
    if (e) return setErro(e);
    const final: Lote = {
      ...f,
      nome: f.nome.trim(),
      custoAquisicaoCab: Math.round(custo * 100) / 100,
      precoArrobaCompra: porArroba ? f.precoArrobaCompra : undefined,
      origem: f.origem?.trim() || undefined,
      parceiro: f.parceiro?.trim() || undefined,
      estrategias: !lote && supId ? [{ suplementoId: supId, inicio: f.dataEntrada }] : f.estrategias,
    };
    upsert('lotes', final);
    if (!lote && pastoId) upsert('ocupacoes', { id: novoId(), loteId: f.id, pastoId, inicio: f.dataEntrada });
    logLote(upsert, f.id, lote ? 'edição' : 'criação', lote ? 'Dados do lote editados.' : `${final.cabecasEntrada} cab. com ${final.pesoEntradaKg} kg.`, hoje);
    onSalvo(f.id);
    onClose();
  };

  return (
    <Modal open largo title={lote ? 'Editar lote' : 'Novo lote'} onClose={onClose} footer={<><Button variant="secundario" onClick={onClose}>Cancelar</Button><Button onClick={salvar}>Salvar</Button></>}>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="col-span-2"><Field label="Nome do lote"><Input value={f.nome} onChange={(e) => set('nome', e.target.value)} placeholder="Ex.: Garrotes Nelore 03" autoFocus /></Field></div>
        <Field label="Categoria">
          <Select value={f.categoria} onChange={(e) => set('categoria', e.target.value as Categoria)}>
            {['bezerro', 'garrote', 'boi', 'novilha', 'vaca'].map((c) => <option key={c} value={c}>{c}</option>)}
          </Select>
        </Field>
        <Field label="Data de entrada"><Input type="date" value={f.dataEntrada} onChange={(e) => set('dataEntrada', e.target.value)} /></Field>
        <Field label="Cabeças"><NumInput value={f.cabecasEntrada} onChange={(v) => set('cabecasEntrada', v)} step={1} /></Field>
        <Field label="Peso médio de entrada (kg)"><NumInput value={f.pesoEntradaKg} onChange={(v) => set('pesoEntradaKg', v)} /></Field>
        <Field label="Idade (meses)"><NumInput value={f.idadeMeses ?? NaN} onChange={(v) => set('idadeMeses', Number.isFinite(v) ? v : undefined)} /></Field>
        <Field label="Forma de compra">
          <Select value={porArroba ? 'a' : 'c'} onChange={(e) => setPorArroba(e.target.value === 'a')}>
            <option value="a">Por arroba (R$/@)</option>
            <option value="c">Por cabeça (R$/cab)</option>
          </Select>
        </Field>
        {porArroba ? (
          <Field label="Preço da @ na compra" hint={Number.isFinite(custoPorArroba) ? `= ${brl(custoPorArroba, 0)}/cab (rend. ${rendEnt}%)` : undefined}>
            <NumInput value={f.precoArrobaCompra ?? NaN} onChange={(v) => set('precoArrobaCompra', v)} />
          </Field>
        ) : (
          <Field label="Custo de aquisição (R$/cab)"><NumInput value={f.custoAquisicaoCab} onChange={(v) => set('custoAquisicaoCab', v)} /></Field>
        )}
        <Field label="GMD previsto (kg/dia)"><NumInput value={f.gmdPrevistoKg} onChange={(v) => set('gmdPrevistoKg', v)} /></Field>
        <Field label="Peso-alvo de saída (kg)"><NumInput value={f.pesoAlvoKg} onChange={(v) => set('pesoAlvoKg', v)} /></Field>
        <Field label="Origem"><Input value={f.origem ?? ''} onChange={(e) => set('origem', e.target.value)} placeholder="Leilão, fazenda…" /></Field>
        <Field label="Parceiro">
          <Input value={f.parceiro ?? ''} onChange={(e) => set('parceiro', e.target.value)} list="parceiros" placeholder="opcional" />
          <datalist id="parceiros">{parceiros.map((p) => <option key={p} value={p} />)}</datalist>
        </Field>
        {!lote && (
          <>
            <Field label="Estratégia nutricional">
              <Select value={supId} onChange={(e) => setSupId(e.target.value)}>
                <option value="">Nenhuma</option>
                {d.suplementos.filter((s) => s.ativo).map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
              </Select>
            </Field>
            <Field label="Retiro">
              <Select value={retiro} onChange={(e) => { setRetiro(e.target.value); setPastoId(''); }}>
                <option value="">Todos</option>
                {retiros.map((r) => <option key={r}>{r}</option>)}
              </Select>
            </Field>
            <Field label="Pasto">
              <Select value={pastoId} onChange={(e) => setPastoId(e.target.value)}>
                <option value="">— definir depois —</option>
                {d.pastos.filter((p) => !retiro || p.retiro === retiro).map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
              </Select>
            </Field>
          </>
        )}
      </div>
      {lote && (
        <label className="flex items-center gap-2 text-sm text-stone-700">
          <input type="checkbox" checked={!!f.encerrado} onChange={(e) => set('encerrado', e.target.checked)} /> Lote encerrado (vendido/abatido)
        </label>
      )}
      <Erro msg={erro} />
    </Modal>
  );
}

function ModalPesagem({ lote, hoje, onClose }: { lote: Lote; hoje: string; onClose: () => void }) {
  const { dados: d, upsert } = useStore();
  const [data, setData] = useState(hoje);
  const [peso, setPeso] = useState(NaN);
  const [cab, setCab] = useState(NaN);
  const [erro, setErro] = useState<string | null>(null);
  const previsto = pesoEstimado(lote, d.pesagens, data);
  const salvar = () => {
    const e = validar([
      [data >= lote.dataEntrada, 'A pesagem não pode ser antes da entrada do lote.'],
      [peso > 0, 'Informe o peso médio.'],
      [cab > 0, 'Informe quantos animais foram pesados.'],
    ]);
    if (e) return setErro(e);
    upsert('pesagens', { id: novoId(), loteId: lote.id, data, pesoMedioKg: peso, cabecasPesadas: cab, tipo: 'balanca' });
    logLote(upsert, lote.id, 'pesagem', `Pesagem: ${num(peso, 1)} kg (${cab} cab.)`, data);
    onClose();
  };
  const desvio = peso > 0 ? peso - previsto : null;
  return (
    <Modal open title={`Pesagem — ${lote.nome}`} onClose={onClose} footer={<><Button variant="secundario" onClick={onClose}>Cancelar</Button><Button onClick={salvar}>Registrar</Button></>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Data"><Input type="date" value={data} onChange={(e) => setData(e.target.value)} /></Field>
        <Field label="Animais pesados" hint={`lote tem ${cabecasNaData(lote, d.ajustes, data)}`}><NumInput value={cab} onChange={setCab} /></Field>
      </div>
      <Field label="Peso médio (kg)" hint={`projeção para a data: ${num(previsto, 1)} kg`}><NumInput value={peso} onChange={setPeso} autoFocus /></Field>
      {desvio !== null && Math.abs(desvio) > 15 && (
        <div className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {num(Math.abs(desvio), 1)} kg {desvio > 0 ? 'acima' : 'abaixo'} da projeção. Confira se o valor está certo (jejum, balança, animais pesados).
        </div>
      )}
      <Erro msg={erro} />
    </Modal>
  );
}

export function ModalMover({ lote, hoje, onClose }: { lote: Lote; hoje: string; onClose: () => void }) {
  const { dados: d, upsert } = useStore();
  const atual = ocupacaoNaData(lote.id, d.ocupacoes, hoje);
  const [retiro, setRetiro] = useState('');
  const [destino, setDestino] = useState('');
  const [data, setData] = useState(hoje);
  const [kgCab, setKgCab] = useState(NaN);
  const [intervalo, setIntervalo] = useState(7);
  const [erro, setErro] = useState<string | null>(null);
  const retiros = [...new Set(d.pastos.map((p) => p.retiro))].sort();
  const supId = estrategiaVigente(lote, data);
  const salvar = () => {
    if (!destino) return setErro('Escolha o pasto de destino.');
    try {
      aplicarAlteracoes(upsert, moverLote(d, lote, destino, data, novoId));
      const p = d.pastos.find((x) => x.id === destino);
      if (p && kgCab > 0) upsert('pastos', { ...p, suplementacaoPrevista: { suplementoId: supId, kgCabDia: kgCab, intervaloDias: intervalo } });
      onClose();
    } catch (e) {
      setErro((e as Error).message);
    }
  };
  return (
    <Modal open title={`Mudar de pasto — ${lote.nome}`} onClose={onClose} footer={<><Button variant="secundario" onClick={onClose}>Cancelar</Button><Button onClick={salvar}>Confirmar mudança</Button></>}>
      <p className="text-sm text-stone-600">Hoje em: <strong>{d.pastos.find((p) => p.id === atual?.pastoId)?.nome ?? 'nenhum pasto'}</strong></p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Retiro de destino">
          <Select value={retiro} onChange={(e) => { setRetiro(e.target.value); setDestino(''); }}>
            <option value="">Todos</option>
            {retiros.map((r) => <option key={r}>{r}</option>)}
          </Select>
        </Field>
        <Field label="Pasto de destino">
          <Select value={destino} onChange={(e) => setDestino(e.target.value)}>
            <option value="">Selecione…</option>
            {d.pastos.filter((p) => p.id !== atual?.pastoId && (!retiro || p.retiro === retiro)).map((p) => {
              const c = cargaNoPasto(p.id, d, data);
              return <option key={p.id} value={p.id}>{p.nome}{c.cabecas ? ` (ocupado: ${c.cabecas} cab.)` : ' (vazio)'}</option>;
            })}
          </Select>
        </Field>
        <Field label="Data da transição"><Input type="date" value={data} onChange={(e) => setData(e.target.value)} /></Field>
        <div />
        <Field label="Suplemento: consumo previsto (kg/cab/dia)" hint="opcional"><NumInput value={kgCab} onChange={setKgCab} /></Field>
        <Field label="Intervalo de fornecimento">
          <Select value={intervalo} onChange={(e) => setIntervalo(Number(e.target.value))}>
            <option value={1}>Diário</option>
            <option value={2}>A cada 2 dias</option>
            <option value={3}>A cada 3 dias</option>
            <option value={7}>Semanal</option>
          </Select>
        </Field>
      </div>
      <Erro msg={erro} />
    </Modal>
  );
}

function ModalAjuste({ lote, hoje, onClose }: { lote: Lote; hoje: string; onClose: () => void }) {
  const { dados: d, upsert } = useStore();
  const [motivo, setMotivo] = useState<AjusteCabecas['motivo']>('morte');
  const [qtd, setQtd] = useState(1);
  const [data, setData] = useState(hoje);
  const [obs, setObs] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const entrada = motivo === 'compra';
  const salvar = () => {
    const cab = cabecasNaData(lote, d.ajustes, data);
    const e = validar([
      [qtd > 0 && Number.isInteger(qtd), 'Quantidade deve ser um número inteiro positivo.'],
      [entrada || qtd <= cab, `O lote tinha só ${cab} cabeças nessa data.`],
      [data >= lote.dataEntrada, 'Data anterior à entrada do lote.'],
    ]);
    if (e) return setErro(e);
    upsert('ajustes', { id: novoId(), loteId: lote.id, data, delta: entrada ? qtd : -qtd, motivo, obs: obs.trim() || undefined });
    logLote(upsert, lote.id, 'ajuste', `${entrada ? '+' : '−'}${qtd} cab. (${motivo})${obs.trim() ? ` — ${obs.trim()}` : ''}`, data);
    onClose();
  };
  return (
    <Modal open title={`Ajuste de rebanho — ${lote.nome}`} onClose={onClose} footer={<><Button variant="secundario" onClick={onClose}>Cancelar</Button><Button onClick={salvar}>Registrar</Button></>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Tipo de ajuste">
          <Select value={motivo} onChange={(e) => setMotivo(e.target.value as AjusteCabecas['motivo'])}>
            <option value="morte">Subtrair — morte</option>
            <option value="venda">Subtrair — venda</option>
            <option value="transferencia">Subtrair — transferência</option>
            <option value="outro">Subtrair — outro</option>
            <option value="compra">Adicionar animais (+)</option>
          </Select>
        </Field>
        <Field label="Quantidade"><NumInput value={qtd} onChange={setQtd} step={1} /></Field>
        <Field label="Data"><Input type="date" value={data} onChange={(e) => setData(e.target.value)} /></Field>
        <Field label="Observação"><Input value={obs} onChange={(e) => setObs(e.target.value)} placeholder="opcional" /></Field>
      </div>
      <Erro msg={erro} />
    </Modal>
  );
}

function ModalEstrategiaLote({ lote, hoje, onClose }: { lote: Lote; hoje: string; onClose: () => void }) {
  const { dados: d, upsert } = useStore();
  const [supId, setSupId] = useState(estrategiaVigente(lote, hoje) ?? '');
  const [data, setData] = useState(hoje);
  const [erro, setErro] = useState<string | null>(null);
  const salvar = () => {
    if (!supId) return setErro('Escolha a estratégia.');
    if (data < lote.dataEntrada) return setErro('Data anterior à entrada do lote.');
    const estrategias = [...lote.estrategias.filter((e) => e.inicio !== data), { suplementoId: supId, inicio: data }].sort((a, b) => a.inicio.localeCompare(b.inicio));
    upsert('lotes', { ...lote, estrategias });
    logLote(upsert, lote.id, 'edição', `Estratégia: ${d.suplementos.find((s) => s.id === supId)?.nome} a partir de ${fmtData(data)}`, data);
    onClose();
  };
  return (
    <Modal open title={`Estratégia nutricional — ${lote.nome}`} onClose={onClose} footer={<><Button variant="secundario" onClick={onClose}>Cancelar</Button><Button onClick={salvar}>Vincular</Button></>}>
      <Field label="Estratégia">
        <Select value={supId} onChange={(e) => setSupId(e.target.value)}>
          <option value="">Selecione…</option>
          {d.suplementos.filter((s) => s.ativo || s.id === supId).map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
        </Select>
      </Field>
      <Field label="A partir de" hint="as estratégias anteriores ficam no histórico"><Input type="date" value={data} onChange={(e) => setData(e.target.value)} /></Field>
      <Erro msg={erro} />
    </Modal>
  );
}
