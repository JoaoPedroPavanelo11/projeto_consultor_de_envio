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

export const CampoSenhaNova = ({ rotulo = 'Nova senha' }: { rotulo?: string }) => (
  <Campo rotulo={rotulo} name="senha" type="password" autoComplete="new-password" minLength={15} maxLength={128} dica="Pelo menos 15 caracteres. Uma frase curta funciona bem." />
);

export const CampoSenhaAtual = ({ nome = 'senha', rotulo = 'Senha atual' }: { nome?: string; rotulo?: string }) => (
  <Campo rotulo={rotulo} name={nome} type="password" autoComplete="current-password" maxLength={128} />
);

export const CampoCodigo = ({ dica }: { dica?: string }) => (
  <Campo rotulo="Código" name="codigo" autoComplete="one-time-code" autoCapitalize="characters" spellCheck={false} maxLength={40} dica={dica} />
);
