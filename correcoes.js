/* correcoes.js - correções críticas sem reescrever o index.
 * 1) Rode 03_correcoes_criticas.sql no Supabase.
 * 2) Publique este arquivo ao lado do index e inclua ANTES de </body>, depois do <script> principal:
 *        <script src="correcoes.js"></script>
 * 3) Reimporte os R013 já carregados (para gravar a marca de molde família).
 */
(function () {
  'use strict';

  // --- XSS: impede que apóstrofo/barra "escapem" das strings dentro de onclick="..."
  const escOriginal = esc;
  window.esc = s => escOriginal(String(s === null || s === undefined ? '' : s).replace(/'/g, '’').replace(/\\/g, '＼'));

  // --- Agregação semanal: não dobra mais as peças e separa por molde
  // --- Agregação semanal: não dobra mais as peças, separa por molde e detecta molde família mesmo com ciclo repetido
  window.agregarPorSemanaEChave = function (registros) {
    const mapa = new Map();
    for (const r of registros) {
      const maq = normalizarCodigoMaquina(r.maquina);
      const chave = `${r.periodo}|${maq}|${r.codigoSap}|${r.moldeFormatado}`;
      let g = mapa.get(chave);
      if (!g) {
        g = { ...r, maquina: maq, pecasProd: 0, pecasPrev: 0, pecasRef: 0, parMolde: true, _p: 0, _l: 0, _w: 0 };
        mapa.set(chave, g);
      }
      const peso = r.pecasProd > 0 ? r.pecasProd : 1;
      g._p += r.cicloPadrao * peso; g._l += r.cicloLido * peso; g._w += peso;
      g.pecasProd += r.pecasProd; g.pecasPrev += r.pecasPrev; g.pecasRef += r.pecasRef;
      g.parMolde = g.parMolde && Boolean(r.parMolde);
      if (r.cav > g.cav) g.cav = r.cav;
    }

    const lista = [...mapa.values()].map(({ _p, _l, _w, ...g }) => {
      const cp = Number((_p / _w).toFixed(3)), cl = Number((_l / _w).toFixed(3));
      return {
        ...g,
        cicloPadrao: cp,
        cicloLido: cl,
        deltaSeg: Number((cl - cp).toFixed(3)),
        eficCiclo: cl > 0 ? Number(((cp / cl) * 100).toFixed(2)) : 0
      };
    });

    // Detecta molde família quando o INJET repete exatamente o mesmo ciclo em duas peças do mesmo molde
    const vistosFamilia = new Set();
    lista.sort((a, b) => a.codigoSap.localeCompare(b.codigoSap));
    for (const g of lista) {
      if (g.moldeFormatado && g.moldeFormatado !== '-' && g.cicloPadrao > 0 && g.cicloLido > 0) {
        const chaveFam = `${g.periodo}|${g.maquina}|${g.moldeFormatado}|${g.cicloPadrao.toFixed(2)}|${g.cicloLido.toFixed(2)}`;
        if (vistosFamilia.has(chaveFam)) {
          g.parMolde = true;
        } else {
          vistosFamilia.add(chaveFam);
        }
      }
    }
    return lista;
  };

  // --- Último ciclo: ignora linhas fictícias "ATUALIZADO" e guarda em cache
  let cacheBase = null, cacheUltimos = [];
  window.obterUltimosCiclosConhecidos = function () {
    if (cacheBase === allRecords) return cacheUltimos;
    const reais = allRecords.filter(r => !String(r.periodo).startsWith('ATUALIZADO'));
    const ag = agregarPorSemanaEChave(reais)
      .map(r => ({ r, ts: parseDataPeriodo(r.periodo) }))
      .sort((a, b) => a.ts - b.ts || a.r.pecasProd - b.r.pecasProd);
    const mapa = new Map();
    for (const { r } of ag) {
      const k = `${r.maquina}|${r.codigoSap}`, ant = mapa.get(k);
      if (!ant || r.pecasProd >= 50 || ant.pecasProd < 50) mapa.set(k, r);
    }
    cacheUltimos = [...mapa.values()].map(r => ({ ...r, ...calcularSavingItem(r, true) }));
    cacheBase = allRecords;
    return cacheUltimos;
  };

  // --- "Padrão: 57s | Lido: 63s" deve valer 63 (o real), não 57
  const numeroOriginal = extrairNumeroCiclo;
  window.extrairNumeroCiclo = function (val) {
    const m = String(val ?? '').match(/(?:Lido|Real):\s*([0-9]+(?:[.,][0-9]+)?)/i);
    return m ? parseFloat(m[1].replace(',', '.')) : numeroOriginal(val);
  };

  // --- Abrir um plano não pode zerar o "saving base" gravado na abertura
  const recalcularOriginal = recalcularSavingModal;
  window.recalcularSavingModal = function () {
    const base = document.getElementById('paSavingBase');
    const antes = Number(base.value) || 0;
    recalcularOriginal();
    if (document.getElementById('paId').value && antes > 0) base.value = antes;
  };

  // --- "+ NOVO PLANO" abria com máquina/SAP bloqueados
  const travar = novo => ['paMaquina', 'paMoldeCliente', 'paSap', 'paDesc']
    .forEach(id => { document.getElementById(id).readOnly = !novo; });
  const abrirPlanoOriginal = abrirModalPlano;
  window.abrirModalPlano = function (planoEdit, destino) { travar(!planoEdit); abrirPlanoOriginal(planoEdit, destino); };
  const abrirItemOriginal = abrirModalComItem;
  window.abrirModalComItem = function (i) { travar(false); abrirItemOriginal(i); };
  const abrirPcpOriginal = abrirModalComPcp;
  window.abrirModalComPcp = function (i) { travar(false); abrirPcpOriginal(i); };

  // --- Status que o sistema grava mas não existiam nas listas
  function garantirOpcoes(id, valores) {
    const sel = document.getElementById(id);
    if (!sel) return;
    valores.forEach(v => {
      if (![...sel.options].some(o => o.value === v)) sel.add(new Option(sel.id === 'paStatus' ? v : v.toUpperCase(), v));
    });
  }
  ['paStatus', 'filtroStatusPlano', 'filtroStatusPlanoPcp', 'tecFilterStatus', 'gestFilterStatus']
    .forEach(id => garantirOpcoes(id, ['Aguardando Aprovação', 'Aprovado', 'Reprovado']));

  // --- Paginação estável por id (sem ORDER BY o Postgres pode repetir/pular linhas)
  let linhasDados = [];
  window.carregarTodosDadosPaginados = async function (tabela, colunas, filtroFn) {
    let ultimo = 0, todos = [];
    for (;;) {
      let q = sb.from(tabela).select(colunas).gt('id', ultimo).order('id', { ascending: true }).limit(1000);
      if (filtroFn) q = filtroFn(q);
      const { data, error } = await q;
      if (error) throw error;
      if (!data || data.length === 0) break;
      todos = todos.concat(data);
      ultimo = data[data.length - 1].id;
    }
    if (tabela === 'dados') linhasDados = todos;
    return todos;
  };

  const n = v => Number(v) || 0;
  const linhaDados = r => ({
    maquina: r.maquina || '-', molde_bruto: r.moldeBruto || '', molde_formatado: r.moldeFormatado || '-',
    cliente: r.cliente || 'NÃO IDENTIFICADO', codigo_sap: r.codigoSap || '-', descricao: r.descricao || 'SEM DESCRIÇÃO',
    ciclo_padrao: n(r.cicloPadrao), ciclo_lido: n(r.cicloLido), delta_seg: n(r.deltaSeg), efic_ciclo: n(r.eficCiclo),
    pecas_prev: n(r.pecasPrev), pecas_prod: n(r.pecasProd), pecas_ref: n(r.pecasRef), oee: n(r.oee),
    cav: n(r.cav) || 1, par_molde: Boolean(r.parMolde)
  });
  const linhaPcp = i => ({
    data_prog: i.dataProg || '-', area: i.area || '-', maquina: i.maquina || '-', molde_formatado: i.moldeFormatado || '-',
    cliente: i.cliente || '-', codigo_sap: i.codigoSap || '-', descricao: i.descricao || '-', op: i.op || '-',
    status_op: i.statusOp || '-', planejado: n(i.planejado), concluido: n(i.concluido), saldo_op: n(i.saldoOp),
    ciclo_pcp: n(i.cicloPcp), cav: Math.round(n(i.cav)) || 1, mod: n(i.mod) || 1, saldo_hora: n(i.saldoHora),
    observacoes: i.observacoes || ''
  });
  const acharItem = p => activeRecords.find(r => r.maquina === normalizarCodigoMaquina(p.maquina) &&
    r.codigoSap === p.codigoSap && r.moldeFormatado === p.moldeFormatado);

  const apiOriginal = apiPost;
  window.apiPost = async function (payload) {
    const tipo = String(payload?.tipo || '').toUpperCase();
    try {
      if (tipo === 'CARREGAR_BASE') {
        const res = await apiOriginal(payload);
        if (res.sucesso) res.registros.forEach((r, i) => { r.parMolde = Boolean(linhasDados[i]?.par_molde); });
        return res;
      }
      if (tipo === 'UPLOAD_LOTE_R013') {
        const agora = agoraBr();
        for (const lote of payload.lotes || []) {
          const m = lote.meta || {};
          const meta = { periodo: String(m.periodo || '').trim(), nome_arquivo: lote.nomeArquivo || 'R013.xls',
            horario: String(m.horario || '-'), gerado_em: String(m.geradoEm || '-'), salvo_em: agora,
            efic_ciclo_geral: n(m.eficCicloGeral), efic_ciclo_pond: n(m.eficCicloPond),
            ciclo_padrao_geral: n(m.cicloPadraoGeral), ciclo_lido_geral: n(m.cicloLidoGeral) };
          const { error } = await sb.rpc('substituir_periodo', { p_meta: meta, p_linhas: lote.registros.map(linhaDados) });
          if (error) throw error;
        }
        return { sucesso: true, salvoEm: agora };
      }
      if (tipo === 'SALVAR_PLANO_PRODUCAO') {
        const { data, error } = await sb.rpc('substituir_plano', { p_data: payload.dataPlano, p_linhas: (payload.itens || []).map(linhaPcp) });
        if (error) throw error;
        return { sucesso: true, total: data, dataPlano: payload.dataPlano };
      }
      if (tipo === 'DECIDIR_PLANO') {
        if (!podeGerirPlanos()) return { sucesso: false, erro: 'Sem permissão.' };
        const { data: status, error } = await sb.rpc('decidir_plano', { p_id: payload.id, p_decisao: payload.decisao,
          p_comentario: payload.comentario || '', p_anexo: payload.anexoGestor || '', p_usuario: currentUserName || currentUsername });
        if (error) throw error;
        const lista = await sb.from('planos_acao').select('*');
        if (lista.error) throw lista.error;
        const todos = lista.data.map(mapPlanoFromDb);
        // decisao != 'APROVAR' evita o recarregamento completo: nada muda em "dados"
        return { sucesso: true, status, planos: todos.filter(p => p.origem !== 'PCP'), planosPcp: todos.filter(p => p.origem === 'PCP') };
      }
      if (tipo === 'SALVAR_PLANO' || tipo === 'SALVAR_PLANO_PCP') {
        const p = payload.plano;
        const { data: ant, error } = await sb.from('planos_acao').select('*').eq('id', p.id).maybeSingle();
        if (error) throw error;
        if (ant) { // editar não apaga a aprovação nem o texto original dos ciclos
          Object.assign(p, { aprovadoPor: ant.aprovado_por, dataAprovacao: ant.data_aprovacao,
            comentarioGestor: ant.comentario_gestor, anexoGestor: ant.anexo_gestor,
            cicloAtualizadoFlag: ant.ciclo_atualizado_flag });
          if (Number(extrairNumeroCiclo(ant.ciclo_atual)) === Number(p.cicloAtual)) p.cicloAtual = ant.ciclo_atual;
        } else if (tipo === 'SALVAR_PLANO') {
          const r = acharItem(p);
          if (r) p.cicloAtual = `Padrão: ${r.cicloPadrao}s | Lido: ${r.cicloLido}s (${r.eficCiclo.toFixed(2)}%)`;
        }
      }
      if (tipo === 'SALVAR_LOTE_PLANOS') { // planos automáticos nasciam sem volume/cavidades
        payload.planos.forEach(p => {
          const r = acharItem(p);
          if (r) Object.assign(p, { volumeMensal: Math.round(r.pecasProd * 4.33), cav: r.cav,
            custoMaqHora: obterTaxaHoraPorMaquina(r.maquina).taxa });
        });
      }
      if (tipo === 'SALVAR_LOTE_PLANOS_PCP') {
        payload.planos.forEach(p => {
          const it = activePcpRecords.find(x => x.maquina === p.maquina && x.codigoSap === p.codigoSap);
          if (it) Object.assign(p, { volumeMensal: it.saldoOp, cav: it.cav, op: it.mod,
            custoMaqHora: obterTaxaHoraPorMaquina(it.maquina).taxa });
        });
      }
    } catch (err) {
      return { sucesso: false, erro: err.message || String(err) };
    }
    return apiOriginal(payload);
  };
})();
