import { categoriaAnimal, idadeMeses } from './animais';
import type { AjusteCabecas, AlocacaoAnimal, Animal, Categoria, Dados, ISODate, LogLote, Lote, Ocupacao, Pasto } from './types';

/* =====================================================================================
 * Importação de animais por planilha.
 * Colunas obrigatórias: uma identificação (CHIP, SISBOV ou CÓDIGO ALTERNATIVO), SEXO, PESO.
 * LOCAL = pasto. Pasto que não existe é criado sem especificações. Os animais de cada pasto
 * formam um lote, como no cadastro manual (categoria, cabeças, peso e idade médios, ocupação do pasto).
 * ===================================================================================== */

export const RACAS = ['Nelore', 'Angus', 'Senepol', 'Brangus', 'Angus x Nelore', 'Cruzamento', 'Outra'];

export type CampoImportacao = 'chip' | 'sisbov' | 'codigo' | 'local' | 'nascimento' | 'sexo' | 'raca' | 'peso' | 'entrada' | 'valor' | 'origem';

/** Cabeçalhos aceitos (sem acento, maiúsculos). O primeiro de cada lista é o do modelo. */
export const COLUNAS: Record<CampoImportacao, { nomes: string[]; obrigatoria?: boolean; descricao: string }> = {
  chip: { nomes: ['CHIP', 'RFID', 'CHIP ELETRONICO', 'BOTTON'], descricao: 'chip eletrônico (RFID)' },
  sisbov: { nomes: ['SISBOV', 'NUMERO SISBOV'], descricao: 'número SISBOV' },
  codigo: { nomes: ['CODIGO ALTERNATIVO', 'BRINCO', 'CODIGO', 'IDENTIFICACAO', 'MANEJO', 'NUMERO'], descricao: 'brinco / número de manejo' },
  local: { nomes: ['LOCAL', 'PASTO', 'PIQUETE'], descricao: 'pasto onde o animal está' },
  nascimento: { nomes: ['DATA NASCIMENTO', 'NASCIMENTO', 'DATA DE NASCIMENTO', 'DT NASCIMENTO'], descricao: 'data (ou mês/ano) de nascimento' },
  sexo: { nomes: ['SEXO'], obrigatoria: true, descricao: 'M/F, macho/fêmea' },
  raca: { nomes: ['RACA'], descricao: 'raça' },
  peso: { nomes: ['PESO', 'PESO KG', 'PESO (KG)', 'PESO INICIAL', 'PESO ENTRADA'], obrigatoria: true, descricao: 'peso em kg' },
  entrada: { nomes: ['DATA ENTRADA', 'ENTRADA', 'DATA DE ENTRADA', 'DATA PESAGEM'], descricao: 'data do peso / entrada (opcional)' },
  valor: { nomes: ['VALOR COMPRA', 'VALOR', 'VALOR DE COMPRA', 'CUSTO'], descricao: 'valor de compra em R$ (opcional)' },
  origem: { nomes: ['ORIGEM', 'FORNECEDOR', 'PROCEDENCIA'], descricao: 'origem / fornecedor (opcional)' },
};

export const normalizar = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toUpperCase();

type Celula = string | number | boolean | Date | null | undefined;

export interface AnimalLido {
  linha: number;
  chip?: string;
  sisbov?: string;
  codigo?: string;
  local?: string;
  nascimento?: string; // YYYY-MM
  sexo: 'M' | 'F';
  raca: string;
  peso: number;
  entrada?: ISODate;
  valor?: number;
  origem?: string;
}
export interface ProblemaLinha { linha: number; msg: string }

export interface Leitura {
  colunas: Partial<Record<CampoImportacao, number>>;
  animais: AnimalLido[];
  erros: ProblemaLinha[];
  avisos: ProblemaLinha[];
  /** Linhas totalmente vazias ignoradas. */
  vazias: number;
}

