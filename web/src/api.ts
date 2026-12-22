export type Usuario = { id: string; nome: string; email: string | null; visitante: boolean };
export type Codigo = { codigo: string; criadoEm: string };

export class ErroApi extends Error {
  constructor(readonly status: number, mensagem: string) {
    super(mensagem);
  }
}

async function chamar<T>(metodo: 'GET' | 'POST', caminho: string, corpo?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${caminho}`, {
      method: metodo,
      headers: corpo ? { 'Content-Type': 'application/json' } : undefined,
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
  } catch {
    throw new ErroApi(0, 'Sem conexão com o servidor. Confira sua internet e tente de novo.');
  }
  const dados = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new ErroApi(res.status, dados?.erro ?? 'O servidor não respondeu. Tente de novo em instantes.');
  return dados as T;
}

type RespostaUsuario = { usuario: Usuario };

export const api = {
  eu: () => chamar<RespostaUsuario>('GET', '/auth/eu'),
  cadastrar: (dados: { nome: string; email: string; senha: string }) => chamar<RespostaUsuario>('POST', '/auth/cadastro', dados),
  entrar: (dados: { email: string; senha: string }) => chamar<RespostaUsuario>('POST', '/auth/login', dados),
  visitante: () => chamar<RespostaUsuario>('POST', '/auth/visitante'),
  excluirConta: (senha?: string) => chamar<null>('POST', '/auth/excluir-conta', { senha }),
  sair: () => chamar<null>('POST', '/auth/sair'),
  codigos: () => chamar<{ codigos: Codigo[] }>('GET', '/codigos'),
  gerarCodigo: () => chamar<Codigo>('POST', '/codigos'),
};

export const mensagemDe = (erro: unknown) => (erro instanceof ErroApi ? erro.message : 'Algo deu errado. Tente de novo.');
