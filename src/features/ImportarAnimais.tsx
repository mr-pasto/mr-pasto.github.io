import { CheckCircle2, Download, FileSpreadsheet, TriangleAlert } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { fmtData } from '../domain/datas';
import { acaoPadrao, COLUNAS, gerarImportacao, lerPlanilha, NOME_CATEGORIA, planejar, type AcaoGrupo, type Leitura, type ProblemaLinha } from '../domain/importacao';
import { novoId, useStore } from '../store/store';
import { Badge, Button, cx, Erro, Field, Input, Modal, num, Select, Tabela, Td } from '../ui/kit';

type Celula = string | number | boolean | Date | null;

/** CSV simples (separador ; , ou tab, aspas opcionais). */
function lerCSV(txt: string): Celula[][] {
  const primeira = txt.split(/\r?\n/, 1)[0] ?? '';
  const sep = [';', '\t', ','].sort((a, b) => primeira.split(b).length - primeira.split(a).length)[0]!;
  const linhas: Celula[][] = [];
  let campo = '', linha: Celula[] = [], aspas = false;
  for (let i = 0; i < txt.length; i++) {
    const ch = txt[i]!;
    if (aspas) {
      if (ch === '"' && txt[i + 1] === '"') { campo += '"'; i++; }
      else if (ch === '"') aspas = false;
      else campo += ch;
    } else if (ch === '"') aspas = true;
    else if (ch === sep) { linha.push(campo); campo = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && txt[i + 1] === '\n') i++;
      linha.push(campo); linhas.push(linha); linha = []; campo = '';
    } else campo += ch;
  }
  if (campo || linha.length) { linha.push(campo); linhas.push(linha); }
  return linhas;
}

async function lerArquivo(f: File): Promise<Celula[][]> {
  if (/\.csv$|\.txt$/i.test(f.name)) return lerCSV(await f.text());
  if (!/\.xlsx$/i.test(f.name)) throw new Error('Use uma planilha .xlsx (Excel) ou .csv. Arquivos .xls antigos: abra no Excel e salve como .xlsx.');
  const { readSheet } = await import('read-excel-file/browser');
  return (await readSheet(f)) as Celula[][];
}

