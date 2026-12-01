import { FileSpreadsheet } from 'lucide-react';
import { lazy, Suspense, useMemo, useState } from 'react';
import { alocacaoNaData, categoriaAnimal, gmdAnimal, idadeMeses, trajetoriaAnimal, ultimoPesoAnimal } from '../domain/animais';
import { fmtData } from '../domain/datas';
import type { Animal } from '../domain/types';
import { ocupacaoNaData } from '../domain/zootecnia';
import { novoId, useStore } from '../store/store';
import { Badge, brl, Button, Card, confirmar, Erro, Field, Input, Modal, num, NumInput, Select, Stat, Tabela, Td, validar, Vazio } from '../ui/kit';

import { RACAS } from '../domain/importacao';
export { RACAS };
const ImportarAnimais = lazy(() => import('./ImportarAnimais').then((m) => ({ default: m.ImportarAnimais })));
const POR_PAGINA = 25;

export function Animais({ hoje }: { hoje: string }) {
  const { dados: d, pode } = useStore();
  const [importando, setImportando] = useState(false);
  const [busca, setBusca] = useState('');
  const [loteF, setLoteF] = useState('');
  const [situacao, setSituacao] = useState<'ativo' | 'todos'>('ativo');
  const [pagina, setPagina] = useState(0);
  const [relatorio, setRelatorio] = useState<Animal | null>(null);
  const [editando, setEditando] = useState<Animal | null | 'novo'>(null);

  const linhas = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return d.animais
      .filter((a) => (situacao === 'todos' || a.situacao === 'ativo') && (!q || a.brinco.toLowerCase().includes(q) || a.rfid?.toLowerCase().includes(q) || a.sisbov?.includes(q)))
      .map((a) => ({ a, loteId: alocacaoNaData(a.id, d.alocacoesAnimais, hoje)?.loteId }))
      .filter((x) => !loteF || x.loteId === loteF)
      .sort((x, y) => x.a.brinco.localeCompare(y.a.brinco, 'pt-BR', { numeric: true }));
  }, [d.animais, d.alocacoesAnimais, busca, loteF, situacao, hoje]);
  const paginas = Math.max(1, Math.ceil(linhas.length / POR_PAGINA));
  const pag = Math.min(pagina, paginas - 1);
  const ativos = d.animais.filter((a) => a.situacao === 'ativo');
  const pesoMedio = ativos.length ? ativos.reduce((s, a) => s + a.pesoInicialKg, 0) / ativos.length : 0;
  const investimento = ativos.reduce((s, a) => s + (a.valorCompra ?? 0), 0);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-3">
        <Stat label="Animais identificados" value={num(ativos.length)} hint={`${d.animais.length} no cadastro`} />
        <Stat label="Peso de entrada médio" value={`${num(pesoMedio)} kg`} />
        <Stat label="Investimento acumulado" value={brl(investimento, 0)} hint="valor de compra dos ativos" />
      </div>

      <ConsultaBrinco hoje={hoje} onRelatorio={setRelatorio} />

      <Card title="Gestão animal individual" action={
        <div className="flex flex-wrap justify-end gap-2">
          {pode('lotes') && <Button variant="secundario" onClick={() => setImportando(true)}><FileSpreadsheet className="mr-1 inline h-4 w-4" />Importar planilha</Button>}
          <Button onClick={() => setEditando('novo')}>+ Cadastrar animal</Button>
        </div>
      }>
        <div className="mb-3 grid grid-cols-2 gap-2 md:grid-cols-3">
          <Input placeholder="Buscar brinco, chip ou SISBOV…" value={busca} onChange={(e) => { setBusca(e.target.value); setPagina(0); }} />
          <Select value={loteF} onChange={(e) => { setLoteF(e.target.value); setPagina(0); }}>
            <option value="">Todos os lotes</option>
            {d.lotes.filter((l) => !l.encerrado).map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}
          </Select>
          <Select value={situacao} onChange={(e) => setSituacao(e.target.value as typeof situacao)}>
            <option value="ativo">Somente ativos</option>
            <option value="todos">Todos (inclui mortos/vendidos)</option>
          </Select>
        </div>
        {linhas.length === 0 ? (
          <Vazio>Nenhum animal correspondente no cadastro individual.</Vazio>
        ) : (
          <Tabela cab={['Brinco', 'Raça · sexo', 'Categoria', 'Peso inicial', 'Último peso', 'GMD', 'Lote atual', '']}>
            {linhas.slice(pag * POR_PAGINA, (pag + 1) * POR_PAGINA).map(({ a, loteId }) => {
              const ult = ultimoPesoAnimal(a, d);
              const g = gmdAnimal(a, d);
              return (
                <tr key={a.id} className="cursor-pointer hover:bg-stone-50" onClick={() => setRelatorio(a)}>
                  <Td left><span className="font-medium">{a.brinco}</span>{a.rfid && <div className="text-xs text-stone-500">{a.rfid}</div>}</Td>
                  <Td>{a.raca} · {a.sexo === 'M' ? 'M' : 'F'}</Td>
                  <Td>{categoriaAnimal(a.sexo, idadeMeses(a.nascimento, hoje))}</Td>
                  <Td>{num(a.pesoInicialKg)} kg</Td>
                  <Td>{num(ult.peso)} kg<div className="text-xs text-stone-500">{fmtData(ult.data)}</div></Td>
                  <Td>{g === null ? '—' : num(g, 3)}</Td>
                  <Td>{a.situacao !== 'ativo' ? <Badge>{a.situacao}</Badge> : d.lotes.find((l) => l.id === loteId)?.nome ?? <Badge tom="amarelo">sem lote</Badge>}</Td>
                  <Td><span className="text-xs font-medium text-pasto-700">relatório</span></Td>
                </tr>
              );
            })}
          </Tabela>
        )}
        {paginas > 1 && (
          <div className="mt-3 flex items-center justify-end gap-2 text-sm">
            <Button variant="secundario" disabled={pag === 0} onClick={() => setPagina(pag - 1)}>Anterior</Button>
            <span className="text-stone-500">{pag + 1} de {paginas} · {num(linhas.length)} animais</span>
            <Button variant="secundario" disabled={pag >= paginas - 1} onClick={() => setPagina(pag + 1)}>Próxima</Button>
          </div>
        )}
      </Card>

      {relatorio && <RelatorioAnimal animal={relatorio} hoje={hoje} onClose={() => setRelatorio(null)} onEditar={() => { setEditando(relatorio); setRelatorio(null); }} />}
      {editando && <ModalAnimal animal={editando === 'novo' ? null : editando} hoje={hoje} onClose={() => setEditando(null)} />}
      {importando && <Suspense fallback={null}><ImportarAnimais hoje={hoje} onClose={() => setImportando(false)} /></Suspense>}
    </div>
  );
}

