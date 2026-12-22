import { createHash } from 'node:crypto';
import { ErroHttp } from '../../shared/erros.js';
import { registrar } from '../../shared/registro.js';

export type SenhaVazada = (senha: string) => Promise<boolean>;

/**
 * Consulta o Pwned Passwords. Só os 5 primeiros caracteres do SHA-1 saem daqui
 * (o serviço devolve centenas de candidatos e a comparação é local), então nem
 * a senha nem o hash completo são revelados. SHA-1 é exigência do serviço; o
 * que guardamos no banco é scrypt.
 */
export const consultarVazamentos: SenhaVazada = async (senha) => {
  const hash = createHash('sha1').update(senha).digest('hex').toUpperCase();
  try {
    const res = await fetch(`https://api.pwnedpasswords.com/range/${hash.slice(0, 5)}`, {
      headers: { 'Add-Padding': 'true' },
      signal: AbortSignal.timeout(2_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.text()).split(/\r?\n/).some((linha) => {
      const [sufixo, vezes] = linha.split(':');
      return sufixo === hash.slice(5) && Number(vezes) > 0;
    });
  } catch (erro) {
    // Escolha consciente: se o serviço cair, o cadastro continua, com as outras regras.
    registrar('WARNING', 'consulta_de_vazamentos_falhou', { mensagem: (erro as Error).message });
    return false;
  }
};

/** O tamanho já foi validado na rota. Sem regras de "maiúscula + número", como manda o NIST. */
export async function exigirSenhaForte(senha: string, email: string, vazada: SenhaVazada) {
  const minuscula = senha.toLowerCase();
  if (new Set(minuscula).size < 5) throw new ErroHttp(400, 'Essa senha repete demais os mesmos caracteres. Escolha outra.');
  if (minuscula.includes(email) || email.includes(minuscula)) throw new ErroHttp(400, 'A senha não pode ser o seu e-mail. Escolha outra.');
  if (await vazada(senha)) throw new ErroHttp(400, 'Essa senha já apareceu em vazamentos de outros sites. Escolha outra.');
}
