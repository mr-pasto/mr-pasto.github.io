import type { AnexoInfo } from '../domain/types';
import { ErroAPI, IDB, rpc } from './remoto';

/**
 * Arquivos anexados (nota fiscal etc.). Ficam fora da sincronização dos dados:
 * - com banco: tabela mrpasto.anexos (via funções anexo_*), baixados só ao abrir;
 * - modo local: IndexedDB deste aparelho.
 * Uma cópia local fica guardada para abrir sem internet depois.
 */
export const TAMANHO_MAX = 4 * 1024 * 1024;
const TIPOS_OK = /^(image\/|application\/pdf$)/;

export interface Conexao { fazendaId: string; token: string }

interface Guardado { nome: string; tipo: string; blob: Blob }
const chave = (c: Conexao | null, id: string) => `anexo:${c?.fazendaId ?? 'local'}:${id}`;

/** Reduz fotos (lado maior 1800 px, JPEG 80%). PDF e imagens pequenas passam como estão. */
export async function prepararArquivo(f: File): Promise<{ nome: string; tipo: string; blob: Blob }> {
  if (!TIPOS_OK.test(f.type)) throw new ErroAPI('Anexe uma foto ou um PDF.', 'tipo');
  if (f.type.startsWith('image/') && f.type !== 'image/gif' && f.size > 400 * 1024) {
    try {
      const img = await createImageBitmap(f);
      const k = Math.min(1, 1800 / Math.max(img.width, img.height));
      const cv = document.createElement('canvas');
      cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
      cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height);
      const blob = await new Promise<Blob | null>((ok) => cv.toBlob(ok, 'image/jpeg', 0.8));
      if (blob && blob.size < f.size) return { nome: f.name.replace(/\.\w+$/, '') + '.jpg', tipo: 'image/jpeg', blob };
    } catch { /* navegador sem suporte: envia o original */ }
  }
  if (f.size > TAMANHO_MAX) throw new ErroAPI('Arquivo grande demais (máximo 4 MB). Para PDF, tente escanear em resolução menor.', 'anexo_grande');
  return { nome: f.name, tipo: f.type, blob: f };
}

const paraBase64 = (b: Blob) => new Promise<string>((ok, err) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).split(',')[1] ?? '');
  r.onerror = () => err(r.error);
  r.readAsDataURL(b);
});
const deBase64 = (s: string, tipo: string) => {
  const bin = atob(s); const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return new Blob([u], { type: tipo });
};

const semFuncao = (e: unknown) => {
  if (e instanceof ErroAPI && e.cod === 'banco_antigo') return new ErroAPI('O banco ainda não aceita anexos: rode supabase/02_anexos.sql no SQL Editor (veja o README).', 'banco_antigo');
  return e;
};

export async function salvarAnexo(c: Conexao | null, id: string, arq: { nome: string; tipo: string; blob: Blob }): Promise<AnexoInfo> {
  if (c) {
    try { await rpc('anexo_salvar', { p_token: c.token, p_fazenda: c.fazendaId, p_id: id, p_nome: arq.nome, p_tipo: arq.tipo, p_dados: await paraBase64(arq.blob) }); }
    catch (e) { throw semFuncao(e); }
  }
  await IDB.set(chave(c, id), { nome: arq.nome, tipo: arq.tipo, blob: arq.blob } satisfies Guardado);
  return { id, nome: arq.nome, tipo: arq.tipo, tamanho: arq.blob.size };
}

export async function abrirAnexo(c: Conexao | null, id: string): Promise<Guardado> {
  const local = await IDB.get<Guardado>(chave(c, id));
  if (local?.blob) return local;
  if (!c) throw new ErroAPI('Este anexo não está neste aparelho (foi anexado em outro aparelho no modo local).', 'anexo_nao_encontrado');
  let r: { nome: string; tipo: string; dados: string };
  try { r = await rpc('anexo_baixar', { p_token: c.token, p_fazenda: c.fazendaId, p_id: id }); }
  catch (e) { throw semFuncao(e); }
  const g = { nome: r.nome, tipo: r.tipo, blob: deBase64(r.dados, r.tipo) };
  await IDB.set(chave(c, id), g);
  return g;
}

export async function excluirAnexo(c: Conexao | null, id: string) {
  await IDB.set(chave(c, id), undefined);
  if (c) await rpc('anexo_excluir', { p_token: c.token, p_fazenda: c.fazendaId, p_id: id }).catch(() => undefined);
}