/** Consulta instantânea por brinco/RFID (também usada no Manejo). */
export function ConsultaBrinco({ hoje, onRelatorio }: { hoje: string; onRelatorio?: (a: Animal) => void }) {
  const { dados: d } = useStore();
  const [q, setQ] = useState('');
  const termo = q.trim().toLowerCase();
  const a = termo ? d.animais.find((x) => x.brinco.toLowerCase() === termo || x.rfid?.toLowerCase() === termo || x.sisbov === termo) : undefined;
  const al = a ? alocacaoNaData(a.id, d.alocacoesAnimais, hoje) : undefined;
  const lote = d.lotes.find((l) => l.id === al?.loteId);
  const pasto = lote ? d.pastos.find((p) => p.id === ocupacaoNaData(lote.id, d.ocupacoes, hoje)?.pastoId) : undefined;
  const idade = a ? idadeMeses(a.nascimento, hoje) : null;
  return (
    <Card title="Consulta de animal">
      <Input placeholder="Digite o brinco ou RFID…" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" inputMode="search" />
      {!termo ? (
        <p className="mt-2 text-sm text-stone-500">Aguardando o número do brinco para consulta instantânea.</p>
      ) : !a ? (
        <p className="mt-2 text-sm text-stone-500">Nenhum animal com esse brinco/RFID.</p>
      ) : (
        <div className="mt-3 grid grid-cols-2 gap-3 text-sm md:grid-cols-5">
          <Info k="Brinco" v={`${a.brinco}${a.rfid ? ` · chip ${a.rfid}` : ''}${a.sisbov && a.sisbov !== a.brinco ? ` · SISBOV ${a.sisbov}` : ''}`} />
          <Info k="Peso" v={`inicial ${num(a.pesoInicialKg)} · último ${num(ultimoPesoAnimal(a, d).peso)} kg`} />
          <Info k="Idade · categoria" v={`${idade === null ? '—' : `${idade} meses`} · ${categoriaAnimal(a.sexo, idade)}`} />
          <Info k="Localização atual" v={lote ? `${lote.nome}${pasto ? ` · ${pasto.nome}` : ''}` : a.situacao !== 'ativo' ? a.situacao : 'sem lote'} />
          {onRelatorio && <div className="flex items-end"><Button variant="secundario" onClick={() => onRelatorio(a)}>Ver relatório completo</Button></div>}
        </div>
      )}
    </Card>
  );
}