const iso = (y: number, m: number, d: number) => `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const dataValida = (y: number, m: number, d: number) => y >= 1900 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31;

/** Datas do Excel (Date, número serial ou texto dd/mm/aaaa, aaaa-mm-dd, mm/aaaa). Retorna ISO; dia 1 quando só há mês. */
export function lerData(v: Celula): ISODate | null {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : iso(v.getUTCFullYear(), v.getUTCMonth() + 1, v.getUTCDate());
  if (typeof v === 'number') {
    if (v < 1 || v > 80000) return null; // serial do Excel: dias desde 30/12/1899
    const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000);
    return iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  }
  const s = String(v).trim();
  let m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/);
  if (m) {
    let y = Number(m[3]); if (y < 100) y += y > 50 ? 1900 : 2000;
    return dataValida(y, Number(m[2]), Number(m[1])) ? iso(y, Number(m[2]), Number(m[1])) : null;
  }
  m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return dataValida(Number(m[1]), Number(m[2]), Number(m[3])) ? iso(Number(m[1]), Number(m[2]), Number(m[3])) : null;
  m = s.match(/^(\d{1,2})[/.-](\d{4})$/);
  if (m) return dataValida(Number(m[2]), Number(m[1]), 1) ? iso(Number(m[2]), Number(m[1]), 1) : null;
  return null;
}

/** Número com vírgula ou ponto decimal (aceita "1.234,5"). */
export function lerNumero(v: Celula): number {
  if (typeof v === 'number') return v;
  if (v === null || v === undefined || typeof v === 'boolean' || v instanceof Date) return NaN;
  let s = String(v).trim().replace(/\s|kg|r\$/gi, '');
  if (!s) return NaN;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
}

/** Identificadores: número sem casas decimais nem notação científica. */
function lerTexto(v: Celula): string | undefined {
  if (v === null || v === undefined) return undefined;
  if (typeof v === 'number') return Number.isInteger(v) ? BigInt(v).toString() : String(v);
  if (v instanceof Date) return undefined;
  const s = String(v).trim();
  return s || undefined;
}

function lerSexo(v: Celula): 'M' | 'F' | null {
  const s = normalizar(String(v ?? ''));
  if (['M', 'MACHO', 'MACHOS', 'MASC', 'MASCULINO'].includes(s)) return 'M';
  if (['F', 'FEMEA', 'FEMEAS', 'FEM', 'FEMININO'].includes(s)) return 'F';
  return null;
}

function lerRaca(v: Celula): string | null {
  const s = lerTexto(v);
  if (!s) return null;
  const n = normalizar(s);
  return RACAS.find((r) => normalizar(r) === n) ?? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
}

/** Acha a linha de cabeçalho (nas 10 primeiras) e o índice de cada coluna conhecida. */
export function acharColunas(linhas: Celula[][]): { linha: number; colunas: Partial<Record<CampoImportacao, number>> } | null {
  for (let i = 0; i < Math.min(10, linhas.length); i++) {
    const colunas: Partial<Record<CampoImportacao, number>> = {};
    (linhas[i] ?? []).forEach((c, j) => {
      const n = normalizar(String(c ?? '')).replace(/[()]/g, '').replace(/\s+/g, ' ').trim();
      for (const [campo, def] of Object.entries(COLUNAS) as [CampoImportacao, (typeof COLUNAS)[CampoImportacao]][]) {
        if (colunas[campo] === undefined && def.nomes.some((x) => x.replace(/[()]/g, '') === n)) { colunas[campo] = j; break; }
      }
    });
    if (Object.keys(colunas).length >= 2) return { linha: i, colunas };
  }
  return null;
}

/** Lê as linhas da planilha e valida cada animal (sem olhar o cadastro existente). */
export function lerPlanilha(linhas: Celula[][], hoje: ISODate): Leitura {
  const achou = acharColunas(linhas);
  const r: Leitura = { colunas: achou?.colunas ?? {}, animais: [], erros: [], avisos: [], vazias: 0 };
  if (!achou) { r.erros.push({ linha: 1, msg: 'Não encontrei o cabeçalho. A primeira linha deve ter os nomes das colunas (CHIP, SISBOV, CÓDIGO ALTERNATIVO, LOCAL, DATA NASCIMENTO, SEXO, RAÇA, PESO).' }); return r; }
  const c = achou.colunas;
  const faltam: string[] = [];
  if (c.chip === undefined && c.sisbov === undefined && c.codigo === undefined) faltam.push('uma identificação (CHIP, SISBOV ou CÓDIGO ALTERNATIVO)');
  if (c.sexo === undefined) faltam.push('SEXO');
  if (c.peso === undefined) faltam.push('PESO');
  if (faltam.length) { r.erros.push({ linha: achou.linha + 1, msg: `Faltam colunas obrigatórias: ${faltam.join(', ')}.` }); return r; }

  const pega = (row: Celula[], k: CampoImportacao): Celula => (c[k] === undefined ? undefined : row[c[k]!]);
  for (let i = achou.linha + 1; i < linhas.length; i++) {
    const row = linhas[i] ?? [];
    const linha = i + 1;
    if (row.every((x) => x === null || x === undefined || String(x).trim() === '')) { r.vazias++; continue; }
    const chip = lerTexto(pega(row, 'chip'));
    const sisbov = lerTexto(pega(row, 'sisbov'));
    const codigo = lerTexto(pega(row, 'codigo'));
    const problemas: string[] = [];
    if (!chip && !sisbov && !codigo) problemas.push('sem identificação (chip, SISBOV ou código)');
    const sexo = lerSexo(pega(row, 'sexo'));
    if (!sexo) problemas.push(`sexo "${String(pega(row, 'sexo') ?? '')}" inválido (use M ou F)`);
    const peso = lerNumero(pega(row, 'peso'));
    if (!(peso > 0 && peso < 1500)) problemas.push(`peso "${String(pega(row, 'peso') ?? '')}" inválido`);
    const nascRaw = pega(row, 'nascimento');
    const nasc = lerData(nascRaw);
    if (nascRaw !== undefined && nascRaw !== null && String(nascRaw).trim() !== '' && !nasc) problemas.push(`data de nascimento "${String(nascRaw)}" inválida`);
    if (nasc && nasc > hoje) problemas.push('nascimento no futuro');
    const entRaw = pega(row, 'entrada');
    const entrada = lerData(entRaw) ?? undefined;
    if (entRaw !== undefined && entRaw !== null && String(entRaw).trim() !== '' && !entrada) problemas.push(`data de entrada "${String(entRaw)}" inválida`);
    if (entrada && entrada > hoje) problemas.push('data de entrada no futuro');
    const valorN = lerNumero(pega(row, 'valor'));
    if (problemas.length) { r.erros.push({ linha, msg: problemas.join('; ') }); continue; }
    const raca = lerRaca(pega(row, 'raca'));
    const local = lerTexto(pega(row, 'local'));
    if (!raca) r.avisos.push({ linha, msg: 'sem raça: cadastrado como "Outra"' });
    if (!local) r.avisos.push({ linha, msg: 'sem LOCAL: o animal fica sem lote' });
    r.animais.push({
      linha, chip, sisbov, codigo, local, sexo: sexo!, peso: Math.round(peso * 10) / 10,
      raca: raca ?? 'Outra', nascimento: nasc ? nasc.slice(0, 7) : undefined, entrada,
      valor: valorN >= 0 ? valorN : undefined, origem: lerTexto(pega(row, 'origem')),
    });
  }
  return r;
}

/* ------------------------------ plano por pasto ------------------------------ */

export type AcaoGrupo = 'novo' | 'identificar' | 'somar';

export interface GrupoPasto {
  chave: string;
  /** Nome como veio na planilha (vazio = sem LOCAL). */
  local: string;
  pastoExistente?: Pasto;
  /** Lote que ocupa o pasto hoje (se houver). */
  loteAtual?: Lote;
  animais: AnimalLido[];
  categoria: Categoria;
  pesoMedio: number;
  idadeMedia?: number;
  racaPrincipal: string;
  machos: number;
  femeas: number;
}

export interface Plano {
  grupos: GrupoPasto[];
  /** Animais recusados por já existirem no cadastro ou se repetirem na planilha. */
  repetidos: ProblemaLinha[];
}

const CAT_DE: Record<string, Categoria> = { Bezerro: 'bezerro', Bezerra: 'bezerro', Garrote: 'garrote', Boi: 'boi', Novilha: 'novilha', Vaca: 'vaca', Macho: 'garrote', Fêmea: 'novilha' };
export const NOME_CATEGORIA: Record<Categoria, string> = { bezerro: 'Bezerros', garrote: 'Garrotes', boi: 'Bois', novilha: 'Novilhas', vaca: 'Vacas' };

const maisComum = <T,>(xs: T[]): T | undefined => {
  const m = new Map<T, number>();
  xs.forEach((x) => m.set(x, (m.get(x) ?? 0) + 1));
  return [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
};

/** Lote que ocupa o pasto na data (o mais recente, se houver mais de um). */
export function loteNoPasto(pastoId: string, d: Pick<Dados, 'ocupacoes' | 'lotes'>, data: ISODate): Lote | undefined {
  const ocs = d.ocupacoes.filter((o) => o.pastoId === pastoId && o.inicio <= data && (!o.fim || o.fim > data)).sort((a, b) => b.inicio.localeCompare(a.inicio));
  for (const o of ocs) { const l = d.lotes.find((x) => x.id === o.loteId && !x.encerrado); if (l) return l; }
  return undefined;
}

export function planejar(lidos: AnimalLido[], d: Dados, data: ISODate): Plano {
  // Duplicados: contra os ativos do cadastro e dentro da própria planilha
  const ativos = d.animais.filter((a) => a.situacao === 'ativo');
  const usados = { brinco: new Set(ativos.map((a) => normalizar(a.brinco))), chip: new Set(ativos.map((a) => a.rfid?.trim()).filter(Boolean) as string[]), sisbov: new Set(ativos.map((a) => a.sisbov?.trim()).filter(Boolean) as string[]) };
  const naPlanilha = { brinco: new Map<string, number>(), chip: new Map<string, number>(), sisbov: new Map<string, number>() };
  const repetidos: ProblemaLinha[] = [];
  const ok: AnimalLido[] = [];
  for (const a of lidos) {
    const brinco = normalizar(a.codigo ?? a.sisbov ?? a.chip ?? '');
    const p: string[] = [];
    if (usados.brinco.has(brinco)) p.push(`brinco ${a.codigo ?? a.sisbov ?? a.chip} já cadastrado`);
    if (a.chip && usados.chip.has(a.chip)) p.push(`chip ${a.chip} já cadastrado`);
    if (a.sisbov && usados.sisbov.has(a.sisbov)) p.push(`SISBOV ${a.sisbov} já cadastrado`);
    const rep = (m: Map<string, number>, k: string | undefined, nome: string) => { if (k && m.has(k)) p.push(`${nome} repetido (linha ${m.get(k)})`); };
    rep(naPlanilha.brinco, brinco, 'brinco'); rep(naPlanilha.chip, a.chip, 'chip'); rep(naPlanilha.sisbov, a.sisbov, 'SISBOV');
    if (p.length) { repetidos.push({ linha: a.linha, msg: p.join('; ') }); continue; }
    naPlanilha.brinco.set(brinco, a.linha);
    if (a.chip) naPlanilha.chip.set(a.chip, a.linha);
    if (a.sisbov) naPlanilha.sisbov.set(a.sisbov, a.linha);
    ok.push(a);
  }

  const porLocal = new Map<string, AnimalLido[]>();
  for (const a of ok) {
    const k = normalizar(a.local ?? '');
    porLocal.set(k, [...(porLocal.get(k) ?? []), a]);
  }
  const grupos: GrupoPasto[] = [...porLocal.entries()].map(([chave, animais]) => {
    const pastoExistente = chave ? d.pastos.find((p) => normalizar(p.nome) === chave) : undefined;
    const cats = animais.map((a) => CAT_DE[categoriaAnimal(a.sexo, idadeMeses(a.nascimento, data))] ?? 'garrote');
    const idades = animais.map((a) => idadeMeses(a.nascimento, data)).filter((x): x is number => x !== null);
    return {
      chave,
      local: animais[0]!.local ?? '',
      pastoExistente,
      loteAtual: pastoExistente ? loteNoPasto(pastoExistente.id, d, data) : undefined,
      animais,
      categoria: maisComum(cats) ?? 'garrote',
      pesoMedio: animais.reduce((s, a) => s + a.peso, 0) / animais.length,
      idadeMedia: idades.length ? Math.round(idades.reduce((s, x) => s + x, 0) / idades.length) : undefined,
      racaPrincipal: maisComum(animais.map((a) => a.raca)) ?? 'Outra',
      machos: animais.filter((a) => a.sexo === 'M').length,
      femeas: animais.filter((a) => a.sexo === 'F').length,
    };
  }).sort((a, b) => (a.chave === '' ? 1 : b.chave === '' ? -1 : a.local.localeCompare(b.local, 'pt-BR', { numeric: true })));
  return { grupos, repetidos };
}

/** Ação padrão: pasto com lote → identificar os animais nele; senão, lote novo. Sem LOCAL → sem lote. */
export const acaoPadrao = (g: GrupoPasto): AcaoGrupo => (g.loteAtual ? 'identificar' : 'novo');

export interface ResultadoImportacao {
  pastos: Pasto[];
  lotes: Lote[];
  ocupacoes: Ocupacao[];
  animais: Animal[];
  alocacoesAnimais: AlocacaoAnimal[];
  ajustes: AjusteCabecas[];
  logsLotes: LogLote[];
}

/** Monta todos os registros da importação (não grava nada). */
export function gerarImportacao(plano: Plano, acoes: Record<string, AcaoGrupo>, d: Dados, data: ISODate, novoId: () => string, agora = new Date().toISOString()): ResultadoImportacao {
  const r: ResultadoImportacao = { pastos: [], lotes: [], ocupacoes: [], animais: [], alocacoesAnimais: [], ajustes: [], logsLotes: [] };
  const nomesLotes = new Set(d.lotes.map((l) => normalizar(l.nome)));
  const log = (loteId: string, acao: LogLote['acao'], texto: string) => r.logsLotes.push({ id: novoId(), loteId, quando: agora, data, acao, texto });

  for (const g of plano.grupos) {
    // Animais
    const animais: Animal[] = g.animais.map((a) => ({
      id: novoId(),
      brinco: a.codigo ?? a.sisbov ?? a.chip!,
      rfid: a.chip,
      sisbov: a.sisbov,
      raca: a.raca,
      sexo: a.sexo,
      nascimento: a.nascimento,
      pesoInicialKg: a.peso,
      dataEntrada: a.entrada ?? data,
      valorCompra: a.valor,
      origem: a.origem ?? 'Importação de planilha',
      situacao: 'ativo',
    }));
    r.animais.push(...animais);
    if (!g.chave) continue; // sem LOCAL: ficam sem lote

    // Pasto (cria se não existe, sem especificações)
    let pasto = g.pastoExistente;
    if (!pasto) {
      pasto = { id: novoId(), nome: g.local.trim(), fazenda: d.fazenda.nome, retiro: 'Importados', areaHa: 0, capins: [], tipoAgua: 'bebedouro', metrosCocho: 0, piquetes: [], residuoKgMSHa: 1800, taxaAcumuloKgMSHaDia: 40 };
      r.pastos.push(pasto);
    }

    const acao = g.loteAtual ? (acoes[g.chave] ?? acaoPadrao(g)) : 'novo';
    let loteId: string;
    if (acao === 'novo') {
      // Pasto com machos e fêmeas misturados (nenhum sexo com 90% ou mais): "Lote misto".
      const misto = Math.max(g.machos, g.femeas) < 0.9 * g.animais.length;
      const base = `${misto ? 'Lote misto' : NOME_CATEGORIA[g.categoria]} ${g.racaPrincipal} · ${pasto.nome}`;
      let nome = base;
      for (let n = 2; nomesLotes.has(normalizar(nome)); n++) nome = `${base} (${n})`;
      nomesLotes.add(normalizar(nome));
      const valores = g.animais.map((a) => a.valor).filter((v): v is number => v !== undefined);
      const peso = Math.round(g.pesoMedio * 10) / 10;
      const lote: Lote = {
        id: novoId(),
        nome,
        categoria: g.categoria,
        dataEntrada: data,
        cabecasEntrada: g.animais.length,
        pesoEntradaKg: peso,
        custoAquisicaoCab: valores.length === g.animais.length ? Math.round((valores.reduce((s, v) => s + v, 0) / valores.length) * 100) / 100 : 0,
        gmdPrevistoKg: 0.5,
        pesoAlvoKg: Math.max(g.categoria === 'vaca' || g.categoria === 'novilha' ? 420 : 480, Math.ceil((peso + 120) / 10) * 10),
        idadeMeses: g.idadeMedia,
        origem: 'Importação de planilha',
        estrategias: [],
      };
      r.lotes.push(lote);
      // Se outro lote ainda ocupa o pasto, os dois dividem o pasto (como na movimentação comum).
      r.ocupacoes.push({ id: novoId(), loteId: lote.id, pastoId: pasto.id, inicio: data });
      log(lote.id, 'criação', `Criado pela importação de planilha: ${g.animais.length} cab. com ${peso} kg${!g.pastoExistente ? ` (pasto ${pasto.nome} criado na importação)` : ''}.`);
      loteId = lote.id;
    } else {
      loteId = g.loteAtual!.id;
      if (acao === 'somar') {
        r.ajustes.push({ id: novoId(), loteId, data, delta: g.animais.length, motivo: 'compra', obs: 'Importação de planilha' });
        log(loteId, 'ajuste', `+${g.animais.length} cab. pela importação de planilha.`);
      } else {
        log(loteId, 'edição', `${g.animais.length} animais identificados pela importação de planilha (contagem do lote mantida).`);
      }
    }
    for (const a of animais) r.alocacoesAnimais.push({ id: novoId(), animalId: a.id, loteId, inicio: data });
  }
  return r;
}
