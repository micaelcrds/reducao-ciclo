/* ajuda.js - Guia interativo "Como Usar" com pop-up passo a passo */
(function () {
  'use strict';

  const PASSOS_COMUNS = [
    {
      titulo: '1. Visão Geral e Filtros',
      texto: 'Na aba GERAL você acompanha a eficiência de ciclo. Use os botões "ABAIXO 100%" (lento), "ACIMA 100% (FTI)" e o filtro de Cliente ou Máquina para focar no que tem maior impacto em R$.'
    },
    {
      titulo: '2. Abrir um Plano de Ação',
      texto: 'Na tabela de detalhamento, clique em "+ AÇÃO" na linha da máquina/molde desejada. Preencha o motivo, a ação tomada e anexe fotos ou documentos se necessário.'
    },
    {
      titulo: '3. Anexos e Acompanhamento',
      texto: 'Os anexos agora são privados e protegidos. Quando você clica para abrir um arquivo em um plano, o sistema gera um link temporário seguro (válido por 5 minutos).'
    }
  ];

  const PASSOS_ADMIN_GESTOR = [
    {
      titulo: '4. Aprovação de Planos (Gestor / Admin)',
      texto: 'Técnicos não conseguem aprovar o próprio plano nem editar um plano já aprovado. Na aba "PLANO AÇÃO", revise os dados e clique em Aprovar ou Reprovar.'
    },
    {
      titulo: '5. Importação e Usuários (Admin)',
      texto: 'Para atualizar a base, use o botão "IMPORTAR .XLS". Para adicionar um novo técnico: primeiro crie o e-mail (ex.: nome@tutiplast.local) no Supabase Auth, depois cadastre o perfil na aba "USUÁRIOS" deixando a senha em branco.'
    }
  ];

  let passoAtual = 0;
  let passosAtivos = [];

  function montarEstilos() {
    if (document.getElementById('ajuda-css')) return;
    const style = document.createElement('style');
    style.id = 'ajuda-css';
    style.textContent = `
      .btn-ajuda-header {
        background: #fff; color: #0b6fa4; border: 1.5px solid #0b6fa4;
        border-radius: 999px; width: 32px; height: 32px;
        font-weight: 800; font-size: 14px; cursor: pointer;
        display: inline-flex; align-items: center; justify-content: center;
        margin-right: 6px; transition: background .15s, color .15s;
      }
      .btn-ajuda-header:hover { background: #0b6fa4; color: #fff; }
      #ajuda-overlay {
        position: fixed; inset: 0; background: rgba(15, 23, 42, 0.45);
        display: none; align-items: center; justify-content: center;
        z-index: 9999; padding: 16px;
      }
      #ajuda-modal {
        background: #fff; border-radius: 14px; width: 100%; max-width: 460px;
        box-shadow: 0 20px 50px rgba(0,0,0,0.2); overflow: hidden;
        font-family: system-ui, -apple-system, sans-serif; color: #1e293b;
      }
      .ajuda-head {
        background: #0b6fa4; color: #fff; padding: 14px 18px;
        display: flex; justify-content: space-between; align-items: center;
      }
      .ajuda-head h3 { margin: 0; font-size: 15px; font-weight: 700; letter-spacing: .3px; }
      .ajuda-close {
        background: transparent; border: none; color: #fff;
        font-size: 20px; line-height: 1; cursor: pointer; padding: 0 4px;
      }
      .ajuda-body { padding: 20px 18px 14px; min-height: 120px; }
      .ajuda-step-title { font-size: 16px; font-weight: 700; color: #0f172a; margin: 0 0 8px; }
      .ajuda-step-text { font-size: 14px; line-height: 1.5; color: #475569; margin: 0; }
      .ajuda-dots { display: flex; gap: 6px; justify-content: center; margin-top: 18px; }
      .ajuda-dot {
        width: 8px; height: 8px; border-radius: 50%;
        background: #cbd5e1; cursor: pointer; transition: background .2s;
      }
      .ajuda-dot.ativo { background: #0b6fa4; width: 20px; border-radius: 99px; }
      .ajuda-foot {
        padding: 12px 18px; border-top: 1px solid #e2e8f0;
        display: flex; justify-content: space-between; align-items: center;
        background: #f8fafc;
      }
      .ajuda-btn {
        border: 1px solid #cbd5e1; background: #fff; color: #334155;
        padding: 7px 14px; border-radius: 8px; font-size: 13px; font-weight: 600;
        cursor: pointer;
      }
      .ajuda-btn:disabled { opacity: 0.45; cursor: not-allowed; }
      .ajuda-btn-pri {
        background: #0b6fa4; color: #fff; border-color: #0b6fa4;
      }
    `;
    document.head.appendChild(style);
  }

  function montarModal() {
    if (document.getElementById('ajuda-overlay')) return;
    const overlay = document.createElement('div');
    overlay.id = 'ajuda-overlay';
    overlay.innerHTML = `
      <div id="ajuda-modal" role="dialog" aria-modal="true" aria-labelledby="ajuda-titulo">
        <div class="ajuda-head">
          <h3 id="ajuda-titulo">COMO USAR O SISTEMA</h3>
          <button class="ajuda-close" id="ajuda-fechar" title="Fechar">&times;</button>
        </div>
        <div class="ajuda-body">
          <h4 class="ajuda-step-title" id="ajuda-step-title"></h4>
          <p class="ajuda-step-text" id="ajuda-step-text"></p>
          <div class="ajuda-dots" id="ajuda-dots"></div>
        </div>
        <div class="ajuda-foot">
          <button class="ajuda-btn" id="ajuda-ant">Anterior</button>
          <span id="ajuda-contador" style="font-size:12px;color:#64748b;font-weight:600;"></span>
          <button class="ajuda-btn ajuda-btn-pri" id="ajuda-prox">Próximo</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);

    overlay.addEventListener('click', e => { if (e.target === overlay) fecharAjuda(); });
    document.getElementById('ajuda-fechar').addEventListener('click', fecharAjuda);
    document.getElementById('ajuda-ant').addEventListener('click', () => {
      if (passoAtual > 0) { passoAtual--; renderizarPasso(); }
    });
    document.getElementById('ajuda-prox').addEventListener('click', () => {
      if (passoAtual < passosAtivos.length - 1) { passoAtual++; renderizarPasso(); }
      else fecharAjuda();
    });
  }

  function renderizarPasso() {
    const p = passosAtivos[passoAtual];
    document.getElementById('ajuda-step-title').textContent = p.titulo;
    document.getElementById('ajuda-step-text').textContent = p.texto;
    document.getElementById('ajuda-contador').textContent = `${passoAtual + 1} de ${passosAtivos.length}`;
    document.getElementById('ajuda-ant').disabled = passoAtual === 0;
    document.getElementById('ajuda-prox').textContent = passoAtual === passosAtivos.length - 1 ? 'Concluir' : 'Próximo';

    const dots = document.getElementById('ajuda-dots');
    dots.innerHTML = '';
    passosAtivos.forEach((_, i) => {
      const d = document.createElement('span');
      d.className = 'ajuda-dot' + (i === passoAtual ? ' ativo' : '');
      d.addEventListener('click', () => { passoAtual = i; renderizarPasso(); });
      dots.appendChild(d);
    });
  }

  function abrirAjuda() {
    const role = (typeof userRole !== 'undefined' ? String(userRole).toUpperCase() : '');
    passosAtivos = (role === 'ADMIN' || role === 'GESTOR')
      ? [...PASSOS_COMUNS, ...PASSOS_ADMIN_GESTOR]
      : [...PASSOS_COMUNS];
    passoAtual = 0;
    renderizarPasso();
    document.getElementById('ajuda-overlay').style.display = 'flex';
  }

  function fecharAjuda() {
    document.getElementById('ajuda-overlay').style.display = 'none';
  }

  function injetarBotao() {
    const ja = document.getElementById('btn-ajuda-header');
    if (ja && ja.offsetParent !== null) return;
    if (ja) ja.remove();

    const btnSair = Array.from(document.querySelectorAll('button')).find(
      b => b.textContent.trim().toUpperCase() === 'SAIR' && b.offsetParent !== null
    );
    if (!btnSair || !btnSair.parentElement) return;

    const btn = document.createElement('button');
    btn.id = 'btn-ajuda-header';
    btn.className = 'btn-ajuda-header';
    btn.type = 'button';
    btn.title = 'Como usar o sistema';
    btn.textContent = '?';
    btn.addEventListener('click', abrirAjuda);
    btnSair.parentElement.insertBefore(btn, btnSair);
  }

  montarEstilos();
  montarModal();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(injetarBotao, 300));
  } else {
    setTimeout(injetarBotao, 300);
  }
})();
