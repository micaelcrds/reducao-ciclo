/* tablet.js (opcional) - modo chão de fábrica para telas até 1100px. Incluir depois de correcoes.js. */
(function () {
  if (!window.matchMedia('(max-width: 1100px)').matches) return;
  const css = document.createElement('style');
  css.textContent = `
    header { flex-wrap: wrap; gap: 6px; }
    .nav-views, .sub-nav-bar { overflow-x: auto; max-width: 100%; }
    .kpi-grid { grid-template-columns: repeat(3, 1fr) !important; }
    .btn-tab, .nav-btn, .sub-nav-btn, .btn-action-mini, .btn-secondary, .upload-btn, .btn-saving-mini { min-height: 40px; font-size: 13px; }
    .filter-select, .search-input, .num-input { min-height: 40px; font-size: 16px; }
    td { font-size: 13px; }`;
  document.head.appendChild(css);
  // Só o que decide, com o botão de ação logo na frente (não altera a preferência salva no PC)
  const ordem = ['acoes', 'maquina', 'moldeFormatado', 'cicloPadrao', 'cicloLido', 'eficCiclo', 'ganhoMensalEst', 'flags'];
  COL_CONFIG.geral.forEach(c => { c.visible = ordem.includes(c.key); });
  COL_CONFIG.geral.sort((a, b) => ordem.indexOf(a.key) - ordem.indexOf(b.key));
  renderizarMenusColunas();
})();
