import { useRef, useState, type FormEvent } from 'react';
import { api, ErroApi, mensagemDe } from '../api';
import { Campo } from './Campo';

export function ExcluirConta({ visitante, aoExcluir }: { visitante: boolean; aoExcluir: () => void }) {
  const janela = useRef<HTMLDialogElement>(null);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');

  async function excluir(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const senha = new FormData(evento.currentTarget).get('senha');
    setEnviando(true);
    setErro('');
    try {
      await api.excluirConta(typeof senha === 'string' ? senha : undefined);
      aoExcluir();
    } catch (e) {
      if (e instanceof ErroApi && e.status === 401) return aoExcluir();
      setErro(mensagemDe(e));
      setEnviando(false);
    }
  }

  return (
    <footer className="mt-12 border-t border-linha pt-4">
      <button className="min-h-11 cursor-pointer text-apagado underline underline-offset-4" onClick={() => janela.current?.showModal()}>
        {visitante ? 'Apagar meus dados' : 'Excluir minha conta'}
      </button>
      <dialog
        ref={janela}
        aria-labelledby="titulo-excluir"
        className="m-auto w-[min(26rem,calc(100%-2rem))] rounded-lg bg-folha p-6 text-tinta backdrop:bg-tinta/60"
        onClose={(e) => {
          setErro('');
          e.currentTarget.querySelector('form')?.reset();
        }}
      >
        <h2 id="titulo-excluir" className="text-xl font-bold">{visitante ? 'Apagar seus dados?' : 'Excluir sua conta?'}</h2>
        <p className="mt-2 text-apagado">
          {visitante ? 'Seus códigos serão apagados agora.' : 'Seu nome, e-mail e códigos serão apagados agora.'} Não dá para desfazer.
        </p>
        <form className="mt-5 space-y-4" onSubmit={(e) => void excluir(e)}>
          {!visitante && <Campo rotulo="Confirme sua senha" name="senha" type="password" autoComplete="current-password" maxLength={128} />}
          {erro && <p className="text-carimbo" role="alert">{erro}</p>}
          <div className="flex flex-wrap gap-3">
            <button className="botao bg-carimbo text-white hover:bg-carimbo/90" disabled={enviando}>
              {visitante ? 'Apagar dados' : 'Excluir conta'}
            </button>
            <button type="button" className="botao border border-tinta hover:bg-papel" onClick={() => janela.current?.close()}>Cancelar</button>
          </div>
        </form>
      </dialog>
    </footer>
  );
}
