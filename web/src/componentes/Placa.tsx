import type { Rua } from '../api';
import { nomeDaRua, type AoVivo } from '../mapa/aoVivo';
import { pais } from './EscolherCidade';

const SETAS: Record<Rua['curva'], string> = {
  frente: 'M12 21V4M6 10l6-6 6 6',
  direita: 'M6 21v-8a4 4 0 0 1 4-4h9M14 4l5 5-5 5',
  esquerda: 'M18 21v-8a4 4 0 0 0-4-4H5M10 4L5 9l5 5',
  rotatoria: 'M12 22v-5M12 17a5 5 0 1 1 4.500-2.800M20 9.500l-3.300 4.900-5-2.400',
  retorno: 'M17 21V9a5 5 0 0 0-10 0v8M3 13l4 4 4-4',
};
const Seta = ({ curva }: { curva: Rua['curva'] }) => (
  <svg viewBox="0 0 24 24" className="size-[1.15em] shrink-0" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={SETAS[curva]} />
  </svg>
);

const Sigla = ({ children }: { children: string }) => <span className="shrink-0 rounded-[3px] bg-folha px-1.5 py-0.5 text-[0.72em] font-bold whitespace-nowrap text-tinta">{children}</span>;

/** "Sergipe, Brasil". Em cidades-estado, o nome repetido sai. */
const comPais = (nome: string | null, sigla: string) => [...new Set([nome, pais(sigla)])].filter(Boolean).join(', ');

/** O texto da placa: em cima a rua, a cidade sobrevoada ou o mar; embaixo, onde isso fica. */
function lerPlaca({ trecho, passagem, rua }: AoVivo): { titulo: string; onde: string; rodovia: boolean } {
  const cidade = passagem && 'cidade' in passagem ? passagem : undefined;
  if (trecho.modo === 'parado') return { titulo: trecho.lugar, onde: trecho.titulo, rodovia: false };
  if (rua) return { titulo: nomeDaRua(rua), onde: cidade ? [cidade.cidade, comPais(cidade.estado, cidade.pais)].join(', ') : '', rodovia: rua.kmh >= (rua.sigla ? 55 : 65) };
  if (!passagem) return { titulo: trecho.lugar, onde: trecho.titulo, rodovia: false };
  if ('mar' in passagem) return { titulo: passagem.mar, onde: trecho.modo === 'aviao' ? 'Sobrevoando o mar' : 'Em alto-mar', rodovia: false };
  return { titulo: passagem.cidade, onde: `${trecho.modo === 'aviao' ? 'Sobrevoando ' : ''}${comPais(passagem.estado, passagem.pais)}`, rodovia: false };
}

/** Muda junto com o que a placa mostra, e com nada mais. */
export const chaveDaPlaca = (v: AoVivo) => [v.trecho.inicio, v.rua?.ate, v.passagem?.de, v.proximaRua?.ate].join('|');

/** A placa de rua por cima do mapa. A mesma informação está na lista de etapas, então o leitor de tela pula esta. */
export function Placa({ agora }: { agora: AoVivo }) {
  const { titulo, onde, rodovia } = lerPlaca(agora);
  const { rua, proximaRua } = agora;
  return (
    <div className="placa" aria-hidden="true">
      <div className={`placa-rua ${rodovia ? 'placa-rodovia' : ''}`}>
        {rua && <Seta curva={rua.curva} />}
        {rua?.sigla && <Sigla>{rua.sigla}</Sigla>}
        {titulo && <span className="min-w-0 truncate">{titulo}</span>}
      </div>
      <p className="placa-lugar truncate">{onde}</p>
      {proximaRua && (
        <p className="placa-proxima">
          <span className="text-apagado">Depois</span>
          <Seta curva={proximaRua.curva} />
          <span className="min-w-0 truncate font-semibold">{[proximaRua.sigla, nomeDaRua(proximaRua)].filter(Boolean).join(' ')}</span>
        </p>
      )}
    </div>
  );
}