function baixarRelatorio(problemas: ProblemaLinha[]) {
  const csv = '﻿Linha;Problema\n' + problemas.map((p) => `${p.linha};"${p.msg.replace(/"/g, '""')}"`).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = 'importacao-animais-problemas.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function ImportarAnimais({ hoje, onClose }: { hoje: string; onClose: () => void }) {
  const { dados: d, upsertVarios } = useStore();
  const ref = useRef<HTMLInputElement>(null);
  const [data, setData] = useState(hoje);
  const [arquivo, setArquivo] = useState<string | null>(null);
  const [leitura, setLeitura] = useState<Leitura | null>(null);
  const [lendo, setLendo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [acoes, setAcoes] = useState<Record<string, AcaoGrupo>>({});
  const [verProblemas, setVerProblemas] = useState(false);
  const [feito, setFeito] = useState<string | null>(null);

  const plano = useMemo(() => (leitura ? planejar(leitura.animais, d, data) : null), [leitura, d, data]);
  const problemas = useMemo(() => [...(leitura?.erros ?? []), ...(plano?.repetidos ?? [])].sort((a, b) => a.linha - b.linha), [leitura, plano]);
  const prontos = plano?.grupos.reduce((s, g) => s + g.animais.length, 0) ?? 0;
  const pastosNovos = plano?.grupos.filter((g) => g.chave && !g.pastoExistente).length ?? 0;

  const escolher = async (f: File | undefined) => {
    if (!f) return;
    setErro(null); setLeitura(null); setFeito(null); setLendo(true); setArquivo(f.name);
    try {
      const linhas = await lerArquivo(f);
      setLeitura(lerPlanilha(linhas, hoje));
      setAcoes({});
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível ler a planilha.');
    } finally { setLendo(false); }
  };

  const importar = () => {
    if (!plano || prontos === 0) return;
    const r = gerarImportacao(plano, acoes, d, data, novoId);
    upsertVarios({ pastos: r.pastos, lotes: r.lotes, ocupacoes: r.ocupacoes, animais: r.animais, alocacoesAnimais: r.alocacoesAnimais, ajustes: r.ajustes, logsLotes: r.logsLotes });
    setFeito(`${num(r.animais.length)} animais importados${r.lotes.length ? `, ${r.lotes.length} lote(s) criado(s)` : ''}${r.pastos.length ? ` e ${r.pastos.length} pasto(s) novo(s), sem especificações: complete área, capim e água na aba Pastos` : ''}.`);
    setLeitura(null); setArquivo(null);
  };

  return (
    <Modal open largo title="Importar animais de planilha" onClose={onClose}
      footer={<><Button variant="secundario" onClick={onClose}>{feito ? 'Fechar' : 'Cancelar'}</Button>{plano && prontos > 0 && <Button onClick={importar}>Importar {num(prontos)} animais</Button>}</>}>
      {feito ? (
        <div className="flex items-start gap-3 rounded-2xl bg-pasto-50 p-4 text-sm text-pasto-900"><CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" /><p>{feito}</p></div>
      ) : (
        <>
          <div className="rounded-2xl bg-stone-50 p-3 text-sm text-stone-600">
            <p>Uma linha por animal. Colunas: <strong>CHIP, SISBOV, CÓDIGO ALTERNATIVO</strong> (pelo menos uma), <strong>LOCAL</strong> (pasto), DATA NASCIMENTO, <strong>SEXO</strong>, RAÇA e <strong>PESO</strong>. Opcionais: DATA ENTRADA, VALOR COMPRA, ORIGEM.</p>
            <p className="mt-1">Pasto que ainda não existe é criado sem especificações. Os animais de cada pasto formam um lote (categoria, cabeças, peso e idade médios). Se o pasto já tem lote, você escolhe o que fazer.</p>
            <a href="modelo-importacao-animais.xlsx" download className="mt-2 inline-flex items-center gap-1 font-medium text-pasto-700 hover:underline"><Download className="h-4 w-4" /> Baixar planilha-modelo</a>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Planilha (.xlsx ou .csv)">
              <input ref={ref} type="file" accept=".xlsx,.csv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" className="hidden" onChange={(e) => { void escolher(e.target.files?.[0]); e.target.value = ''; }} />
              <Button variant="secundario" onClick={() => ref.current?.click()} disabled={lendo}>
                <FileSpreadsheet className="mr-1 inline h-4 w-4" />{lendo ? 'Lendo…' : arquivo ?? 'Escolher planilha'}
              </Button>
            </Field>
            <Field label="Data da importação" hint="início dos lotes e da ocupação dos pastos">
              <Input type="date" value={data} max={hoje} onChange={(e) => setData(e.target.value || hoje)} />
            </Field>
          </div>
          <Erro msg={erro} />

          {leitura && plano && (
            <>
              <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                <Resumo n={prontos} rotulo="prontos para importar" tom="verde" />
                <Resumo n={problemas.length} rotulo="linhas recusadas" tom={problemas.length ? 'vermelho' : 'cinza'} />
                <Resumo n={plano.grupos.filter((g) => g.chave).length} rotulo={`pastos (${pastosNovos} novos)`} tom="cinza" />
                <Resumo n={leitura.avisos.length} rotulo="avisos" tom={leitura.avisos.length ? 'amarelo' : 'cinza'} />
              </div>

              {(problemas.length > 0 || leitura.avisos.length > 0) && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <TriangleAlert className="h-4 w-4 text-amber-700" />
                    <span className="flex-1 text-amber-900">{problemas.length ? `${problemas.length} linha(s) não serão importadas.` : 'Há avisos, mas todos os animais podem ser importados.'}</span>
                    <button className="text-xs font-medium text-amber-800 hover:underline" onClick={() => setVerProblemas((v) => !v)}>{verProblemas ? 'ocultar' : 'ver detalhes'}</button>
                    <button className="text-xs font-medium text-amber-800 hover:underline" onClick={() => baixarRelatorio([...problemas, ...leitura.avisos.map((a) => ({ ...a, msg: `aviso: ${a.msg}` }))].sort((a, b) => a.linha - b.linha))}>baixar relatório</button>
                  </div>
                  {verProblemas && (
                    <ul className="mt-2 max-h-48 overflow-y-auto text-xs text-stone-700">
                      {problemas.slice(0, 200).map((p, i) => <li key={`e${i}`}><strong>Linha {p.linha}:</strong> {p.msg}</li>)}
                      {leitura.avisos.slice(0, 100).map((p, i) => <li key={`a${i}`} className="text-stone-500">Linha {p.linha}: {p.msg}</li>)}
                    </ul>
                  )}
                </div>
              )}

              {plano.grupos.length > 0 && (
                <Tabela cab={['Pasto (LOCAL)', 'Animais', 'Categoria · peso médio', 'Lote']}>
                  {plano.grupos.map((g) => (
                    <tr key={g.chave}>
                      <Td left>
                        <div className="font-medium text-stone-900">{g.chave ? g.pastoExistente?.nome ?? g.local : '— sem LOCAL —'}</div>
                        {g.chave && <Badge tom={g.pastoExistente ? 'cinza' : 'amarelo'}>{g.pastoExistente ? 'pasto existente' : 'pasto novo'}</Badge>}
                      </Td>
                      <Td>{num(g.animais.length)}<div className="text-xs text-stone-500">{g.machos} M · {g.femeas} F</div></Td>
                      <Td>{Math.max(g.machos, g.femeas) < 0.9 * g.animais.length ? 'Lote misto' : NOME_CATEGORIA[g.categoria]} {g.racaPrincipal}<div className="text-xs text-stone-500">{num(g.pesoMedio)} kg{g.idadeMedia !== undefined ? ` · ${g.idadeMedia} meses` : ''}</div></Td>
                      <Td>
                        {!g.chave ? <span className="text-xs text-stone-500">ficam sem lote</span>
                          : g.loteAtual ? (
                            <Select value={acoes[g.chave] ?? acaoPadrao(g)} onChange={(e) => setAcoes((a) => ({ ...a, [g.chave]: e.target.value as AcaoGrupo }))} className={cx('w-64 text-xs')}>
                              <option value="identificar">Identificar no lote {g.loteAtual.nome} (já contados)</option>
                              <option value="somar">Somar ao lote {g.loteAtual.nome} (+{g.animais.length} cab.)</option>
                              <option value="novo">Criar lote novo neste pasto</option>
                            </Select>
                          ) : <span className="text-xs text-pasto-800">lote novo · entrada {fmtData(data)}</span>}
                      </Td>
                    </tr>
                  ))}
                </Tabela>
              )}
              {prontos === 0 && <p className="text-sm text-stone-600">Nenhum animal pode ser importado. Corrija a planilha e escolha de novo.</p>}
            </>
          )}
          <details className="text-xs text-stone-500">
            <summary className="cursor-pointer">Nomes de coluna aceitos</summary>
            <ul className="mt-1 space-y-0.5">
              {Object.values(COLUNAS).map((c) => <li key={c.nomes[0]}><strong>{c.nomes[0]}</strong>{c.nomes.length > 1 ? ` (ou ${c.nomes.slice(1).join(', ')})` : ''}: {c.descricao}</li>)}
            </ul>
          </details>
        </>
      )}
    </Modal>
  );
}

function Resumo({ n, rotulo, tom }: { n: number; rotulo: string; tom: 'verde' | 'vermelho' | 'amarelo' | 'cinza' }) {
  const cor = { verde: 'text-pasto-700', vermelho: 'text-red-700', amarelo: 'text-amber-700', cinza: 'text-stone-800' }[tom];
  return <div className="rounded-xl border border-stone-200 bg-white px-3 py-2"><div className={cx('text-xl font-semibold tabular-nums', cor)}>{num(n)}</div><div className="text-xs text-stone-500">{rotulo}</div></div>;
}
