import { useState, type ReactNode } from 'react';
import { mensagemDe } from '../api';

type Props = {
  botao: string;
  /** Recebe os campos pelo nome. Se lançar erro, a mensagem aparece aqui. */
  aoEnviar: (campos: Record<string, string>) => Promise<void>;
  children?: ReactNode;
  perigo?: boolean;
  extra?: ReactNode;
};

export function Formulario({ botao, aoEnviar, children, perigo, extra }: Props) {
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');

  return (
    <form
      className="mt-5 space-y-4"
      onSubmit={async (evento) => {
        evento.preventDefault();
        const campos = Object.fromEntries(new FormData(evento.currentTarget)) as Record<string, string>;
        setEnviando(true);
        setErro('');
        try {
          await aoEnviar(campos);
        } catch (e) {
          setErro(mensagemDe(e));
        } finally {
          setEnviando(false);
        }
      }}
    >
      {children}
      {erro && <p className="font-medium text-carimbo" role="alert">{erro}</p>}
      <div className="flex flex-wrap gap-3">
        <button className={perigo ? 'botao-forte' : 'botao-principal'} disabled={enviando}>
          {enviando ? 'Aguarde…' : botao}
        </button>
        {extra}
      </div>
    </form>
  );
}
