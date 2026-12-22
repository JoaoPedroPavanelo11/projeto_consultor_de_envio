import type { Viagem } from './api';

const formatos = new Map<string, Intl.DateTimeFormat>();
function formatoDe(fuso: string) {
  let formato = formatos.get(fuso);
  if (!formato) {
    formato = new Intl.DateTimeFormat('pt-BR', { timeZone: fuso, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    formatos.set(fuso, formato);
  }
  return formato;
}

/** A data e a hora de um momento da viagem, no relógio do lugar: "23/12 às 04:10". */
export function quando({ postadoEm }: Pick<Viagem, 'postadoEm'>, horas: number, fuso: string): string {
  const p = Object.fromEntries(formatoDe(fuso).formatToParts(Date.parse(postadoEm) + horas * 3_600_000).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month} às ${p.hour}:${p.minute}`;
}

/** "3 h", "2 dias", "2 dias e 5 h" */
export function duracao(horas: number): string {
  const total = Math.max(1, Math.round(horas));
  const [dias, resto] = [Math.floor(total / 24), total % 24];
  const emDias = dias && `${dias} ${dias === 1 ? 'dia' : 'dias'}`;
  return [emDias, resto && `${resto} h`].filter(Boolean).join(' e ');
}
