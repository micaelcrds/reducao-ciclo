/* tablet.js (opcional) - modo chão de fábrica para telas até 1100px. Incluir depois de correcoes.js. */
(function () {
  if (!window.matchMedia('(max-width: 1100px)').matches) return;
  // Só o que decide, com o botão de ação logo na frente (não altera a preferência salva no PC)
  const ordem = ['acoes', 'maquina', 'moldeFormatado', 'codigoSap', 'cicloPadrao', 'cicloLido', 'eficCiclo', 'ganhoMensalEst', 'flags'];
  COL_CONFIG.geral.forEach(c => { c.visible = ordem.includes(c.key); });
  COL_CONFIG.geral.sort((a, b) => ordem.indexOf(a.key) - ordem.indexOf(b.key));
  renderizarMenusColunas();
})();
