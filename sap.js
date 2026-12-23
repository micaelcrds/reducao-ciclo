/* sap.js - Integra os ciclos oficiais do SAP no cálculo e exibe divergência vs INJET */
(function () {
  'use strict';

  const mapaSap = new Map();
  let carregado = false;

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
        border-radius: 6px; padding: 6px 10px; font-size: 11px; font-weight: 700;
        cursor: pointer; margin-right: 6px; letter-spacing: .3px;
        transition: background .15s, color .15s;
      }
      .btn-sap-header:hover { background: #0f766e; color: #fff; }
      .badge-sap-div {
        display: inline-block; margin-left: 4px; padding: 1px 5px;
        border-radius: 4px; font-size: 9px; font-weight: 800;
        background: #fef3c7; color: #b45309; border: 1px solid #f59e0b;
        vertical-align: middle; letter-spacing: .2px;
      }
      .sap-sub-injet {
        display: block; font-size: 10px; color: #64748b; margin-top: 1px;
      }
    `;
    document.head.appendChild(style);
  }

  // Carrega todos os ciclos salvos na tabela ciclos_sap em páginas de 1000
  async function carregarMapaSap() {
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
        if (k && c > 0) mapaSap.set(k, { ciclo: c, prodHora: Number(r.producao_hora) || 0, situacao: r.situacao || '' });
      }
      if (data.length < passo) break;
      inicio += passo;
    }
    carregado = true;
    aplicarSapNaBase();
  }

  // Substitui o ciclo usado nos cálculos pelo do SAP, guardando o original do INJET
  function aplicarSapNaBase() {
    if (!mapaSap.size) return;
    const listas = [
      typeof dadosGlobais !== 'undefined' ? dadosGlobais : null,
      typeof dadosFiltrados !== 'undefined' ? dadosFiltrados : null,
      window.dadosGlobais,
      window.dadosFiltrados
    ].filter(Array.isArray);

    const vistos = new Set();
    for (const lista of listas) {
      if (vistos.has(lista)) continue;
      vistos.add(lista);
      for (const item of lista) {
        const cod = normSap(item.sap || item.codItem || item.codigo || '');
        const info = mapaSap.get(cod);
        if (!info) continue;

        if (item._cicloInjet === undefined) {
          item._cicloInjet = Number(item.cicloPadrao ?? item.padrao ?? item.ciclo_padrao ?? 0) || 0;
        }
        item._cicloSap = info.ciclo;
        item._divSap = item._cicloInjet > 0 && Math.abs(info.ciclo - item._cicloInjet) >= 0.05;

        // Atualiza o campo oficial usado no cálculo de eficiência e savings
        if ('cicloPadrao' in item) item.cicloPadrao = info.ciclo;
        if ('padrao' in item) item.padrao = info.ciclo;
        if ('ciclo_padrao' in item) item.ciclo_padrao = info.ciclo;

        const lido = Number(item.cicloLido ?? item.lido ?? item.ciclo_lido ?? 0) || 0;
        if (lido > 0 && info.ciclo > 0) {
          const ef = (info.ciclo / lido) * 100;
          if ('eficiencia' in item) item.eficiencia = ef;
          if ('efic' in item) item.efic = ef;
        }
      }
    }

    if (typeof calcularSavings === 'function') {
      try { calcularSavings(); } catch (_) {}
    }
    if (typeof aplicarFiltros === 'function') {
      try { aplicarFiltros(); } catch (_) {}
    }
    setTimeout(decorarTabelaSap, 150);
  }

  // Mostra SAP e INJET lado a lado na tabela com o selo SAP ≠ INJET
  function decorarTabelaSap() {
    if (!mapaSap.size) return;
    const linhas = document.querySelectorAll('table tbody tr');
    linhas.forEach(tr => {
      const textoLinha = tr.innerText || '';
      const matchSap = textoLinha.match(/\b\d{2}\.\d{3}\.\d{6}\.\d{2}-\d{2}\b/);
      if (!matchSap) return;
      const cod = normSap(matchSap[0]);
      const info = mapaSap.get(cod);
      if (!info) return;

      // Localiza a célula de PADRÃO (ex.: "60.15s")
      const tds = Array.from(tr.querySelectorAll('td'));
      for (const td of tds) {
        if (td.dataset.sapDecorado === cod) break;
        const txt = (td.textContent || '').trim();
        if (!/^\d+[.,]\d{2}s$/.test(txt)) continue;
        const valorTela = parseFloat(txt.replace(',', '.'));
        if (!Number.isFinite(valorTela)) continue;

        const diff = Math.abs(info.ciclo - valorTela);
        td.dataset.sapDecorado = cod;
        if (diff >= 0.05) {
          td.innerHTML =
            `<strong>${info.ciclo.toFixed(2)}s</strong><span class="badge-sap-div" title="Divergência entre SAP e INJET">SAP ≠ INJET</span>` +
            `<span class="sap-sub-injet">INJET: ${valorTela.toFixed(2)}s</span>`;
        } else {
          td.innerHTML = `<strong>${info.ciclo.toFixed(2)}s</strong><span class="sap-sub-injet">SAP = INJET</span>`;
        }
        break;
      }
    });
  }

  // Lê o .xls do SAP (UTF-16 TSV) e sobe em lotes para o Supabase
  async function importarArquivoSap(file) {
    const buf = await file.arrayBuffer();
    let texto = '';
    const view = new Uint8Array(buf);

    if (view[0] === 0xFF && view[1] === 0xFE) {
      texto = new TextDecoder('utf-16le').decode(buf);
    } else if (view[0] === 0xFE && view[1] === 0xFF) {
      texto = new TextDecoder('utf-16be').decode(buf);
    } else {
      texto = new TextDecoder('utf-8').decode(buf);
    }

    const linhas = texto.split(/\r?\n/).filter(l => l.trim());
    if (linhas.length < 2) {
      alert('Arquivo SAP vazio ou em formato não reconhecido.');
      return;
    }

    const regs = [];
    for (let i = 1; i < linhas.length; i++) {
      const cols = linhas[i].split('\t');
      if (cols.length < 4) continue;
      const sap = normSap(cols[0]);
      if (!sap) continue;
      const ciclo = toNum(cols[3]);
      if (ciclo <= 0) continue;
      regs.push({
        sap,
        descricao: (cols[1] || '').trim(),
        producao_hora: toNum(cols[2]),
        ciclo,
        situacao: (cols[4] || '').trim()
      });
    }

    if (!regs.length) {
      alert('Nenhum registro válido com ciclo > 0 foi encontrado no arquivo.');
      return;
    }

    const btn = document.getElementById('btn-sap-header');
    if (btn) btn.textContent = `ENVIANDO (0/${regs.length})...`;

    const lote = 500;
    for (let i = 0; i < regs.length; i += lote) {
      const fatia = regs.slice(i, i + lote);
      const { error } = await sb.from('ciclos_sap').upsert(fatia, { onConflict: 'sap' });
      if (error) {
        if (btn) btn.textContent = 'IMPORTAR SAP';
        alert('Erro ao salvar no Supabase: ' + error.message);
        return;
      }
      if (btn) btn.textContent = `ENVIANDO (${Math.min(i + lote, regs.length)}/${regs.length})...`;
    }

    if (btn) btn.textContent = 'IMPORTAR SAP';
    alert(`Sucesso! ${regs.length} ciclos do SAP foram atualizados.`);
    await carregarMapaSap();
  }

  function injetarBotaoSap() {
    const role = (typeof userRole !== 'undefined' ? String(userRole).toUpperCase() : '');
    if (role !== 'ADMIN') return;
    if (document.getElementById('btn-sap-header')) return;

    const btnImp = Array.from(document.querySelectorAll('button')).find(
      b => b.textContent.toUpperCase().includes('IMPORTAR .XLS') && b.offsetParent !== null
    );
    if (!btnImp || !btnImp.parentElement) return;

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

  // Aguarda login/carregamento da base para injetar botão e cruzar os dados
  const watcher = setInterval(() => {
    injetarBotaoSap();
    if (!carregado && typeof sb !== 'undefined' && typeof authToken !== 'undefined' && authToken) {
      carregarMapaSap();
    }
    if (carregado) decorarTabelaSap();
  }, 1000);
})();