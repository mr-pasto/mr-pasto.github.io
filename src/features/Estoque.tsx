import { FileText, Paperclip, Pencil, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { fmtData } from '../domain/datas';
import { precoMedioItem, saldoItem } from '../domain/estoque';
import { precoAlimentoNaData } from '../domain/nutricao';
import type { AnexoInfo, ItemEstoque, MovEstoque } from '../domain/types';
import { abrirAnexo, excluirAnexo, prepararArquivo, salvarAnexo } from '../store/anexos';
import { novoId, useStore } from '../store/store';
import { Badge, BotaoIcone, brl, Button, Card, confirmar, cx, Erro, Field, Input, Modal, num, NumInput, Select, Tabela, Td, validar, Vazio } from '../ui/kit';

const MOTIVOS_SAIDA = ['Ajuste de inventário', 'Perda / descarte (mofo, umidade)', 'Fornecimento direto no cocho', 'Venda de excedente', 'Outro'];

export function Estoque({ hoje }: { hoje: string }) {
  const { dados: d } = useStore();
  const [aba, setAba] = useState<'saldos' | 'lancar' | 'extrato'>('saldos');
  const [novoItem, setNovoItem] = useState<ItemEstoque | null | 'novo'>(null);
  const criticos = d.itensEstoque.filter((i) => saldoItem(i.id, d.movEstoque) < i.minimoKg);

  return (
    <div className="space-y-5">
      <Card title="Controle integrado de estoque" action={<Button variant="secundario" onClick={() => setNovoItem('novo')}>+ Cadastrar item</Button>}>
        <div className="inline-flex rounded-xl bg-stone-100 p-1 text-sm">
          {([['saldos', 'Saldos atuais'], ['lancar', 'Lançar entrada / saída'], ['extrato', 'Extrato']] as const).map(([id, nome]) => (
            <button key={id} onClick={() => setAba(id)} className={cx('rounded-lg px-3 py-1.5 font-medium', aba === id ? 'bg-white text-pasto-800 shadow-sm' : 'text-stone-600')}>{nome}</button>
          ))}
        </div>
        {criticos.length > 0 && <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">Estoque crítico: {criticos.map((i) => i.nome).join(', ')}.</p>}
      </Card>
      {aba === 'saldos' && <Saldos hoje={hoje} onEditar={setNovoItem} />}
      {aba === 'lancar' && <Lancamentos hoje={hoje} />}
      {aba === 'extrato' && <Extrato hoje={hoje} />}
      {novoItem && <ModalItem hoje={hoje} item={novoItem === 'novo' ? null : novoItem} onClose={() => setNovoItem(null)} />}
    </div>
  );
}

/** Exclui o item do catálogo (com o extrato dele), depois de confirmar. */
async function excluirItem(i: ItemEstoque, remover: (c: 'itensEstoque', id: string) => void) {
  if (await confirmar(`Excluir "${i.nome}" do catálogo? O extrato de movimentações dele também será apagado.`)) { remover('itensEstoque', i.id); return true; }
  return false;
}

/** Preço de referência do item: o do alimento/produto ligado; sem ligação, o preço médio das compras. */
export function precoReferencia(i: ItemEstoque, d: ReturnType<typeof useStore>['dados'], hoje: string): { valor: number | null; fonte: string } {
  const al = i.alimentoId ? d.alimentos.find((a) => a.id === i.alimentoId) : undefined;
  if (al) return { valor: precoAlimentoNaData(al, hoje), fonte: 'preço do alimento' };
  const sup = i.suplementoId ? d.suplementos.find((x) => x.id === i.suplementoId) : undefined;
  if (sup && sup.modo === 'comercial') return { valor: sup.precoKgMN, fonte: 'preço do produto' };
  return { valor: precoMedioItem(i.id, d.movEstoque), fonte: 'preço médio das compras' };
}

function Saldos({ hoje, onEditar }: { hoje: string; onEditar: (i: ItemEstoque) => void }) {
  const { dados: d, remover } = useStore();
  const [tipo, setTipo] = useState<'' | ItemEstoque['tipo']>('');
  const itens = d.itensEstoque.filter((i) => !tipo || i.tipo === tipo).sort((a, b) => a.nome.localeCompare(b.nome));
  return (
    <Card title="Saldos atuais" action={
      <Select value={tipo} onChange={(e) => setTipo(e.target.value as typeof tipo)} className="w-48">
        <option value="">Todos os itens</option>
        <option value="insumo">Insumos (matéria-prima)</option>
        <option value="comercial">Comerciais (ensacados / misturas)</option>
      </Select>
    }>
      {itens.length === 0 ? <Vazio>Nenhum item no catálogo. Cadastre os insumos e produtos que você estoca.</Vazio> : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {itens.map((i) => {
            const saldo = saldoItem(i.id, d.movEstoque);
            const ref = precoReferencia(i, d, hoje);
            const critico = saldo < i.minimoKg;
            const pct = i.minimoKg > 0 ? Math.min(100, (saldo / (i.minimoKg * 3)) * 100) : 100;
            const vinculo = i.alimentoId ? d.alimentos.find((a) => a.id === i.alimentoId)?.nome : i.suplementoId ? d.suplementos.find((s) => s.id === i.suplementoId)?.nome : undefined;
            return (
              <div key={i.id} className={cx('rounded-2xl border p-3', critico ? 'border-red-200 bg-red-50/40' : 'border-stone-200 bg-white')}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-stone-900">{i.nome}</div>
                    <div className="text-xs text-stone-500">{i.tipo === 'insumo' ? 'Insumo' : 'Comercial'}{vinculo ? ` · ligado a ${vinculo}` : ''}</div>
                  </div>
                  <Badge tom={critico ? 'vermelho' : 'verde'}>{critico ? 'Crítico' : 'Seguro'}</Badge>
                </div>
                <div className="mt-2 text-2xl font-semibold tabular-nums">{num(saldo)} kg</div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-stone-100"><div className={cx('h-full', critico ? 'bg-red-500' : 'bg-pasto-600')} style={{ width: `${Math.max(2, pct)}%` }} /></div>
                <div className="mt-1 flex justify-between text-xs text-stone-500"><span>mínimo {num(i.minimoKg)} kg</span><span title={ref.fonte}>{ref.valor === null ? 'sem preço' : `${brl(ref.valor)}/kg`}</span></div>
                <div className="mt-2 flex justify-end gap-1 border-t border-stone-100 pt-2">
                  <BotaoIcone titulo="Editar item, preço e saldo" onClick={() => onEditar(i)}><Pencil className="h-4 w-4" /> Editar</BotaoIcone>
                  <BotaoIcone titulo="Excluir item" perigo onClick={() => excluirItem(i, remover)}><Trash2 className="h-4 w-4" /> Excluir</BotaoIcone>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}


function Lancamentos({ hoje }: { hoje: string }) {
  const { dados: d, upsert, conexao } = useStore();
  const [eItem, setEItem] = useState('');
  const [eArq, setEArq] = useState<File | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [eKg, setEKg] = useState(NaN);
  const [ePreco, setEPreco] = useState(NaN);
  const [eData, setEData] = useState(hoje);
  const [eObs, setEObs] = useState('');
  const [sItem, setSItem] = useState('');
  const [sKg, setSKg] = useState(NaN);
  const [sData, setSData] = useState(hoje);
  const [sMotivo, setSMotivo] = useState(MOTIVOS_SAIDA[0]!);
  const [sObs, setSObs] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const itens = [...d.itensEstoque].sort((a, b) => a.nome.localeCompare(b.nome));

  const entrada = async () => {
    const e = validar([[eItem !== '', 'Escolha o produto recebido.'], [eKg > 0, 'Informe a quantidade.'], [ePreco >= 0, 'Informe o preço por kg (0 se doação/transferência).']]);
    if (e) return setErro(e);
    const id = novoId();
    let anexo: AnexoInfo | undefined;
    if (eArq) {
      setEnviando(true); setErro(null);
      try { anexo = await salvarAnexo(conexao, id, await prepararArquivo(eArq)); }
      catch (x) { setEnviando(false); return setErro(`${x instanceof Error ? x.message : 'Falha ao enviar o anexo.'} Tire o anexo para lançar a entrada sem ele (dá para anexar depois pelo Extrato).`); }
      setEnviando(false);
    }
    upsert('movEstoque', { id, itemId: eItem, data: eData, tipo: 'entrada', kg: eKg, precoKg: ePreco, motivo: 'Compra', obs: eObs.trim() || undefined, anexo });
    setOk(`Entrada de ${num(eKg)} kg registrada${anexo ? ' com anexo' : ''}.`); setErro(null); setEKg(NaN); setEPreco(NaN); setEObs(''); setEArq(null);
  };
  const saida = () => {
    const saldo = sItem ? saldoItem(sItem, d.movEstoque) : 0;
    const e = validar([[sItem !== '', 'Escolha o item.'], [sKg > 0, 'Informe a quantidade.'], [sKg <= saldo + 1e-6, `Saldo insuficiente (${num(saldo)} kg).`]]);
    if (e) return setErro(e);
    upsert('movEstoque', { id: novoId(), itemId: sItem, data: sData, tipo: 'saida', kg: sKg, motivo: sMotivo, obs: sObs.trim() || undefined });
    setOk(`Saída de ${num(sKg)} kg registrada.`); setErro(null); setSKg(NaN); setSObs('');
  };

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card title="Entrada de carga (compra)">
        <div className="space-y-3">
          <Field label="Produto recebido"><Select value={eItem} onChange={(e) => setEItem(e.target.value)}><option value="">Selecione…</option>{itens.map((i) => <option key={i.id} value={i.id}>{i.nome}</option>)}</Select></Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Quantidade (kg)"><NumInput value={eKg} onChange={setEKg} /></Field>
            <Field label="Preço (R$/kg)"><NumInput value={ePreco} onChange={setEPreco} /></Field>
            <Field label="Data"><Input type="date" value={eData} onChange={(e) => setEData(e.target.value)} /></Field>
          </div>
          <Field label="Observações"><Input value={eObs} onChange={(e) => setEObs(e.target.value)} placeholder="fornecedor, nota fiscal…" /></Field>
          <Field label="Nota fiscal / documento" hint="opcional · foto ou PDF, até 4 MB">
            <EscolherArquivo arquivo={eArq} onChange={setEArq} />
          </Field>
          {eKg > 0 && ePreco > 0 && <p className="text-sm text-stone-600">Total: <strong>{brl(eKg * ePreco)}</strong></p>}
          <Button onClick={entrada} disabled={enviando}>{enviando ? 'Enviando anexo…' : 'Confirmar entrada'}</Button>
        </div>
      </Card>
      <Card title="Saída / retirada manual">
        <div className="space-y-3">
          <Field label="Item retirado" hint={sItem ? `saldo: ${num(saldoItem(sItem, d.movEstoque))} kg` : undefined}><Select value={sItem} onChange={(e) => setSItem(e.target.value)}><option value="">Selecione…</option>{itens.map((i) => <option key={i.id} value={i.id}>{i.nome}</option>)}</Select></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Quantidade (kg)"><NumInput value={sKg} onChange={setSKg} /></Field>
            <Field label="Data"><Input type="date" value={sData} onChange={(e) => setSData(e.target.value)} /></Field>
          </div>
          <Field label="Motivo"><Select value={sMotivo} onChange={(e) => setSMotivo(e.target.value)}>{MOTIVOS_SAIDA.map((m) => <option key={m}>{m}</option>)}</Select></Field>
          <Field label="Observações / destinatário"><Input value={sObs} onChange={(e) => setSObs(e.target.value)} /></Field>
          <Button onClick={saida}>Confirmar saída</Button>
          <p className="text-xs text-stone-500">Fornecimentos lançados na Salga e batidas do Misturador dão baixa automaticamente.</p>
        </div>
      </Card>
      <div className="lg:col-span-2">{ok && <p className="text-sm text-pasto-700">✓ {ok}</p>}<Erro msg={erro} /></div>
    </div>
  );
}

function Extrato({ hoje }: { hoje: string }) {
  const { dados: d, remover, conexao } = useStore();
  const [item, setItem] = useState('');
  const [editando, setEditando] = useState<MovEstoque | null>(null);
  const [vendo, setVendo] = useState<AnexoInfo | null>(null);
  const movs = useMemo(() => d.movEstoque.filter((m) => !item || m.itemId === item).sort((a, b) => b.data.localeCompare(a.data) || b.id.localeCompare(a.id)), [d.movEstoque, item]);
  const automatico = (m: MovEstoque) => `Este movimento foi gerado por ${m.origem?.tipo === 'fornecimento' ? 'um fornecimento da Salga' : 'uma batida do Misturador'}. Altere ou exclua o registro de origem.`;
  const excluir = async (m: MovEstoque) => {
    if (m.origem) return confirmar(automatico(m));
    if (await confirmar(`Excluir este movimento de estoque${m.anexo ? ' e o anexo dele' : ''}?`)) { remover('movEstoque', m.id); if (m.anexo) void excluirAnexo(conexao, m.anexo.id); }
  };
  const editar = (m: MovEstoque) => (m.origem ? void confirmar(automatico(m)) : setEditando(m));
  return (
    <Card title="Extrato de movimentações" action={
      <Select value={item} onChange={(e) => setItem(e.target.value)} className="w-52">
        <option value="">Todos os itens</option>
        {d.itensEstoque.map((i) => <option key={i.id} value={i.id}>{i.nome}</option>)}
      </Select>
    }>
      {movs.length === 0 ? <Vazio>Nenhuma movimentação no estoque.</Vazio> : (
        <Tabela cab={['Data', 'Item', 'Fluxo', 'Quantidade', 'Preço/kg', 'Motivo', 'Observações', '']}>
          {movs.slice(0, 300).map((m) => (
            <tr key={m.id}>
              <Td left>{fmtData(m.data)}</Td>
              <Td>{d.itensEstoque.find((i) => i.id === m.itemId)?.nome}</Td>
              <Td><Badge tom={m.tipo === 'entrada' ? 'verde' : 'amarelo'}>{m.tipo === 'entrada' ? 'Entrada' : 'Saída'}</Badge></Td>
              <Td>{m.tipo === 'entrada' ? '+' : '−'}{num(m.kg)} kg</Td>
              <Td>{m.precoKg ? brl(m.precoKg) : '—'}</Td>
              <Td>{m.motivo}{m.origem && <div className="text-xs text-stone-400">automático</div>}</Td>
              <Td>{m.obs ?? ''}</Td>
              <Td>
                <span className="inline-flex gap-0.5">
                  {m.anexo && <BotaoIcone titulo={`Ver anexo: ${m.anexo.nome}`} onClick={() => setVendo(m.anexo!)}><Paperclip className="h-4 w-4 text-pasto-700" /></BotaoIcone>}
                  <BotaoIcone titulo={m.origem ? 'Gerado automaticamente' : 'Editar movimento'} onClick={() => editar(m)}><Pencil className="h-4 w-4" /></BotaoIcone>
                  <BotaoIcone titulo="Excluir movimento" perigo onClick={() => excluir(m)}><Trash2 className="h-4 w-4" /></BotaoIcone>
                </span>
              </Td>
            </tr>
          ))}
        </Tabela>
      )}
      {editando && <ModalMov mov={editando} hoje={hoje} onClose={() => setEditando(null)} />}
      {vendo && <ModalAnexo anexo={vendo} onClose={() => setVendo(null)} />}
    </Card>
  );
}

function ModalMov({ mov, hoje, onClose }: { mov: MovEstoque; hoje: string; onClose: () => void }) {
  const { dados: d, upsert, remover, conexao } = useStore();
  const [f, setF] = useState<MovEstoque>(mov);
  const [erro, setErro] = useState<string | null>(null);
  const [arq, setArq] = useState<File | null>(null);
  const [tirarAnexo, setTirarAnexo] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [vendo, setVendo] = useState(false);
  const set = <K extends keyof MovEstoque>(k: K, v: MovEstoque[K]) => setF((x) => ({ ...x, [k]: v }));
  const item = d.itensEstoque.find((i) => i.id === mov.itemId);
  const salvar = async () => {
    // Saldo do item sem este movimento + o movimento editado: não pode ficar negativo.
    const semEste = saldoItem(mov.itemId, d.movEstoque.filter((m) => m.id !== mov.id));
    const novoSaldo = semEste + (f.tipo === 'entrada' ? f.kg : -f.kg);
    const e = validar([
      [f.kg > 0, 'Informe a quantidade.'],
      [f.tipo === 'saida' || (f.precoKg ?? NaN) >= 0, 'Informe o preço por kg (0 se doação/transferência).'],
      [f.data !== '' && f.data <= hoje, 'A data não pode ser futura.'],
      [novoSaldo >= -1e-6, `Com essa alteração o saldo ficaria negativo (${num(novoSaldo)} kg).`],
    ]);
    if (e) return setErro(e);
    let anexo = tirarAnexo ? undefined : mov.anexo;
    if (arq) {
      setEnviando(true); setErro(null);
      try { anexo = await salvarAnexo(conexao, mov.anexo?.id ?? novoId(), await prepararArquivo(arq)); }
      catch (x) { setEnviando(false); return setErro(x instanceof Error ? x.message : 'Falha ao enviar o anexo.'); }
      setEnviando(false);
    } else if (tirarAnexo && mov.anexo) void excluirAnexo(conexao, mov.anexo.id);
    upsert('movEstoque', { ...f, precoKg: f.tipo === 'entrada' ? f.precoKg : undefined, motivo: f.motivo.trim() || (f.tipo === 'entrada' ? 'Compra' : 'Outro'), obs: f.obs?.trim() || undefined, anexo });
    onClose();
  };
  return (
    <Modal open title={`Editar ${mov.tipo === 'entrada' ? 'entrada' : 'saída'} — ${item?.nome ?? ''}`} onClose={onClose}
      footer={<><Button variant="perigo" className="mr-auto" onClick={() => confirmar('Excluir este movimento de estoque?').then((ok) => { if (ok) { remover('movEstoque', mov.id); if (mov.anexo) void excluirAnexo(conexao, mov.anexo.id); onClose(); } })}>Excluir</Button><Button variant="secundario" onClick={onClose}>Cancelar</Button><Button onClick={salvar} disabled={enviando}>{enviando ? 'Enviando…' : 'Salvar'}</Button></>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Quantidade (kg)"><NumInput value={f.kg} onChange={(v) => set('kg', v)} /></Field>
        {f.tipo === 'entrada'
          ? <Field label="Preço (R$/kg)"><NumInput value={f.precoKg ?? NaN} onChange={(v) => set('precoKg', v)} /></Field>
          : <Field label="Data"><Input type="date" value={f.data} onChange={(e) => set('data', e.target.value)} /></Field>}
        {f.tipo === 'entrada' && <Field label="Data"><Input type="date" value={f.data} onChange={(e) => set('data', e.target.value)} /></Field>}
        <Field label="Motivo">
          {f.tipo === 'saida'
            ? <Select value={MOTIVOS_SAIDA.includes(f.motivo) ? f.motivo : 'Outro'} onChange={(e) => set('motivo', e.target.value)}>{MOTIVOS_SAIDA.map((m) => <option key={m}>{m}</option>)}</Select>
            : <Input value={f.motivo} onChange={(e) => set('motivo', e.target.value)} />}
        </Field>
      </div>
      <Field label="Observações"><Input value={f.obs ?? ''} onChange={(e) => set('obs', e.target.value)} /></Field>
      <Field label="Nota fiscal / documento" hint="foto ou PDF, até 4 MB">
        {mov.anexo && !tirarAnexo && !arq ? (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-stone-200 px-3 py-2 text-sm">
            <FileText className="h-4 w-4 text-pasto-700" /><span className="min-w-0 flex-1 truncate">{mov.anexo.nome}</span>
            <BotaoIcone titulo="Ver anexo" onClick={() => setVendo(true)}>Ver</BotaoIcone>
            <BotaoIcone titulo="Remover anexo" perigo onClick={() => setTirarAnexo(true)}><X className="h-4 w-4" /> Remover</BotaoIcone>
          </div>
        ) : <EscolherArquivo arquivo={arq} onChange={setArq} rotulo={mov.anexo ? 'Escolher outro arquivo' : undefined} />}
      </Field>
      {f.tipo === 'entrada' && f.kg > 0 && (f.precoKg ?? 0) > 0 && <p className="text-sm text-stone-600">Total: <strong>{brl(f.kg * (f.precoKg ?? 0))}</strong></p>}
      <Erro msg={erro} />
      {vendo && mov.anexo && <ModalAnexo anexo={mov.anexo} onClose={() => setVendo(false)} />}
    </Modal>
  );
}

function ModalItem({ item, hoje, onClose }: { item: ItemEstoque | null; hoje: string; onClose: () => void }) {
  const { dados: d, upsert, remover } = useStore();
  const [f, setF] = useState<ItemEstoque>(item ?? { id: novoId(), nome: '', tipo: 'insumo', minimoKg: NaN });
  const [erro, setErro] = useState<string | null>(null);
  const saldoAtual = item ? saldoItem(item.id, d.movEstoque) : 0;
  // Preço (do alimento ou do produto ligado) e correção de saldo
  const alimento = f.tipo === 'insumo' && f.alimentoId ? d.alimentos.find((a) => a.id === f.alimentoId) : undefined;
  const produto = f.tipo === 'comercial' && f.suplementoId ? d.suplementos.find((s) => s.id === f.suplementoId) : undefined;
  const precoAtual = alimento ? precoAlimentoNaData(alimento, hoje) : produto?.modo === 'comercial' ? produto.precoKgMN : NaN;
  const [preco, setPreco] = useState(NaN);
  const [precoData, setPrecoData] = useState(hoje);
  const [saldoReal, setSaldoReal] = useState(NaN);
  const set = <K extends keyof ItemEstoque>(k: K, v: ItemEstoque[K]) => setF((x) => ({ ...x, [k]: v }));

  const salvar = () => {
    const e = validar([
      [f.nome.trim() !== '', 'Informe o nome.'],
      [f.minimoKg >= 0, 'Informe o limite mínimo de alerta (kg).'],
      [!f.alimentoId || !d.itensEstoque.some((i) => i.id !== f.id && i.alimentoId === f.alimentoId), 'Já existe um item ligado a esse alimento.'],
      [!f.suplementoId || !d.itensEstoque.some((i) => i.id !== f.id && i.suplementoId === f.suplementoId), 'Já existe um item ligado a esse produto.'],
      [!Number.isFinite(preco) || preco > 0, 'O novo preço deve ser maior que zero.'],
      [!Number.isFinite(saldoReal) || saldoReal >= 0, 'O saldo contado não pode ser negativo.'],
    ]);
    if (e) return setErro(e);
    upsert('itensEstoque', { ...f, nome: f.nome.trim(), alimentoId: f.tipo === 'insumo' ? f.alimentoId || undefined : undefined, suplementoId: f.tipo === 'comercial' ? f.suplementoId || undefined : undefined });
    // Novo preço: no alimento vira uma vigência (o histórico fica guardado); no produto comercial troca o preço.
    if (Number.isFinite(preco) && Math.abs(preco - precoAtual) > 1e-9) {
      if (alimento) upsert('alimentos', { ...alimento, precos: [...alimento.precos.filter((p) => p.data !== precoData), { data: precoData, precoKgMN: preco }].sort((a, b) => a.data.localeCompare(b.data)) });
      else if (produto) upsert('suplementos', { ...produto, precoKgMN: preco });
    }
    // Correção de saldo: gera um movimento de ajuste com a diferença (fica no extrato).
    if (item && Number.isFinite(saldoReal) && Math.abs(saldoReal - saldoAtual) > 1e-6) {
      const dif = saldoReal - saldoAtual;
      upsert('movEstoque', { id: novoId(), itemId: item.id, data: hoje, tipo: dif > 0 ? 'entrada' : 'saida', kg: Math.abs(dif), precoKg: dif > 0 ? 0 : undefined, motivo: 'Ajuste de inventário', obs: `Saldo corrigido de ${num(saldoAtual)} para ${num(saldoReal)} kg` });
    }
    onClose();
  };
  const escolherAlimento = (id: string) => setF((x) => ({ ...x, alimentoId: id, nome: x.nome || d.alimentos.find((a) => a.id === id)?.nome || '' }));
  const escolherSup = (id: string) => setF((x) => ({ ...x, suplementoId: id, nome: x.nome || d.suplementos.find((s) => s.id === id)?.nome || '' }));
  return (
    <Modal open title={item ? `Editar — ${item.nome}` : 'Cadastrar item no catálogo'} onClose={onClose}
      footer={<>{item && <Button variant="perigo" className="mr-auto" onClick={() => excluirItem(item, remover).then((ok) => { if (ok) onClose(); })}>Excluir</Button>}<Button variant="secundario" onClick={onClose}>Cancelar</Button><Button onClick={salvar}>Salvar</Button></>}>
      <Field label="Tipo">
        <Select value={f.tipo} onChange={(e) => set('tipo', e.target.value as ItemEstoque['tipo'])}>
          <option value="insumo">Insumo (matéria-prima)</option>
          <option value="comercial">Comercial (ensacado / mistura pronta)</option>
        </Select>
      </Field>
      {f.tipo === 'insumo' ? (
        <Field label="Ligado ao alimento" hint="o misturador dá baixa neste item">
          <Select value={f.alimentoId ?? ''} onChange={(e) => escolherAlimento(e.target.value)}>
            <option value="">— nenhum —</option>
            {d.alimentos.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
          </Select>
        </Field>
      ) : (
        <Field label="Ligado à estratégia / produto" hint="a salga dá baixa neste item">
          <Select value={f.suplementoId ?? ''} onChange={(e) => escolherSup(e.target.value)}>
            <option value="">— nenhum —</option>
            {d.suplementos.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
          </Select>
        </Field>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Nome"><Input value={f.nome} onChange={(e) => set('nome', e.target.value)} /></Field>
        <Field label="Limite mínimo de alerta (kg)"><NumInput value={f.minimoKg} onChange={(v) => set('minimoKg', v)} /></Field>
      </div>

      <section className="rounded-2xl border border-stone-200 p-3">
        <h4 className="mb-1 text-sm font-semibold text-stone-800">Preço</h4>
        {alimento || produto?.modo === 'comercial' ? (
          <>
            <p className="mb-2 text-xs text-stone-500">
              Atual: <strong className="text-stone-800">{brl(precoAtual)}/kg</strong> ({alimento ? `alimento ${alimento.nome}` : `produto ${produto?.nome}`}).
              {alimento ? ' O novo preço entra como vigência e é usado pelas misturas a partir da data.' : ' O novo preço passa a valer para o produto nas projeções e custos.'}
            </p>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Novo preço (R$/kg MN)"><NumInput value={preco} onChange={setPreco} placeholder={num(precoAtual, 2)} /></Field>
              {alimento && <Field label="Vale a partir de"><Input type="date" value={precoData} onChange={(e) => setPrecoData(e.target.value)} /></Field>}
            </div>
          </>
        ) : (
          <p className="text-xs text-stone-500">
            {produto ? 'Este produto é uma mistura: o preço vem dos alimentos que a compõem (aba Alimentos).' : 'Sem ligação com alimento ou produto: o preço considerado é o médio das compras.'}
            {item && <> Preço médio das compras: <strong className="text-stone-800">{(() => { const pm = precoMedioItem(item.id, d.movEstoque); return pm === null ? '—' : `${brl(pm)}/kg`; })()}</strong>. Para corrigir o preço de uma compra, edite-a no Extrato.</>}
          </p>
        )}
      </section>

      {item && (
        <section className="rounded-2xl border border-stone-200 p-3">
          <h4 className="mb-1 text-sm font-semibold text-stone-800">Corrigir saldo</h4>
          <p className="mb-2 text-xs text-stone-500">Saldo no sistema: <strong className="text-stone-800">{num(saldoAtual)} kg</strong>. Informe o que foi contado no depósito: a diferença entra no extrato como ajuste de inventário.</p>
          <Field label="Saldo contado (kg)"><NumInput value={saldoReal} onChange={setSaldoReal} /></Field>
          {Number.isFinite(saldoReal) && Math.abs(saldoReal - saldoAtual) > 1e-6 && <p className="mt-1 text-xs text-stone-600">Ajuste: {saldoReal > saldoAtual ? '+' : '−'}{num(Math.abs(saldoReal - saldoAtual))} kg</p>}
        </section>
      )}
      <Erro msg={erro} />
    </Modal>
  );
}

/** Botão para escolher foto (câmera no celular) ou PDF. */
function EscolherArquivo({ arquivo, onChange, rotulo }: { arquivo: File | null; onChange: (f: File | null) => void; rotulo?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="flex items-center gap-2">
      <input ref={ref} type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => { onChange(e.target.files?.[0] ?? null); e.target.value = ''; }} />
      {arquivo ? (
        <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-pasto-200 bg-pasto-50 px-3 py-2 text-sm">
          <FileText className="h-4 w-4 shrink-0 text-pasto-700" />
          <span className="min-w-0 flex-1 truncate">{arquivo.name}</span>
          <span className="text-xs text-stone-500">{num(arquivo.size / 1024)} KB</span>
          <BotaoIcone titulo="Tirar anexo" perigo onClick={() => onChange(null)}><X className="h-4 w-4" /></BotaoIcone>
        </div>
      ) : (
        <Button variant="secundario" onClick={() => ref.current?.click()}><Paperclip className="mr-1 inline h-4 w-4" />{rotulo ?? 'Anexar arquivo'}</Button>
      )}
    </div>
  );
}

/** Mostra o anexo (foto ou PDF) com opção de baixar. */
function ModalAnexo({ anexo, onClose }: { anexo: AnexoInfo; onClose: () => void }) {
  const { conexao } = useStore();
  const [url, setUrl] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    let u: string | null = null;
    abrirAnexo(conexao, anexo.id).then((a) => { u = URL.createObjectURL(a.blob); setUrl(u); }).catch((e) => setErro(e instanceof Error ? e.message : 'Não foi possível abrir o anexo.'));
    return () => { if (u) URL.revokeObjectURL(u); };
  }, [anexo.id, conexao]);
  const imagem = anexo.tipo.startsWith('image/');
  return (
    <Modal open largo title={anexo.nome} onClose={onClose}
      footer={<>{url && <><a className="mr-auto text-sm font-medium text-pasto-700 hover:underline" href={url} target="_blank" rel="noreferrer">Abrir em nova aba</a><a className="rounded-xl border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50" href={url} download={anexo.nome}>Baixar</a></>}<Button onClick={onClose}>Fechar</Button></>}>
      {erro ? <Erro msg={erro} /> : !url ? <div className="py-16 text-center text-sm text-stone-400">Carregando anexo…</div>
        : imagem ? <img src={url} alt={anexo.nome} className="mx-auto max-h-[70vh] rounded-xl object-contain" />
        : <iframe src={url} title={anexo.nome} className="h-[70vh] w-full rounded-xl border border-stone-200" />}
    </Modal>
  );
}
