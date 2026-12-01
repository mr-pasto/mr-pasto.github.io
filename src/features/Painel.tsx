import { useMemo, useState } from 'react';
import { gerarAlertas, type Alerta } from '../domain/alertas';
import { diasEntre } from '../domain/datas';
import { capimPrincipal, NOME_AGUA, situacaoPasto, type SituacaoPasto } from '../domain/pastos';
import { todosCochos } from '../domain/suplementacao';
import { cabecasNaData, estrategiaVigente, gmdEfetivo, KG_POR_UA, ocupacaoNaData, pesoEstimado } from '../domain/zootecnia';
import { useStore } from '../store/store';
import { Badge, Button, Card, cx, Field, Input, num, NumInput, Select, Stat, Vazio } from '../ui/kit';
import type { Aba } from '../App';

const corSev = { alta: 'border-l-red-500 bg-red-50/50', media: 'border-l-amber-500 bg-amber-50/40', info: 'border-l-sky-500 bg-sky-50/40' };

export function statusPasto(s: SituacaoPasto) {
  switch (s.status) {
    case 'critico': return <Badge tom="vermelho">Crítico</Badge>;
    case 'atencao': return <Badge tom="amarelo">Atenção</Badge>;
    case 'ok': return <Badge tom="verde">Equilibrado</Badge>;
    case 'sobra': return <Badge tom="azul">Sobrando capim</Badge>;
    case 'vazio': return <Badge>Vazio</Badge>;
    default: return <Badge tom="amarelo">Sem avaliação</Badge>;
  }
}

export function diasCapimTxt(s: SituacaoPasto) {
  if (s.diasDeCapim === null) return '—';
  if (s.diasDeCapim === Infinity) return 'estável';
  return `${num(s.diasDeCapim)} dias`;
}

interface Filtros { entradaDesde: string; supId: string; retiro: string; pastoId: string; capim: string; pesoMin: number; pesoMax: number }
const SEM_FILTRO: Filtros = { entradaDesde: '', supId: '', retiro: '', pastoId: '', capim: '', pesoMin: NaN, pesoMax: NaN };

