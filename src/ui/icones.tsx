import {
  ArrowLeftRight, Calculator, CalendarDays, FlaskConical, KeyRound, LayoutDashboard, Menu, Scale, Settings, Sprout, Tag, Warehouse, Wheat,
  type LucideProps,
} from 'lucide-react';
import { forwardRef } from 'react';

/* Ícones de traço (estilo desenho). Os que não existem na biblioteca são desenhados no mesmo padrão:
 * caixa 24×24, traço 2, pontas arredondadas, sem preenchimento. */

const base = (p: LucideProps) => ({
  xmlns: 'http://www.w3.org/2000/svg',
  width: p.size ?? 24,
  height: p.size ?? 24,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: p.strokeWidth ?? 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  className: p.className,
  'aria-hidden': true,
});

/** Cabeça de boi (lotes). */
export const Boi = forwardRef<SVGSVGElement, LucideProps>((p, ref) => (
  <svg ref={ref} {...base(p)}>
    <path d="M7 7C5 7 3 5.5 2.5 3.5c1.5.3 3 .8 4.5 2" />
    <path d="M17 7c2 0 4-1.5 4.5-3.5-1.5.3-3 .8-4.5 2" />
    <path d="M7 7c0-1 1.5-2 5-2s5 1 5 2v4.5c0 1.5-.6 2.8-1.5 3.8L15 16.5c-.6.7-1 1.6-1 2.5v.5h-4V19c0-.9-.4-1.8-1-2.5l-.5-1.2C7.6 14.3 7 13 7 11.5Z" />
    <path d="M7 9H5.5" />
    <path d="M17 9h1.5" />
    <circle cx="10" cy="10" r=".5" fill="currentColor" />
    <circle cx="14" cy="10" r=".5" fill="currentColor" />
    <path d="M10.5 17.5h3" />
  </svg>
));
Boi.displayName = 'Boi';

/** Cocho com sal (salga). */
export const Cocho = forwardRef<SVGSVGElement, LucideProps>((p, ref) => (
  <svg ref={ref} {...base(p)}>
    <path d="M3 10h18l-2 6H5Z" />
    <path d="M6 16v4" />
    <path d="M18 16v4" />
    <path d="M7.5 10c.5-1.5 1.5-2.5 2.5-2.5s1.5 1 2 1 1.5-2 3-2 2 1.5 2 3.5" />
    <path d="M9 4.5v.01" />
    <path d="M13 3.5v.01" />
    <path d="M16 5v.01" />
  </svg>
));
Cocho.displayName = 'Cocho';

export const ICONES = {
  painel: LayoutDashboard,
  lotes: Boi,
  animais: Tag,
  manejo: ArrowLeftRight,
  pastos: Sprout,
  cocho: Cocho,
  alimentos: Wheat,
  misturas: FlaskConical,
  misturador: Scale,
  estoque: Warehouse,
  planejamento: CalendarDays,
  simulador: Calculator,
  dados: Settings,
  acesso: KeyRound,
  mais: Menu,
} as const;
