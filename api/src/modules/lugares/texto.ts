/** Sem acentos, em minúsculas e só com letras e números. Igual ao normalizar() de dados/gerar.py. */
export const normalizar = (texto: string) =>
  texto
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
