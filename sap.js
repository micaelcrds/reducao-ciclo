/* sap.js - Integração SAP otimizada (cache, cálculo oficial, selos e filtro SAP ≠ INJET) */
(function () {
  'use strict';

  const mapaSap = new Map();
  let carregado = false;
  let sapAplicado = false;
  let timerDecorar = null;
  let decorando = false;
  let filtrarSoDiv = false;

  const normSap = v => String(v || '').trim().toUpperCase().replace(/\s+/g, '');
  const toNum = v => {
    const n = parseFloat(String(v || '').replace(/\./g, '').replace(',', '.'));
    return Number.isFinite(n) ? n : 0;
  };

  function injetarEstilos() {
    if (document.getElementById('sap-css')) return;
    const style = document.createElement('style');
    style.id = 'sap-css';
    style.textContent = `
      .btn-sap-header {
        background: #fff; color: #0f766e; border: 1.5px solid #0f766e;
        border-radius: 999px; padding: 5px 10px; font-size: 11px; font-weight: 700;
        cursor: pointer; letter-spacing: .2px; white-space: nowrap;
        transition: background .15s, color .15s, border-color .15s;
      }
      .btn-sap-header:hover { background: #0f766e; color: #fff; }
      .badge-sap-div {
        display: inline-block; margin-left: 4px; padding: 1px 4px;
        border-radius: 4px; font-size: 9px; font-weight: 800;
        background: #fef3c7; color: #b45309; border: 1px solid #f59e0b;
        vertical-align: middle; white-space: nowrap;
      }
      .sap-sub-injet {
        display: block; font-size: 10px; color: #64748b; margin-top: 1px; white-space: nowrap;
      }
      .sap-header-wrap {
        flex-wrap: wrap !important;
        gap: 6px !important;
        max-width: 100% !important;
        overflow: visible !important;
      }
    `;
    document.head.appendChild(style);
  }

  const CACHE_KEY = 'tutiplast_sap_cache_v1';
  const CACHE_TTL = 12 * 60 * 60 * 1000; // 12 horas

  function carregarDoCache() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return false;
      const obj = JSON.parse(raw);
      if (!obj?.ts || Date.now() - obj.ts > CACHE_TTL || !Array.isArray(obj.dados)) return false;
      mapaSap.clear();
      for (const [k, c, p, s] of obj.dados) {
        mapaSap.set(k, { ciclo: c, prodHora: p, situacao: s });
      }
      return mapaSap.size > 0;
    } catch (_) {
      return false;
    }
  }

  function salvarNoCache() {
    try {
      const arr = [];
      for (const [k, v] of mapaSap.entries()) arr.push([k, v.ciclo, v.prodHora, v.situacao]);
      localStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), dados: arr }));
    } catch (_) {}
  }

  async function carregarMapaSap(forcarRede = false) {
    if (!forcarRede && carregarDoCache()) {
      carregado = true;
      return;
    }
    if (typeof sb === 'undefined') return;
    mapaSap.clear();
    let inicio = 0;
    const passo = 1000;
    while (true) {
      const { data, error } = await sb
        .from('ciclos_sap')
        .select('sap,ciclo,producao_hora,situacao')
        .range(inicio, inicio + passo - 1);
      if (error || !data || data.length === 0) break;
      for (const r of data) {
        const k = normSap(r.sap);
        const c = Number(r.ciclo) || 0;
        if (k && c > 0) {
          mapaSap.set(k, {
            ciclo: c,
            prodHora: Number(r.producao_hora) || 0,
            situacao: r.situacao || ''
          });
        }
      }
      if (data.length < passo) break;
      inicio += passo;
    }
    salvarNoCache();
    carregado = true;
    if (forcarRede) {
      sapAplicado = false;
      aplicarSapNaBase();
    }
  }

  function aplicarSapNaBase() {
    if (!mapaSap.size) return;
    const listas = [
      typeof activeRecords !== 'undefined' ? activeRecords : null,
      window.activeRecords
    ].filter(Array.isArray);

    const vistos = new Set();
    for (const lista of listas) {
      if (vistos.has(lista)) continue;
      vistos.add(lista);
      for (const item of lista) {
        const cod = normSap(item.codigoSap || item.sap || '');
        const info = mapaSap.get(cod);
        if (!info) continue;

        if (item._cicloInjet === undefined) {
          item._cicloInjet = Number(item.cicloPadrao) || 0;
        }
        item._cicloSap = info.ciclo;
        item._divSap = item._cicloInjet > 0 && Math.abs(info.ciclo - item._cicloInjet) >= 0.05;

        // Atualiza o ciclo oficial (SAP) e recalcula Delta, Eficiência e Savings
        item.cicloPadrao = info.ciclo;

        const lido = Number(item.cicloLido) || 0;
        const cav = Number(item.cav) || 1;
        const prodMes = Number(item.prodMensalEst) || 0;
        const taxa = Number(item.taxa) || 0;

        if (lido > 0 && info.ciclo > 0) {
          item.deltaSeg = lido - info.ciclo;
          item.eficCiclo = (info.ciclo / lido) * 100;

          if (prodMes > 0 && cav > 0) {
            const ciclosMes = prodMes / cav;
            const horasDelta = (ciclosMes * item.deltaSeg) / 3600;
            item.horasDelta = horasDelta;
            if (taxa > 0) {
              item.ganhoMensalEst = horasDelta * taxa;
              item.ganhoAnualEst = item.ganhoMensalEst * 12;
            }
          }
        }
      }
    }

    if (typeof calcularSavings === 'function') { try { calcularSavings(); } catch (_) {} }
    if (typeof aplicarFiltros === 'function') { try { aplicarFiltros(); } catch (_) {} }
    agendarDecoracao();
  }

  function agendarDecoracao() {
    if (!mapaSap.size || decorando) return;
    clearTimeout(timerDecorar);
    timerDecorar = setTimeout(decorarTabelaSap, 150);
  }

  function decorarTabelaSap() {
    if (!mapaSap.size || decorando) return;
    decorando = true;
    try {
      const lista = (typeof activeRecords !== 'undefined' && Array.isArray(activeRecords))
        ? activeRecords
        : (Array.isArray(window.activeRecords) ? window.activeRecords : []);

      // Mapa rápido: codigoSap -> ciclo original do INJET salvo na memória
      const mapaInjet = new Map();
      for (const item of lista) {
        const k = normSap(item.codigoSap || item.sap || '');
        if (k && item._cicloInjet > 0 && !mapaInjet.has(k)) {
          mapaInjet.set(k, Number(item._cicloInjet));
        }
      }

      const linhas = document.querySelectorAll('table tbody tr');
      linhas.forEach(tr => {
        if (tr.dataset.sapDone === '1') return;
        const matchSap = (tr.textContent || '').match(/\d{2}\.\d{3}\.\d{6}\.\d{2}-\d{2}/);
        if (!matchSap) { tr.dataset.sapDone = '1'; return; }
        const cod = normSap(matchSap[0]);
        const info = mapaSap.get(cod);
        if (!info) { tr.dataset.sapDone = '1'; return; }

        const tds = tr.querySelectorAll('td');
        for (const td of tds) {
          const txt = (td.textContent || '').trim();
          if (!/^\d+[.,]\d{2}s$/.test(txt)) continue;

          // Compara o SAP com o ciclo original do INJET (não o texto já sobrescrito)
          const cicloInjet = mapaInjet.has(cod)
            ? mapaInjet.get(cod)
            : parseFloat(txt.replace(',', '.'));

          const diff = Math.abs(info.ciclo - cicloInjet);
          if (diff >= 0.05) {
            td.innerHTML =
              `<strong>${info.ciclo.toFixed(2)}s</strong><span class="badge-sap-div" title="Divergência entre SAP e INJET">SAP ≠ INJET</span>` +
              `<span class="sap-sub-injet">INJET: ${cicloInjet.toFixed(2)}s</span>`;
          } else {
            td.innerHTML = `<strong>${info.ciclo.toFixed(2)}s</strong><span class="sap-sub-injet">SAP = INJET</span>`;
          }
          break;
        }
        tr.dataset.sapDone = '1';
      });

      atualizarContadorDiv();
      if (filtrarSoDiv) aplicarFiltroVisualDiv();
    } finally {
      decorando = false;
    }
  }

  function injetarFiltroDivergencia() {
    if (document.getElementById('btn-filtro-sap-div')) return;
    const btnTodos = Array.from(document.querySelectorAll('button')).find(
      b => b.textContent.trim().toUpperCase() === 'TODOS' && b.offsetParent !== null
    );
    if (!btnTodos || !btnTodos.parentElement) return;

    const btn = document.createElement('button');
    btn.id = 'btn-filtro-sap-div';
    btn.type = 'button';
    btn.className = 'btn-sap-header';
    btn.style.marginLeft = '6px';
    btn.textContent = 'SAP ≠ INJET (0)';
    btn.title = 'Mostrar apenas produtos com divergência de ciclo entre SAP e INJET';

    btn.addEventListener('click', () => {
      filtrarSoDiv = !filtrarSoDiv;
      btn.style.background = filtrarSoDiv ? '#b45309' : '#fff';
      btn.style.color = filtrarSoDiv ? '#fff' : '#0f766e';
      btn.style.borderColor = filtrarSoDiv ? '#b45309' : '#0f766e';
      aplicarFiltroVisualDiv();
    });

    btnTodos.parentElement.insertBefore(btn, btnTodos.nextSibling);
    atualizarContadorDiv();
  }

  function atualizarContadorDiv() {
    const btn = document.getElementById('btn-filtro-sap-div');
    if (!btn) return;
    const linhas = document.querySelectorAll('table tbody tr');
    let total = 0;
    linhas.forEach(tr => {
      if (tr.querySelector('.badge-sap-div')) total++;
    });
    btn.textContent = `SAP ≠ INJET (${total})`;
  }

  function aplicarFiltroVisualDiv() {
    const linhas = document.querySelectorAll('table tbody tr');
    linhas.forEach(tr => {
      if (!filtrarSoDiv) {
        tr.style.display = '';
      } else {
        tr.style.display = tr.querySelector('.badge-sap-div') ? '' : 'none';
      }
    });
  }

  async function importarArquivoSap(file) {
    const buf = await file.arrayBuffer();
    const view = new Uint8Array(buf);
    let texto = '';
    if (view[0] === 0xFF && view[1] === 0xFE) texto = new TextDecoder('utf-16le').decode(buf);
    else if (view[0] === 0xFE && view[1] === 0xFF) texto = new TextDecoder('utf-16be').decode(buf);
    else texto = new TextDecoder('utf-8').decode(buf);

    const linhas = texto.split(/\r?\n/).filter(l => l.trim());
    if (linhas.length < 2) return alert('Arquivo SAP vazio ou em formato não reconhecido.');

    const regs = [];
    for (let i = 1; i < linhas.length; i++) {
      const cols = linhas[i].split('\t');
      if (cols.length < 4) continue;
      const sap = normSap(cols[0]);
      const ciclo = toNum(cols[3]);
      if (!sap || ciclo <= 0) continue;
      regs.push({
        sap,
        descricao: (cols[1] || '').trim(),
        producao_hora: toNum(cols[2]),
        ciclo,
        situacao: (cols[4] || '').trim()
      });
    }
    if (!regs.length) return alert('Nenhum registro válido com ciclo > 0 foi encontrado.');

    const btn = document.getElementById('btn-sap-header');
    if (btn) btn.textContent = `ENVIANDO (0/${regs.length})`;

    const lote = 500;
    for (let i = 0; i < regs.length; i += lote) {
      const fatia = regs.slice(i, i + lote);
      const { error } = await sb.from('ciclos_sap').upsert(fatia, { onConflict: 'sap' });
      if (error) {
        if (btn) btn.textContent = 'IMPORTAR SAP';
        return alert('Erro ao salvar no Supabase: ' + error.message);
      }
      if (btn) btn.textContent = `ENVIANDO (${Math.min(i + lote, regs.length)}/${regs.length})`;
    }
    if (btn) btn.textContent = 'IMPORTAR SAP';
    alert(`Sucesso! ${regs.length} ciclos do SAP foram atualizados.`);
    await carregarMapaSap(true);
  }

  function injetarBotaoSap() {
    const role = (typeof userRole !== 'undefined' ? String(userRole).toUpperCase() : '');
    if (role !== 'ADMIN') return;
    if (document.getElementById('btn-sap-header')) return;

    const btnImp = Array.from(document.querySelectorAll('button')).find(
      b => b.textContent.toUpperCase().includes('IMPORTAR .XLS') && b.offsetParent !== null
    );
    if (!btnImp || !btnImp.parentElement) return;

    btnImp.parentElement.classList.add('sap-header-wrap');

    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.xls,.txt,.tsv,.csv';
    input.style.display = 'none';
    input.addEventListener('change', async () => {
      const f = input.files?.[0];
      if (f) await importarArquivoSap(f);
      input.value = '';
    });

    const btn = document.createElement('button');
    btn.id = 'btn-sap-header';
    btn.className = 'btn-sap-header';
    btn.type = 'button';
    btn.textContent = 'IMPORTAR SAP';
    btn.title = 'Atualizar tabela oficial de ciclos do SAP';
    btn.addEventListener('click', () => input.click());

    btnImp.parentElement.insertBefore(input, btnImp);
    btnImp.parentElement.insertBefore(btn, btnImp);
  }

  injetarEstilos();

  // Aguarda login, mapa SAP E carregamento real de activeRecords
  const initTimer = setInterval(() => {
    injetarBotaoSap();
    injetarFiltroDivergencia();

    if (!carregado && typeof sb !== 'undefined' && typeof authToken !== 'undefined' && authToken) {
      carregarMapaSap();
    }

    const temDados =
      (typeof activeRecords !== 'undefined' && Array.isArray(activeRecords) && activeRecords.length > 0) ||
      (Array.isArray(window.activeRecords) && window.activeRecords.length > 0);

    if (carregado && temDados && !sapAplicado) {
      sapAplicado = true;
      aplicarSapNaBase();
    }

    if (carregado && sapAplicado && document.getElementById('btn-sap-header') && document.getElementById('btn-filtro-sap-div')) {
      clearInterval(initTimer);
    }
  }, 400);

  // Observa mudanças reais na tabela (sem loop constante)
  const obs = new MutationObserver(() => {
    if (carregado && !decorando) agendarDecoracao();
  });
  obs.observe(document.body, { childList: true, subtree: true });

  // Banner no topo do Simulador de Savings ao clicar em R$
  // Verifica se a aba SAVINGS está realmente visível na tela
  function abaSavingsVisivel() {
    const savInput = document.getElementById('savCicloAnt');
    return !!(savInput && savInput.offsetParent !== null);
  }

  function atualizarVisibilidadeBanner() {
    const banner = document.getElementById('sap-savings-banner');
    if (!banner) return;
    banner.style.display = abaSavingsVisivel() ? 'flex' : 'none';
  }

  // Painel de destaque exclusivo da aba SAVINGS
  function mostrarBannerSavings(maquina, molde, sap, descricao) {
    let banner = document.getElementById('sap-savings-banner');
    if (!banner) {
      banner = document.createElement('div');
      banner.id = 'sap-savings-banner';
      banner.style.cssText =
        'display:flex;flex-wrap:wrap;align-items:stretch;gap:14px;' +
        'margin:0 0 14px 0;padding:12px 18px;border-radius:12px;' +
        'background:linear-gradient(135deg,#0f766e 0%,#115e59 100%);' +
        'color:#ffffff;box-shadow:0 6px 18px rgba(15,118,110,0.22);' +
        'border:1px solid #0d9488;width:100%;box-sizing:border-box;';
    }

    const bloco = (rotulo, valor, extra = '') =>
      `<div style="display:flex;flex-direction:column;justify-content:center;${extra}">` +
      `<span style="font-size:10px;font-weight:700;letter-spacing:.8px;color:#99f6e4;text-transform:uppercase;">${rotulo}</span>` +
      `<span style="font-size:16px;font-weight:800;color:#ffffff;line-height:1.25;margin-top:2px;">${valor || '-'}</span>` +
      `</div>`;

    const sep = `<div style="width:1px;background:rgba(255,255,255,0.22);align-self:stretch;"></div>`;

    banner.innerHTML =
      bloco('MÁQUINA', maquina) +
      sep +
      bloco('MOLDE', molde) +
      sep +
      bloco('CÓDIGO SAP', sap) +
      sep +
      bloco('DESCRIÇÃO', descricao, 'flex:1;min-width:220px;');

    // Insere dentro do próprio container da aba SAVINGS (logo acima de "SIMULADOR DE SAVINGS INDIVIDUAL")
    const titulo = Array.from(document.querySelectorAll('div, h2, h3, span'))
      .find(el => (el.textContent || '').trim().toUpperCase().startsWith('SIMULADOR DE SAVINGS INDIVIDUAL'));

    if (titulo) {
      const containerLinha = titulo.closest('.card, section, div');
      const containerAba = containerLinha ? containerLinha.parentElement : titulo.parentElement;
      if (containerAba && banner.parentElement !== containerAba) {
        containerAba.insertBefore(banner, containerLinha || titulo);
      }
    }

    atualizarVisibilidadeBanner();
  }

  // Esconde o banner automaticamente ao trocar de aba
  document.addEventListener('click', () => {
    setTimeout(atualizarVisibilidadeBanner, 80);
  }, true);

    banner.innerHTML =
      `<span><strong style="color:#0f766e;">MOLDE:</strong> ${molde || '-'}</span>` +
      `<span><strong style="color:#0f766e;">CÓDIGO SAP:</strong> ${sap || '-'}</span>` +
      `<span style="flex:1;min-width:200px;"><strong style="color:#0f766e;">DESCRIÇÃO:</strong> ${descricao || '-'}</span>`;

    // Insere logo abaixo do cabeçalho "SIMULADOR DE SAVINGS INDIVIDUAL"
    const titulo = Array.from(document.querySelectorAll('div, h2, h3, span'))
      .find(el => (el.textContent || '').trim().toUpperCase().startsWith('SIMULADOR DE SAVINGS INDIVIDUAL'));

    if (titulo && titulo.parentElement) {
      const alvo = titulo.closest('.flex, div') || titulo;
      alvo.parentElement.insertBefore(banner, alvo.nextSibling);
    } else {
      const savInput = document.getElementById('savCicloAnt');
      const card = savInput ? savInput.closest('div') : null;
      if (card && card.parentElement) card.parentElement.insertBefore(banner, card);
    }
  }

  document.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn || (btn.textContent || '').trim().toUpperCase() !== 'R$') return;

    const tr = btn.closest('tr');
    if (!tr) return;

    const textoLinha = tr.textContent || '';
    const matchSap = textoLinha.match(/\d{2}\.\d{3}\.\d{6}\.\d{2}-\d{2}/);
    const matchMolde = textoLinha.match(/\b\d{3}\.\d{3}\b/);

    const codSap = matchSap ? normSap(matchSap[0]) : '';
    let molde = matchMolde ? matchMolde[0] : '';
    let descricao = '';

    const lista = (typeof activeRecords !== 'undefined' && Array.isArray(activeRecords))
      ? activeRecords
      : (Array.isArray(window.activeRecords) ? window.activeRecords : []);

    const item = lista.find(r =>
      (codSap && normSap(r.codigoSap || '') === codSap) ||
      (molde && r.moldeFormatado === molde)
    );

    if (item) {
      molde = item.moldeFormatado || molde;
      descricao = item.descricao || '';
    }

    setTimeout(() => mostrarBannerSavings(molde, codSap, descricao), 120);
  }, true);
  
  // Painel de destaque no topo do Simulador de Savings ao clicar em R$
  function mostrarBannerSavings(maquina, molde, sap, descricao) {
    let banner = document.getElementById('sap-savings-banner');
    if (!banner) {
      banner = document.createElement('div');
      banner.id = 'sap-savings-banner';
      banner.style.cssText =
        'display:flex;flex-wrap:wrap;align-items:stretch;gap:14px;' +
        'margin:0 0 14px 0;padding:12px 18px;border-radius:12px;' +
        'background:linear-gradient(135deg,#0f766e 0%,#115e59 100%);' +
        'color:#ffffff;box-shadow:0 6px 18px rgba(15,118,110,0.22);' +
        'border:1px solid #0d9488;width:100%;box-sizing:border-box;';
    }

    const bloco = (rotulo, valor, extra = '') =>
      `<div style="display:flex;flex-direction:column;justify-content:center;${extra}">` +
      `<span style="font-size:10px;font-weight:700;letter-spacing:.8px;color:#99f6e4;text-transform:uppercase;">${rotulo}</span>` +
      `<span style="font-size:16px;font-weight:800;color:#ffffff;line-height:1.25;margin-top:2px;">${valor || '-'}</span>` +
      `</div>`;

    const sep = `<div style="width:1px;background:rgba(255,255,255,0.22);align-self:stretch;"></div>`;

    banner.innerHTML =
      bloco('MÁQUINA', maquina) +
      sep +
      bloco('MOLDE', molde) +
      sep +
      bloco('CÓDIGO SAP', sap) +
      sep +
      bloco('DESCRIÇÃO', descricao, 'flex:1;min-width:220px;');

    // Insere ACIMA da barra "SIMULADOR DE SAVINGS INDIVIDUAL"
    const titulo = Array.from(document.querySelectorAll('div, h2, h3, span'))
      .find(el => (el.textContent || '').trim().toUpperCase().startsWith('SIMULADOR DE SAVINGS INDIVIDUAL'));

    if (titulo) {
      const containerLinha = titulo.closest('.card, section, div');
      const paiAlvo = (containerLinha && containerLinha.parentElement) ? containerLinha.parentElement : titulo.parentElement;
      if (paiAlvo) paiAlvo.insertBefore(banner, containerLinha || titulo);
    } else {
      const savInput = document.getElementById('savCicloAnt');
      const card = savInput ? savInput.closest('div') : null;
      if (card && card.parentElement) card.parentElement.insertBefore(banner, card);
    }
  }

  document.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn || (btn.textContent || '').trim().toUpperCase() !== 'R$') return;

    const tr = btn.closest('tr');
    if (!tr) return;

    const textoLinha = tr.textContent || '';
    const matchSap = textoLinha.match(/\d{2}\.\d{3}\.\d{6}\.\d{2}-\d{2}/);
    const matchMolde = textoLinha.match(/\b\d{3}\.\d{3}\b/);
    const codSap = matchSap ? normSap(matchSap[0]) : '';
    let molde = matchMolde ? matchMolde[0] : '';

    // Ignora datas (XX/12/2026) e busca apenas no formato de máquina (ex.: 1000/01)
    const matchMaq = textoLinha.match(/\b\d{3,4}\/\d{2}(?!\/\d{4})\b/);
    let maquina = matchMaq ? matchMaq[0] : '';
    let descricao = '';

    const lista = (typeof activeRecords !== 'undefined' && Array.isArray(activeRecords))
      ? activeRecords
      : (Array.isArray(window.activeRecords) ? window.activeRecords : []);

    const item = lista.find(r =>
      (codSap && normSap(r.codigoSap || '') === codSap) ||
      (molde && r.moldeFormatado === molde)
    );

    if (item) {
      maquina = item.maquina || maquina || '';
      molde = item.moldeFormatado || molde;
      descricao = item.descricao || '';
    }

    setTimeout(() => mostrarBannerSavings(maquina, molde, codSap, descricao), 120);
  }, true);

  // Atualiza o banner ao trocar o produto/molde no select "CARREGAR:" do Savings
  document.addEventListener('change', (e) => {
    const sel = e.target.closest('select');
    if (!sel) return;

    const container = sel.closest('div') || document;
    const textoOpt = (sel.options[sel.selectedIndex]?.textContent || '').trim();
    const matchMolde = textoOpt.match(/\b\d{3}\.\d{3}\b/);
    const matchMaq = textoOpt.match(/\b\d{3,4}\/\d{2}\b/);

    // Só age se for o select do Simulador de Savings (tem "CARREGAR" por perto ou formato MAQ | MOLDE)
    const ehSelectSavings =
      /CARREGAR/i.test(container.textContent || '') ||
      /\d{2,4}\/\d{2}\s*\|\s*\d{3}\.\d{3}/.test(textoOpt);

    if (!ehSelectSavings) return;
    if (!matchMolde) return;

    const molde = matchMolde[0];
    let maquina = matchMaq ? matchMaq[0] : '';
    let codSap = '';
    let descricao = '';

    const lista = (typeof activeRecords !== 'undefined' && Array.isArray(activeRecords))
      ? activeRecords
      : (Array.isArray(window.activeRecords) ? window.activeRecords : []);

    const item = lista.find(r =>
      r.moldeFormatado === molde && (!maquina || r.maquina === maquina)
    ) || lista.find(r => r.moldeFormatado === molde);

    if (item) {
      maquina = item.maquina || maquina || '';
      codSap = item.codigoSap || '';
      descricao = item.descricao || '';
    } else {
      descricao = textoOpt.split('-').slice(1).join('-').trim();
    }

    mostrarBannerSavings(maquina, molde, codSap, descricao);
  }, true);
})();