function Info({ k, v }: { k: string; v: string }) {
  return <div className="rounded-xl bg-stone-50 px-3 py-2"><div className="text-xs text-stone-500">{k}</div><div className="font-medium text-stone-900">{v}</div></div>;
}

function RelatorioAnimal({ animal, hoje, onClose, onEditar }: { animal: Animal; hoje: string; onClose: () => void; onEditar: () => void }) {
  const { dados: d, remover } = useStore();
  const traj = useMemo(() => trajetoriaAnimal(animal, d, hoje), [animal, d, hoje]);
  const nutricao = traj.reduce((s, t) => s + t.custo, 0);
  const dias = traj.reduce((s, t) => s + t.dias, 0);
  const pesagens = d.pesagensAnimais.filter((p) => p.animalId === animal.id).sort((a, b) => b.data.localeCompare(a.data));
  const idade = idadeMeses(animal.nascimento, hoje);
  const g = gmdAnimal(animal, d);
  return (
    <Modal open largo title={`Relatório individual — brinco ${animal.brinco}`} onClose={onClose}
      footer={<>
        <Button variant="perigo" className="mr-auto" onClick={() => confirmar(`Excluir o animal ${animal.brinco} e todo o histórico dele?`).then((ok) => { if (ok) { remover('animais', animal.id); onClose(); } })}>Excluir</Button>
        <Button variant="secundario" onClick={onEditar}>Editar</Button>
        <Button onClick={onClose}>Fechar</Button>
      </>}>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Info k="Raça · sexo" v={`${animal.raca} · ${animal.sexo === 'M' ? 'Macho' : 'Fêmea'}`} />
        <Info k="Nascimento · idade" v={`${animal.nascimento ? animal.nascimento.split('-').reverse().join('/') : '—'} · ${idade === null ? '—' : `${idade} m`}`} />
        <Info k="Origem" v={animal.origem ?? '—'} />
        {(animal.sisbov || animal.rfid) && <Info k="SISBOV · chip" v={`${animal.sisbov ?? '—'} · ${animal.rfid ?? '—'}`} />}
        <Info k="GMD individual" v={g === null ? '—' : `${num(g, 3)} kg/dia`} />
      </div>

      <h4 className="text-sm font-semibold text-stone-800">Trajetória: lotes, pastos e nutrição</h4>
      {traj.length === 0 ? <Vazio>O animal ainda não passou por nenhum lote.</Vazio> : (
        <Tabela cab={['Lote · pasto', 'Nutrição', 'Início / fim', 'Dias', 'Consumo (kg)', 'R$/kg', 'Custo']}>
          {traj.map((t, i) => (
            <tr key={i}>
              <Td left><div className="font-medium">{t.loteNome}</div><div className="text-xs text-stone-500">{t.pastoNome}</div></Td>
              <Td>{t.suplementos.join(', ') || '—'}</Td>
              <Td>{fmtData(t.inicio)} → {t.fim ? fmtData(t.fim) : <Badge tom="verde">atual</Badge>}</Td>
              <Td>{t.dias}</Td>
              <Td>{num(t.consumoKg, 1)}</Td>
              <Td>{t.consumoKg > 0 ? brl(t.custo / t.consumoKg) : '—'}</Td>
              <Td>{brl(t.custo)}</Td>
            </tr>
          ))}
        </Tabela>
      )}

      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Info k="Preço de compra" v={brl(animal.valorCompra ?? 0)} />
        <Info k="Nutrição acumulada" v={brl(nutricao)} />
        <Info k="Custo total atual" v={brl((animal.valorCompra ?? 0) + nutricao)} />
        <Info k="Estadia acumulada" v={`${dias} dias`} />
      </div>

      <h4 className="text-sm font-semibold text-stone-800">Pesagens individuais</h4>
      <ul className="divide-y divide-stone-100 text-sm">
        <li className="flex justify-between py-1"><span>Entrada: {num(animal.pesoInicialKg)} kg</span><span className="text-stone-500">{fmtData(animal.dataEntrada)}</span></li>
        {pesagens.map((p) => (
          <li key={p.id} className="flex justify-between py-1">
            <span>{num(p.pesoKg, 1)} kg</span>
            <span className="flex items-center gap-2 text-stone-500">{fmtData(p.data)}<button className="text-xs text-stone-300 hover:text-red-600" onClick={() => confirmar('Excluir esta pesagem?').then((ok) => ok && remover('pesagensAnimais', p.id))}>✕</button></span>
          </li>
        ))}
      </ul>
      <p className="text-xs text-stone-500">O custo de nutrição é o quinhão do animal no suplemento fornecido aos pastos por onde o lote dele passou (rateio por peso vivo × dias), ao preço vigente em cada fornecimento.</p>
    </Modal>
  );
}

