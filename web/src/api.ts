export type Usuario = { id: string; nome: string; email: string | null; visitante: boolean; segundoFator: boolean };
export type Codigo = { codigo: string; criadoEm: string };
export type Ponto = { lat: number; lon: number };
export type Estado = { codigo: string; nome: string };
export type Cidade = Ponto & { id: number; nome: string; estado: string | null; pais: string; fuso: string };
/** Um lugar por onde o pacote passa. Vale até o próximo. `de` é a fração do trecho, de 0 a 1. */
export type Passagem = { de: number; fuso: string } & ({ mar: string } | (Ponto & { cidade: string; estado: string | null; pais: string }));
/** `ate` é a fração do trecho em que se sai da rua. */
export type Rua = { ate: number; nome: string; sigla?: string; curva: 'esquerda' | 'direita' | 'frente' | 'rotatoria' | 'retorno'; kmh: number };
/** As horas contam desde a postagem; o fuso é o do lugar. */
export type Evento = { horas: number; titulo: string; lugar: string; fuso: string };
export type Modalidade = 'expresso' | 'economico';
export type Trecho = {
  modo: 'caminhao' | 'aviao' | 'barco' | 'carteiro' | 'parado';
  parada?: 'postagem' | 'aeroporto' | 'porto' | 'alfandega' | 'centro';
  de: Ponto;
  para: Ponto;
  km: number;
  horas: number;
  titulo: string;
  lugar: string;
  /** Segundos desde o começo da animação, em 1x. */
  inicio: number;
  fim: number;
  horasAntes: number;
  /** O caminho feito, compactado. Sem ele, vai pelo mais curto. */
  caminho?: string;
  ruas?: Rua[];
  passagens: Passagem[];
  eventos: Evento[];
};
export type Viagem = {
  codigo: string;
  modalidade: Modalidade;
  postadoEm: string;
  origem: Cidade;
  destino: Ponto & { cidade: Cidade };
  arredores: (Ponto & { nome: string })[];
  duracao: number;
  km: number;
  horas: number;
  trechos: Trecho[];
};

export class ErroApi extends Error {
  constructor(readonly status: number, mensagem: string) {
    super(mensagem);
  }
}

async function pedir(metodo: 'GET' | 'POST', caminho: string, corpo?: unknown, sinal?: AbortSignal): Promise<Response> {
  try {
    return await fetch(`/api${caminho}`, {
      method: metodo,
      headers: corpo ? { 'Content-Type': 'application/json' } : undefined,
      body: corpo ? JSON.stringify(corpo) : undefined,
      signal: sinal,
    });
  } catch (erro) {
    if (sinal?.aborted) throw erro;
    throw new ErroApi(0, 'Sem conexão com o servidor. Confira sua internet e tente de novo.');
  }
}

async function chamar<T>(metodo: 'GET' | 'POST', caminho: string, corpo?: unknown, sinal?: AbortSignal): Promise<T> {
  const res = await pedir(metodo, caminho, corpo, sinal);
  const dados = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new ErroApi(res.status, dados?.erro ?? 'O servidor não respondeu. Tente de novo em instantes.');
  return dados as T;
}

type RespostaUsuario = { usuario: Usuario };

export const api = {
  opcoes: () => chamar<{ contas: boolean }>('GET', '/auth/opcoes'),
  eu: () => chamar<RespostaUsuario>('GET', '/auth/eu'),
  entrar: (dados: { email: string; senha: string; codigo?: string }) =>
    chamar<RespostaUsuario | { precisaCodigo: true }>('POST', '/auth/login', dados),
  pedirCadastro: (email: string) => chamar<object>('POST', '/auth/cadastro', { email }),
  concluirCadastro: (dados: { token: string; nome: string; senha: string }) => chamar<RespostaUsuario>('POST', '/auth/cadastro/concluir', dados),
  esqueciSenha: (email: string) => chamar<object>('POST', '/auth/senha/esqueci', { email }),
  redefinirSenha: (dados: { token: string; senha: string }) => chamar<null>('POST', '/auth/senha/redefinir', dados),
  trocarSenha: (dados: { senhaAtual: string; senha: string }) => chamar<null>('POST', '/auth/senha/trocar', dados),
  iniciar2fa: (senha: string) => chamar<{ segredo: string; endereco: string }>('POST', '/auth/2fa/iniciar', { senha }),
  ativar2fa: (codigo: string) => chamar<{ codigosReserva: string[] }>('POST', '/auth/2fa/ativar', { codigo }),
  desativar2fa: (dados: { senha: string; codigo: string }) => chamar<null>('POST', '/auth/2fa/desativar', dados),
  visitante: () => chamar<RespostaUsuario>('POST', '/auth/visitante'),
  excluirConta: (senha?: string) => chamar<null>('POST', '/auth/excluir-conta', { senha }),
  sair: () => chamar<null>('POST', '/auth/sair'),
  codigos: () => chamar<{ codigos: Codigo[] }>('GET', '/codigos'),
  gerarCodigo: () => chamar<Codigo>('POST', '/codigos'),
  paises: () => chamar<{ paises: string[] }>('GET', '/lugares/paises'),
  estados: (pais: string) => chamar<{ estados: Estado[] }>('GET', `/lugares/paises/${pais}/estados`),
  cidades: (dados: { pais: string; estado?: string; texto: string }, sinal: AbortSignal) =>
    chamar<{ cidades: Cidade[] }>('POST', '/lugares/cidades', dados, sinal),
  localizar: (dados: { codigo: string; origem: number; destino: Ponto | { cidade: number }; modalidade: Modalidade }) => chamar<Viagem>('POST', '/viagens', dados),
  /** Um pedaço do mapa de ruas, em formato binário. */
  quadro: async (endereco: { z: number; x: number; y: number }) => {
    const res = await pedir('POST', '/mapa/quadros', endereco);
    if (!res.ok) throw new ErroApi(res.status, 'O mapa de ruas não respondeu.');
    return res.arrayBuffer();
  },
};

export const mensagemDe = (erro: unknown) => (erro instanceof ErroApi ? erro.message : 'Algo deu errado. Tente de novo.');
