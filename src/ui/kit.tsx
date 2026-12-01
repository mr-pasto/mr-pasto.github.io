import { AlertCircle, Sprout, X } from 'lucide-react';
import { Component, useEffect, useState, type ErrorInfo, type ReactNode, type InputHTMLAttributes, type SelectHTMLAttributes } from 'react';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

export const num = (v: number, dec = 0) =>
  Number.isFinite(v) ? v.toLocaleString('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec }) : '—';
export const brl = (v: number, dec = 2) =>
  Number.isFinite(v) ? v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: dec, maximumFractionDigits: dec }) : '—';

export function Card({ title, action, children, className }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx('rounded-3xl border border-stone-200/70 bg-white p-4 shadow-[0_1px_3px_rgba(60,50,30,0.06)] sm:p-5', className)}>
      {(title || action) && (
        <header className="mb-3 flex items-center justify-between gap-3">
          {title && <h2 className="text-base font-bold text-stone-800">{title}</h2>}
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: 'bom' | 'ruim' | 'alerta' }) {
  return (
    <div className={cx('relative overflow-hidden rounded-3xl border bg-white px-4 py-3 shadow-[0_1px_3px_rgba(60,50,30,0.06)]', tone === 'ruim' ? 'border-red-100' : tone === 'alerta' ? 'border-amber-100' : 'border-stone-200/70')}>
      {tone && <span className={cx('absolute inset-y-4 left-0 w-1 rounded-r-full', tone === 'bom' ? 'bg-pasto-400' : tone === 'ruim' ? 'bg-red-400' : 'bg-amber-400')} />}
      <div className="text-xs font-semibold text-stone-500">{label}</div>
      <div className={cx('mt-1 text-2xl font-extrabold tabular-nums', tone === 'bom' && 'text-pasto-700', tone === 'ruim' && 'text-red-700', tone === 'alerta' && 'text-amber-700', !tone && 'text-stone-900')}>{value}</div>
      {hint && <div className="mt-0.5 text-xs text-stone-500">{hint}</div>}
    </div>
  );
}

const tons = {
  verde: 'bg-pasto-50 text-pasto-800 ring-pasto-200',
  amarelo: 'bg-amber-50 text-amber-800 ring-amber-200',
  vermelho: 'bg-red-50 text-red-800 ring-red-200',
  cinza: 'bg-stone-100 text-stone-700 ring-stone-200',
  azul: 'bg-sky-50 text-sky-800 ring-sky-200',
};
export type Tom = keyof typeof tons;

export function Badge({ tom = 'cinza', children }: { tom?: Tom; children: ReactNode }) {
  return <span className={cx('inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset whitespace-nowrap', tons[tom])}>{children}</span>;
}

export function Button({ variant = 'primario', className, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primario' | 'secundario' | 'perigo' | 'fantasma' }) {
  return (
    <button
      {...p}
      className={cx(
        'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold transition active:scale-[0.98] disabled:opacity-50',
        variant === 'primario' && 'bg-pasto-600 text-white shadow-sm shadow-pasto-700/20 hover:bg-pasto-700',
        variant === 'secundario' && 'border border-stone-200 bg-white text-stone-700 hover:border-pasto-200 hover:bg-pasto-50 hover:text-pasto-800',
        variant === 'perigo' && 'border border-red-200 bg-white text-red-700 hover:bg-red-50',
        variant === 'fantasma' && 'text-stone-600 hover:bg-stone-100',
        className,
      )}
    />
  );
}

export function Modal({ open, title, onClose, children, footer, largo }: { open: boolean; title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; largo?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/30 backdrop-blur-[2px] sm:items-center sm:p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} className={cx('surgir max-h-[92vh] w-full overflow-y-auto rounded-t-[28px] bg-white p-5 shadow-2xl sm:rounded-[28px] sm:p-6', largo ? 'sm:max-w-3xl' : 'sm:max-w-lg')} onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-bold text-stone-800">{title}</h3>
          <button aria-label="Fechar" className="rounded-full p-1.5 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700" onClick={onClose}><X className="h-5 w-5" /></button>
        </div>
        <div className="space-y-3">{children}</div>
        {footer && <div className="mt-5 flex flex-wrap justify-end gap-2">{footer}</div>}
      </div>
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-semibold text-stone-600">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-stone-400">{hint}</span>}
    </label>
  );
}

/** Largura: total por padrão; se o className já define uma largura (w-…), respeita ela. */
const larg = (c?: string) => (c && /(^|\s)w-/.test(c) ? '' : 'w-full');
const inputCls = 'rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm text-stone-900 outline-none transition placeholder:text-stone-400 hover:border-stone-300 focus:border-pasto-500 focus:ring-4 focus:ring-pasto-100';

export function Input(p: React.ComponentProps<'input'>) {
  return <input {...p} className={cx(inputCls, larg(p.className), p.className)} />;
}

/** Input numérico que aceita vírgula e não vira 0 ao apagar. */
export function NumInput({ value, onChange, step, ...p }: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & { value: number; onChange: (v: number) => void }) {
  return (
    <input
      {...p}
      type="number"
      inputMode="decimal"
      step={step ?? 'any'}
      value={Number.isFinite(value) ? value : ''}
      onChange={(e) => onChange(e.target.value === '' ? NaN : Number(e.target.value.replace(',', '.')))}
      className={cx(inputCls, larg(p.className), 'tabular-nums', p.className)}
    />
  );
}

export function Select(p: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...p} className={cx(inputCls, larg(p.className), p.className)} />;
}

