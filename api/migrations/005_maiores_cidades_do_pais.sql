-- As maiores cidades de um país já saem do índice em ordem, sem ordenar todas a cada busca.
CREATE INDEX cidades_maiores_do_pais ON cidades (pais, populacao DESC, id);
