/* auth.js - troca o login caseiro pelo Supabase Auth (tutiplast.local) */
(function () {
  'use strict';
  const DOMINIO_LOGIN = 'tutiplast.local';
  const email = u => `${u}@${DOMINIO_LOGIN}`;

  async function perfil() {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return null;
    const { data } = await sb.from('usuarios').select('username,nome,role,ativo').eq('auth_id', session.user.id).maybeSingle();
    return data && data.ativo ? data : null;
  }

  const apiAnterior = apiPost;
  window.apiPost = async function (payload) {
    const tipo = String(payload?.tipo || '').toUpperCase();
    if (tipo === 'LOGIN') {
      const u = String(payload.user || '').trim().toLowerCase();
      const { error } = await sb.auth.signInWithPassword({ email: email(u), password: String(payload.pass || '') });
      const p = error ? null : await perfil();
      if (!p) { await sb.auth.signOut(); return { sucesso: false, erro: 'Usuário ou senha inválidos (ou conta inativa).' }; }
      return { sucesso: true, token: 'auth', user: p.username, nome: p.nome, role: p.role };
    }
    if (tipo === 'SALVAR_USUARIO') {
      const u = payload.usuario || {};
      if (u.password) return { sucesso: false, erro: 'Senhas agora são definidas no painel do Supabase (Authentication > Users). Deixe o campo em branco.' };
      const username = String(u.username || '').trim().toLowerCase();
      const dados = { nome: u.nome || username, role: u.role || 'TECNICO', ativo: u.ativo !== false };
      const { data: ja } = await sb.from('usuarios').select('username').eq('username', username).maybeSingle();
      const { error } = ja
        ? await sb.from('usuarios').update(dados).eq('username', username)
        : await sb.from('usuarios').insert({ username, ...dados, criado_por: currentUsername, criado_em: agoraBr() });
      if (error) return { sucesso: false, erro: error.message };
      if (userRole === 'ADMIN') await sb.rpc('vincular_usuario', { p_username: username, p_email: email(username) });
      return apiAnterior({ tipo: 'LISTAR_USUARIOS' });
    }
    return apiAnterior(payload);
  };

  const sairAnterior = sairSessao;
  window.sairSessao = async function () { await sb.auth.signOut(); await sairAnterior(); };

  window.onload = async function () {
    carregarPreferenciasColunas(); renderizarMenusColunas(); calcularSavings();
    ['token', 'role', 'user', 'nome'].forEach(k => localStorage.removeItem('tutiplast_ciclo_' + k));
    const p = await perfil();
    if (!p) return;
    authToken = 'auth';
    aplicarPerfilUsuario(p.role, p.username, p.nome);
    iniciarSincronizacao();
  };

  window.atualizarLinkAnexo = function (tipo, url) {
    const prefix = tipo === 'GESTOR' ? 'paAnexoGestor' : 'paAnexoTecnico';
    document.getElementById(prefix).value = url || '';
    const link = document.getElementById(prefix + 'Link');
    link.style.display = url ? 'inline-block' : 'none';
    link.href = '#';
    link.onclick = async e => {
      e.preventDefault();
      const aba = window.open('', '_blank');
      const caminho = decodeURIComponent(String(url).split(`/${STORAGE_BUCKET}/`).pop().split('?')[0]);
      const { data, error } = await sb.storage.from(STORAGE_BUCKET).createSignedUrl(caminho, 300);
      if (error) { aba.close(); return alert('Não foi possível abrir o anexo: ' + error.message); }
      aba.opener = null; aba.location = data.signedUrl;
    };
    if (!url) document.getElementById(prefix + 'Status').innerText = '';
  };
})();
```[cite: 3]

### Passo 3: Incluir o `auth.js` no `index.html`
Edite o **`index.html`** no GitHub e adicione a linha do **`auth.js`** entre `correcoes.js` e `tablet.js`:

```html
  </script>
  <script src="correcoes.js"></script>
  <script src="auth.js"></script>
  <script src="tablet.js"></script>
</body>
</html>