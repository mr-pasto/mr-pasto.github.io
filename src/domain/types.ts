/**
 * Modelo de dados do Mr. Pasto.
 *
 * Princípios:
 *  - Cada fato é registrado UMA vez (sem cópias desnormalizadas).
 *    Ex.: "onde o lote está" vive só em `Ocupacao`; o pasto não guarda lista de lotes.
 *  - Valores derivados (peso atual, GMD, lotação, consumo) são CALCULADOS, nunca salvos.
 *  - Datas são strings ISO locais 'YYYY-MM-DD' (sem fuso).
 */

export type ISODate = string; // 'YYYY-MM-DD'
export type Id = string;

export type Categoria = 'bezerro' | 'garrote' | 'boi' | 'novilha' | 'vaca';

export type TipoAgua = 'bebedouro' | 'represa' | 'rio_corrego';

export interface Capim {
  nome: string;
  /** Proporção da área (%). A soma dos capins deve dar 100. */
  proporcao: number;
}

export interface Piquete {
  nome: string;
  diasPermanencia: number;
}

/** Previsão de suplementação do pasto (definida na movimentação). */
export interface SuplementacaoPrevista {
  suplementoId?: Id;
  kgCabDia: number;
  intervaloDias: number;
}

export interface Pasto {
  id: Id;
  nome: string;
  fazenda: string;
  retiro: string;
  areaHa: number;
  capins: Capim[];
  tipoAgua: TipoAgua;
  metrosCocho: number;
  /** Pastejo rotacionado: lista de piquetes (vazio = contínuo). */
  piquetes: Piquete[];
  suplementacaoPrevista?: SuplementacaoPrevista;
  /** Massa de forragem mínima a manter (kg MS/ha) — resíduo pós-pastejo. */
  residuoKgMSHa: number;
  /** Taxa de acúmulo de forragem estimada para a época (kg MS/ha/dia). 0 na seca. */
  taxaAcumuloKgMSHaDia: number;
}

/** Medição de campo da massa de forragem (quadrado, régua, disco, NDVI calibrado). */
export interface AvaliacaoForragem {
  id: Id;
  pastoId: Id;
  data: ISODate;
  massaKgMSHa: number;
  alturaCm?: number;
}

export interface Lote {
  id: Id;
  nome: string;
  categoria: Categoria;
  dataEntrada: ISODate;
  cabecasEntrada: number;
  pesoEntradaKg: number;
  /** Custo médio de aquisição por cabeça (R$). */
  custoAquisicaoCab: number;
  /** GMD previsto (kg/dia) usado enquanto não há pesagens suficientes. */
  gmdPrevistoKg: number;
  /** Peso-alvo de saída (kg) para projeções. */
  pesoAlvoKg: number;
  idadeMeses?: number;
  /** Preço da arroba na compra (R$/@), quando a compra foi por arroba. */
  precoArrobaCompra?: number;
  origem?: string;
  parceiro?: string;
  /** Estratégias nutricionais vinculadas ao longo do tempo; a vigente é a última com início ≤ data. */
  estrategias: { suplementoId: Id; inicio: ISODate }[];
  encerrado?: boolean;
}

/** Registro de acontecimentos do lote (criação, edição, movimentação, unificação, apartação…). */
export interface LogLote {
  id: Id;
  loteId: Id;
  quando: string; // ISO data-hora
  data: ISODate;
  acao: 'criação' | 'edição' | 'movimentação' | 'ajuste' | 'unificação' | 'apartação' | 'pesagem';
  texto: string;
}

/** Ajustes no número de cabeças: morte, venda, entrada, transferência. */
export interface AjusteCabecas {
  id: Id;
  loteId: Id;
  data: ISODate;
  delta: number; // negativo = saída
  motivo: 'morte' | 'venda' | 'compra' | 'transferencia' | 'unificacao' | 'apartacao' | 'outro';
  obs?: string;
}

/** Pesagem do lote (média dos animais pesados). */
export interface Pesagem {
  id: Id;
  loteId: Id;
  data: ISODate;
  pesoMedioKg: number;
  cabecasPesadas: number;
  /**
   * 'calculada' = média recalculada por mudança de composição (unificação/apartação).
   * Serve de novo ponto de partida: o GMD real passa a ser medido a partir dela.
   */
  tipo?: 'balanca' | 'calculada' | 'curral';
}