export function Vazio({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-3xl border-2 border-dashed border-pasto-100 bg-pasto-50/40 px-6 py-8 text-center text-sm text-stone-500">
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-pasto-100 text-pasto-600"><Sprout className="h-5 w-5" /></span>
      <div className="max-w-sm">{children}</div>
    </div>
  );
}

export function Tabela({ cab, children }: { cab: ReactNode[]; children: ReactNode }) {
  return (
    <div className="-mx-4 overflow-x-auto sm:mx-0">
      <table className="w-full min-w-[560px] text-sm">
        <thead>
          <tr className="border-b border-stone-100 text-left text-[11px] uppercase tracking-wide text-stone-400">
            {cab.map((c, i) => (
              <th key={i} className={cx('px-3 py-2 font-bold', i > 0 && 'text-right')}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-stone-100 tabular-nums">{children}</tbody>
      </table>
    </div>
  );
}

export function Td({ children, left, className }: { children: ReactNode; left?: boolean; className?: string }) {
  return <td className={cx('px-3 py-2.5', !left && 'text-right', className)}>{children}</td>;
}

/** Valida campos obrigatórios/positivos; devolve a primeira mensagem de erro. */
export function validar(regras: [boolean, string][]): string | null {
  return regras.find(([ok]) => !ok)?.[1] ?? null;
}

export function Erro({ msg }: { msg: string | null }) {
  return msg ? <div className="flex items-start gap-2 rounded-2xl bg-red-50 px-3 py-2.5 text-sm text-red-700"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{msg}</div> : null;
}

/* ---------- Confirmação dentro da página ----------
 * window.confirm é bloqueado em iframes/sandbox (e é feio no celular).
 * `confirmar()` devolve uma Promise e é atendido pelo <ConfirmHost/> montado no App. */
type Pedido = { msg: string; resolve: (ok: boolean) => void; aviso?: boolean };
let abrirPedido: ((p: Pedido) => void) | null = null;

export function confirmar(msg: string): Promise<boolean> {
  return new Promise((resolve) => (abrirPedido ? abrirPedido({ msg, resolve }) : resolve(window.confirm(msg))));
}

/** Aviso com um botão só (substitui window.alert). */
export function avisar(msg: string): Promise<boolean> {
  return new Promise((resolve) => (abrirPedido ? abrirPedido({ msg, resolve, aviso: true }) : (window.alert(msg), resolve(true))));
}

export function ConfirmHost() {
  const [pedido, setPedido] = useState<Pedido | null>(null);
  useEffect(() => {
    abrirPedido = setPedido;
    return () => { abrirPedido = null; };
  }, []);
  const fechar = (ok: boolean) => { pedido?.resolve(ok); setPedido(null); };
  return (
    <Modal open={!!pedido} title={pedido?.aviso ? 'Aviso' : 'Confirmar'} onClose={() => fechar(false)}
      footer={pedido?.aviso ? <Button onClick={() => fechar(true)} autoFocus>Entendi</Button> : <><Button variant="secundario" onClick={() => fechar(false)}>Cancelar</Button><Button variant="perigo" onClick={() => fechar(true)} autoFocus>Confirmar</Button></>}>
      <p className="text-sm text-stone-700">{pedido?.msg}</p>
    </Modal>
  );
}

/* ---------- Proteção contra tela em branco ----------
 * Um erro numa tela mostra uma mensagem com "Recarregar" em vez de apagar o app inteiro. */
export class ProtecaoErro extends Component<{ children: ReactNode; chave?: string }, { erro: Error | null; chave?: string }> {
  state: { erro: Error | null; chave?: string } = { erro: null, chave: this.props.chave };
  static getDerivedStateFromError(erro: Error) { return { erro }; }
  static getDerivedStateFromProps(p: { chave?: string }, s: { erro: Error | null; chave?: string }) {
    return p.chave !== s.chave ? { erro: null, chave: p.chave } : null; // trocar de aba limpa o erro
  }
  componentDidCatch(erro: Error, info: ErrorInfo) { console.error('Mr. Pasto:', erro, info.componentStack); }
  render() {
    if (!this.state.erro) return this.props.children;
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
        <div className="mb-1 font-semibold">Esta tela não abriu.</div>
        <p className="mb-3">Normalmente é porque saiu uma versão nova do app enquanto ele estava aberto. Recarregar resolve.</p>
        <Button onClick={() => location.reload()}>Recarregar</Button>
        <details className="mt-3 text-xs text-amber-800"><summary className="cursor-pointer">Detalhe técnico</summary><pre className="mt-1 whitespace-pre-wrap">{String(this.state.erro?.message ?? this.state.erro)}</pre></details>
      </div>
    );
  }
}

/** Botão pequeno de ação em linha (editar, excluir) com ícone. Não propaga o clique para a linha/cartão. */
export function BotaoIcone({ titulo, perigo, onClick, children }: { titulo: string; perigo?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" title={titulo} aria-label={titulo} onClick={(e) => { e.stopPropagation(); onClick(); }}
      className={cx('inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium transition', perigo ? 'text-stone-500 hover:bg-red-50 hover:text-red-700' : 'text-stone-600 hover:bg-pasto-50 hover:text-pasto-800')}>
      {children}
    </button>
  );
}

/** Indicador de carregamento. */
export function Carregando({ texto = 'Carregando…' }: { texto?: string }) {
  return (
    <div className="flex flex-col items-center gap-3 py-20 text-sm text-stone-400">
      <span className="h-8 w-8 animate-spin rounded-full border-[3px] border-pasto-100 border-t-pasto-500" />
      {texto}
    </div>
  );
}
