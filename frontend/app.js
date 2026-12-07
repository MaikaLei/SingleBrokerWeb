/*
 * SingleBroker Web — front-end conectado à API da Etapa 9.
 */
(() => {
  'use strict';

  const navItems = [
    ['properties', 'Imóveis'], ['clients', 'Clientes'], ['creatives', 'Criativos'],
    ['agenda', 'Minha agenda'], ['profile', 'Minha página'], ['reports', 'Relatórios'],
    ['users', 'Usuários'], ['backups', 'Backup e segurança']
  ];
  const data = { properties: [], clients: [], activities: [], users: [], profile: {}, backups: [] };
  let currentUser = null;
  let route = 'login';
  let selectedProperty = null;
  let selectedClient = null;
  let selectedUser = null;
  let calendarDate = new Date();
  let reportFilters = { type: 'Imóveis cadastrados', from: '', to: '', user: 'Todos', status: 'Todos' };
  let reportResult = null;
  let feedbackTimer;
  const app = document.getElementById('app');
  let setupAvailable = false;
  let backendUnavailable = false;

  async function apiRequest(path, options = {}) {
    const method = (options.method || 'GET').toUpperCase();
    const headers = new Headers(options.headers || {});
    if (options.body && !(options.body instanceof FormData)) headers.set('Content-Type', 'application/json');
    if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
      const match = document.cookie.match(/(?:^|; )XSRF-TOKEN=([^;]+)/);
      if (match) headers.set('X-XSRF-TOKEN', decodeURIComponent(match[1]));
    }
    const response = await fetch(path, { ...options, method, headers, credentials: 'same-origin' });
    if (response.status === 204) return null;
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.message || `Falha na solicitação (${response.status}).`);
    return result;
  }

  async function loadCoreData() {
    const [properties, clients] = await Promise.all([
      apiRequest('/api/properties'), apiRequest('/api/clients')
    ]);
    data.properties = properties;
    data.clients = clients;
    if (currentUser.role !== 'Assistente') {
      const [activities, profile] = await Promise.all([
        apiRequest('/api/activities'), apiRequest('/api/profile')
      ]);
      data.activities = activities;
      data.profile = profile;
    } else {
      data.activities = [];
    }
    if (currentUser.role === 'Administrador') {
      const [users, backups] = await Promise.all([apiRequest('/api/users'), apiRequest('/api/backups')]);
      data.users = users;
      data.backups = backups;
    } else {
      data.users = [];
      data.backups = [];
    }
  }

  async function initialize() {
    try {
      await apiRequest('/api/auth/csrf');
      const status = await apiRequest('/api/auth/status');
      setupAvailable = !status.configured;
      try {
        currentUser = await apiRequest('/api/auth/session');
        await loadCoreData();
        route = 'properties';
      } catch (error) {
        currentUser = null;
        route = 'login';
      }
    } catch (error) {
      backendUnavailable = true;
      currentUser = null;
      route = 'login';
    }
    render();
    if (backendUnavailable) toast('Não foi possível conectar ao servidor. Confira a execução do Spring Boot e o MySQL.');
  }

  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const brandLogo = (className = '') => `<img class="${esc(className)}" src="assets/logo120x120.png" alt="SingleBroker">`;
  const digits = value => String(value || '').replace(/\D/g, '');
  const validCpf = value => {
    const n=digits(value);if(n.length!==11||/^([0-9])\1+$/.test(n))return false;
    const calc=(size)=>{let sum=0;for(let i=0;i<size;i++)sum+=Number(n[i])*(size+1-i);const r=(sum*10)%11;return r===10?0:r;};
    return calc(9)===Number(n[9])&&calc(10)===Number(n[10]);
  };
  const validCnpj = value => {
    const n=digits(value);if(n.length!==14||/^([0-9])\1+$/.test(n))return false;
    const digit=(base,weights)=>{const sum=weights.reduce((total,w,i)=>total+Number(base[i])*w,0);const r=sum%11;return r<2?0:11-r;};
    const first=digit(n.slice(0,12),[5,4,3,2,9,8,7,6,5,4,3,2]);
    const second=digit(n.slice(0,12)+first,[6,5,4,3,2,9,8,7,6,5,4,3,2]);
    return first===Number(n[12])&&second===Number(n[13]);
  };
  const money = (value, transaction = 'Venda') => {
    const formatted = Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    return transaction === 'Aluguel' ? `${formatted}/mês` : formatted;
  };
  const todayISO = () => { const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
  const dateBR = value => value ? new Date(`${value}T12:00:00`).toLocaleDateString('pt-BR') : '—';
  const byId = (list, id) => list.find(item => item.id === id);
  const clientName = id => byId(data.clients, id)?.name || 'Não informado';
  const propertyCode = id => byId(data.properties, id)?.code || 'Não vinculado';
  const nextPropertyCode = () => {
    const max = data.properties.reduce((highest,p)=>Math.max(highest,Number(String(p.code||'').match(/(\d+)$/)?.[1]||0)),0);
    return `SB-${String(max+1).padStart(3,'0')}`;
  };
  const navFor = current => {
    if (currentUser?.role === 'Assistente') return navItems.filter(([key]) => ['properties', 'clients'].includes(key));
    return navItems.filter(([key]) => !['users', 'backups'].includes(key) || currentUser?.role === 'Administrador');
  };
  const toast = message => {
    const el = document.getElementById('feedback');
    el.textContent = message; el.classList.add('visible');
    clearTimeout(feedbackTimer); feedbackTimer = setTimeout(() => el.classList.remove('visible'), 3100);
  };
  const select = (name, options, value = '', required = false) => `<select id="${esc(name)}" name="${esc(name)}" ${required ? 'required' : ''}>${options.map(o => `<option value="${esc(o)}" ${o === value ? 'selected' : ''}>${esc(o || 'Selecione')}</option>`).join('')}</select>`;
  const field = (label, name, value = '', options = {}) => {
    const { type = 'text', required = false, placeholder = '', className = '', readonly = false, min = '', step = '', list = '', help = '' } = options;
    const attrs = `${required ? 'required' : ''} ${readonly ? 'readonly' : ''} ${min !== '' ? `min="${min}"` : ''} ${step !== '' ? `step="${step}"` : ''} ${list ? `list="${list}"` : ''}`;
    const input = type === 'textarea'
      ? `<textarea id="${esc(name)}" name="${esc(name)}" placeholder="${esc(placeholder)}" ${attrs}>${esc(value)}</textarea>`
      : `<input id="${esc(name)}" type="${esc(type)}" name="${esc(name)}" value="${esc(value)}" placeholder="${esc(placeholder)}" ${attrs}>`;
    return `<div class="field ${className}"><label for="${esc(name)}">${esc(label)}${required ? ' *' : ''}</label>${input}${help ? `<small class="subtle">${esc(help)}</small>` : ''}</div>`;
  };
  const selectField = (label, name, options, value = '', required = false, className = '') => `<div class="field ${className}"><label for="${esc(name)}">${esc(label)}${required ? ' *' : ''}</label>${select(name, options, value, required)}</div>`;
  const button = (label, action, style = '', attrs = '') => `<button type="button" class="button ${style}" data-action="${esc(action)}" ${attrs}>${label}</button>`;
  const card = (title, body, actions = '') => `<section class="card"><header class="card-head"><div><h2>${esc(title)}</h2></div>${actions ? `<div class="card-head-actions">${actions}</div>` : ''}</header>${body}</section>`;
  const pageHeading = (title, section) => `<header class="page-heading"><h1>${esc(title)}</h1><div class="breadcrumb">SingleBroker&nbsp; / &nbsp;${esc(section)}</div></header>`;
  const actionsRow = content => `<div class="actions">${content}</div>`;
  const table = (headers, rows, emptyText = 'Nenhum registro encontrado.') => `<div class="table-wrap"><table><thead><tr>${headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.join('') : `<tr><td colspan="${headers.length}" class="empty-state">${esc(emptyText)}</td></tr>`}</tbody></table></div>`;
  const badge = status => {
    const cls = /ativo|concluída|concluído/i.test(status) ? 'green' : /cancel|vendido/i.test(status) ? 'red' : 'amber';
    return `<span class="tag ${cls}">${esc(status)}</span>`;
  };

  function render() {
    if (route === 'login' || route === 'setup') return renderAuth();
    if (!currentUser) { route = 'login'; return renderAuth(); }
    const labels = Object.fromEntries(navItems);
    const section = labels[route] || 'Imóveis';
    const renderer = {
      properties: renderProperties, propertyDetail: renderPropertyDetail, propertyForm: renderPropertyForm,
      clients: renderClients, clientForm: renderClientForm, agenda: renderAgenda, creatives: renderCreatives,
      profile: renderProfile, reports: renderReports, users: renderUsers, backups: renderBackups
    }[route];
    if (!renderer || currentUser.role === 'Assistente' && !['properties', 'clients'].includes(route)
      || (route === 'users' || route === 'backups') && currentUser.role !== 'Administrador') {
      route = 'properties'; return render();
    }
    app.innerHTML = `<div class="app-shell">${renderSidebar()}<main class="main-area">${pageHeading(routeTitle(), section)}${renderer()}</main></div>`;
    bindEvents();
  }

  function routeTitle() {
    return ({ properties: 'Imóveis', propertyDetail: `Imóvel ${propertyCode(selectedProperty)}`, propertyForm: selectedProperty ? 'Editar imóvel' : 'Novo imóvel', clients: 'Clientes', clientForm: selectedClient ? 'Editar cliente' : 'Cadastro de cliente', agenda: 'Minha agenda', creatives: 'Criativos e ficha do imóvel', profile: 'Minha página', reports: 'Relatórios', users: 'Usuários', backups: 'Backup e segurança' })[route] || 'Imóveis';
  }

  function renderAuth() {
    if (route === 'setup') {
      app.innerHTML = `<main class="login-page"><form class="login-card" id="setup-form"><div class="login-brand">${brandLogo('brand-logo')}</div><h1>Configuração inicial</h1><p class="subtle">Crie o primeiro usuário administrador para começar.</p>${field('Nome completo', 'name', '', { required: true })}${field('E-mail', 'email', '', { type: 'email', required: true })}${field('Senha', 'password', '', { type: 'password', required: true, min: 6, placeholder: 'Mínimo de 6 caracteres' })}${field('Confirmar senha', 'confirmPassword', '', { type: 'password', required: true, min: 6 })}<p class="subtle">O administrador poderá gerenciar usuários e configurações.</p><button class="button primary" type="submit">Criar administrador</button><button class="button ghost" type="button" data-action="login">Voltar ao login</button></form></main>`;
      document.getElementById('setup-form').addEventListener('submit', setupAdmin);
      bindEvents(); return;
    }
    app.innerHTML = `<main class="login-page"><form class="login-card" id="login-form"><div class="login-brand">${brandLogo('brand-logo')}</div><h1>Acesse sua conta</h1><p class="subtle">Entre para gerenciar seus imóveis e clientes.</p>${backendUnavailable ? '<p class="notice">Servidor indisponível. Inicie a aplicação web e confira a conexão com o MySQL.</p>' : ''}${field('E-mail', 'email', '', { type: 'email', required: true, placeholder: 'seu@email.com' })}${field('Senha', 'password', '', { type: 'password', required: true, placeholder: 'Sua senha' })}<button class="button primary" type="submit">Entrar</button><p class="login-helper">Para redefinir uma senha, solicite ao administrador.</p>${setupAvailable ? `<button class="button ghost" type="button" data-action="setup">Configurar primeiro acesso</button>` : ''}<p class="login-helper">Acesso protegido • SingleBroker</p></form></main>`;
    document.getElementById('login-form').addEventListener('submit', login);
    bindEvents();
  }

  function renderSidebar() {
    const visible = navFor(route);
    return `<aside class="sidebar"><div class="brand">${brandLogo('brand-logo')}</div><nav class="nav-list" aria-label="Navegação principal">${visible.map(([key, label]) => `<button class="nav-link ${route === key || (key === 'properties' && ['propertyDetail', 'propertyForm'].includes(route)) || (key === 'clients' && route === 'clientForm') ? 'active' : ''}" data-route="${key}">${esc(label)}</button>`).join('')}</nav><footer class="sidebar-footer"><strong>${esc(currentUser.name)}</strong><span>${esc(currentUser.role)}</span><button data-action="logout">Sair</button></footer></aside>`;
  }

  async function login(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email') || '').trim().toLowerCase();
    const password = String(form.get('password') || '');
    try {
      currentUser = await apiRequest('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
      setupAvailable = false;
      await loadCoreData();
      route = 'properties'; render();
    } catch (error) { toast(error.message); }
  }

  async function setupAdmin(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    if (values.password.length < 6) return toast('A senha deve ter pelo menos 6 caracteres.');
    if (values.password !== values.confirmPassword) return toast('As senhas não conferem.');
    try {
      currentUser = await apiRequest('/api/auth/setup', { method: 'POST', body: JSON.stringify({ name: values.name.trim(), email: values.email.trim(), password: values.password }) });
      setupAvailable = false;
      await loadCoreData();
      route = 'properties'; render(); toast('Administrador criado no sistema.');
    } catch (error) { toast(error.message); }
  }

  async function logout() {
    try { await apiRequest('/api/auth/logout', { method: 'POST' }); } catch (error) { /* A sessão do servidor já pode ter expirado. */ }
    currentUser = null; route = 'login'; reportResult=null; reportFilters={type:'Imóveis cadastrados',from:'',to:'',user:'Todos',status:'Todos'}; render();
  }

  async function refreshCoreData() {
    try { await loadCoreData(); render(); }
    catch (error) { toast(error.message); }
  }

  async function deleteProperty(id) {
    try {
      await apiRequest(`/api/properties/${encodeURIComponent(id)}`, { method: 'DELETE' });
      data.properties = data.properties.filter(item => item.id !== id);
      render(); toast('Imóvel excluído.');
    } catch (error) { displayBackendError(error); }
  }

  async function deleteClient(id) {
    try {
      await apiRequest(`/api/clients/${encodeURIComponent(id)}`, { method: 'DELETE' });
      data.clients = data.clients.filter(item => item.id !== id);
      render(); toast('Cliente excluído.');
    } catch (error) { displayBackendError(error); }
  }

  async function deleteActivity(id) {
    try {
      await apiRequest(`/api/activities/${encodeURIComponent(id)}`, { method: 'DELETE' });
      data.activities = data.activities.filter(item => item.id !== id);
      render(); toast('Atividade excluída.');
    } catch (error) { displayBackendError(error); }
  }

  async function createBackup() {
    try {
      const backup = await apiRequest('/api/backups', { method: 'POST' });
      data.backups.unshift(backup); render(); toast(`Backup criado: ${backup.filename}`);
    } catch (error) { displayBackendError(error); }
  }

  async function uploadAttachments(propertyId, kind, files) {
    const selected = Array.from(files || []);
    if (!selected.length) return;
    const form = new FormData();
    selected.forEach(file => form.append('files', file));
    await apiRequest(`/api/properties/${encodeURIComponent(propertyId)}/attachments/${kind}`, { method: 'POST', body: form });
  }

  function displayBackendError(error) {
    if (error?.message) toast(error.message);
    else toast('Não foi possível salvar os dados no servidor.');
  }

  function renderProperties() {
    const cities = [...new Set(data.properties.map(p => p.city).filter(Boolean))];
    const districts = [...new Set(data.properties.map(p => p.district).filter(Boolean))];
    return `${card('Filtros de busca', `<form id="property-search" class="filters">${selectField('Status', 'status', ['Todos', 'Ativo', 'Em negociação', 'Vendido', 'Alugado', 'Inativo'], 'Todos')}${selectField('Transação', 'transaction', ['Todas', 'Venda', 'Aluguel', 'Locação', 'Venda e Locação'], 'Todas')}${selectField('Tipo', 'type', ['Todos', 'Apartamento', 'Casa', 'Terreno', 'Comercial', 'Sala Comercial', 'Loja', 'Rural', 'Outro'], 'Todos')}${selectField('Cidade', 'city', ['Todas', ...cities], 'Todas')}${selectField('Bairro', 'district', ['Todos', ...districts], 'Todos')}${field('Valor mínimo (R$)', 'min', '', { type: 'number', min: '0' })}${field('Valor máximo (R$)', 'max', '', { type: 'number', min: '0' })}${field('Código do imóvel', 'code', '', { placeholder: 'Ex.: SB-001' })}${actionsRow(`<button class="button" type="reset">Limpar</button><button class="button primary" type="submit">Buscar</button>`)}</form>`)}${card('Imóveis cadastrados', `<div class="results-bar"><span class="subtle" id="property-count"></span>${button('Novo imóvel', 'new-property', 'primary')}</div><div id="property-table"></div>`)}`;
  }

  function propertyRows(filters = {}) {
    const filtered = data.properties.filter(p => {
      const min = Number(filters.min || 0), max = Number(filters.max || Infinity);
      return (!filters.status || filters.status === 'Todos' || p.status === filters.status)
        && (!filters.transaction || filters.transaction === 'Todas' || p.transaction === filters.transaction)
        && (!filters.type || filters.type === 'Todos' || p.type === filters.type)
        && (!filters.city || filters.city === 'Todas' || p.city === filters.city)
        && (!filters.district || filters.district === 'Todos' || p.district === filters.district)
        && (!filters.code || p.code.toLowerCase().includes(filters.code.toLowerCase()))
        && Number(p.price) >= min && Number(p.price) <= max;
    });
    document.getElementById('property-count').textContent = `Resultados encontrados: ${filtered.length}`;
    document.getElementById('property-table').innerHTML = table(['Código', 'Status', 'Transação', 'Tipo', 'Cidade / Bairro', 'Valor', 'Ações'], filtered.map(p => `<tr><td><strong>${esc(p.code)}</strong></td><td>${badge(p.status)}</td><td>${esc(p.transaction)}</td><td>${esc(p.type)}</td><td>${esc(p.city)} • ${esc(p.district)}</td><td>${money(p.price, p.transaction)}</td><td><div class="table-actions"><button class="button small" data-action="property-detail" data-id="${esc(p.id)}">Abrir</button><button class="button small" data-action="edit-property" data-id="${esc(p.id)}">Editar</button>${currentUser?.role==='Assistente'?'':`<button class="button small danger" data-action="delete-property" data-id="${esc(p.id)}">Excluir</button>`}</div></td></tr>`));
  }

  function renderPropertyDetail() {
    const p = byId(data.properties, selectedProperty);
    if (!p) { route = 'properties'; return renderProperties(); }
    const photos = p.photoAttachments || [];
    const documents = p.documentAttachments || [];
    const photoGallery = photos.length
      ? `<div class="property-photo-gallery">${photos.map(photo=>`<a class="property-photo-item" href="${esc(photo.url)}" target="_blank" rel="noopener"><img src="${esc(photo.url)}" alt="${esc(photo.name)}"><span>${esc(photo.name)}</span></a>`).join('')}</div>`
      : '<div class="photo-placeholder">Nenhuma foto cadastrada.</div>';
    const documentList = documents.length
      ? `<ul class="attachment-list">${documents.map(document=>`<li><span>${esc(document.name)}</span><a class="button small" href="${esc(document.url)}">Baixar</a></li>`).join('')}</ul>`
      : '<p class="subtle">Nenhum documento anexado.</p>';
    const details = [
      ['Código', p.code], ['Tipo', p.type], ['Transação', p.transaction], ['Status', p.status], ['CEP', p.zip], ['Endereço', `${p.street}, ${p.number} ${p.complement || ''}`], ['Bairro', p.district], ['Cidade / UF', `${p.city} / ${p.state}`], ['Proprietário', clientName(p.owner)], ['Responsável', p.responsible], ['Data de entrada', dateBR(p.entryDate)], ['Validade do contrato', dateBR(p.expiry)], ['Valor', money(p.price, p.transaction)], ['Condomínio', money(p.condo)], ['IPTU (parcela)', money(p.iptu)], ['Área total', p.totalArea ? `${p.totalArea} m²` : '—'], ['Área privativa', p.privateArea ? `${p.privateArea} m²` : '—'], ['Área do lote', p.landArea ? `${p.landArea} m²` : '—'], ['Dormitórios / suítes', `${p.bedrooms || 0} / ${p.suites || 0}`], ['Salas / banheiros', `${p.rooms || 0} / ${p.bathrooms || 0}`], ['Garagens', `${p.garage || 0} • ${p.garageId || 'sem identificação'}`]
    ];
    return `${card(`${esc(p.type)} • ${esc(p.transaction)} • ${esc(p.code)}`, `<div class="property-grid"><div>${photoGallery}${p.video ? `<p><a href="${esc(p.video)}" target="_blank" rel="noopener">Abrir vídeo do imóvel</a></p>` : ''}</div><div><div class="results-bar">${badge(p.status)}</div><div class="price">${money(p.price, p.transaction)}</div><p class="subtle">${p.bedrooms || 0} dormitórios&nbsp; • &nbsp;${p.bathrooms || 0} banheiros&nbsp; • &nbsp;${p.garage || 0} vagas&nbsp; • &nbsp;${p.privateArea || p.totalArea || 0} m²</p><h3>Apresentação</h3><p>${esc(p.presentation || 'Sem apresentação cadastrada.')}</p><h3>Negociação</h3><p>${esc(p.negotiation || 'Sem observações de negociação.')}</p>${p.amenities?.length ? `<p class="subtle">Características: ${p.amenities.map(esc).join(' • ')}</p>` : ''}</div></div><h3 class="section-title">Documentos anexados</h3>${documentList}<h3 class="section-title">Dados completos</h3><div class="detail-list">${details.map(([k,v]) => `<div class="detail-item"><span>${esc(k)}</span><strong>${esc(v || '—')}</strong></div>`).join('')}</div>${actionsRow(`${button('Voltar à lista', 'go-properties')}${button('Gerar ficha PDF', 'property-pdf')}${button('Editar imóvel', 'edit-property', 'primary')}`)}`)}`;
  }

  function renderPropertyForm() {
    const p = window.propertyDraft || (selectedProperty ? byId(data.properties, selectedProperty) : {});
    const clientOptions = data.clients.map(c => `<option value="${esc(c.id)}" ${p.owner === c.id ? 'selected' : ''}>${esc(c.name)} — ${esc(c.document)}</option>`).join('');
    const control = (label, name, value, options) => field(label, name, value ?? '', options);
    const selectControl = (label, name, options, value) => selectField(label, name, options, value || '', true);
    return card(selectedProperty ? 'Editar imóvel' : 'Cadastro do imóvel', `<form id="property-form" class="form-grid">
      <h3 class="section-title span-4">1. Identificação e negociação</h3>
      ${control('Código', 'code', p.code || nextPropertyCode(), { readonly: true })}
      ${selectControl('Tipo', 'type', ['Apartamento', 'Casa', 'Terreno', 'Comercial', 'Sala Comercial', 'Loja', 'Rural', 'Outro'], p.type)}
      ${selectControl('Transação', 'transaction', ['Venda', 'Aluguel', 'Locação', 'Venda e Locação'], p.transaction)}
      ${selectControl('Status', 'status', ['Ativo', 'Em negociação', 'Vendido', 'Alugado', 'Inativo'], p.status || 'Ativo')}
      ${control('Data de entrada', 'entryDate', p.entryDate || todayISO(), { type: 'date', required: true })}
      ${control('Validade do contrato', 'expiry', p.expiry || '', { type: 'date' })}
      ${control('Responsável', 'responsible', p.responsible || currentUser.name, { required: true })}
      ${control('Valor (R$)', 'price', p.price ?? '', { type: 'number', min: '0', step: '0.01', required: true })}

      <h3 class="section-title span-4">2. Endereço</h3>
      ${control('CEP', 'zip', p.zip || '', { placeholder: '00000-000' })}
      ${control('Endereço', 'street', p.street || '', { required: true, className: 'span-2' })}
      ${control('Número', 'number', p.number || '', { required: true })}
      ${control('Complemento', 'complement', p.complement || '')}
      ${control('Bairro', 'district', p.district || '', { required: true })}
      ${control('Cidade', 'city', p.city || '', { required: true })}
      ${control('Estado (UF)', 'state', p.state || '', { required: true, placeholder: 'SP' })}

      <h3 class="section-title span-4">3. Características</h3>
      ${control('Dormitórios', 'bedrooms', p.bedrooms ?? 0, { type: 'number', min: '0' })}
      ${control('Suítes', 'suites', p.suites ?? 0, { type: 'number', min: '0' })}
      ${control('Salas', 'rooms', p.rooms ?? 0, { type: 'number', min: '0' })}
      ${control('Banheiros', 'bathrooms', p.bathrooms ?? 0, { type: 'number', min: '0' })}
      ${control('Vagas de garagem', 'garage', p.garage ?? 0, { type: 'number', min: '0' })}
      ${control('Identificação da garagem', 'garageId', p.garageId || '')}
      ${control('Área total (m²)', 'totalArea', p.totalArea ?? '', { type: 'number', min: '0', step: '0.01' })}
      ${control('Área privativa (m²)', 'privateArea', p.privateArea ?? '', { type: 'number', min: '0', step: '0.01' })}
      ${control('Área do lote (m²)', 'landArea', p.landArea ?? '', { type: 'number', min: '0', step: '0.01' })}
      ${control('Lavanderia', 'laundry', p.laundry ?? 0, { type: 'number', min: '0' })}
      ${control('Sacadas', 'balcony', p.balcony ?? 0, { type: 'number', min: '0' })}
      ${control('Valor do condomínio (R$)', 'condo', p.condo ?? '', { type: 'number', min: '0', step: '0.01' })}
      ${control('Valor do IPTU (parcela)', 'iptu', p.iptu ?? '', { type: 'number', min: '0', step: '0.01' })}

      <h3 class="section-title span-4">4. Proprietário e divulgação</h3>
      <div class="field span-2"><label for="owner">Proprietário *</label><select id="owner" name="owner" required><option value="">Selecione um cliente</option>${clientOptions}</select><button class="button small" type="button" data-action="new-client-from-property">Cadastrar cliente</button></div>
      ${control('Link do vídeo (YouTube)', 'video', p.video || '', { type: 'url', placeholder: 'https://www.youtube.com/...' , className: 'span-2' })}
      ${control('Apresentação', 'presentation', p.presentation || '', { type: 'textarea', className: 'span-2', placeholder: 'Apresente o imóvel para os interessados.' })}
      ${control('Negociação e observações', 'negotiation', p.negotiation || '', { type: 'textarea', className: 'span-2' })}
      <div class="field span-4"><label>Características adicionais</label><div class="check-list">${['Pátio','Piscina','Varanda','Gradeado','Murado','Alarme','Quiosque','Portão eletrônico','Elevador','Portaria','Porteiro','Playground','Salão de festas','Brinquedoteca','Quadra esportiva','Churrasqueira','Lavanderia','Academia','Espaço PET','Coworking','Câmeras'].map(item => `<label><input type="checkbox" name="amenities" value="${esc(item)}" ${(p.amenities || []).includes(item) ? 'checked' : ''}>${esc(item)}</label>`).join('')}</div></div>
      <div class="field span-2"><label for="photos">Fotos (até 5 MB por arquivo)</label><input id="photos" type="file" name="photos" accept="image/*" multiple><small class="subtle">As fotos ficam disponíveis nos detalhes e na ficha do imóvel.</small></div>
      <div class="field span-2"><label for="documents">Documentos (até 5 MB por arquivo)</label><input id="documents" type="file" name="documents" multiple><small class="subtle">Os arquivos serão enviados ao servidor e protegidos no banco de dados.</small></div>
      <div class="span-4 actions"><button class="button" type="button" data-action="cancel-property">Cancelar</button><button class="button primary" type="submit">Salvar imóvel</button></div>
    </form>`);
  }

  function renderClients() {
    const search = (window.clientQuery || '').toLowerCase();
    const rows = data.clients.filter(c => [c.name, c.document, c.email, c.phone, c.mobile].join(' ').toLowerCase().includes(search)
      && (!window.clientPerson || window.clientPerson === 'Todos' || (window.clientPerson === 'Pessoa física' ? c.person === 'PF' : c.person === 'PJ')));
    const body = `<div class="results-bar"><span class="subtle">${rows.length} cliente(s) cadastrado(s)</span>${button('Novo cliente', 'new-client', 'primary')}</div>${table(['Nome / Razão social','Pessoa','CPF / CNPJ','Telefone','E-mail','Papéis','Ações'], rows.map(c => `<tr><td><strong>${esc(c.name)}</strong></td><td>${c.person === 'PJ' ? 'Jurídica' : 'Física'}</td><td>${esc(c.document)}</td><td>${esc(c.phone || c.mobile || '—')}</td><td>${esc(c.email || '—')}</td><td>${esc((c.roles || []).join(', ') || '—')}</td><td><div class="table-actions"><button class="button small" data-action="edit-client" data-id="${esc(c.id)}">Editar</button><button class="button small" data-action="client-detail" data-id="${esc(c.id)}">Detalhes</button>${currentUser?.role==='Assistente'?'':`<button class="button small danger" data-action="delete-client" data-id="${esc(c.id)}">Excluir</button>`}</div></td></tr>`))}`;
    return `${card('Pesquisa de clientes', `<form id="client-search" class="filters"><div class="field span-3"><label for="client-query">Nome, e-mail, CPF/CNPJ ou telefone</label><input name="query" id="client-query" value="${esc(window.clientQuery || '')}" placeholder="Digite para pesquisar"></div>${selectField('Tipo de pessoa', 'person', ['Todos','Pessoa física','Pessoa jurídica'], window.clientPerson || 'Todos')}${actionsRow(`<button type="reset" class="button">Limpar</button><button type="submit" class="button primary">Buscar</button>`)}</form>`)}${card('Clientes cadastrados', body)}`;
  }

  function renderClientForm() {
    const c = selectedClient ? byId(data.clients, selectedClient) : {};
    const isPJ = c.person === 'PJ';
    const roles = ['Proprietário', 'Comprador', 'Inquilino', 'Vendedor', 'Locador'];
    return card(selectedClient ? 'Editar cliente' : 'Cadastro de cliente', `<form id="client-form" class="form-grid">
      ${selectField('Tipo de pessoa','person',['Pessoa física','Pessoa jurídica'],isPJ?'Pessoa jurídica':'Pessoa física',true)}
      ${field(isPJ?'Razão social':'Nome completo','name',c.name||'',{required:true,className:'span-2'})}
      ${field(isPJ?'CNPJ':'CPF','document',c.document||'',{required:true,placeholder:isPJ?'00.000.000/0001-00':'000.000.000-00'})}
      <div class="span-4"><h3 class="section-title">${isPJ?'Dados da empresa':'Dados pessoais'}</h3></div>
      ${isPJ?field('Nome do responsável','responsible',c.responsible||''):field('RG','rg',c.rg||'')}
      ${isPJ?field('Inscrição estadual','stateRegistration',c.stateRegistration||''):field('Data de nascimento','birth',c.birth||'',{type:'date'})}
      ${field('E-mail','email',c.email||'',{type:'email'})}
      ${field('Telefone','phone',c.phone||'',{type:'tel'})}
      ${field('Celular / WhatsApp','mobile',c.mobile||'',{type:'tel'})}
      <div class="span-4"><h3 class="section-title">Endereço</h3></div>
      ${field('CEP','zip',c.zip||'',{placeholder:'00000-000'})}
      ${field('Rua','street',c.street||'',{className:'span-2'})}
      ${field('Número','number',c.number||'')}
      ${field('Complemento','complement',c.complement||'')}
      ${field('Bairro','district',c.district||'')}
      ${field('Cidade','city',c.city||'')}
      ${field('Estado (UF)','state',c.state||'',{placeholder:'SP'})}
      <div class="field span-4"><label>Relação do cliente com os imóveis</label><div class="check-list">${roles.map(r=>`<label><input type="checkbox" name="roles" value="${esc(r)}" ${(c.roles||[]).includes(r)?'checked':''}>${esc(r)}</label>`).join('')}</div><small class="subtle">Um cliente pode ter mais de um papel.</small></div>
      ${field('Observações','notes',c.notes||'',{type:'textarea',className:'span-4'})}
      <div class="span-4 actions"><button type="button" class="button" data-action="cancel-client">Cancelar</button><button type="submit" class="button primary">Salvar cliente</button></div>
    </form>`);
  }

  function renderAgenda() {
    const year = calendarDate.getFullYear(), month = calendarDate.getMonth();
    const monthName = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(calendarDate);
    const first = new Date(year, month, 1); const start = (first.getDay() + 6) % 7;
    const days = new Date(year, month + 1, 0).getDate(); const prevDays = new Date(year, month, 0).getDate();
    let cells = '';
    for (let i = 0; i < 42; i++) {
      const dayNumber = i - start + 1;
      const date = dayNumber < 1 ? new Date(year, month - 1, prevDays + dayNumber) : dayNumber > days ? new Date(year, month + 1, dayNumber - days) : new Date(year, month, dayNumber);
      const iso = `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
      const outside = date.getMonth() !== month;
      const events = data.activities.filter(a => a.date === iso);
      cells += `<div class="calendar-day ${outside?'outside':''} ${iso===todayISO()?'today':''}" data-action="new-activity-date" data-date="${iso}" role="button" tabindex="0"><div class="calendar-date">${date.getDate()}</div>${events.slice(0,2).map(e=>`<span class="calendar-event" data-action="edit-activity" data-id="${esc(e.id)}" title="Editar: ${esc(e.title)}">${esc(e.time)} • ${esc(e.title)}</span>`).join('')}${events.length>2?`<span class="subtle">+${events.length-2} mais</span>`:''}</div>`;
    }
    const activityRows = [...data.activities].sort((a,b)=>`${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`)).map(a=>`<tr><td>${dateBR(a.date)}</td><td>${esc(a.time)}</td><td>${esc(a.type)}</td><td><strong>${esc(a.title)}</strong></td><td>${esc(clientName(a.clientId))}</td><td>${esc(propertyCode(a.propertyId))}</td><td>${badge(a.status)}</td><td><div class="table-actions"><button class="button small" data-action="edit-activity" data-id="${esc(a.id)}">Editar</button><button class="button small danger" data-action="delete-activity" data-id="${esc(a.id)}">Excluir</button></div></td></tr>`);
    return `${card('Agenda de atividades', `<div class="calendar-toolbar"><div class="card-head-actions">${button('‹ Mês anterior','prev-month')}${button('Hoje','current-month')}${button('Próximo mês ›','next-month')}</div><h2>${esc(monthName)}</h2>${button('Nova atividade','new-activity','primary')}</div><div class="calendar-grid">${['Segunda','Terça','Quarta','Quinta','Sexta','Sábado','Domingo'].map(d=>`<div class="calendar-day-name">${d}</div>`).join('')}${cells}</div><p class="subtle">Selecione um dia para criar uma atividade. As atividades são gravadas no servidor.</p>`)}${card('Atividades cadastradas',table(['Data','Horário','Tipo','Descrição','Cliente','Imóvel','Status','Ações'],activityRows,'Ainda não há atividades.'))}`;
  }

  function renderCreatives() {
    const p = byId(data.properties, window.creativeProperty || data.properties[0]?.id);
    const generated = window.creativeText || (p ? creativeCopy(p) : 'Selecione um imóvel para criar o texto de divulgação.');
    return `${card('Texto para divulgação', `<div class="form-grid"><div class="field span-2"><label for="creative-type">Tipo de criativo</label><select id="creative-type"><option>Anúncio para portal</option><option>Publicação para redes sociais</option><option>Mensagem para cliente</option></select></div><div class="field span-2"><label for="creative-property">Selecione o imóvel</label><select id="creative-property">${data.properties.map(item=>`<option value="${esc(item.id)}" ${p?.id===item.id?'selected':''}>${esc(item.code)} • ${esc(item.type)} • ${esc(item.city)}</option>`).join('')}</select></div></div><div class="field" style="margin-top:16px"><label for="creative-output">Texto gerado — você pode editar antes de copiar</label><textarea id="creative-output" rows="7">${esc(generated)}</textarea></div>${actionsRow(`${button('Gerar criativo','generate-creative')}${button('Copiar texto','copy-creative')}${button('Compartilhar texto no WhatsApp','whatsapp-creative')}${button('Exportar texto em PDF','creative-pdf','primary')}`)}`)}${card('Ficha do imóvel em PDF', `<p class="subtle">Gere uma ficha com as informações do imóvel e os contatos do corretor. A janela de impressão do navegador permite salvar como PDF.</p><div class="form-grid"><div class="field span-2"><label for="sheet-property">Imóvel para a ficha</label><select id="sheet-property">${data.properties.map(item=>`<option value="${esc(item.id)}" ${p?.id===item.id?'selected':''}>${esc(item.code)} • ${esc(item.type)} • ${esc(item.city)}</option>`).join('')}</select></div></div><div id="sheet-preview">${p ? previewSheet(p) : '<div class="empty-state">Cadastre um imóvel para gerar a ficha.</div>'}</div>${actionsRow(button('Gerar / imprimir ficha PDF','property-pdf','primary'))}`)}`;
  }

  function creativeCopy(p, format = 'Anúncio para portal') {
    const location = [p.district,p.city,p.state].filter(Boolean).join(', ');
    const intro = `${p.type} para ${p.transaction.toLowerCase()} em ${location}.`;
    const facts = `${p.bedrooms||0} dormitório(s), ${p.bathrooms||0} banheiro(s), ${p.garage||0} vaga(s) e ${p.privateArea||p.totalArea||0} m². Valor: ${money(p.price,p.transaction)}.`;
    if(format==='Publicação para redes sociais')return `🏡 ${intro}\n${p.presentation||'Uma ótima oportunidade para você!'}\n${facts}\nFale comigo e agende uma visita.\n#imoveis #singlebroker #imobiliaria`;
    if(format==='Mensagem para cliente')return `Olá! Separei uma oportunidade que combina com sua busca:\n\n${intro}\n${p.presentation||''}\n${facts}\n\nSe quiser, posso agendar uma visita.`;
    return `${intro}\n\n${p.presentation || 'Conheça este imóvel e aproveite esta oportunidade.'}\n\n${facts}\n\nEntre em contato para agendar uma visita.`;
  }

  function previewSheet(p) {
    const cover=p.photoAttachments?.[0];
    return `<article class="preview-sheet print-sheet"><div class="preview-brand">${brandLogo('preview-logo')}<span>FICHA DO IMÓVEL</span></div><div class="preview-image">${cover?`<img src="${esc(cover.url)}" alt="${esc(cover.name)}">`:'Sem foto cadastrada'}</div><h2>${esc(p.type)} para ${esc(p.transaction.toLowerCase())}</h2><p>${esc(p.street)}, ${esc(p.number)} • ${esc(p.district)} • ${esc(p.city)} / ${esc(p.state)}</p><div class="preview-price">${money(p.price,p.transaction)}</div><p>${p.bedrooms||0} dormitórios • ${p.bathrooms||0} banheiros • ${p.garage||0} vagas • ${p.privateArea||p.totalArea||0} m²</p><p>${esc(p.presentation||'')}</p><hr><p><strong>${esc(data.profile.name)}</strong> • ${esc(data.profile.title||data.profile.role||'Corretor de imóveis')}<br>${esc(data.profile.phone)} • ${esc(data.profile.email)}${data.profile.creci?` • CRECI ${esc(data.profile.creci)}`:''}</p></article>`;
  }

  function renderProfile() {
    const p = data.profile;
    return card('Perfil profissional', `<p class="subtle">Esses dados aparecem na ficha de divulgação e na página profissional.</p><form id="profile-form" class="form-grid"><div class="field"><label>Foto do perfil</label>${p.photoUrl?`<img src="${esc(p.photoUrl)}" alt="Foto do perfil" style="width:110px;height:110px;object-fit:cover;border-radius:50%">`:`<div class="photo-placeholder" style="min-height:110px">${esc(p.photoName||'Sua foto')}</div>`}<input type="file" name="photo" accept="image/*"></div>${field('Nome profissional','name',p.name,{required:true,className:'span-2'})}${field('Cargo','role',p.role)}${field('Título profissional','title',p.title,{className:'span-2'})}${field('CRECI','creci',p.creci)}${field('Breve descrição','description',p.description,{type:'textarea',className:'span-2'})}${field('Bibliografia','biography',p.biography,{type:'textarea',className:'span-2'})}${field('Telefone','phone',p.phone,{type:'tel'})}${field('E-mail','email',p.email,{type:'email'})}${field('Instagram','instagram',p.instagram,{placeholder:'@seuusuario'})}<div class="span-4 actions"><button type="button" class="button" data-action="profile-preview">Visualizar página</button><button type="submit" class="button primary">Salvar alterações</button></div></form>`);
  }

  function renderReports() {
    const counts = { clients: data.clients.length, properties: data.properties.length, active: data.properties.filter(p=>p.status==='Ativo').length, sold: data.properties.filter(p=>p.status==='Vendido').length };
    const reportTypes = ['Imóveis cadastrados','Imóveis vendidos','Imóveis vendidos nos últimos 30 dias','Imóveis adicionados nos últimos 30 dias','Imóveis ativos','Meus proprietários','Meus clientes'];
    const currentUserId = `u${currentUser.id}`;
    if (currentUser.role !== 'Administrador') reportFilters.user = currentUserId;
    const userOptions = currentUser.role === 'Administrador'
      ? [{ id: 'Todos', name: 'Todos os usuários' }, ...data.users.map(user => ({ id: user.id, name: user.name }))]
      : [{ id: currentUserId, name: currentUser.name }];
    const isClientReport = ['Meus proprietários','Meus clientes'].includes(reportFilters.type);
    const isMyReport = reportFilters.type.startsWith('Meus');
    const isSoldReport = reportFilters.type.startsWith('Imóveis vendidos');
    const userSelect = isMyReport ? '' : `<div class="field"><label for="report-user">Cadastrado por</label><select id="report-user" name="user">${userOptions.map(user=>`<option value="${esc(user.id)}" ${reportFilters.user===user.id?'selected':''}>${esc(user.name)}</option>`).join('')}</select></div>`;
    const resultBody = reportResult
      ? `<div class="results-bar"><span class="subtle">${reportResult.rows.length} registro(s) • Gerado em ${dateTimeBR(reportResult.generatedAt)}</span></div>${reportTable(reportResult.rows,reportResult.type)}`
      : '<div class="empty-state">Selecione os parâmetros e clique em “Gerar relatório”.</div>';
    return `${card('Parâmetros do relatório', `<form id="report-form" class="filters">${selectField('Tipo de relatório','type',reportTypes,reportFilters.type,true)}${field('Data inicial','from',reportFilters.from,{type:'date'})}${field('Data final','to',reportFilters.to,{type:'date'})}${userSelect}${!isClientReport&&!isSoldReport?selectField('Status do imóvel','status',['Todos','Ativo','Em negociação','Vendido','Alugado','Inativo'],reportFilters.status):''}<p class="subtle span-4">O período considera a data de venda nos relatórios de vendidos e a data de cadastro nos demais relatórios. Os relatórios “Meus” usam o usuário conectado.</p>${actionsRow(`<button type="reset" class="button">Limpar</button><button type="submit" class="button primary">Gerar relatório</button>`)}</form>`)}${card('Relatórios rápidos', `<div class="quick-grid">${['Imóveis vendidos nos últimos 30 dias','Imóveis adicionados nos últimos 30 dias','Imóveis ativos','Meus proprietários','Meus clientes'].map(text=>`<button class="quick-button" data-action="quick-report" data-report="${esc(text)}"><strong>${esc(text)}</strong><span>Gerar relatório</span></button>`).join('')}</div>`)}${card('Resumo do portfólio', `<div class="metric-grid">${[['Total de clientes',counts.clients],['Total de imóveis',counts.properties],['Ativos',counts.active],['Vendidos',counts.sold]].map(([label,value])=>`<div class="metric"><span>${esc(label)}</span><strong>${value}</strong></div>`).join('')}</div>`)}${card('Resultado detalhado', `<div id="report-results">${resultBody}</div>${actionsRow(button('Exportar PDF','report-pdf','primary',reportResult?'':'disabled'))}`)}`;
  }

  function reportTable(rows, type) {
    const clientReport = ['Meus proprietários','Meus clientes'].includes(type);
    if (clientReport) {
      const dateHeader=type==='Meus proprietários'?'Cadastro do imóvel':'Cadastro do cliente';
      const body = rows.map(client=>`<tr><td>${dateBR(type==='Meus proprietários'?client.reportDate:client.registrationDate)}</td><td><strong>${esc(client.name)}</strong></td><td>${client.person==='PJ'?'Jurídica':'Física'}</td><td>${esc(client.document||'—')}</td><td>${esc(client.phone||client.mobile||'—')}</td><td>${esc(client.email||'—')}</td><td>${esc(client.creatorName||'—')}</td><td>${esc((client.roles||[]).join(', ')||'—')}</td></tr>`);
      return table([dateHeader,'Nome / Razão social','Pessoa','CPF / CNPJ','Telefone','E-mail','Cadastrado por','Relação'],body,'Nenhum cliente corresponde aos filtros selecionados.');
    }
    const soldReport = type.startsWith('Imóveis vendidos');
    const body = rows.map(property=>`<tr><td>${dateBR(soldReport?property.saleDate:(property.registrationDate||property.entryDate))}</td><td><strong>${esc(property.code)}</strong></td><td>${esc(property.type)}</td><td>${esc(property.transaction)}</td><td>${esc(property.city)} • ${esc(property.district)}</td><td>${esc(clientName(property.owner))}</td><td>${esc(property.responsible||'—')}</td><td>${esc(property.creatorName||'—')}</td><td>${badge(property.status)}</td><td>${money(property.price,property.transaction)}</td></tr>`);
    return table([soldReport?'Data da venda':'Data do cadastro','Código','Tipo','Transação','Cidade / Bairro','Proprietário','Responsável','Cadastrado por','Status','Valor'],body,'Nenhum imóvel corresponde aos filtros selecionados.');
  }

  function reportFilter(filters) {
    const { type, from, to, status, user } = filters;
    if (from && to && from > to) throw new Error('A data inicial deve ser anterior ou igual à data final.');
    const currentUserId = `u${currentUser.id}`;
    const selectedUser = type.startsWith('Meus') ? currentUserId
      : currentUser.role === 'Administrador' ? user : currentUserId;
    const inPeriod = date => {
      if (from && (!date || date < from)) return false;
      if (to && (!date || date > to)) return false;
      return true;
    };
    const byUser = record => selectedUser === 'Todos' || record.creatorId === selectedUser;
    const createdDate = record => record.registrationDate || record.entryDate || '';
    const cutoff = new Date(); cutoff.setHours(0,0,0,0); cutoff.setDate(cutoff.getDate()-30);
    const cutoffISO = `${cutoff.getFullYear()}-${String(cutoff.getMonth()+1).padStart(2,'0')}-${String(cutoff.getDate()).padStart(2,'0')}`;
    const propertyMatches = property => {
      if (!byUser(property)) return false;
      if (type === 'Imóveis ativos' && property.status !== 'Ativo') return false;
      if (type.startsWith('Imóveis vendidos') && property.status !== 'Vendido') return false;
      if (status && status !== 'Todos' && property.status !== status) return false;
      const date = type.startsWith('Imóveis vendidos') ? property.saleDate : createdDate(property);
      if (!inPeriod(date)) return false;
      if (type === 'Imóveis adicionados nos últimos 30 dias' && (!property.registrationDate || property.registrationDate < cutoffISO)) return false;
      if (type === 'Imóveis vendidos nos últimos 30 dias' && (!property.saleDate || property.saleDate < cutoffISO)) return false;
      return true;
    };
    if (type === 'Meus clientes') {
      return data.clients.filter(client=>byUser(client)&&inPeriod(client.registrationDate));
    }
    if (type === 'Meus proprietários') {
      const ownerDates = new Map();
      for(const property of data.properties.filter(propertyMatches)) {
        if(!property.owner)continue;
        const date=createdDate(property);
        if(!ownerDates.has(property.owner)||date>ownerDates.get(property.owner))ownerDates.set(property.owner,date);
      }
      return data.clients.filter(client=>ownerDates.has(client.id)).map(client=>({...client,reportDate:ownerDates.get(client.id)}));
    }
    return data.properties.filter(propertyMatches);
  }

  function dateTimeBR(value) {
    return new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short'}).format(value instanceof Date?value:new Date(value));
  }

  function renderUsers() {
    const rows = data.users.map(u=>`<tr><td><strong>${esc(u.name)}</strong></td><td>${esc(u.email)}</td><td>${esc(u.role)}</td><td>${badge(u.status)}</td><td>${esc(u.lastAccess||'—')}</td><td><div class="table-actions"><button class="button small" data-action="edit-user" data-id="${esc(u.id)}">Editar</button><button class="button small" data-action="reset-password" data-id="${esc(u.id)}">Redefinir senha</button>${u.status==='Inativo'?`<button class="button small danger" data-action="delete-user" data-id="${esc(u.id)}">Excluir</button>`:''}</div></td></tr>`);
    return `${card('Usuários do sistema', `<div class="results-bar"><span class="subtle">Gerencie as contas e permissões de acesso.</span>${button('Novo usuário','new-user','primary')}</div>${table(['Nome','E-mail','Perfil','Status','Último acesso','Ações'],rows,'Ainda não há usuários cadastrados.')}`)}${card('Perfis de acesso', `<div class="detail-list"><div class="detail-item"><span>Administrador</span><strong>Acesso completo, usuários e ferramentas administrativas.</strong></div><div class="detail-item"><span>Assistente</span><strong>Consulta e cadastro/edição de imóveis e clientes, agenda, criativos e ficha PDF.</strong></div></div>`)}`;
  }

  function renderBackups() {
    const latest=data.backups[0];
    const rows=data.backups.map(b=>`<tr><td><strong>${esc(b.filename)}</strong></td><td>${dateBR(b.created.slice(0,10))}</td><td>${(b.bytes/1024).toFixed(1)} KB</td><td>${b.keyAvailable?'Disponível':'Ausente'}</td><td><div class="table-actions"><a class="button small" href="/api/backups/${encodeURIComponent(b.filename)}">Baixar SQL</a>${b.keyAvailable?`<a class="button small" href="/api/backups/${encodeURIComponent(b.filename.replace(/\.sql$/i,'.key'))}">Baixar chave</a>`:''}</div></td></tr>`);
    return `${card('Backup e restauração', `<div class="notice"><strong>Backup automático ativo:</strong> o sistema cria cópias locais diariamente. Cada backup inclui o arquivo SQL e a chave de dados protegidos; guarde ambos juntos.</div><div class="metric-grid" style="margin-top:16px"><div class="metric"><span>Rotina</span><strong style="font-size:17px">Diária</strong></div><div class="metric"><span>Armazenamento</span><strong style="font-size:17px">Pasta backups</strong></div><div class="metric"><span>Proteção</span><strong style="font-size:17px">Chave .key</strong></div><div class="metric"><span>Último backup</span><strong style="font-size:17px">${latest?dateBR(latest.created.slice(0,10)):'Nenhum'}</strong></div></div>${actionsRow(`${button('Gerar backup agora','backup-info','primary')}${button('Como restaurar','restore-info')}`)}`)}${card('Backups disponíveis',table(['Arquivo','Data','Tamanho','Chave','Ações'],rows,'Nenhum backup encontrado.'))}${card('Restauração',`<p>Para restaurar, use o MySQL Workbench com o arquivo SQL e recupere junto o arquivo .key correspondente. A restauração substitui dados do banco; faça uma cópia atual antes.</p>`)}`;
  }

  function openModal(title, body) {
    document.querySelector('.modal-backdrop')?.remove();
    document.body.insertAdjacentHTML('beforeend', `<div class="modal-backdrop" data-action="close-modal"><section class="modal" role="dialog" aria-modal="true" aria-label="${esc(title)}"><header class="modal-head"><h2>${esc(title)}</h2><button class="modal-close" type="button" data-action="close-modal" aria-label="Fechar">×</button></header>${body}</section></div>`);
  }

  function activityForm(activity = {}, date = todayISO()) {
    const isEdit = Boolean(activity.id);
    openModal(isEdit?'Editar atividade':'Agendar atividade', `<form id="activity-form" class="form-grid"><input type="hidden" name="id" value="${esc(activity.id||'')}">${selectField('Tipo de atividade','type',['Visita','Ligação','Reunião','Lembrete','Outro'],activity.type||'Visita',true)}${field('Descrição','title',activity.title||'',{required:true,className:'span-3'})}${field('Data','date',activity.date||date,{type:'date',required:true})}${field('Horário','time',activity.time||'09:00',{type:'time',required:true})}${selectField('Duração','duration',['15 minutos','30 minutos','1 hora','1 hora e 30 minutos','2 horas'],activity.duration||'1 hora')}${selectField('Status','status',['Agendada','Concluída','Cancelada'],activity.status||'Agendada')}${selectField('Cliente relacionado','clientId',['',...data.clients.map(c=>c.id)],activity.clientId||'')}${selectField('Imóvel relacionado','propertyId',['',...data.properties.map(p=>p.id)],activity.propertyId||'')}${field('Observações','notes',activity.notes||'',{type:'textarea',className:'span-4'})}${actionsRow(`<button type="button" class="button" data-action="close-modal">Cancelar</button><button class="button primary" type="submit">${isEdit?'Salvar alterações':'Salvar atividade'}</button>`)}</form>`);
    const csel = document.querySelector('#activity-form [name="clientId"]');
    if (csel) csel.innerHTML = `<option value="">Não vincular</option>${data.clients.map(c=>`<option value="${esc(c.id)}" ${activity.clientId===c.id?'selected':''}>${esc(c.name)}</option>`).join('')}`;
    const psel = document.querySelector('#activity-form [name="propertyId"]');
    if (psel) psel.innerHTML = `<option value="">Não vincular</option>${data.properties.map(p=>`<option value="${esc(p.id)}" ${activity.propertyId===p.id?'selected':''}>${esc(p.code)} — ${esc(p.city)}</option>`).join('')}`;
    document.getElementById('activity-form').addEventListener('submit', saveActivity);
  }

  function userForm(user = {}) {
    openModal(user.id?'Editar usuário':'Novo usuário', `<form id="user-form" class="form-grid"><input type="hidden" name="id" value="${esc(user.id||'')}">${field('Nome completo','name',user.name||'',{required:true,className:'span-2'})}${field('E-mail','email',user.email||'',{type:'email',required:true,className:'span-2'})}${selectField('Perfil','role',['Assistente','Corretor','Administrador'],user.role||'Assistente',true)}${selectField('Status','status',['Ativo','Inativo'],user.status||'Ativo',true)}${user.id?'':field('Senha inicial','password','',{type:'password',required:true,min:6,help:'A senha será armazenada com hash seguro.'})}<div class="span-4 notice">Assistentes podem consultar e cadastrar/editar imóveis e clientes. Administração de agenda, usuários e backup fica restrita aos perfis autorizados.</div>${actionsRow(`<button type="button" class="button" data-action="close-modal">Cancelar</button><button type="submit" class="button primary">Salvar usuário</button>`)}</form>`);
    document.getElementById('user-form').addEventListener('submit', saveUser);
  }

  function bindEvents() {
    document.querySelectorAll('[data-route]').forEach(el=>el.addEventListener('click',()=>{route=el.dataset.route; selectedProperty=null; selectedClient=null; render();}));
    const search = document.getElementById('property-search');
    if (search) {
      propertyRows(Object.fromEntries(new FormData(search)));
      search.addEventListener('submit',e=>{e.preventDefault();propertyRows(Object.fromEntries(new FormData(search)));});
      search.addEventListener('reset',()=>setTimeout(()=>propertyRows({}),0));
    }
    const clientSearch=document.getElementById('client-search');
    if(clientSearch){clientSearch.addEventListener('submit',e=>{e.preventDefault();const f=new FormData(clientSearch);window.clientQuery=f.get('query')||'';window.clientPerson=f.get('person')||'Todos';render();});clientSearch.addEventListener('reset',()=>{window.clientQuery='';window.clientPerson='Todos';setTimeout(render,0);});}
    document.getElementById('property-form')?.addEventListener('submit',saveProperty);
    const clientForm=document.getElementById('client-form');
    clientForm?.addEventListener('submit',saveClient);
    clientForm?.querySelector('[name="person"]')?.addEventListener('change',e=>{
      const isPJ=e.target.value==='Pessoa jurídica';
      const documentField=clientForm.querySelector('[name="document"]')?.closest('.field');
      if(documentField)documentField.querySelector('label').textContent=isPJ?'CNPJ *':'CPF *';
      const first=clientForm.querySelector('[name="rg"], [name="responsible"]')?.closest('.field');
      if(first){const input=first.querySelector('input');const name=isPJ?'responsible':'rg';first.querySelector('label').textContent=isPJ?'Nome do responsável':'RG';input.name=name;input.id=name;}
      const second=clientForm.querySelector('[name="birth"], [name="stateRegistration"]')?.closest('.field');
      if(second){const input=second.querySelector('input');const name=isPJ?'stateRegistration':'birth';second.querySelector('label').textContent=isPJ?'Inscrição estadual':'Data de nascimento';input.name=name;input.id=name;input.type=isPJ?'text':'date';}
    });
    document.getElementById('profile-form')?.addEventListener('submit',saveProfile);
    const reportForm=document.getElementById('report-form');
    reportForm?.addEventListener('submit',e=>{
      e.preventDefault();
      reportFilters=Object.fromEntries(new FormData(reportForm).entries());
      try { reportResult={type:reportFilters.type,rows:reportFilter(reportFilters),filters:{...reportFilters},generatedAt:new Date()}; render(); }
      catch(error) { reportResult=null; render(); toast(error.message); }
    });
    reportForm?.addEventListener('reset',e=>{
      e.preventDefault();
      const defaultUser=currentUser.role==='Administrador'?'Todos':`u${currentUser.id}`;
      reportFilters={type:'Imóveis cadastrados',from:'',to:'',user:defaultUser,status:'Todos'};
      reportResult=null;
      render();
    });
    document.getElementById('creative-property')?.addEventListener('change',e=>{window.creativeProperty=e.target.value;window.creativeText='';render();});
    document.getElementById('sheet-property')?.addEventListener('change',e=>{window.creativeProperty=e.target.value;render();});
    document.getElementById('creative-output')?.addEventListener('input',e=>{window.creativeText=e.target.value;});
    document.getElementById('creative-type')?.addEventListener('change',()=>{window.creativeText='';});
  }

  async function handleAction(event, el) {
    const id=el.dataset.id, action=el.dataset.action;
    if(action==='setup'){if(setupAvailable){route='setup';render();}else toast('O primeiro administrador já foi configurado.');}
    else if(action==='login'){route='login';render();}
    else if(action==='logout'){void logout();}
    else if(action==='new-property'){selectedProperty=null;route='propertyForm';render();}
    else if(action==='edit-property'){selectedProperty=id||selectedProperty;route='propertyForm';render();}
    else if(action==='property-detail'){selectedProperty=id;route='propertyDetail';render();}
    else if(action==='go-properties'){selectedProperty=null;route='properties';render();}
    else if(action==='delete-property'){const p=byId(data.properties,id);if(p&&confirm(`Excluir o imóvel ${p.code} do sistema?`)){void deleteProperty(id);}}
    else if(action==='cancel-property'){selectedProperty=null;window.propertyDraft=null;route='properties';render();}
    else if(action==='new-client'){selectedClient=null;route='clientForm';render();}
    else if(action==='new-client-from-property'){const form=document.getElementById('property-form');window.propertyDraft=Object.fromEntries(new FormData(form));window.propertyDraft.amenities=new FormData(form).getAll('amenities');window.returnToProperty=true;selectedClient=null;route='clientForm';render();}
    else if(action==='edit-client'){document.querySelector('.modal-backdrop')?.remove();selectedClient=id;route='clientForm';render();}
    else if(action==='delete-client'){const c=byId(data.clients,id);if(c&&confirm(`Excluir o cliente ${c.name} do sistema?`)){void deleteClient(id);}}
    else if(action==='cancel-client'){selectedClient=null;if(window.returnToProperty){window.returnToProperty=false;route='propertyForm';render();}else{route='clients';render();}}
    else if(action==='client-detail'){const c=byId(data.clients,id);if(c)openModal(c.name,`<div class="detail-list">${[['Pessoa',c.person==='PJ'?'Jurídica':'Física'],['Documento',c.document],['E-mail',c.email],['Telefone',c.phone],['Celular',c.mobile],['Endereço',[c.street,c.number,c.district,c.city,c.state].filter(Boolean).join(', ')],['Papéis',(c.roles||[]).join(', ')],['Observações',c.notes]].map(([k,v])=>`<div class="detail-item"><span>${esc(k)}</span><strong>${esc(v||'—')}</strong></div>`).join('')}</div>${actionsRow(`<button class="button primary" data-action="edit-client" data-id="${esc(c.id)}">Editar cadastro</button>`)}`);}
    else if(action==='prev-month'){calendarDate=new Date(calendarDate.getFullYear(),calendarDate.getMonth()-1,1);render();}
    else if(action==='next-month'){calendarDate=new Date(calendarDate.getFullYear(),calendarDate.getMonth()+1,1);render();}
    else if(action==='current-month'){calendarDate=new Date();render();}
    else if(action==='new-activity'){activityForm();}
    else if(action==='new-activity-date'){activityForm({},el.dataset.date);}
    else if(action==='edit-activity'){const a=byId(data.activities,id);if(a)activityForm(a);}
    else if(action==='delete-activity'){if(confirm('Excluir esta atividade?')){void deleteActivity(id);}}
    else if(action==='generate-creative'){const p=byId(data.properties,document.getElementById('creative-property')?.value);if(p){window.creativeProperty=p.id;window.creativeText=creativeCopy(p,document.getElementById('creative-type')?.value);render();}}
    else if(action==='copy-creative'){const text=document.getElementById('creative-output')?.value||'';navigator.clipboard?.writeText(text).then(()=>toast('Texto copiado.')).catch(()=>toast('Selecione e copie o texto manualmente.'));}
    else if(action==='creative-pdf'){const text=document.getElementById('creative-output')?.value||'';openModal('Texto de divulgação para PDF',`<article class="preview-sheet print-sheet"><div class="preview-brand">${brandLogo('preview-logo')}<span>TEXTO DE DIVULGAÇÃO</span></div><pre style="white-space:pre-wrap;font:inherit;line-height:1.65">${esc(text)}</pre><p>${esc(data.profile.name)} • ${esc(data.profile.phone)} • ${esc(data.profile.email)}</p></article>${actionsRow(button('Imprimir / salvar como PDF','print-pdf','primary'))}`);}
    else if(action==='property-pdf'){const p=byId(data.properties,document.getElementById('sheet-property')?.value||selectedProperty||window.creativeProperty);if(p){openModal('Prévia da ficha PDF',`${previewSheet(p)}${actionsRow(button('Imprimir / salvar como PDF','print-pdf','primary'))}`);}}
    else if(action==='print-pdf'){
      const images=Array.from(document.querySelectorAll('.print-sheet img'));
      await Promise.all(images.map(image=>typeof image.decode==='function'?image.decode().catch(()=>{}):Promise.resolve()));
      window.print();
    }
    else if(action==='report-pdf'){
      if(!reportResult)return toast('Gere um relatório antes de exportar.');
      openModal('Exportar relatório',`<article class="preview-sheet print-sheet"><div class="preview-brand">${brandLogo('preview-logo')}<span>RELATÓRIO</span></div><h2>${esc(reportResult.type)}</h2><p>Gerado em ${dateTimeBR(reportResult.generatedAt)} • ${reportResult.rows.length} registro(s)</p>${reportTable(reportResult.rows,reportResult.type)}</article>${actionsRow(button('Imprimir / salvar como PDF','print-pdf','primary'))}`);
    }
    else if(action==='quick-report'){
      const name=el.dataset.report;
      const defaultUser=name.startsWith('Meus')?`u${currentUser.id}`:(currentUser.role==='Administrador'?'Todos':`u${currentUser.id}`);
      reportFilters={type:name,from:'',to:'',user:defaultUser,status:'Todos'};
      reportResult=null;
      try { reportResult={type:name,rows:reportFilter(reportFilters),filters:{...reportFilters},generatedAt:new Date()}; route='reports'; render(); }
      catch(error) { route='reports'; render(); toast(error.message); }
    }
    else if(action==='new-user'){userForm();}
    else if(action==='edit-user'){const u=byId(data.users,id);if(u)userForm(u);}
    else if(action==='delete-user'){
      const user=byId(data.users,id);
      if(user&&confirm(`Excluir a conta inativa de ${user.name}? Se houver imóveis, clientes ou atividades vinculados, a exclusão será bloqueada para preservar o histórico.`)){
        try { const result=await apiRequest(`/api/users/${encodeURIComponent(id)}`,{method:'DELETE'}); await loadCoreData(); render(); toast(result.message||'Usuário excluído.'); }
        catch(error) { displayBackendError(error); }
      }
    }
    else if(action==='reset-password'){const u=byId(data.users,id);if(u)openModal('Redefinir senha',`<p>Defina uma nova senha para <strong>${esc(u.name)}</strong> (${esc(u.email)}).</p><form id="reset-form" class="form-grid" style="margin-top:16px" data-user-id="${esc(u.id)}">${field('Nova senha','password','',{type:'password',required:true,min:6,className:'span-2'})}${field('Confirmar senha','confirm','',{type:'password',required:true,min:6,className:'span-2'})}${actionsRow(`<button type="button" class="button" data-action="close-modal">Cancelar</button><button class="button primary" type="submit">Redefinir senha</button>`)}</form>`);document.getElementById('reset-form').addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.currentTarget),password=String(f.get('password')||'');if(password.length<6)return toast('A senha deve ter pelo menos 6 caracteres.');if(password!==f.get('confirm'))return toast('As senhas não conferem.');try{await apiRequest(`/api/users/${encodeURIComponent(u.id)}/reset-password`,{method:'POST',body:JSON.stringify({password})});document.querySelector('.modal-backdrop')?.remove();toast('Senha redefinida com segurança.');}catch(error){displayBackendError(error);}});}
    else if(action==='backup-info'){void createBackup();}
    else if(action==='restore-info')openModal('Restaurar backup',`<p>Use o MySQL Workbench para restaurar o arquivo .sql e mantenha o arquivo .key correspondente junto do projeto para conseguir acessar os dados pessoais e anexos protegidos.</p><p class="notice warning">A restauração substitui os dados atuais. Gere e baixe um backup atual antes de prosseguir.</p>${actionsRow(button('Entendi','close-modal'))}`);
    else if(action==='profile-preview'){
      const profilePhoto=data.profile.photoUrl?`<img class="profile-preview-photo" src="${esc(data.profile.photoUrl)}" alt="Foto de ${esc(data.profile.name)}">`:'';
      openModal('Página profissional',`<article class="preview-sheet print-sheet profile-presentation"><div class="preview-brand">${brandLogo('preview-logo')}<span>PERFIL PROFISSIONAL</span></div><div class="profile-presentation-body">${profilePhoto}<div><h2>${esc(data.profile.name)}</h2><p class="profile-title">${esc(data.profile.title||data.profile.role)}</p><p>${esc(data.profile.description||'')}</p><p>${esc(data.profile.biography||'')}</p><p><strong>${esc(data.profile.phone)}</strong> • ${esc(data.profile.email)}${data.profile.instagram?` • ${esc(data.profile.instagram)}`:''}${data.profile.creci?`<br>CRECI ${esc(data.profile.creci)}`:''}</p></div></div></article>${actionsRow(button('Imprimir / salvar como PDF','print-pdf','primary'))}`);
    }
    else if(action==='close-modal'){if(event.target===el||el.classList.contains('modal-close'))document.querySelector('.modal-backdrop')?.remove();}
  }

  async function saveProperty(event) {
    event.preventDefault();
    const form=event.currentTarget, fd=new FormData(form), id=fd.get('id')||selectedProperty;
    const p=Object.fromEntries(fd.entries());
    if(!p.type||!p.transaction||!p.status)return toast('Tipo, transação e status são obrigatórios.');
    if(Number(p.price)<0)return toast('O valor do imóvel não pode ser negativo.');
    const selectedFiles=[...Array.from(form.elements.photos?.files||[]),...Array.from(form.elements.documents?.files||[])];
    if(selectedFiles.some(file=>file.size>5*1024*1024))return toast('Cada foto ou documento deve ter no máximo 5 MB.');
    const existing=byId(data.properties,id);
    const normalizeAddress=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
    const duplicate=data.properties.find(item=>item.id!==id&&normalizeAddress(item.street)===normalizeAddress(p.street)&&String(item.number||'').trim()===String(p.number||'').trim()&&normalizeAddress(item.district)===normalizeAddress(p.district)&&normalizeAddress(item.city)===normalizeAddress(p.city)&&normalizeAddress(item.complement)===normalizeAddress(p.complement));
    if(duplicate)return toast(`Já existe o imóvel ${duplicate.code} com este endereço.`);
    p.id=id||'';p.code=existing?.code||p.code;p.price=Number(p.price||0);
    ['condo','iptu','bedrooms','suites','rooms','bathrooms','garage','totalArea','privateArea','landArea','laundry','balcony'].forEach(k=>p[k]=p[k]===''?0:Number(p[k]||0));
    p.amenities=fd.getAll('amenities');
    delete p.photos; delete p.documents;
    let saved;
    try {
      saved = await apiRequest(existing ? `/api/properties/${encodeURIComponent(id)}` : '/api/properties', {
        method: existing ? 'PUT' : 'POST', body: JSON.stringify(p)
      });
    } catch (error) { displayBackendError(error); }
    if(!saved)return;
    let attachmentError='';
    try { await uploadAttachments(saved.id, 'photos', form.elements.photos?.files); }
    catch(error) { attachmentError=error.message; }
    try { await uploadAttachments(saved.id, 'documents', form.elements.documents?.files); }
    catch(error) { attachmentError=attachmentError?`${attachmentError} ${error.message}`:error.message; }
    let complete=saved;
    try { complete=await apiRequest(`/api/properties/${encodeURIComponent(saved.id)}`); } catch(error) { /* O cadastro principal já foi salvo. */ }
    if(existing)data.properties=data.properties.map(item=>item.id===id?complete:item);else data.properties.unshift(complete);
    window.propertyDraft=null;selectedProperty=complete.id;route='propertyDetail';render();
    toast(attachmentError?`Imóvel salvo; confira os anexos: ${attachmentError}`:(existing?'Imóvel atualizado.':'Imóvel cadastrado.'));
  }

  async function saveClient(event) {
    event.preventDefault();
    const fd=new FormData(event.currentTarget), c=Object.fromEntries(fd.entries());
    c.person=c.person==='Pessoa jurídica'?'PJ':'PF';c.roles=fd.getAll('roles');c.id=selectedClient||crypto.randomUUID();
    const doc=digits(c.document);
    if(c.person==='PF'&&!validCpf(doc))return toast('Informe um CPF válido.');
    if(c.person==='PJ'&&!validCnpj(doc))return toast('Informe um CNPJ válido.');
    const existing=byId(data.clients,c.id);
    try {
      const saved = await apiRequest(existing ? `/api/clients/${encodeURIComponent(c.id)}` : '/api/clients', {
        method: existing ? 'PUT' : 'POST', body: JSON.stringify(c)
      });
      if(existing)data.clients=data.clients.map(x=>x.id===c.id?saved:x);else data.clients.unshift(saved);
      selectedClient=null;
      if(window.returnToProperty){window.propertyDraft.owner=saved.id;window.returnToProperty=false;route='propertyForm';render();toast('Cliente salvo; agora você pode concluir o cadastro do imóvel.');}
      else{route='clients';render();toast('Cliente salvo.');}
    } catch (error) { displayBackendError(error); }
  }

  async function saveActivity(event) {
    event.preventDefault();const fd=new FormData(event.currentTarget), a=Object.fromEntries(fd.entries());
    if(a.date<todayISO()&&a.status==='Agendada')return toast('Uma atividade agendada precisa ter uma data atual ou futura.');
    try {
      const exists=Boolean(a.id);
      const saved=await apiRequest(exists?`/api/activities/${encodeURIComponent(a.id)}`:'/api/activities',{method:exists?'PUT':'POST',body:JSON.stringify(a)});
      if(exists)data.activities=data.activities.map(x=>x.id===a.id?saved:x);else data.activities.push(saved);
      document.querySelector('.modal-backdrop')?.remove();render();toast('Atividade salva.');
    } catch(error) { displayBackendError(error); }
  }

  async function saveProfile(event) {
    event.preventDefault();const fd=new FormData(event.currentTarget), p=Object.fromEntries(fd.entries());
    const file=fd.get('photo');
    const payload={name:p.name,role:p.role,title:p.title,creci:p.creci,description:p.description,biography:p.biography,phone:p.phone,email:p.email,instagram:p.instagram};
    try {
      let saved=await apiRequest('/api/profile',{method:'PUT',body:JSON.stringify(payload)});
      if(file?.name){const upload=new FormData();upload.append('file',file);saved=await apiRequest('/api/profile/photo',{method:'POST',body:upload});}
      data.profile=saved;render();toast('Perfil atualizado.');
    } catch(error) { displayBackendError(error); }
  }

  async function saveUser(event) {
    event.preventDefault();const fd=new FormData(event.currentTarget), u=Object.fromEntries(fd.entries());
    if(!u.id&&String(u.password||'').length<6)return toast('A senha inicial deve ter pelo menos 6 caracteres.');
    if(data.users.some(x=>x.email.toLowerCase()===u.email.toLowerCase()&&x.id!==u.id))return toast('Já existe usuário com este e-mail.');
    u.status=u.status||'Ativo';
    const existing=Boolean(u.id);
    try {
      const saved=await apiRequest(existing?`/api/users/${encodeURIComponent(u.id)}`:'/api/users',{method:existing?'PUT':'POST',body:JSON.stringify(u)});
      if(existing)data.users=data.users.map(x=>x.id===u.id?saved:x);else data.users.push(saved);
      document.querySelector('.modal-backdrop')?.remove();render();toast('Usuário salvo.');
    } catch(error) { displayBackendError(error); }
  }

  document.addEventListener('click',event=>{
    const el=event.target.closest('[data-action]');
    if(el)handleAction(event,el);
  });
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape')document.querySelector('.modal-backdrop')?.remove();
    if(event.key==='Enter'&&event.target.matches('.calendar-day'))event.target.click();
  });
  initialize();
})();