/** Período em que um lote ocupou um pasto. `fim` vazio = ainda está lá. */
export interface Ocupacao {
  id: Id;
  loteId: Id;
  pastoId: Id;
  inicio: ISODate;
  fim?: ISODate;
}

/** Chaves dos nutrientes do banco de alimentos (base matéria seca). */
export type NutrienteKey =
  | 'ndt' | 'pb' | 'ee' | 'nnp' | 'fdn' | 'fda'
  | 'ca' | 'p' | 'k' | 's' | 'na' | 'cl' | 'mg'
  | 'co' | 'cu' | 'fe' | 'i' | 'mn' | 'se' | 'zn'
  | 'vitA' | 'vitD' | 'vitE';

export type Nutrientes = Partial<Record<NutrienteKey, number>>;

export type CategoriaAlimento = 'energetico' | 'proteico' | 'nnp' | 'mineral' | 'volumoso' | 'aditivo' | 'outro';

/** Preço vigente a partir de uma data. */
export interface PrecoVigencia {
  data: ISODate;
  precoKgMN: number;
}

export interface Alimento {
  id: Id;
  nome: string;
  categoria: CategoriaAlimento;
  /** Preço-base (R$/kg MN), usado antes da primeira vigência cadastrada. */
  precoKgMN: number;
  msPct: number;
  nutrientes: Nutrientes; // base MS
  aditivo?: string;
  precos: PrecoVigencia[];
}

export interface IngredienteMistura {
  alimentoId: Id;
  /** Inclusão na matéria seca da mistura (%). A soma deve dar 100. */
  inclusaoMSPct: number;
}

export interface GmdSazonal {
  aguas: number;
  transicaoAguasSeca: number;
  seca: number;
  transicaoSecaAguas: number;
}

/**
 * Estratégia de suplementação: produto comercial pronto ou mistura formulada na fazenda.
 * Para mistura, preço e MS são CALCULADOS a partir dos ingredientes (ver nutricao.ts).
 */
export interface Suplemento {
  id: Id;
  nome: string;
  tipo: 'mineral' | 'proteinado' | 'proteico-energetico' | 'racao';
  modo: 'comercial' | 'mistura';
  /** Só para produto comercial: R$/kg MN. */
  precoKgMN: number;
  /** Só para produto comercial: % de MS. */
  msPct: number;
  /** Só para produto comercial: composição informada pelo fabricante (base MS). */
  nutrientes?: Nutrientes;
  /** Só para mistura. */
  ingredientes: IngredienteMistura[];
  /** Consumo-alvo em % do peso vivo, na matéria natural (o que vai ao cocho). */
  consumoAlvoPctPV: number;
  gmdEsperadoKg?: number;
  gmdSazonal?: GmdSazonal;
  fornecidoEmSacos: boolean;
  pesoSacoKg: number;
  ativo: boolean;
}

/** Registro de cada criação/edição de estratégia (o "log nutricional" da versão antiga). */
export interface LogSuplemento {
  id: Id;
  suplementoId: Id;
  quando: string; // ISO data-hora
  acao: 'criação' | 'edição';
  nome: string;
  precoKgMN: number;
  msPct: number;
  consumoAlvoPctPV: number;
  resumo: string;
}

/** Abastecimento de cocho: quanto de suplemento foi colocado num pasto numa data. */
export interface Fornecimento {
  id: Id;
  pastoId: Id;
  suplementoId: Id;
  data: ISODate;
  kgMN: number;
  /** Cabeças informadas no lançamento (substitui a contagem automática no período). */
  cabecasInformadas?: number;
}

/* ---------- Animais individuais ---------- */

export interface Animal {
  id: Id;
  brinco: string;
  /** Chip eletrônico (RFID). */
  rfid?: string;
  /** Número SISBOV. */
  sisbov?: string;
  raca: string;
  sexo: 'M' | 'F';
  /** 'YYYY-MM' */
  nascimento?: string;
  pesoInicialKg: number;
  dataEntrada: ISODate;
  valorCompra?: number;
  origem?: string;
  situacao: 'ativo' | 'morto' | 'vendido';
}

/** Período em que um animal pertenceu a um lote. */
export interface AlocacaoAnimal {
  id: Id;
  animalId: Id;
  loteId: Id;
  inicio: ISODate;
  fim?: ISODate;
}

export interface PesagemAnimal {
  id: Id;
  animalId: Id;
  data: ISODate;
  pesoKg: number;
}

/* ---------- Estoque ---------- */