export function Painel({ hoje, irPara }: { hoje: string; irPara: (a: Aba) => void }) {
  const { dados: d } = useStore();
  const [f, setF] = useState<Filtros>(SEM_FILTRO);
  const [verFiltros, setVerFiltros] = useState(false);
  const temFiltro = JSON.stringify(f) !== JSON.stringify(SEM_FILTRO);

  const dados = useMemo(() => {
    const pastoOk = (pid: string | undefined) => {
      const p = d.pastos.find((x) => x.id === pid);
      return (!f.retiro || p?.retiro === f.retiro) && (!f.pastoId || pid === f.pastoId) && (!f.capim || !!p?.capins.some((c) => c.nome === f.capim));
    };
    const lotes = d.lotes.filter((l) => !l.encerrado).map((l) => {
      const cab = cabecasNaData(l, d.ajustes, hoje);
      const peso = pesoEstimado(l, d.pesagens, hoje);
      return { l, cab, peso, pastoId: ocupacaoNaData(l.id, d.ocupacoes, hoje)?.pastoId, supId: estrategiaVigente(l, hoje) };
    }).filter((x) =>
      (!f.entradaDesde || x.l.dataEntrada >= f.entradaDesde) &&
      (!f.supId || x.supId === f.supId) &&
      (!Number.isFinite(f.pesoMin) || x.peso >= f.pesoMin) &&
      (!Number.isFinite(f.pesoMax) || x.peso <= f.pesoMax) &&
      ((!f.retiro && !f.pastoId && !f.capim) || pastoOk(x.pastoId)),
    );
    const pastos = d.pastos.filter((p) => pastoOk(p.id));
    const sits = pastos.map((p) => situacaoPasto(p, d, hoje));
    const cab = lotes.reduce((s, x) => s + x.cab, 0);
    const pv = lotes.reduce((s, x) => s + x.cab * x.peso, 0);
    const area = pastos.reduce((s, p) => s + p.areaHa, 0);
    const uaPastos = sits.reduce((s, x) => s + x.carga.ua, 0);
    return {
      lotes, pastos, sits, cab,
      pesoMedio: cab ? pv / cab : 0,
      pesoEntradaMedio: cab ? lotes.reduce((s, x) => s + x.cab * x.l.pesoEntradaKg, 0) / cab : 0,
      gmd: cab ? lotes.reduce((s, x) => s + x.cab * gmdEfetivo(x.l, d.pesagens), 0) / cab : 0,
      uaHa: area > 0 ? uaPastos / area : 0,
      ua: pv / KG_POR_UA,
      alertas: gerarAlertas(d, hoje),
    };
  }, [d, hoje, f]);

  const retiros = [...new Set(d.pastos.map((p) => p.retiro))].sort();
  const capins = [...new Set(d.pastos.flatMap((p) => p.capins.map((c) => c.nome)))].sort();

  return (
    <div className="space-y-5">
      <Card title="Resumo da fazenda" action={
        <div className="flex gap-2">
          {temFiltro && <Button variant="fantasma" onClick={() => setF(SEM_FILTRO)}>Limpar filtros</Button>}
          <Button variant="secundario" onClick={() => setVerFiltros(!verFiltros)}>Filtros{temFiltro ? ' (ativos)' : ''}</Button>
        </div>
      }>
        {verFiltros ? (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-7">
            <Field label="Entrada a partir de"><Input type="date" value={f.entradaDesde} onChange={(e) => setF({ ...f, entradaDesde: e.target.value })} /></Field>
            <Field label="Suplemento / estratégia">
              <Select value={f.supId} onChange={(e) => setF({ ...f, supId: e.target.value })}>
                <option value="">Todos</option>
                {d.suplementos.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
              </Select>
            </Field>
            <Field label="Retiro">
              <Select value={f.retiro} onChange={(e) => setF({ ...f, retiro: e.target.value, pastoId: '' })}>
                <option value="">Todos</option>
                {retiros.map((r) => <option key={r}>{r}</option>)}
              </Select>
            </Field>
            <Field label="Pasto">
              <Select value={f.pastoId} onChange={(e) => setF({ ...f, pastoId: e.target.value })}>
                <option value="">Todos</option>
                {d.pastos.filter((p) => !f.retiro || p.retiro === f.retiro).map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
              </Select>
            </Field>
            <Field label="Espécie de capim">
              <Select value={f.capim} onChange={(e) => setF({ ...f, capim: e.target.value })}>
                <option value="">Todas</option>
                {capins.map((c) => <option key={c}>{c}</option>)}
              </Select>
            </Field>
            <Field label="Peso mín. (kg)"><NumInput value={f.pesoMin} onChange={(v) => setF({ ...f, pesoMin: v })} /></Field>
            <Field label="Peso máx. (kg)"><NumInput value={f.pesoMax} onChange={(v) => setF({ ...f, pesoMax: v })} /></Field>
          </div>
        ) : (
          <p className="text-sm text-stone-500">{temFiltro ? `Mostrando ${dados.lotes.length} lote(s) e ${dados.pastos.length} pasto(s) que atendem aos filtros.` : 'Use os filtros para ver só um retiro, pasto, capim, estratégia ou faixa de peso.'}</p>
        )}
      </Card>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Rebanho" value={`${num(dados.cab)} cab.`} hint={`${num(dados.ua)} UA · ${dados.lotes.length} lotes`} />
        <Stat label="Lotação média" value={`${num(dados.uaHa, 2)} UA/ha`} hint={`${dados.pastos.length} pastos monitorados`} />
        <Stat label="Peso médio atual" value={`${num(dados.pesoMedio)} kg`} hint={`entrada média ${num(dados.pesoEntradaMedio)} kg`} />
        <Stat label="GMD médio" value={`${num(dados.gmd, 3)} kg`} hint="ponderado por cabeça" tone={dados.gmd >= 0.5 ? 'bom' : dados.gmd < 0.3 ? 'ruim' : 'alerta'} />
        <Stat label="Pendências" value={dados.alertas.length} hint={`${dados.alertas.filter((a) => a.severidade === 'alta').length} prioritárias`} tone={dados.alertas.some((a) => a.severidade === 'alta') ? 'ruim' : dados.alertas.length ? 'alerta' : 'bom'} />
      </div>

      <div className="grid gap-5 lg:grid-cols-5">
        <Card title="O que precisa de atenção" className="lg:col-span-3">
          {dados.alertas.length === 0 ? (
            <Vazio>Tudo em ordem. Nenhuma pendência hoje. 🌱</Vazio>
          ) : (
            <ul className="max-h-[420px] space-y-2 overflow-y-auto">
              {dados.alertas.map((a: Alerta) => (
                <li key={a.id}>
                  <button onClick={() => irPara(a.aba)} className={cx('w-full rounded-xl border-l-4 px-3 py-2.5 text-left transition hover:brightness-95', corSev[a.severidade])}>
                    <div className="text-sm font-medium text-stone-900">{a.titulo}</div>
                    <div className="text-xs text-stone-600">{a.detalhe}</div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Pastos" className="lg:col-span-2" action={<button className="text-xs font-medium text-pasto-700" onClick={() => irPara('pastos')}>ver todos →</button>}>
          <ul className="max-h-[420px] space-y-3 overflow-y-auto">
            {dados.sits.map((s) => {
              const pct = s.diasDeCapim === null ? 0 : s.diasDeCapim === Infinity ? 100 : Math.min(100, (s.diasDeCapim / 60) * 100);
              return (
                <li key={s.pasto.id}>
                  <div className="flex items-center justify-between gap-2 text-sm"><span className="font-medium text-stone-800">{s.pasto.nome}</span>{statusPasto(s)}</div>
                  <div className="mt-1 flex items-center gap-2">
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-stone-100"><div className={cx('h-full rounded-full', s.status === 'critico' ? 'bg-red-500' : s.status === 'atencao' ? 'bg-amber-500' : 'bg-pasto-600')} style={{ width: `${pct}%` }} /></div>
                    <span className="w-20 text-right text-xs tabular-nums text-stone-500">{diasCapimTxt(s)}</span>
                  </div>
                  <div className="mt-0.5 text-xs text-stone-500">{num(s.carga.cabecas)} cab. · {num(s.uaHa, 2)} UA/ha · {capimPrincipal(s.pasto)}</div>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>

      <Velocimetros hoje={hoje} pastoIds={new Set(dados.pastos.map((p) => p.id))} supFiltro={f.supId} />

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Taxa de lotação por pastagem">
          {dados.sits.length === 0 ? <Vazio>Nenhum pasto.</Vazio> : (
            <BarrasH itens={[...dados.sits].sort((a, b) => b.uaHa - a.uaHa).map((s) => ({ k: s.pasto.nome, v: s.uaHa, txt: s.carga.cabecas ? `${num(s.uaHa, 2)} UA/ha` : 'vazio', cor: !s.carga.cabecas ? '#d6d3d1' : s.uaHa <= 1.5 ? '#78ae66' : s.uaHa <= 3 ? '#355e2c' : '#c2412f' }))} />
          )}
          <Legenda itens={[['#d6d3d1', 'Vazio'], ['#78ae66', 'Leve (≤ 1,5)'], ['#355e2c', 'Ótima (1,5–3,0)'], ['#c2412f', 'Superlotação (> 3,0)']]} />
        </Card>
        <Card title="Fontes de água">
          <BarrasH itens={(Object.keys(NOME_AGUA) as (keyof typeof NOME_AGUA)[]).map((k) => {
            const n = dados.pastos.filter((p) => p.tipoAgua === k).length;
            return { k: NOME_AGUA[k], v: n, txt: `${n} pasto(s) · ${num(dados.pastos.length ? (n / dados.pastos.length) * 100 : 0)}%`, cor: '#2b7a99' };
          })} />
        </Card>
        <Card title="Rebanho por parceiro">
          {(() => {
            const m = new Map<string, number>();
            dados.lotes.forEach((x) => m.set(x.l.parceiro || 'Sem parceiro', (m.get(x.l.parceiro || 'Sem parceiro') ?? 0) + x.cab));
            const itens = [...m.entries()].sort((a, b) => b[1] - a[1]);
            return itens.length === 0 ? <Vazio>Nenhum lote.</Vazio> : <BarrasH itens={itens.map(([k, v]) => ({ k, v, txt: `${num(v)} cab. · ${num(dados.cab ? (v / dados.cab) * 100 : 0)}%`, cor: '#7a4fa0' }))} />;
          })()}
        </Card>
        <Card title="Variedades de capim (área)">
          {(() => {
            const m = new Map<string, number>();
            dados.pastos.forEach((p) => p.capins.forEach((c) => m.set(c.nome, (m.get(c.nome) ?? 0) + (p.areaHa * c.proporcao) / 100)));
            const itens = [...m.entries()].sort((a, b) => b[1] - a[1]);
            const total = itens.reduce((s, x) => s + x[1], 0);
            return itens.length === 0 ? <Vazio>Nenhuma espécie cadastrada.</Vazio> : <BarrasH itens={itens.map(([k, v]) => ({ k, v, txt: `${num(v, 1)} ha · ${num(total ? (v / total) * 100 : 0)}%`, cor: '#4c8f3c' }))} />;
          })()}
        </Card>
      </div>
    </div>
  );
}

function BarrasH({ itens }: { itens: { k: string; v: number; txt: string; cor: string }[] }) {
  const max = Math.max(1e-9, ...itens.map((i) => i.v));
  return (
    <div className="space-y-2 text-sm">
      {itens.map((i) => (
        <div key={i.k}>
          <div className="mb-0.5 flex justify-between gap-2"><span className="truncate text-stone-700">{i.k}</span><span className="shrink-0 tabular-nums text-stone-500">{i.txt}</span></div>
          <div className="h-3 rounded bg-stone-100"><div className="h-full rounded" style={{ width: `${Math.max(i.v > 0 ? 2 : 0, (i.v / max) * 100)}%`, background: i.cor }} /></div>
        </div>
      ))}
    </div>
  );
}

function Legenda({ itens }: { itens: [string, string][] }) {
  return <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-stone-600">{itens.map(([c, t]) => <span key={t} className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: c }} />{t}</span>)}</div>;
}

/** Consumo real × previsto por suplemento (últimos 60 dias), no estilo velocímetro da versão antiga. */
function Velocimetros({ hoje, pastoIds, supFiltro }: { hoje: string; pastoIds: Set<string>; supFiltro: string }) {
  const { dados: d } = useStore();
  const porSup = useMemo(() => {
    const m = new Map<string, { cd: number; real: number }>();
    for (const c of todosCochos(d, hoje)) {
      if (!pastoIds.has(c.pastoId) || (supFiltro && c.suplemento.id !== supFiltro)) continue;
      for (const p of c.periodos) {
        if (diasEntre(p.fim, hoje) > 60 || !Number.isFinite(p.pctPV)) continue;
        const x = m.get(c.suplemento.id) ?? { cd: 0, real: 0 };
        x.cd += p.cabecaDias;
        x.real += p.pctPV * p.cabecaDias;
        m.set(c.suplemento.id, x);
      }
    }
    return [...m.entries()].map(([id, x]) => ({ sup: d.suplementos.find((s) => s.id === id)!, real: x.real / x.cd })).filter((x) => x.sup);
  }, [d, hoje, pastoIds, supFiltro]);

  return (
    <Card title="Metas e auditoria de consumo de suplemento (últimos 60 dias)">
      {porSup.length === 0 ? <Vazio>Sem períodos de consumo medidos nos últimos 60 dias.</Vazio> : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {porSup.map(({ sup, real }) => {
            const desvio = sup.consumoAlvoPctPV > 0 ? (real / sup.consumoAlvoPctPV - 1) * 100 : 0;
            const cor = Math.abs(desvio) <= 5 ? '#2e8552' : Math.abs(desvio) <= 20 ? '#c98516' : '#c2412f';
            const ang = Math.max(-90, Math.min(90, (desvio / 50) * 90)); // ±50% = extremos
            return (
              <div key={sup.id} className="rounded-2xl border border-stone-200 p-3 text-center">
                <div className="truncate text-sm font-medium text-stone-800">{sup.nome}</div>
                <svg viewBox="0 0 120 70" className="mx-auto mt-1 w-40" role="img" aria-label={`Desvio de ${num(desvio)}%`}>
                  <path d="M10 60 A50 50 0 0 1 110 60" fill="none" stroke="#e7e5e4" strokeWidth="10" />
                  <path d="M37 18 A50 50 0 0 1 83 18" fill="none" stroke="#c98516" strokeWidth="10" opacity="0.35" />
                  <path d="M53 10.5 A50 50 0 0 1 67 10.5" fill="none" stroke="#2e8552" strokeWidth="10" opacity="0.5" />
                  <line x1="60" y1="60" x2={60 + 42 * Math.sin((ang * Math.PI) / 180)} y2={60 - 42 * Math.cos((ang * Math.PI) / 180)} stroke={cor} strokeWidth="3" strokeLinecap="round" />
                  <circle cx="60" cy="60" r="4" fill={cor} />
                </svg>
                <div className="text-lg font-semibold tabular-nums" style={{ color: cor }}>{desvio > 0 ? '+' : ''}{num(desvio)}%</div>
                <div className="text-xs text-stone-500">real {num(real, 3)}% PV · previsto {num(sup.consumoAlvoPctPV, 3)}% PV</div>
              </div>
            );
          })}
        </div>
      )}
      <Legenda itens={[['#2e8552', 'No alvo (±5%)'], ['#c98516', 'Alerta (±20%)'], ['#c2412f', 'Crítico (> 20%)']]} />
    </Card>
  );
}
