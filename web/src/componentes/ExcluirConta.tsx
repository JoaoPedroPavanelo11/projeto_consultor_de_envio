import { useRef, useState } from 'react';
import { api } from '../api';
import { CampoSenhaAtual } from './Campo';
import { Formulario } from './Formulario';

export function ExcluirConta({ visitante, aoExcluir }: { visitante: boolean; aoExcluir: () => void }) {
  const janela = useRef<HTMLDialogElement>(null);
  // Mudar a chave recria o formulário vazio a cada abertura.
  const [abertura, setAbertura] = useState(0);

  return (
    <>
      <button
        className="min-h-11 cursor-pointer underline decoration-2 underline-offset-4 hover:decoration-carimbo"
        onClick={() => {
          setAbertura(abertura + 1);
          janela.current?.showModal();
        }}
      >
        {visitante ? 'Apagar meus dados' : 'Excluir minha conta'}
      </button>
      <dialog
        ref={janela}
        aria-labelledby="titulo-excluir"
        className="m-auto w-[min(26rem,calc(100%-2rem))] rounded-[3px] bg-folha p-6 text-tinta backdrop:bg-tinta/60"
      >
        <h2 id="titulo-excluir" className="titulo text-3xl">{visitante ? 'Apagar seus dados?' : 'Excluir sua conta?'}</h2>
        <p className="mt-3">
          {visitante ? 'Seus códigos serão apagados agora.' : 'Seu nome, e-mail e códigos serão apagados agora.'} Não dá para desfazer.
        </p>
        <Formulario
          key={abertura}
          perigo
          botao={visitante ? 'Apagar dados' : 'Excluir conta'}
          aoEnviar={async ({ senha }) => {
            await api.excluirConta(senha);
            aoExcluir();
          }}
          extra={<button type="button" className="botao-vazado" onClick={() => janela.current?.close()}>Cancelar</button>}
        >
          {!visitante && <CampoSenhaAtual rotulo="Confirme sua senha" />}
        </Formulario>
      </dialog>
    </>
  );
}