export interface ItemEstoque {
  id: Id;
  nome: string;
  tipo: 'insumo' | 'comercial';
  minimoKg: number;
  /** Insumo ligado a um alimento do banco (para o misturador dar baixa). */
  alimentoId?: Id;
  /** Produto ligado a uma estratégia (para a salga dar baixa). */
  suplementoId?: Id;
}

export interface MovEstoque {
  id: Id;
  itemId: Id;
  data: ISODate;
  tipo: 'entrada' | 'saida';
  kg: number;
  /** R$/kg (entradas). */
  precoKg?: number;
  motivo: string;
  obs?: string;
  /** Movimento gerado automaticamente por outro registro (some junto se ele for excluído). */
  origem?: { tipo: 'fornecimento' | 'batida'; id: Id };
  /** Documento anexado (nota fiscal…). O arquivo fica guardado à parte; aqui só a referência. */
  anexo?: AnexoInfo;
}

export interface AnexoInfo {
  id: Id;
  nome: string;
  tipo: string;
  tamanho: number;
}

/** Batida do misturador realizada. */
export interface Batida {
  id: Id;
  data: ISODate;
  suplementoId: Id;
  kgMN: number;
  responsavel?: string;
}

/* ---------- Planejamento ---------- */

export type Estacao = 'aguas' | 'transicaoAguasSeca' | 'seca' | 'transicaoSecaAguas';

export interface PlanejamentoAnual {
  id: Id;
  loteId: Id;
  estrategias: Partial<Record<Estacao, Id>>;
}

export interface EventoCalendario {
  id: Id;
  data: ISODate;
  titulo: string;
  tipo: 'suplementacao' | 'sanidade' | 'pesagem' | 'manejo' | 'outro';
  /** Vazio = todos os lotes. */
  loteId?: Id;
  obs?: string;
}

export interface PeriodoCenario {
  id: Id;
  dias: number;
  gmdKg: number;
  consumoPctPV: number;
  /** Estratégia cadastrada; se vazio, usa preço e MS manuais. */
  suplementoId?: Id;
  precoKgMN: number;
  msPct: number;
  descricao?: string;
}

export interface Cenario {
  id: Id;
  nome: string;
  cabecas: number;
  idadeMeses: number;
  pesoInicialKg: number;
  precoArrobaCompra: number;
  precoArrobaVenda: number;
  rendEntradaPct: number;
  rendSaidaPct: number;
  /** Custos fixos por cabeça/dia (pasto, mão de obra, sanidade, juros). */
  custoFixoCabDia?: number;
  periodos: PeriodoCenario[];
}

export interface Parametros {
  precoArrobaVenda: number; // R$/@ do boi gordo
  rendimentoCarcacaEntradaPct: number; // ~50% para animal magro
  rendimentoCarcacaSaidaPct: number; // ~52–55% boi gordo
  /** Custos fixos por cabeça/dia: arrendamento/pasto, mão de obra, sanidade, juros (R$). */
  custoFixoCabDia: number;
  /** Consumo de forragem em % do PV (base MS). Usual 2,0–2,5. */
  consumoForragemPctPV: number;
  /** Eficiência de pastejo: fração da forragem disponível efetivamente consumida (%). */
  eficienciaPastejoPct: number;
  /** Tolerância de desvio do consumo de suplemento em relação ao alvo (%). */
  toleranciaConsumoPct: number;
  diasMaxSemPesagem: number;
  /** Mês (1–12) de início de cada estação do ano na região. */
  inicioEstacoes: Record<Estacao, number>;
}

export interface Dados {
  versao: number;
  fazenda: { nome: string; cidade: string };
  parametros: Parametros;
  pastos: Pasto[];
  avaliacoes: AvaliacaoForragem[];
  lotes: Lote[];
  ajustes: AjusteCabecas[];
  pesagens: Pesagem[];
  ocupacoes: Ocupacao[];
  alimentos: Alimento[];
  suplementos: Suplemento[];
  logsSuplementos: LogSuplemento[];
  logsLotes: LogLote[];
  animais: Animal[];
  alocacoesAnimais: AlocacaoAnimal[];
  pesagensAnimais: PesagemAnimal[];
  itensEstoque: ItemEstoque[];
  movEstoque: MovEstoque[];
  batidas: Batida[];
  planejamentos: PlanejamentoAnual[];
  eventos: EventoCalendario[];
  cenarios: Cenario[];
  fornecimentos: Fornecimento[];
}

export type Colecao = Exclude<keyof Dados, 'versao' | 'fazenda' | 'parametros'>;
