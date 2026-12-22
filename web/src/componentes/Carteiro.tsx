import type { ReactNode } from 'react';
import type { Trecho } from '../api';

const TINTA = '#22265e', VERMELHO = '#c0232b', PAPEL = '#f7f9f6', PELE = '#a8694a';

/** Cabeça e quepe: o mesmo carteiro a pé e nos veículos. O ponto (0, 0) é o pescoço. */
const Cabeca = ({ x, y, escala = 1 }: { x: number; y: number; escala?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${escala})`}>
    <circle cx="1" cy="-7" r="6.6" fill={PELE} />
    <path d="M-6.4-9.2C-6.4-16-2-18.6 2-18.2c4.6.4 6.2 4 6 9z" fill={TINTA} />
    <path d="M-6.4-9.4h19c0 2.2-1.6 3-3.6 3H-6.4z" fill={TINTA} />
    <path d="M-6.4-11.6h14.5v2.2H-6.4z" fill={VERMELHO} />
    <circle cx="5.2" cy="-4.6" r=".95" fill={TINTA} />
  </g>
);

const Envelope = ({ x, y, escala = 1 }: { x: number; y: number; escala?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${escala})`}>
    <rect width="13" height="9" rx="1" fill={PAPEL} stroke={TINTA} strokeWidth="1.6" />
    <path d="M.6 1l5.9 4.4L12.4 1" fill="none" stroke={TINTA} strokeWidth="1.6" strokeLinejoin="round" />
  </g>
);

const Roda = ({ x }: { x: number }) => (
  <g>
    <circle cx={x} cy="51" r="6" fill={TINTA} />
    <circle cx={x} cy="51" r="2.2" fill={PAPEL} />
  </g>
);

const DESENHOS: Record<Trecho['modo'], ReactNode> = {
  carteiro: (
    <>
      <path className="perna perna-tras" d="M30 43v14h5" fill="none" stroke="#4a4f8c" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
      <path className="perna" d="M33 43v14h5" fill="none" stroke={TINTA} strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M24 28c0-3.6 2.6-5.5 6-5.500h3.500c3.6 0 6 2 6 5.500v17H24z" fill={TINTA} />
      <path d="M38 24.500L22 40" stroke={VERMELHO} strokeWidth="2.6" />
      <g>
        <Envelope x={15.5} y={30.5} escala={0.85} />
        <rect x="13" y="36" width="17" height="12.5" rx="2" fill={VERMELHO} />
        <path d="M13 40.500h17" stroke={PAPEL} strokeWidth="1.5" />
      </g>
      <path d="M35 28.500l5.5 8 6-1.5" fill="none" stroke={TINTA} strokeWidth="4.8" strokeLinecap="round" strokeLinejoin="round" />
      <Envelope x={44} y={27.5} />
      <Cabeca x={32} y={23} />
    </>
  ),
  caminhao: (
    <>
      <path d="M3 21a3 3 0 0 1 3-3h31v33H3z" fill={VERMELHO} />
      <path d="M37 24h9.500c1.7 0 3 .8 3.9 2.200L59 39v12H37z" fill={VERMELHO} />
      <path d="M40 27.500h6l6.5 11H40z" fill={PAPEL} />
      <Cabeca x={43.5} y={38.5} escala={0.66} />
      <path d="M37 38.500h20l2 3V51H37z" fill={VERMELHO} />
      <path d="M3 44.500h56" stroke={PAPEL} strokeWidth="2" />
      <Envelope x={11} y={24.5} escala={1.35} />
      <Roda x={15} />
      <Roda x={47} />
    </>
  ),
  aviao: (
    <>
      <path d="M5 21l7-1 8 13H9z" fill={TINTA} />
      <Cabeca x={34} y={29} escala={0.85} />
      <path d="M6 32c10-3 32-5.5 45-3 4.5.9 7 3.6 7 6.5 0 4.5-6 8-15 8C27 43.5 12 40 6 32z" fill={VERMELHO} />
      <path d="M9 35.200c14 2.6 32 3.2 48.5.2" stroke={PAPEL} strokeWidth="2" fill="none" />
      <path d="M22 38h20l-6 6.500H18.500c-2 0-2.6-2-1.2-3.200z" fill={TINTA} />
      <ellipse className="helice" cx="59.5" cy="34.5" rx="1.7" ry="10" fill={TINTA} />
      <path d="M33 44l-1.5 6M41 43.500l1 6.5" stroke={TINTA} strokeWidth="2" />
      <circle cx="31" cy="52" r="3" fill={TINTA} />
      <circle cx="42.5" cy="52" r="3" fill={TINTA} />
    </>
  ),
  barco: (
    <>
      <path d="M14 21h7v18h-7z" fill={VERMELHO} />
      <path d="M14 25h7" stroke={PAPEL} strokeWidth="2.5" />
      <path d="M24 26h19v14H24z" fill={PAPEL} stroke={TINTA} strokeWidth="1.8" />
      <Cabeca x={33} y={39} escala={0.7} />
      <path d="M4 38h56l-7 14.500H13C8.5 49 5.5 44 4 38z" fill={TINTA} />
      <path d="M6.5 42.500h51" stroke={VERMELHO} strokeWidth="2.5" />
      <path d="M2 56c4 0 4-2.5 8-2.500s4 2.5 8 2.5 4-2.5 8-2.5 4 2.5 8 2.5 4-2.5 8-2.5 4 2.5 8 2.5 4-2.5 8-2.5" fill="none" stroke={PAPEL} strokeWidth="2.5" strokeLinecap="round" />
    </>
  ),
  parado: null,
};

/** Ilustração própria, desenhada em SVG. Parado, ele aparece a pé. */
export function Carteiro({ modo, andando = false, className = '' }: { modo: Trecho['modo']; andando?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={`${andando ? 'andando' : ''} ${className}`} aria-hidden="true">
      {DESENHOS[modo] ?? DESENHOS.carteiro}
    </svg>
  );
}
