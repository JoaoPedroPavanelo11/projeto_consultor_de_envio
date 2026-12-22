import type { ComponentProps } from 'react';

export function Campo({ rotulo, dica, ...props }: { rotulo: string; dica?: string } & ComponentProps<'input'>) {
  return (
    <label className="block">
      <span className="font-medium">{rotulo}</span>
      <input {...props} required className="mt-1 block min-h-11 w-full rounded-md border border-apagado/60 bg-folha px-3 text-base" />
      {dica && <span className="mt-1 block text-sm text-apagado">{dica}</span>}
    </label>
  );
}
