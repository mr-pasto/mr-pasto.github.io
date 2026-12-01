import { describe, expect, it } from 'vitest';
import { dadosVazios } from '../store/demo';
import { gerarImportacao, lerData, lerNumero, lerPlanilha, planejar } from './importacao';
import type { Dados } from './types';

const HOJE = '2026-11-30';
let n = 0;
const id = () => `id${++n}`;
const CAB = ['CHIP', 'SISBOV', 'CÓDIGO ALTERNATIVO', 'LOCAL', 'DATA NASCIMENTO', 'SEXO', 'RAÇA ', 'PESO'];

describe('importação de animais', () => {
  it('lê datas e números em vários formatos', () => {
    expect(lerData(new Date(Date.UTC(2024, 4, 3)))).toBe('2024-05-03');
    expect(lerData(45000)).toBe('2023-03-15');
    expect(lerData('03/05/2024')).toBe('2024-05-03');
    expect(lerData('05/2024')).toBe('2024-05-01');
    expect(lerData('31/02/24x')).toBeNull();
    expect(lerNumero('1.234,5')).toBe(1234.5);
    expect(lerNumero('320 kg')).toBe(320);
    expect(lerNumero('abc')).toBeNaN();
  });

  it('valida linhas e aponta os erros', () => {
    const r = lerPlanilha([
      CAB,
      [982000000000001, 105000000000001, 'A1', 'Pasto 1', '10/01/2025', 'Macho', 'nelore', 300],
      [null, null, 'A2', 'Pasto 1', null, 'X', 'Angus', '280'],
      [null, null, null, 'Pasto 2', null, 'F', null, 250],
      [null, null, null, null, null, null, null, null],
      [null, null, 'A4', null, null, 'F', null, '260,5'],
    ], HOJE);
    expect(r.animais).toHaveLength(2);
    expect(r.animais[0]).toMatchObject({ chip: '982000000000001', sisbov: '105000000000001', codigo: 'A1', raca: 'Nelore', nascimento: '2025-01', sexo: 'M' });
    expect(r.animais[1]).toMatchObject({ codigo: 'A4', peso: 260.5, raca: 'Outra', local: undefined });
    expect(r.erros.map((e) => e.linha)).toEqual([3, 4]);
    expect(r.vazias).toBe(1);
  });

  it('exige as colunas obrigatórias', () => {
    const r = lerPlanilha([['CHIP', 'LOCAL'], ['1', 'P']], HOJE);
    expect(r.erros[0]!.msg).toMatch(/SEXO, PESO/);
  });

  it('cria pasto e lote novos e identifica animais em lote existente', () => {
    const d: Dados = dadosVazios();
    d.pastos.push({ id: 'p1', nome: 'Pasto Sede', fazenda: 'F', retiro: 'R', areaHa: 20, capins: [], tipoAgua: 'bebedouro', metrosCocho: 10, piquetes: [], residuoKgMSHa: 1800, taxaAcumuloKgMSHaDia: 40 });
    d.lotes.push({ id: 'l1', nome: 'Lote Sede', categoria: 'boi', dataEntrada: '2026-01-01', cabecasEntrada: 2, pesoEntradaKg: 400, custoAquisicaoCab: 0, gmdPrevistoKg: 0.5, pesoAlvoKg: 550, estrategias: [] });
    d.ocupacoes.push({ id: 'o1', loteId: 'l1', pastoId: 'p1', inicio: '2026-01-01' });
    d.animais.push({ id: 'x', brinco: 'JA', raca: 'Nelore', sexo: 'M', pesoInicialKg: 300, dataEntrada: '2026-01-01', situacao: 'ativo' });
    const lido = lerPlanilha([
      CAB,
      [null, null, 'B1', 'pasto sede', '01/2023', 'M', 'Nelore', 410],
      [null, null, 'B2', 'Pasto Sede', '01/2023', 'M', 'Nelore', 420],
      [null, null, 'N1', 'Retiro Novo', '06/2025', 'F', 'Angus', 200],
      [null, null, 'N2', 'Retiro Novo', '06/2025', 'F', 'Angus', 220],
      [null, null, 'N2', 'Retiro Novo', '06/2025', 'F', 'Angus', 230],
      [null, null, 'JA', 'Retiro Novo', null, 'M', null, 230],
    ], HOJE);
    const plano = planejar(lido.animais, d, HOJE);
    expect(plano.repetidos.map((x) => x.linha)).toEqual([6, 7]);
    expect(plano.grupos.map((g) => [g.local, g.animais.length, !!g.loteAtual])).toEqual([['pasto sede', 2, true], ['Retiro Novo', 2, false]]);
    const r = gerarImportacao(plano, {}, d, HOJE, id);
    expect(r.animais).toHaveLength(4);
    expect(r.pastos).toHaveLength(1);
    expect(r.pastos[0]).toMatchObject({ nome: 'Retiro Novo', areaHa: 0 });
    expect(r.lotes).toHaveLength(1);
    expect(r.lotes[0]).toMatchObject({ categoria: 'novilha', cabecasEntrada: 2, pesoEntradaKg: 210, dataEntrada: HOJE });
    expect(r.ocupacoes[0]!.pastoId).toBe(r.pastos[0]!.id);
    // Os do pasto existente vão para o lote que já está lá, sem mudar a contagem
    expect(r.alocacoesAnimais.filter((a) => a.loteId === 'l1')).toHaveLength(2);
    expect(r.ajustes).toHaveLength(0);
    // Opção "somar": ajuste de +2 cabeças
    const r2 = gerarImportacao(plano, { 'PASTO SEDE': 'somar' }, d, HOJE, id);
    expect(r2.ajustes[0]).toMatchObject({ loteId: 'l1', delta: 2 });
    // Opção "novo": lote novo no mesmo pasto
    const r3 = gerarImportacao(plano, { 'PASTO SEDE': 'novo' }, d, HOJE, id);
    expect(r3.lotes).toHaveLength(2);
    expect(r3.lotes[0]).toMatchObject({ categoria: 'boi', cabecasEntrada: 2 });
  });
});
