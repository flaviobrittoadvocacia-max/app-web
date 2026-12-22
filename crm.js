/* CRM do Painel Comercial: quadros por atendente, visão gerencial e chat de relatórios.
   Os dados vêm da planilha pela mesma API do painel; nada fica gravado neste arquivo. */
(() => {
  const SITS = [
    ['Em atendimento', '#4F87A6'], ['Proposta encaminhada', '#7FB5E0'], ['Retornar contato', '#E0A030'], ['Retorno realizado', '#8E7CC3'],
    ['Dúvidas sanadas-caso resolvido', '#3FA37A'], ['Sem interesse', '#8A8F98'], ['Inviável', '#C65B5B'], ['Formulário enviado', '#2E9E9E'],
  ];
  const NOMES = SITS.map((s) => s[0]);
  const COR = Object.fromEntries(SITS);
  const FILTROS = ['Proposta encaminhada', 'Retorno realizado', 'Sem interesse', 'Inviável', 'Formulário enviado'];
  const DEPS = [['Comercial 1', 'Luan'], ['Comercial 2', 'Francislei'], ['Comercial 3', 'Lucas'], ['Comercial 4', 'Roniery']];
  const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9/]+/g, ' ').trim();

  // ---------- Contas (usadas pelos cartões e pelo chat) ----------
  // Cada linha: um lead que passou por uma situação em um dia. "Atendidos" é a entrada automática no CRM.
  const eventos = (d) => {
    const porId = {};
    d.leads.forEach((l) => { porId[l.id] = l; });
    return d.hist.map((h) => ({ dia: crm.dk(h[0]), id: h[1], dep: h[2], sit: h[3], manual: h[4] === 1, lead: porId[h[1]] })).filter((e) => e.lead && e.dia);
  };
  const conta = (evs, sit, j) => {
    const v = new Set(), out = [];
    evs.forEach((e) => {
      if (sit === 'Atendidos' ? e.sit !== 'Em atendimento' || e.manual : e.sit !== sit) return;
      if (j && !crm.dentro(e.dia, j)) return;
      const k = e.dep + '|' + e.id;
      if (!v.has(k)) { v.add(k); out.push(e); }
    });
    return out;
  };

  // ---------- Interpretação do pedido no chat (só com os dados do CRM) ----------
  const MESES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const lerPeriodo = (t, bruto) => {
    const h = crm.hoje(), ano = h.slice(0, 4), dd = (a, m, y) => (y ? (y.length === 2 ? '20' + y : y) : ano) + '-' + m.padStart(2, '0') + '-' + a.padStart(2, '0');
    const datas = [...String(bruto).matchAll(/(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?(?!\d)/g)].map((m) => dd(m[1], m[2], m[3])).filter((x) => !isNaN(Date.parse(x)));
    if (datas.length >= 2) { const s = datas.slice(0, 2).sort(); return { ini: s[0], fim: s[1] }; }
    if (datas.length === 1) return /desde|a partir/.test(t) ? { ini: datas[0], fim: h } : { ini: datas[0], fim: datas[0] };
    let m = t.match(/ultimos? (\d+) dias/);
    if (m) return { ini: crm.addDias(h, 1 - Number(m[1])), fim: h };
    if (/anteontem/.test(t)) return { ini: crm.addDias(h, -2), fim: crm.addDias(h, -2) };
    if (/ontem/.test(t)) return { ini: crm.addDias(h, -1), fim: crm.addDias(h, -1) };
    if (/semana (passada|anterior)|ultima semana/.test(t)) return crm.janela('semana', crm.addDias(h, -7));
    if (/(mes (passado|anterior)|ultimo mes)/.test(t)) return crm.janela('mes', crm.addDias(h.slice(0, 8) + '01', -1));
    if (/(nesta|esta|na|da) semana|semana atual/.test(t)) return crm.janela('semana', h);
    if (/(neste|este|no|do) mes|mes atual/.test(t)) return crm.janela('mes', h);
    if (/\bhoje\b/.test(t)) return { ini: h, fim: h };
    const i = MESES.findIndex((x) => new RegExp('\\b' + x + '\\b').test(t));
    if (i >= 0) { let y = Number(ano); if (i + 1 > Number(h.slice(5, 7))) y--; const ym = (t.match(/\b(20\d\d)\b/) || [])[1]; return crm.janela('mes', (ym || y) + '-' + String(i + 1).padStart(2, '0') + '-01'); }
    return null;
  };
  const interpretar = (texto, d) => {
    let t = ' ' + norm(texto) + ' ';
    if (/\b(faturamento|receita|valor(es)?|honorarios|contratos?|vendas?|comiss(ao|oes)|salario|lucro|pagamentos?)\b/.test(t)) return { erro: 'O CRM não registra essa informação, então não posso montar esse relatório. Ele tem nome, contato, entrada, origem, situação, concurso e demanda de cada lead, separados por atendente.' };
    const q = { sits: [], grupo: '', per: lerPeriodo(t, texto), filtros: {}, atual: /\b(atualmente|agora|neste momento|estao|esta em|situacao atual)\b/.test(t) };
    // Filtros por valores cadastrados, do mais longo para o mais curto.
    ['concurso', 'demanda', 'origem'].forEach((c) => {
      const vals = [...new Set([...(d.opcoes[c] || []), ...d.leads.map((l) => l[c])])].filter(Boolean).sort((a, b) => b.length - a.length);
      const achados = [];
      vals.forEach((v) => { const n = ' ' + norm(v) + ' '; if (n.trim() && t.includes(n)) { achados.push(v); t = t.replace(n, ' '); } });
      if (c === 'origem' && !achados.length && /\b(anuncios?|meta|ads)\b/.test(t)) achados.push('Meta Ads');
      if (achados.length) q.filtros[c] = achados;
    });
    const deps = DEPS.filter(([dep, nome]) => t.includes(' ' + norm(dep) + ' ') || new RegExp('\\b' + norm(nome) + '\\b').test(t)).map((x) => x[0]);
    if (deps.length) q.filtros.dep = deps;
    if (/todas as situacoes|cada situacao|por situacao|situacoes|etapas|funil/.test(t)) q.sits = NOMES.slice();
    else {
      if (/\bpropostas?\b/.test(t)) q.sits.push('Proposta encaminhada');
      if (/retornar contato|a retornar|aguardando retorno/.test(t)) q.sits.push('Retornar contato');
      if (/retornos?( ja)? realizados?|\bretornos\b/.test(t)) q.sits.push('Retorno realizado');
      if (/duvidas? sanadas?|resolvidos?/.test(t)) q.sits.push('Dúvidas sanadas-caso resolvido');
      if (/sem interesse|desinteress/.test(t)) q.sits.push('Sem interesse');
      if (/inviave/.test(t)) q.sits.push('Inviável');
      if (/formularios?/.test(t)) q.sits.push('Formulário enviado');
      if (/em atendimento/.test(t)) { q.sits.push('Em atendimento'); q.atual = true; }
      if (/atendid|\batend(eu|eram|imentos)\b/.test(t)) q.sits.unshift('Atendidos');
    }
    const g = [['dia', /por dia|cada dia|diario|dia a dia/], ['semana', /por semana|semanal/], ['mes', /por mes|mensal|mes a mes/], ['concurso', /\bconcursos?\b/], ['demanda', /\bdemandas?\b/], ['origem', /\borige(m|ns)\b/],
      ['dep', /\bdepartamentos?\b/], ['atendente', /\batendentes?\b|\bequipe\b|\bquem\b|ranking|comparativo/]].filter((x) => x[1].test(t)).map((x) => x[0]);
    q.grupo = g.find((x) => !q.filtros[x]) || (deps.length ? 'atendente' : '');
    if (!q.sits.length && !q.grupo && !q.per && !Object.keys(q.filtros).length && !/\b(leads?|total|quantos)\b/.test(t)) return { erro: 'Não consegui entender esse pedido com os dados do CRM. Você pode pedir quantidades por atendente, departamento, concurso, demanda, origem, dia, semana ou mês, de qualquer situação do CRM.', sugerir: true };
    if (!q.sits.length) q.sits = ['Atendidos'];
    if (!q.grupo) q.grupo = 'atendente';
    if (q.atual && q.sits[0] === 'Atendidos') q.sits = q.sits.length > 1 ? q.sits.slice(1) : NOMES.slice();
    return q;
  };
  const relatorio = (q, d) => {
    const f = (l, dep) => (!q.filtros.dep || q.filtros.dep.includes(dep)) && ['concurso', 'demanda', 'origem'].every((c) => !q.filtros[c] || q.filtros[c].includes(l[c]));
    const nomeDe = Object.fromEntries(DEPS);
    const chave = (l, dep, dia) => ({ atendente: nomeDe[dep] || dep, dep: dep + ' (' + (nomeDe[dep] || '') + ')', concurso: l.concurso, demanda: l.demanda, origem: l.origem, dia, semana: crm.inicioSemana(dia || crm.hoje()), mes: (dia || '').slice(0, 7) }[q.grupo]);
    const cont = {}, soma = (k, s) => { (cont[k] = cont[k] || {})[s] = (cont[k][s] || 0) + 1; };
    if (['atendente', 'dep'].includes(q.grupo)) DEPS.forEach(([dep]) => { if (!q.filtros.dep || q.filtros.dep.includes(dep)) cont[chave({}, dep, '')] = {}; });
    if (q.atual) d.leads.forEach((l) => { const dia = crm.dk(l.entrada); if (q.sits.includes(l.situacao) && f(l, l.dep) && (!q.per || crm.dentro(dia, q.per))) soma(chave(l, l.dep, dia), l.situacao); });
    else { const evs = eventos(d).filter((e) => f(e.lead, e.dep)); q.sits.forEach((s) => conta(evs, s, q.per).forEach((e) => soma(chave(e.lead, e.dep, e.dia), s))); }
    const tempo = ['dia', 'semana', 'mes'].includes(q.grupo);
    let linhas = Object.keys(cont).map((k) => ({ k, v: q.sits.map((s) => cont[k][s] || 0) }));
    linhas.sort((a, b) => (tempo ? a.k.localeCompare(b.k) : b.v[0] - a.v[0] || a.k.localeCompare(b.k)));
    const rot = (k) => (q.grupo === 'dia' ? crm.dm(k) + '/' + k.slice(0, 4) : q.grupo === 'semana' ? crm.dm(k) + ' a ' + crm.dm(crm.addDias(k, 6)) : q.grupo === 'mes' ? crm.nomeMes(k) : k);
    linhas = linhas.map((l) => ({ ...l, k: rot(l.k) }));
    const G = { atendente: 'Atendente', dep: 'Departamento', concurso: 'Concurso', demanda: 'Demanda', origem: 'Origem', dia: 'Dia', semana: 'Semana', mes: 'Mês' };
    const dts = d.hist.map((h) => crm.dk(h[0])).filter(Boolean).sort();
    const br = (x) => crm.dm(x) + '/' + x.slice(0, 4);
    const per = q.per ? (q.per.ini === q.per.fim ? br(q.per.ini) : br(q.per.ini) + ' a ' + br(q.per.fim)) : 'todo o registro do CRM' + (dts.length ? ' (desde ' + br(dts[0]) + ')' : '');
    const fil = Object.keys(q.filtros).map((c) => (c === 'dep' ? q.filtros.dep.map((x) => nomeDe[x]).join(', ') : q.filtros[c].join(', '))).join(' · ');
    const nome = (s) => (s === 'Atendidos' ? 'Leads atendidos' : s);
    return { titulo: (q.sits.length > 3 ? 'Situações do CRM' : q.sits.map(nome).join(', ')) + ' por ' + G[q.grupo].toLowerCase(), detalhe: [q.atual ? 'Situação atual dos leads' : '', 'Período: ' + per, fil && 'Filtro: ' + fil].filter(Boolean).join(' · '),
      cols: [G[q.grupo], ...q.sits.map(nome)], linhas, total: q.sits.map((_, i) => linhas.reduce((s, l) => s + l.v[i], 0)) };
  };
  window.crmRel = { interpretar, relatorio, eventos, conta };
  if (typeof document === 'undefined') return;

  // ---------- Estado e gravação ----------
  const est = { d: null, aba: DEPS[0][0], filtro: FILTROS[0], lim: {}, salvando: 0, msg: '', erro: false, tela: '' };
  const lembrar = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } };
  est.aba = DEPS.some((x) => x[0] === lembrar('crm_aba')) ? lembrar('crm_aba') : est.aba;
  const estiloDe = (dep) => (lembrar('crm_estilo_' + dep) === 'geral' ? 'geral' : 'kanban');
  const E = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = String(txt); return e; };
  const $ = (id) => document.getElementById(id);
  const visivel = () => est.tela === 'crm' || est.tela === 'visao-crm';
  const avisar = (t, erro) => { est.msg = t; est.erro = !!erro; const a = $('crm-aviso'); if (a) { a.textContent = t; a.className = 'crm-aviso' + (erro ? ' erro' : ''); } };

  let lendo = false;
  const carregar = () => {
    if (lendo || est.salvando || pop || arrastando || document.querySelector('.crm-in')) return;
    lendo = true;
    google.script.run.withSuccessHandler((r) => {
      lendo = false;
      if (est.salvando || pop || arrastando) return;
      est.d = { hist: r.hist, opcoes: r.opcoes, leads: r.leads.map((l) => ({ id: l[0], nome: l[1], contato: l[2], entrada: l[3], origem: l[4], situacao: l[5], concurso: l[6], demanda: l[7], dep: l[8], em: l[10], por: l[11] })) };
      if (est.erro || !est.msg) avisar('');
      desenhar();
    }).withFailureHandler((e) => { lendo = false; if (!est.d) desenhar(); avisar('Não foi possível carregar o CRM: ' + e.message, true); }).crmDados();
  };
  const salvar = (l, campo, valor) => {
    valor = String(valor).replace(/\s+/g, ' ').trim();
    if (!valor || valor === l[campo]) { desenhar(); return; }
    const antes = l[campo];
    l[campo] = valor; est.salvando++; avisar('Salvando…'); desenhar();
    google.script.run.withSuccessHandler((r) => {
      est.salvando--; l[campo] = r.valor;
      if (campo === 'situacao' && r.situacao_em) { est.d.hist.push([r.situacao_em, l.id, l.dep, r.valor, 1]); l.em = r.situacao_em; }
      if (r.novaOpcao && !est.d.opcoes[campo].includes(r.valor)) est.d.opcoes[campo].push(r.valor);
      avisar(r.novaOpcao ? 'Salvo. "' + r.valor + '" agora aparece para todos os atendentes.' : 'Salvo.');
      desenhar();
    }).withFailureHandler((e) => { est.salvando--; l[campo] = antes; avisar('Não foi salvo: ' + e.message, true); desenhar(); }).crmEditar(l.id, campo, valor);
  };

  // ---------- Campos editáveis ----------
  let pop = null, arrastando = null;
  const fecharPop = (foco) => { if (!pop) return; const p = pop; pop = null; p.el.remove(); if (foco && p.alvo.isConnected) p.alvo.focus(); };
  document.addEventListener('mousedown', (e) => { if (pop && !pop.el.contains(e.target)) fecharPop(); });
  const abrirPop = (alvo, l, campo) => {
    fecharPop();
    const el = E('div', 'crm-pop pc'), inp = E('input', 'crm-in'), lista = E('div', 'crm-pop-lista');
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Escolher ' + campo); lista.setAttribute('role', 'listbox');
    inp.placeholder = 'Buscar ou digitar nova opção'; inp.maxLength = 120; inp.setAttribute('aria-label', 'Buscar ou digitar nova opção');
    const escolher = (v) => { fecharPop(); salvar(l, campo, v); };
    const pintar = () => {
      const f = norm(inp.value), ops = [...new Set([...(est.d.opcoes[campo] || []), l[campo]])].filter(Boolean).sort((a, b) => a.localeCompare(b, 'pt-BR'));
      lista.replaceChildren();
      ops.filter((o) => norm(o).includes(f)).forEach((o) => { const b = E('button', '', o); b.type = 'button'; b.setAttribute('role', 'option'); b.setAttribute('aria-selected', String(o === l[campo])); b.onclick = () => escolher(o); lista.append(b); });
      if (f && !ops.some((o) => norm(o) === f)) { const b = E('button', 'nova', '+ Cadastrar "' + inp.value.trim() + '"'); b.type = 'button'; b.onclick = () => escolher(inp.value); lista.append(b); }
    };
    inp.addEventListener('input', pintar);
    el.addEventListener('keydown', (e) => {
      const bs = [...lista.querySelectorAll('button')], i = bs.indexOf(document.activeElement);
      if (e.key === 'Escape') { e.preventDefault(); fecharPop(true); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); (bs[i + 1] || bs[0] || inp).focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); (i > 0 ? bs[i - 1] : inp).focus(); }
      else if (e.key === 'Enter' && document.activeElement === inp && inp.value.trim()) { e.preventDefault(); const ig = bs.find((b) => norm(b.textContent) === norm(inp.value)); escolher(ig ? ig.textContent : inp.value); }
    });
    el.append(inp, lista); document.body.append(el); pop = { el, alvo }; pintar();
    const r = alvo.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight;
    el.style.left = Math.max(8, Math.min(r.left, innerWidth - w - 8)) + scrollX + 'px';
    el.style.top = (r.bottom + h + 8 > innerHeight && r.top > h ? r.top - h - 4 : r.bottom + 4) + scrollY + 'px';
    inp.focus({ preventScroll: true });
  };
  const campoOpcao = (l, campo, rot) => { const b = E('button', 'crm-ed seta', l[campo] || '—'); b.type = 'button'; b.setAttribute('aria-label', rot + ': ' + (l[campo] || 'vazio') + '. Alterar'); b.onclick = () => abrirPop(b, l, campo); return b; };
  const campoNome = (l) => {
    const b = E('button', 'crm-ed', l.nome || 'Sem nome'); b.type = 'button'; b.setAttribute('aria-label', 'Nome: ' + (l.nome || 'vazio') + '. Alterar');
    b.onclick = () => {
      const i = E('input', 'crm-in'); i.value = l.nome; i.maxLength = 120; i.setAttribute('aria-label', 'Nome do lead');
      let fim = false; const sair = (ok) => { if (fim) return; fim = true; const v = i.value; i.replaceWith(b); if (ok) salvar(l, 'nome', v); };
      i.onkeydown = (e) => { if (e.key === 'Enter') sair(true); if (e.key === 'Escape') sair(false); }; i.onblur = () => sair(true);
      b.replaceWith(i); i.focus(); i.select();
    };
    return b;
  };
  const campoSit = (l) => {
    const s = E('select', 'crm-sit'); s.style.setProperty('--c', COR[l.situacao]); s.setAttribute('aria-label', 'Situação de ' + (l.nome || l.contato));
    NOMES.forEach((n) => { const o = E('option', '', n); o.value = n; s.append(o); }); s.value = l.situacao; s.onchange = () => salvar(l, 'situacao', s.value); return s;
  };
  const quando = (iso) => (iso ? crm.hora(iso) : '—');
  const mais = (txt, k) => { const b = E('button', 'crm-mais', txt); b.type = 'button'; b.onclick = () => { est.lim[k] = (est.lim[k] || 30) + 50; desenhar(); }; return b; };

  // ---------- Aba CRM ----------
  const kanban = (leads) => {
    const w = E('div', 'crm-kanban');
    SITS.forEach(([sit, cor]) => {
      const col = E('section', 'crm-col'), h = E('h3'), lista = E('div', 'crm-col-lista'), ls = leads.filter((l) => l.situacao === sit), k = est.aba + sit, lim = est.lim[k] || 30;
      col.style.setProperty('--c', cor); col.dataset.sit = sit; h.append(E('span', '', sit), E('b', '', ls.length));
      ls.slice(0, lim).forEach((l) => {
        const c = E('article', 'crm-card'), dl = E('dl'), nome = E('div', 'crm-nome'); c.draggable = true; nome.append(campoNome(l));
        [['Contato', E('span', '', l.contato)], ['Entrada', E('span', '', quando(l.entrada))], ['Origem', campoOpcao(l, 'origem', 'Origem')], ['Situação', campoSit(l)], ['Concurso', campoOpcao(l, 'concurso', 'Concurso')], ['Demanda', campoOpcao(l, 'demanda', 'Demanda')]]
          .forEach(([t, v]) => { const dd = E('dd'); dd.append(v); dl.append(E('dt', '', t), dd); });
        c.addEventListener('dragstart', (e) => { arrastando = l; c.classList.add('arrastando'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', l.id); });
        c.addEventListener('dragend', () => { arrastando = null; c.classList.remove('arrastando'); });
        c.append(nome, dl); lista.append(c);
      });
      if (!ls.length) lista.append(E('div', 'crm-vazio', 'Nenhum lead nesta etapa.'));
      if (ls.length > lim) lista.append(mais('Mostrar mais (' + (ls.length - lim) + ')', k));
      col.addEventListener('dragover', (e) => { if (arrastando) { e.preventDefault(); col.classList.add('alvo'); } });
      col.addEventListener('dragleave', (e) => { if (!col.contains(e.relatedTarget)) col.classList.remove('alvo'); });
      col.addEventListener('drop', (e) => { e.preventDefault(); col.classList.remove('alvo'); const l = arrastando; arrastando = null; if (l) salvar(l, 'situacao', sit); });
      col.append(h, lista); w.append(col);
    });
    return w;
  };
  const geral = (leads) => {
    const f = document.createDocumentFragment(), tiles = E('div', 'crm-tiles'), tw = E('div', 'pc-tablewrap'), tb = E('table', 'pc-table crm-tab'), tr = E('tr'), th = E('thead'), bd = E('tbody');
    ['Nome', 'Contato', 'Entrada no depto.', 'Origem', 'Situação', 'Concurso', 'Demanda'].forEach((c) => tr.append(E('th', '', c))); th.append(tr); tb.append(th, bd);
    SITS.forEach(([sit, cor], n) => {
      const ls = leads.filter((l) => l.situacao === sit), k = 'g' + est.aba + sit, lim = est.lim[k] || 10;
      const t = E('button', 'crm-tile'); t.type = 'button'; t.style.setProperty('--c', cor); t.append(E('b', '', ls.length), E('span', '', sit)); tiles.append(t);
      const g = bd.insertRow(); g.className = 'grupo'; g.id = 'crm-g' + n; g.style.setProperty('--c', cor); const td = g.insertCell(); td.colSpan = 7; td.textContent = sit + ' · ' + ls.length;
      t.onclick = () => g.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      ls.slice(0, lim).forEach((l) => {
        const r = bd.insertRow();
        [campoNome(l), E('span', '', l.contato), E('span', '', quando(l.entrada)), campoOpcao(l, 'origem', 'Origem'), campoSit(l), campoOpcao(l, 'concurso', 'Concurso'), campoOpcao(l, 'demanda', 'Demanda')]
          .forEach((v, i) => { const c = r.insertCell(); if (i === 1 || i === 2) c.className = 'fixo'; c.append(v); });
      });
      if (!ls.length || ls.length > lim) { const c = bd.insertRow().insertCell(); c.colSpan = 7; c.append(ls.length ? mais('Mostrar mais (' + (ls.length - lim) + ')', k) : E('span', 'crm-vazio', 'Nenhum lead nesta etapa.')); }
    });
    tw.append(tb); f.append(tiles, tw); return f;
  };
  const seg = (itens, atual, rot, fn) => { const s = E('div', 'pc-seg crm-seg'); s.setAttribute('role', 'group'); s.setAttribute('aria-label', rot); s.style.flexWrap = 'wrap'; itens.forEach(([v, t]) => { const b = E('button', '', t); b.type = 'button'; b.setAttribute('aria-pressed', String(v === atual)); b.onclick = () => fn(v); s.append(b); }); return s; };
  const desenharCrm = () => {
    const el = $('crm-corpo'), antes = el.querySelector('.crm-kanban'), rol = antes ? { x: antes.scrollLeft, y: [...antes.querySelectorAll('.crm-col-lista')].map((c) => c.scrollTop) } : null, dep0 = el.dataset.dep;
    el.replaceChildren(); el.dataset.dep = est.aba;
    const topo = E('div', 'crm-topo'), n = (dep) => (est.d ? est.d.leads.filter((l) => l.dep === dep).length : 0);
    topo.append(seg(DEPS.map(([d, a]) => [d, a + ' · ' + d + (est.d ? ' (' + n(d) + ')' : '')]), est.aba, 'Atendente', (v) => { est.aba = v; lembrar('crm_aba', v); desenhar(); }),
      seg([['kanban', 'Kanban'], ['geral', 'Visão Geral']], estiloDe(est.aba), 'Estilo de visualização', (v) => { lembrar('crm_estilo_' + est.aba, v); desenhar(); }));
    el.append(topo);
    if (!est.d) { el.append(E('p', 'pc-empty', 'Carregando o CRM…')); return; }
    const leads = est.d.leads.filter((l) => l.dep === est.aba).sort((a, b) => Date.parse(b.em || b.entrada) - Date.parse(a.em || a.entrada));
    if (estiloDe(est.aba) === 'kanban') {
      const k = kanban(leads); el.append(k);
      if (rol && dep0 === est.aba) { k.scrollLeft = rol.x; k.querySelectorAll('.crm-col-lista').forEach((c, i) => { c.scrollTop = rol.y[i] || 0; }); }
    } else el.append(geral(leads));
  };

  // ---------- Aba Visão Geral - CRM ----------
  const barra = (pct) => { const b = E('div', 'fb-bar'), i = E('i'); i.style.width = Math.max(0, Math.min(100, pct)) + '%'; b.append(i); return b; };
  const janelaAtual = () => { const p = dash.params(); return crm.janela(p.periodo, p.ref); };
  const desenharGerencial = () => {
    const top = $('crm-top'), cards = $('crm-cards'), fil = $('crm-filtro');
    top.replaceChildren(); cards.replaceChildren(); fil.replaceChildren();
    if (!est.d) { top.append(E('p', 'pc-empty', 'Carregando o CRM…')); return; }
    const j = janelaAtual(), evs = eventos(est.d), props = conta(evs, 'Proposta encaminhada', j), c = {}, vistos = new Set(); let semId = 0;
    props.forEach((e) => { if (vistos.has(e.id)) return; vistos.add(e.id); if (norm(e.lead.concurso) === 'nao identificado') semId++; else c[e.lead.concurso] = (c[e.lead.concurso] || 0) + 1; });
    const rk = Object.entries(c).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 3), rot = crm.rotulo(j);
    top.append(E('p', 'fb-top-per', rot.charAt(0).toUpperCase() + rot.slice(1) + ' · ' + vistos.size + (vistos.size === 1 ? ' lead com proposta encaminhada' : ' leads com proposta encaminhada') + (semId ? ' (' + semId + ' sem concurso identificado)' : '')));
    if (!rk.length) top.append(E('p', 'pc-empty', 'Nenhuma proposta encaminhada com concurso identificado neste período.'));
    else {
      const g = E('div', 'fb-top-grid');
      rk.forEach(([nome, n], i) => { const k = E('div', 'fb-top-card pos' + (i + 1)), pct = Math.round((n / vistos.size) * 100), l = E('span', 'fb-top-l'); l.append((n === 1 ? 'proposta' : 'propostas') + ' · ', E('b', '', pct + '%'), ' do período'); k.append(E('span', 'fb-top-pos', i + 1 + 'º'), E('span', 'fb-top-nome', nome), E('span', 'fb-top-n', n), l, barra(pct)); g.append(k); });
      top.append(g);
    }
    fil.append(seg(FILTROS.map((x) => [x, x]), est.filtro, 'Situação comparada', (v) => { est.filtro = v; desenhar(); }));
    const sel = conta(evs, est.filtro, j), at = conta(evs, 'Atendidos', j), total = sel.length;
    const dados = DEPS.map(([dep, nome]) => ({ dep, nome, n: sel.filter((e) => e.dep === dep).length, at: at.filter((e) => e.dep === dep).length })), max = Math.max(...dados.map((x) => x.n));
    dados.forEach((r) => {
      const lider = max > 0 && r.n === max, k = E('article', 'fb-agent' + (lider ? ' lider' : '')), t = E('div', 'fb-agent-top'), nm = E('div', 'fb-agent-names'), h = E('div', 'fb-hero'), tx = E('div', 'fb-taxa'), tl = E('div', 'fb-taxa-l'), st = E('div', 'fb-stats'), pct = total ? Math.round((r.n / total) * 100) : 0;
      const av = E('div', 'fb-avatar'); av.innerHTML = '<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="25" r="12"/><path d="M8 64c0-14 10.7-23 24-23s24 9 24 23z"/></svg>';
      nm.append(E('strong', 'fb-agent-name', r.nome), E('span', 'fb-agent-dep', r.dep)); t.append(av, nm); if (lider) t.append(E('span', 'fb-badge', 'Maior quantidade'));
      h.append(E('span', 'fb-hero-n', r.n), E('span', 'fb-hero-l', est.filtro.toLowerCase())); tl.append(E('span', '', 'Participação no total da equipe'), E('b', '', pct + '%')); tx.append(tl, barra(pct));
      [[r.at, 'Leads atendidos'], [total, 'Total da equipe']].forEach(([v, x]) => { const s = E('div', 'fb-stat'); s.append(E('span', 'fb-stat-n', v), E('span', 'fb-stat-l', x)); st.append(s); });
      k.append(t, h, tx, st); cards.append(k);
    });
  };

  // ---------- Chat ----------
  const SUG = ['Comparativo de leads atendidos por atendente', 'Propostas encaminhadas por departamento nesta semana', 'Propostas encaminhadas por concurso neste mês', 'Situação atual dos leads por atendente'];
  const balao = (cls, ...nos) => { const m = E('div', 'crm-msg ' + cls); m.append(...nos); const c = $('crm-msgs'); c.append(m); c.scrollTop = m.offsetTop - c.offsetTop - 8; return m; };
  const sugestoes = () => { const s = E('div', 'crm-sug'); SUG.forEach((t) => { const b = E('button', '', t); b.type = 'button'; b.onclick = () => perguntar(t); s.append(b); }); return s; };
  const perguntar = (texto) => {
    balao('eu', texto);
    if (!est.d) { balao('bot', E('p', '', 'O CRM ainda está carregando. Tente de novo em alguns segundos.')); return; }
    const q = interpretar(texto, est.d);
    if (q.erro) { balao('bot', E('p', '', q.erro), ...(q.sugerir ? [sugestoes()] : [])); return; }
    const r = relatorio(q, est.d), h = E('p'), det = E('p', 'crm-aviso', r.detalhe); h.append(E('b', '', r.titulo));
    if (!r.total.some(Boolean)) { balao('bot', h, det, E('p', '', 'Não há registros no CRM para esse pedido.')); return; }
    const w = E('div', 'pc-tablewrap'), t = E('table', 'pc-table'), hd = E('tr'), th = E('thead'), bd = E('tbody'), uma = r.cols.length === 2, max = Math.max(...r.linhas.map((l) => l.v[0]), 1);
    r.cols.forEach((c, i) => hd.append(E('th', i ? 'n' : '', c))); if (uma) hd.append(E('th', '', '')); th.append(hd);
    r.linhas.forEach((l) => { const tr = bd.insertRow(); tr.insertCell().textContent = l.k; l.v.forEach((v) => { const c = tr.insertCell(); c.className = 'n'; c.textContent = v; }); if (uma) tr.insertCell().append(barra((l.v[0] / max) * 100)); });
    const tot = bd.insertRow(); tot.className = 'tot'; tot.insertCell().textContent = 'Total'; r.total.forEach((v) => { const c = tot.insertCell(); c.className = 'n'; c.textContent = v; }); if (uma) tot.insertCell();
    t.append(th, bd); w.append(t);
    const cp = E('button', 'crm-copiar', 'Copiar tabela'); cp.type = 'button';
    cp.onclick = () => { const txt = [r.titulo, r.detalhe, r.cols.join('\t'), ...r.linhas.map((l) => [l.k, ...l.v].join('\t')), ['Total', ...r.total].join('\t')].join('\n'); navigator.clipboard.writeText(txt).then(() => { cp.textContent = 'Copiado'; }, () => { cp.textContent = 'Não foi possível copiar'; }); };
    balao('bot', h, det, w, cp);
  };

  const desenhar = () => { fecharPop(); if (est.tela === 'crm') desenharCrm(); else if (est.tela === 'visao-crm') desenharGerencial(); };
  window.crmTela = (id) => { est.tela = id; $('filtros').querySelectorAll(':scope > :not(#pc-live)').forEach((e) => { e.style.display = id === 'crm' ? 'none' : ''; }); if (visivel()) { desenhar(); carregar(); } else fecharPop(); };
  $('crm-form').addEventListener('submit', (e) => { e.preventDefault(); const i = $('crm-q'), v = i.value.trim(); if (!v) return; i.value = ''; perguntar(v); });
  balao('bot', E('p', '', 'Peça um relatório ou comparativo. Eu respondo só com o que está registrado no CRM.'), sugestoes());
  let assin = '';
  dash.onData(() => { const p = JSON.stringify(dash.params()); if (p !== assin) { assin = p; if (est.tela === 'visao-crm') desenhar(); } });
  setInterval(() => { if (visivel() && document.visibilityState === 'visible') carregar(); }, 45000);

  // ---------- Caixa de indisponibilidade ----------
  window.escolherIndisponibilidade = (nome) => new Promise((ok) => {
    const f = E('div', 'fbpin-fundo'), c = E('div', 'fbpin-caixa'); c.setAttribute('role', 'dialog'); c.setAttribute('aria-modal', 'true'); c.setAttribute('aria-label', 'Período de indisponibilidade');
    c.innerHTML = '<h3></h3><p class="fbpin-sub">Escolha por quanto tempo ficará fora da distribuição.</p>' +
      '<label class="fbind-op"><input type="radio" name="fbind" value="dias" checked><span>Definir quantidade de dias<br><input type="number" min="1" max="365" step="1" value="1" aria-label="Quantidade de dias"></span></label>' +
      '<label class="fbind-op"><input type="radio" name="fbind" value="ferias"><span>Férias<small>30 dias indisponível</small></span></label><p class="fbind-volta" role="status"></p>' +
      '<div class="fbpin-bts"><button type="button" class="n">Cancelar</button><button type="button" class="fbpin-ok">Continuar</button></div>';
    c.querySelector('h3').textContent = nome + ': ficar indisponível';
    const num = c.querySelector('input[type=number]'), volta = c.querySelector('.fbind-volta'), bt = c.querySelector('.fbpin-ok');
    const ler = () => { const fer = c.querySelector('input[value=ferias]').checked, n = fer ? 30 : Number(num.value); return { motivo: fer ? 'Férias' : 'Dias definidos', dias: n, ok: Number.isInteger(n) && n >= 1 && n <= 365 }; };
    const ver = () => { const v = ler(); bt.disabled = !v.ok; volta.textContent = v.ok ? 'Volta a receber leads em ' + crm.dm(crm.addDias(crm.hoje(), v.dias)) + '/' + crm.addDias(crm.hoje(), v.dias).slice(0, 4) + ' (hoje conta como o 1º dia).' : 'Digite um número de dias entre 1 e 365.'; };
    const fim = (v) => { f.remove(); ok(v); };
    num.addEventListener('focus', () => { c.querySelector('input[value=dias]').checked = true; ver(); });
    c.addEventListener('input', ver); c.addEventListener('change', ver);
    f.addEventListener('keydown', (e) => { if (e.key === 'Escape') fim(null); if (e.key === 'Enter' && !bt.disabled && e.target !== c.querySelector('.n')) { e.preventDefault(); fim(ler()); } });
    f.addEventListener('mousedown', (e) => { if (e.target === f) fim(null); });
    c.querySelector('.n').onclick = () => fim(null); bt.onclick = () => fim(ler());
    f.append(c); document.body.append(f); ver(); num.focus(); num.select();
  });
})();