export function ModalAnimal({ animal, hoje, onClose, loteInicial }: { animal: Animal | null; hoje: string; onClose: () => void; loteInicial?: string }) {
  const { dados: d, upsert } = useStore();
  const [f, setF] = useState<Animal>(animal ?? { id: novoId(), brinco: '', raca: 'Nelore', sexo: 'M', pesoInicialKg: NaN, dataEntrada: hoje, situacao: 'ativo' });
  const [loteId, setLoteId] = useState(loteInicial ?? (animal ? '' : ''));
  const [erro, setErro] = useState<string | null>(null);
  const set = <K extends keyof Animal>(k: K, v: Animal[K]) => setF((x) => ({ ...x, [k]: v }));
  const [ano, mes] = (f.nascimento ?? '').split('-');
  const setNasc = (a?: string, m?: string) => set('nascimento', a && m ? `${a}-${m.padStart(2, '0')}` : undefined);
  const lotesAtivos = d.lotes.filter((l) => !l.encerrado);

  const salvar = () => {
    const e = validar([
      [f.brinco.trim() !== '', 'Informe o número do brinco.'],
      [!d.animais.some((a) => a.id !== f.id && a.situacao === 'ativo' && a.brinco.trim().toLowerCase() === f.brinco.trim().toLowerCase()), 'Já existe um animal ativo com esse brinco.'],
      [!f.rfid?.trim() || !d.animais.some((a) => a.id !== f.id && a.rfid?.trim() === f.rfid?.trim()), 'Esse RFID já está em outro animal.'],
      [!f.sisbov?.trim() || !d.animais.some((a) => a.id !== f.id && a.situacao === 'ativo' && a.sisbov?.trim() === f.sisbov?.trim()), 'Esse SISBOV já está em outro animal ativo.'],
      [f.pesoInicialKg > 0 && f.pesoInicialKg < 1500, 'Informe o peso inicial.'],
    ]);
    if (e) return setErro(e);
    upsert('animais', { ...f, brinco: f.brinco.trim(), rfid: f.rfid?.trim() || undefined, sisbov: f.sisbov?.trim() || undefined, origem: f.origem?.trim() || undefined });
    if (!animal && loteId) upsert('alocacoesAnimais', { id: novoId(), animalId: f.id, loteId, inicio: f.dataEntrada });
    onClose();
  };

  return (
    <Modal open largo title={animal ? `Editar animal ${animal.brinco}` : 'Cadastrar novo animal'} onClose={onClose} footer={<><Button variant="secundario" onClick={onClose}>Cancelar</Button><Button onClick={salvar}>Salvar animal</Button></>}>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Field label="Número do brinco"><Input value={f.brinco} onChange={(e) => set('brinco', e.target.value)} autoFocus /></Field>
        <Field label="SISBOV"><Input value={f.sisbov ?? ''} onChange={(e) => set('sisbov', e.target.value)} inputMode="numeric" /></Field>
        <Field label="Chip (RFID)">
          <div className="flex gap-1">
            <Input value={f.rfid ?? ''} onChange={(e) => set('rfid', e.target.value)} />
            <Button variant="secundario" title="Gerar código" onClick={() => set('rfid', `982${String(Date.now()).slice(-12)}`)}>Gerar</Button>
          </div>
        </Field>
        <Field label="Raça">
          <Select value={f.raca} onChange={(e) => set('raca', e.target.value)}>
            {(RACAS.includes(f.raca) ? RACAS : [f.raca, ...RACAS]).map((r) => <option key={r}>{r}</option>)}
          </Select>
        </Field>
        <Field label="Sexo">
          <Select value={f.sexo} onChange={(e) => set('sexo', e.target.value as Animal['sexo'])}>
            <option value="M">Macho</option>
            <option value="F">Fêmea</option>
          </Select>
        </Field>
        <Field label="Peso inicial (kg)"><NumInput value={f.pesoInicialKg} onChange={(v) => set('pesoInicialKg', v)} /></Field>
        <Field label="Data de entrada"><Input type="date" value={f.dataEntrada} onChange={(e) => set('dataEntrada', e.target.value)} /></Field>
        <Field label="Valor de compra (R$)"><NumInput value={f.valorCompra ?? NaN} onChange={(v) => set('valorCompra', Number.isFinite(v) ? v : undefined)} /></Field>
        <Field label="Origem / fornecedor"><Input value={f.origem ?? ''} onChange={(e) => set('origem', e.target.value)} /></Field>
        <Field label="Mês de nascimento">
          <Select value={mes ?? ''} onChange={(e) => setNasc(ano || String(new Date().getFullYear() - 1), e.target.value)}>
            <option value="">—</option>
            {Array.from({ length: 12 }, (_, i) => <option key={i} value={String(i + 1).padStart(2, '0')}>{String(i + 1).padStart(2, '0')}</option>)}
          </Select>
        </Field>
        <Field label="Ano de nascimento"><NumInput value={ano ? Number(ano) : NaN} onChange={(v) => setNasc(Number.isFinite(v) ? String(v) : undefined, mes || '01')} step={1} /></Field>
        {animal ? (
          <Field label="Situação">
            <Select value={f.situacao} onChange={(e) => set('situacao', e.target.value as Animal['situacao'])}>
              <option value="ativo">Ativo</option>
              <option value="morto">Morto</option>
              <option value="vendido">Vendido</option>
            </Select>
          </Field>
        ) : (
          <Field label="Lote">
            <Select value={loteId} onChange={(e) => setLoteId(e.target.value)}>
              <option value="">— sem lote —</option>
              {lotesAtivos.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}
            </Select>
          </Field>
        )}
      </div>
      {!animal && <p className="text-xs text-stone-500">O animal identificado é um detalhamento do lote: a contagem de cabeças do lote continua vindo da entrada e dos ajustes.</p>}
      <Erro msg={erro} />
    </Modal>
  );
}
