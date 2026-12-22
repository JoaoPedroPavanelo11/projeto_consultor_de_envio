import type { ComponentProps, ReactNode } from 'react';

export const Rotulo = ({ children, htmlFor }: { children: ReactNode; htmlFor?: string }) =>
  htmlFor ? <label htmlFor={htmlFor} className="mb-1 block font-semibold">{children}</label> : <span className="mb-1 block font-semibold">{children}</span>;

export function Campo({ rotulo, dica, ...props }: { rotulo: string; dica?: string } & ComponentProps<'input'>) {
  return (
    <label className="block">
      <Rotulo>{rotulo}</Rotulo>
      <input {...props} required className="caixa" />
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
