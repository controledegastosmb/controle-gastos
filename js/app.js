// ============================================================
//  CONTROLE DE GASTOS — app.js
// ============================================================
(() => {
  "use strict";

  const CFG = window.APP_CONFIG || {};
  const ONLINE = !!(CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY);
  const sb = ONLINE ? window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY) : null;
  const DIAS_AVISO = Number(CFG.DIAS_AVISO) || 5;

  const CATEGORIAS_PADRAO = [
    { nome: "Água",              icone: "💧", cor: "#0ea5e9" },
    { nome: "Luz",               icone: "💡", cor: "#eab308" },
    { nome: "Gás",               icone: "🔥", cor: "#f97316" },
    { nome: "Internet Fixa",     icone: "🌐", cor: "#2563eb" },
    { nome: "Internet Móvel",    icone: "📱", cor: "#06b6d4" },
    { nome: "Aluguel / Moradia", icone: "🏠", cor: "#8b5a2b" },
    { nome: "Mercado",           icone: "🛒", cor: "#16a34a" },
    { nome: "Combustível",       icone: "⛽", cor: "#dc2626" },
    { nome: "Transporte",        icone: "🚌", cor: "#64748b" },
    { nome: "Saúde",             icone: "🩺", cor: "#db2777" },
    { nome: "Educação",          icone: "📚", cor: "#0d9488" },
    { nome: "Lazer",             icone: "🎉", cor: "#a855f7" },
    { nome: "Beleza",            icone: "💇", cor: "#ec4899" },
    { nome: "Eletrônicos",       icone: "🔌", cor: "#0ea5e9" },
    { nome: "Pesca / Hobby",     icone: "🎣", cor: "#0d9488" },
    { nome: "Vestuário",         icone: "👕", cor: "#f97316" },
    { nome: "Casa",              icone: "🛋️", cor: "#8b5a2b" },
    { nome: "Outros",            icone: "📦", cor: "#6b7280" }
  ];

  const CARTOES_PADRAO = [
    { nome: "Cartão 1", cor: "#7c3aed" },
    { nome: "Cartão 2", cor: "#c026d3" },
    { nome: "Cartão 3", cor: "#2563eb" },
    { nome: "Cartão 4", cor: "#be123c" }
  ];
  const FORMA_CARTAO = "Cartão de crédito";
  // Histórico já pago (entra como PAGO automaticamente):
  //  - cartão: faturas com vencimento até 10/12/2026 (compras até 03/12/2026)
  //  - demais contas: vencimento antes de 01/12/2026
  const CORTE_PAGOS_CARTAO = "2026-12-11";
  const CORTE_PAGOS_OUTROS = "2026-12-01";
  const marcarHistoricoPago = (l) => {
    const corte = (l.cartao_id || l.forma_pagamento === FORMA_CARTAO) ? CORTE_PAGOS_CARTAO : CORTE_PAGOS_OUTROS;
    return (!l.pago && l.vencimento < corte) ? { ...l, pago: true, data_pagamento: l.vencimento } : l;
  };

  // Palavras da descrição -> categoria (pelo nome da categoria, sem acento)
  const REGRAS = [
    [/\b(agua|saneamento|sabesp|saneago|copasa|cedae|compesa|embasa|caesb|sanepar|casan|cagece|caern|cagepa|deso|casal)\b/, "agua"],
    [/\b(luz|energia|eletrica|eletricidade|enel|cemig|equatorial|celpe|coelba|cosern|light|copel|neoenergia|cpfl|celesc|energisa)\b/, "luz"],
    [/\b(gas|botijao|comgas|ultragaz|liquigas|supergasbras|nacional gas)\b/, "gas"],
    [/\b(internet|wifi|wi-fi|fibra|banda larga|net|provedor)\b/, "internet fixa"],
    [/\b(celular|chip|plano movel|recarga|claro|vivo|tim|dados moveis|internet movel)\b/, "internet movel"],
    [/\b(aluguel|condominio|iptu|moradia)\b/, "aluguel"],
    [/\b(mercado|supermercado|atacadao|atacarejo|assai|feira|padaria|acougue|hortifruti)\b/, "mercado"],
    [/\b(gasolina|combustivel|etanol|alcool|diesel|posto|abastec\w*)\b/, "combust"],
    [/\b(uber|99|onibus|metro|passagem|estacionamento|pedagio|taxi)\b/, "transporte"],
    [/\b(farmacia|remedio|medicamento|consulta|exame|plano de saude|dentista|hospital|drogaria)\b/, "saude"],
    [/\b(escola|faculdade|curso|mensalidade escolar|livro|material escolar|apostila)\b/, "educa"],
    [/\b(cinema|restaurante|lanche|ifood|bar|show|viagem|netflix|spotify|streaming|pizza|lanchonete|sorvete)\b/, "lazer"],
    [/\b(cabelo|salao|barbearia|barbeiro|manicure|unha|maquiagem|perfume|cosmetico\w*|estetica|depilacao|pintura de cabelo)\b/, "beleza"],
    [/\b(tv|televisao|notebook|computador|eletronico\w*|caixa de som|carregador|fone|headset|tablet|monitor|impressora)\b/, "eletronic"],
    [/\b(pesca|anzol|vara|isca|molinete|carretilha|kasart)\b/, "pesca"],
    [/\b(roupa|camisa|camiseta|calca|bermuda|tenis|sapato|sandalia|vestido|renner|riachuelo|cea|hering)\b/, "vestuario"],
    [/\b(moveis|movel|cama|colchao|panela|utensilio\w*|decoracao|sofa|armario|tok stok|magalu casa)\b/, "casa"],
    [/\b(academia|gym|crossfit|pilates|musculacao|personal)\b/, "academia"]
  ];
  const semAcento = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const ehCatCartao = (c) => !!c && /cartao/.test(semAcento(c.nome));

  // ---------------- Utilidades ----------------
  const $ = (id) => document.getElementById(id);
  const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
  const fmt = (v) => moeda.format(Number(v) || 0);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : "id-" + Date.now() + "-" + Math.random().toString(16).slice(2));
  const MESES = ["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];
  const MESES_C = ["jan","fev","mar","abr","mai","jun","jul","ago","set","out","nov","dez"];

  function hojeISO() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
  function dataBR(iso) {
    if (!iso) return "—";
    const [a, m, d] = iso.split("-");
    return `${d}/${m}/${a}`;
  }
  function parseValor(txt) {
    if (typeof txt === "number") return txt;
    let s = String(txt || "").replace(/[R$\s]/g, "");
    if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
    const n = parseFloat(s);
    return isNaN(n) ? NaN : Math.round(n * 100) / 100;
  }
  function valorParaCampo(v) {
    return (Number(v) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  // soma meses numa data ISO, ajustando dia 31 -> último dia do mês
  function somaMeses(iso, n) {
    const [a, m, d] = iso.split("-").map(Number);
    const alvo = new Date(a, m - 1 + n, 1);
    const ultimo = new Date(alvo.getFullYear(), alvo.getMonth() + 1, 0).getDate();
    const dia = Math.min(d, ultimo);
    return `${alvo.getFullYear()}-${String(alvo.getMonth() + 1).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
  }
  function limitesMes(ym) {
    const [a, m] = ym.split("-").map(Number);
    const ultimo = new Date(a, m, 0).getDate();
    return [`${ym}-01`, `${ym}-${String(ultimo).padStart(2, "0")}`];
  }
  function ymSoma(ym, n) { return somaMeses(`${ym}-01`, n).slice(0, 7); }
  function diasAte(iso) {
    const h = new Date(hojeISO() + "T00:00:00");
    const d = new Date(iso + "T00:00:00");
    return Math.round((d - h) / 86400000);
  }

  let toastTimer;
  function toast(msg, erro = false, acao = null, ms = 2600) {
    const t = $("toast");
    $("toast-msg").textContent = msg;
    const b = $("toast-acao");
    if (acao) {
      b.textContent = acao.txt; b.classList.remove("oculto");
      b.onclick = () => { t.classList.remove("mostrar"); b.onclick = null; acao.fn(); };
    } else { b.classList.add("oculto"); b.onclick = null; }
    t.classList.toggle("erro-t", erro);
    t.classList.add("mostrar");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("mostrar"), acao ? (ms || 10000) : ms);
  }

  // ---------------- Camada de dados ----------------
  // Online = Supabase | Local = localStorage (para teste)
  const Local = {
    ler(t) { try { return JSON.parse(localStorage.getItem("cg_" + t)) || []; } catch { return []; } },
    gravar(t, dados) { localStorage.setItem("cg_" + t, JSON.stringify(dados)); }
  };

  // Se o banco ainda não tiver uma coluna nova (SQL de atualização não rodado),
  // tira o campo e tenta de novo — assim o lançamento NUNCA se perde.
  async function comTolerancia(linhas, fn) {
    let atual = Array.isArray(linhas) ? linhas.map((l) => ({ ...l })) : { ...linhas };
    for (let tentativa = 0; tentativa < 8; tentativa++) {
      const res = await fn(atual);
      const msg = res.error && (res.error.message || "");
      const m = msg && (msg.match(/Could not find the '([^']+)' column/i) || msg.match(/column "?([a-z_]+)"? of relation .* does not exist/i));
      if (!m) return res;
      const col = m[1];
      console.warn("Coluna ausente no banco, salvando sem ela:", col);
      if (!E.colunasAusentes) E.colunasAusentes = new Set();
      E.colunasAusentes.add(col);
      atual = Array.isArray(atual) ? atual.map((l) => { const c = { ...l }; delete c[col]; return c; }) : (() => { const c = { ...atual }; delete c[col]; return c; })();
    }
    return await fn(atual);
  }

  const DB = {
    async select(tabela, { de, ate } = {}) {
      if (ONLINE) {
        // busca em páginas de 1000 (limite do Supabase por consulta)
        const todos = [];
        for (let ini = 0; ; ini += 1000) {
          let q = sb.from(tabela).select("*").order("id").range(ini, ini + 999);
          if (de) q = q.gte("vencimento", de);
          if (ate) q = q.lte("vencimento", ate);
          const { data, error } = await q;
          if (error) throw error;
          todos.push(...data);
          if (data.length < 1000) break;
        }
        return todos;
      }
      let dados = Local.ler(tabela);
      if (de) dados = dados.filter((r) => r.vencimento >= de);
      if (ate) dados = dados.filter((r) => r.vencimento <= ate);
      return dados;
    },
    async insert(tabela, linhas) {
      if (ONLINE) {
        if (E.donoId) linhas = linhas.map((l) => ({ user_id: E.donoId, ...l }));
        const { data, error } = await comTolerancia(linhas, (l) => sb.from(tabela).insert(l).select());
        if (error) throw error;
        return data;
      }
      const dados = Local.ler(tabela);
      const novas = linhas.map((l) => ({ id: uuid(), created_at: new Date().toISOString(), ...l }));
      Local.gravar(tabela, dados.concat(novas));
      return novas;
    },
    async upsert(tabela, linhas) {
      if (!linhas.length) return [];
      if (ONLINE) {
        const { data, error } = await comTolerancia(linhas, (l) => sb.from(tabela).upsert(l).select());
        if (error) throw error;
        return data;
      }
      const dados = Local.ler(tabela);
      const mapa = new Map(dados.map((r) => [r.id, r]));
      linhas.forEach((l) => mapa.set(l.id, { ...(mapa.get(l.id) || {}), ...l }));
      Local.gravar(tabela, [...mapa.values()]);
      return linhas;
    },
    async update(tabela, id, patch) {
      if (ONLINE) {
        const { error } = await comTolerancia(patch, (p) => (Object.keys(p).length ? sb.from(tabela).update(p).eq("id", id) : Promise.resolve({ error: null })));
        if (error) throw error;
        return;
      }
      Local.gravar(tabela, Local.ler(tabela).map((r) => (r.id === id ? { ...r, ...patch } : r)));
    },
    async remove(tabela, coluna, valor, extra) {
      // extra: { gteVenc } para excluir só parcelas futuras
      if (ONLINE) {
        let q = sb.from(tabela).delete().eq(coluna, valor);
        if (extra && extra.gteVenc) q = q.gte("vencimento", extra.gteVenc);
        const { error } = await q;
        if (error) throw error;
        return;
      }
      Local.gravar(tabela, Local.ler(tabela).filter((r) => {
        if (r[coluna] !== valor) return true;
        if (extra && extra.gteVenc) return r.vencimento < extra.gteVenc;
        return false;
      }));
    },
    async limparRef(col, id) {
      if (ONLINE) {
        const { error } = await sb.from("despesas").update({ [col]: null }).eq(col, id);
        if (error) throw error;
        return;
      }
      Local.gravar("despesas", Local.ler("despesas").map((r) => (r[col] === id ? { ...r, [col]: null } : r)));
    },
    async contarRef(col, id) {
      if (ONLINE) {
        const { count, error } = await sb.from("despesas").select("id", { count: "exact", head: true }).eq(col, id);
        if (error) throw error;
        return count || 0;
      }
      return Local.ler("despesas").filter((r) => r[col] === id).length;
    },
    limparCategoria(id) { return this.limparRef("categoria_id", id); },
    contarPorCategoria(id) { return this.contarRef("categoria_id", id); }
  };

  // ---------------- Ganchos (módulos extras em js/modulos.js) ----------------
  const HOOKS = { inicio: [], carregar: [], render: [], aba: [], salvarDespesa: [] };

  function registrarSW() {
    if (!("serviceWorker" in navigator) || location.protocol === "file:") return;
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }

  // ---------------- Estado ----------------
  const E = {
    mes: hojeISO().slice(0, 7),
    categorias: [],
    cartoes: [],
    selecao: false,
    selecionadas: new Set(),
    despesas: [],      // do mês atual
    hist: [],          // últimos 12 meses (para gráfico)
    graficos: {}
  };
  // ---- Fatura do cartão ----
  // compra antes do dia de fechamento -> fatura que fecha neste mês; no dia do fechamento ou depois -> próxima
  function vencFatura(cartao, dataCompra) {
    if (!cartao || !cartao.dia_fechamento || !cartao.dia_vencimento || !dataCompra) return null;
    const F = +cartao.dia_fechamento, V = +cartao.dia_vencimento;
    const [a, m, d] = dataCompra.split("-").map(Number);
    let ymFecha = `${a}-${String(m).padStart(2, "0")}`;
    if (d >= F) ymFecha = ymSoma(ymFecha, 1);
    const ymVenc = V > F ? ymFecha : ymSoma(ymFecha, 1);
    return diaNoMes(ymVenc, V);
  }
  function diaNoMes(ym, dia) {
    const [a, m] = ym.split("-").map(Number);
    const ultimo = new Date(a, m, 0).getDate();
    return `${ym}-${String(Math.min(dia, ultimo)).padStart(2, "0")}`;
  }
  // período de compras da fatura que vence no mês ym
  function periodoFatura(cartao, ym) {
    if (!cartao || !cartao.dia_fechamento || !cartao.dia_vencimento) return null;
    const F = +cartao.dia_fechamento, V = +cartao.dia_vencimento;
    const ymFecha = V > F ? ym : ymSoma(ym, -1);
    const fim = somaDias(diaNoMes(ymFecha, F), -1);
    const ini = diaNoMes(ymSoma(ymFecha, -1), F);
    return { ini, fim, venc: diaNoMes(ym, V) };
  }
  function somaDias(iso, n) {
    const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
  const difMeses = (isoA, isoB) => { const [a1, m1] = isoA.split("-").map(Number), [a2, m2] = isoB.split("-").map(Number); return (a2 - a1) * 12 + (m2 - m1); };
  const nomeMesAno = (iso) => `${MESES[+iso.slice(5, 7) - 1]}/${iso.slice(0, 4)}`;

  // limite: soma de tudo que ainda não foi pago no cartão (inclui parcelas futuras)
  function usoCartao(c) {
    const usado = (E.todas || []).filter((d) => d.cartao_id === c.id && !d.pago).reduce((s, d) => s + Number(d.valor), 0);
    const lim = Number(c.limite) || 0;
    return { usado, lim, disp: lim - usado, pct: lim ? (usado / lim) * 100 : 0, estourou: lim > 0 && usado > lim };
  }
  function htmlLimite(c, claro = true) {
    const u = usoCartao(c);
    if (!u.lim) return "";
    return `<div class="limite-c ${u.estourou ? "estourou" : ""}">
      <div class="limite-txt">Limite ${fmt(u.lim)} · usado ${fmt(u.usado)} · ${u.estourou ? `<b>⚠️ ultrapassou ${fmt(-u.disp)}</b>` : `disponível ${fmt(u.disp)}`}</div>
      <div class="limite-barra"><i style="width:${Math.min(100, u.pct)}%"></i></div></div>`;
  }

  const cartaoPorId = (id) => E.cartoes.find((c) => c.id === id) || null;
  const catPorId = (id) => E.categorias.find((c) => c.id === id) || { nome: "Sem categoria", icone: "❔", cor: "#9ca3af" };

  // ---------------- Autenticação ----------------
  function emailDoUsuario(u) {
    u = u.trim().toLowerCase();
    const dom = (CFG.DOMINIO_EMAIL || "").trim();
    return u + (dom.startsWith("@") ? dom : "@" + dom);
  }

  async function iniciar() {
    configurarOlhos();
    if (!ONLINE) {
      $("aviso-local").classList.remove("oculto");
      $("btn-sair").classList.add("oculto");
      $("btn-senha").classList.add("oculto");
      $("usuario-nome").textContent = "Modo local";
      return entrarNoApp();
    }
    const { data } = await sb.auth.getSession();
    if (data.session) {
      $("usuario-nome").textContent = data.session.user.email.split("@")[0];
      entrarNoApp();
    } else {
      $("tela-login").classList.remove("oculto");
      $("login-usuario").focus();
    }
  }

  $("form-login").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    $("login-erro").textContent = "";
    const usuarioDigitado = $("login-usuario").value.trim();
    if (!usuarioDigitado || usuarioDigitado.includes("@") || /\s/.test(usuarioDigitado)) {
      $("login-erro").textContent = "Digite somente o nome de usuário (ex.: marcelo.melo), sem e-mail.";
      $("login-usuario").focus();
      return;
    }
    const btn = ev.submitter || ev.target.querySelector("button[type=submit]");
    btn.disabled = true; btn.textContent = "Entrando...";
    const emailLogin = emailDoUsuario(usuarioDigitado);
    const { data, error } = await sb.auth.signInWithPassword({
      email: emailLogin,
      password: $("login-senha").value
    });
    btn.disabled = false; btn.textContent = "Entrar";
    if (error) {
      const msg = (error.message || "").toLowerCase();
      if (msg.includes("not confirmed")) {
        $("login-erro").textContent = "Usuário ainda não confirmado no Supabase (marque Auto Confirm User).";
      } else if (msg.includes("invalid login") || msg.includes("invalid credentials")) {
        $("login-erro").textContent = "Usuário ou senha incorretos.";
      } else {
        $("login-erro").textContent = "Erro ao entrar: " + error.message;
      }
      return;
    }
    $("usuario-nome").textContent = data.user.email.split("@")[0];
    $("tela-login").classList.add("oculto");
    entrarNoApp();
  });

  $("btn-sair").addEventListener("click", async () => {
    await sb.auth.signOut();
    location.reload();
  });

  function configurarOlhos() {
    document.querySelectorAll(".olho").forEach((b) => {
      b.addEventListener("click", () => {
        const inp = $(b.dataset.alvo);
        const mostrar = inp.type === "password";
        inp.type = mostrar ? "text" : "password";
        b.classList.toggle("ativo", mostrar);
        b.textContent = mostrar ? "🙈" : "👁";
      });
    });
  }

  // Trocar senha
  $("btn-senha").addEventListener("click", () => {
    $("form-senha").reset(); $("senha-msg").textContent = "";
    abrirModal("modal-senha");
  });
  $("form-senha").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const s1 = $("nova-senha").value, s2 = $("nova-senha2").value;
    if (s1 !== s2) { $("senha-msg").textContent = "As senhas não conferem."; return; }
    const { error } = await sb.auth.updateUser({ password: s1 });
    if (error) { $("senha-msg").textContent = "Erro: " + error.message; return; }
    fecharModal("modal-senha");
    toast("Senha alterada com sucesso!");
  });

  // ---------------- Entrada no app ----------------
  async function entrarNoApp() {
    $("app").classList.remove("oculto");
    $("fab-nova").classList.remove("oculto");
    $("mes-atual").value = E.mes;
    try {
      await carregarCategorias();
      await carregarCartoes();
      for (const f of HOOKS.inicio) await f();
      await carregarMes();
      registrarSW();
    } catch (e) {
      console.error(e);
      toast((String(e.message||e).includes("permission denied") ? "Sem permissão no banco: rode o arquivo supabase/corrigir-permissoes.sql no Supabase." : "Erro ao carregar dados: " + (e.message || e)), true);
    }
  }

  async function carregarCategorias() {
    let cats = await DB.select("categorias");
    if (!cats.length) {
      cats = await DB.insert("categorias", CATEGORIAS_PADRAO.map((c, i) => ({ ...c, ordem: i })));
    }
    cats.sort((a, b) => (a.ordem ?? 999) - (b.ordem ?? 999) || a.nome.localeCompare(b.nome));
    E.categorias = cats;
    renderSelectsCategoria();
    renderAtalhos();
    renderCategorias();
  }

  async function carregarCartoes() {
    let cs = [];
    try { cs = await DB.select("cartoes"); }
    catch (e) {
      console.error(e);
      toast("Tabela de cartões não encontrada: rode o arquivo supabase/atualizar-cartoes.sql no Supabase.", true);
      E.cartoes = []; renderSelectsCartao(); renderCartoesLista(); return;
    }
    cs.sort((a, b) => (a.ordem ?? 999) - (b.ordem ?? 999) || a.nome.localeCompare(b.nome));
    E.cartoes = cs;
    renderSelectsCartao();
    renderCartoesLista();
  }

  function renderSelectsCartao() {
    const opts = E.cartoes.map((c) => `<option value="${c.id}">💳 ${esc(c.nome)}</option>`).join("");
    const atualD = $("d-cartao").value;
    $("d-cartao").innerHTML = `<option value="">— escolha o cartão —</option>${opts}`;
    if (atualD) $("d-cartao").value = atualD;
    const atualF = $("f-cartao").value;
    $("f-cartao").innerHTML = `<option value="">Todos os cartões / formas</option>${opts}<option value="__cartao">💳 Qualquer cartão</option><option value="__outros">Sem cartão</option>`;
    $("f-cartao").value = atualF;
  }

  async function carregarMes() {
    const [de, ate] = limitesMes(E.mes);
    const inicioHist = limitesMes(ymSoma(E.mes, -11))[0];
    E.todas = await DB.select("despesas");
    for (const f of HOOKS.carregar) { if (await f()) E.todas = await DB.select("despesas"); }
    E.hist = E.todas.filter((d) => d.vencimento >= inicioHist && d.vencimento <= ate);
    E.despesas = E.hist.filter((d) => d.vencimento >= de && d.vencimento <= ate);
    renderTudo();
  }

  // ---------------- Navegação de mês ----------------
  $("mes-ant").addEventListener("click", () => mudarMes(ymSoma(E.mes, -1)));
  $("mes-prox").addEventListener("click", () => mudarMes(ymSoma(E.mes, 1)));
  $("mes-atual").addEventListener("change", (e) => e.target.value && mudarMes(e.target.value));
  function mudarMes(ym) { E.mes = ym; $("mes-atual").value = ym; carregarMes(); }

  // ---------------- Abas ----------------
  document.querySelectorAll(".aba").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll(".aba").forEach((x) => x.classList.toggle("ativa", x === b));
    document.querySelectorAll(".painel").forEach((p) => p.classList.add("oculto"));
    $("aba-" + b.dataset.aba).classList.remove("oculto");
    E.aba = b.dataset.aba;
    if (b.dataset.aba === "resumo") renderResumo();
    HOOKS.aba.forEach((f) => f(b.dataset.aba));
    $("fab-nova").title = b.dataset.aba === "receitas" ? "Nova receita" : "Nova despesa";
  }));

  // ---------------- Status ----------------
  function statusDe(d) {
    if (d.pago) return { cod: "pago", txt: "✔ Pago", cls: "st-pago" };
    const dias = diasAte(d.vencimento);
    if (dias < 0) return { cod: "vencida", txt: `Vencida há ${-dias}d`, cls: "st-vencida" };
    if (dias === 0) return { cod: "pendente", txt: "Vence hoje", cls: "st-avencer" };
    if (dias <= DIAS_AVISO) return { cod: "pendente", txt: `Vence em ${dias}d`, cls: "st-avencer" };
    return { cod: "pendente", txt: "A pagar", cls: "st-pendente" };
  }

  // ---------------- Render ----------------
  function renderTudo() {
    renderIndicadores();
    renderLista();
    if (!$("aba-resumo").classList.contains("oculto")) renderResumo();
    HOOKS.render.forEach((f) => { try { f(); } catch (e) { console.error(e); } });
  }

  function renderIndicadores() {
    const ds = E.despesas;
    const total = ds.reduce((s, d) => s + Number(d.valor), 0);
    const pagas = ds.filter((d) => d.pago);
    const pago = pagas.reduce((s, d) => s + Number(d.valor), 0);
    const abertas = ds.filter((d) => !d.pago);
    const venc = abertas.filter((d) => diasAte(d.vencimento) < 0);
    $("ind-total").textContent = fmt(total);
    $("ind-qtd").textContent = `${ds.length} despesa${ds.length === 1 ? "" : "s"}`;
    $("ind-pago").textContent = fmt(pago);
    $("ind-pago-pct").textContent = total ? `${Math.round((pago / total) * 100)}% do mês` : "0%";
    $("ind-apagar").textContent = fmt(total - pago);
    $("ind-apagar-qtd").textContent = `${abertas.length} conta${abertas.length === 1 ? "" : "s"}`;
    $("ind-vencidas").textContent = fmt(venc.reduce((s, d) => s + Number(d.valor), 0));
    $("ind-vencidas-qtd").textContent = `${venc.length} conta${venc.length === 1 ? "" : "s"}`;
  }

  function filtradas() {
    const busca = $("f-busca").value.trim().toLowerCase();
    const cat = $("f-categoria").value;
    const st = $("f-status").value;
    const ct = $("f-cartao").value;
    return (E.periodo === "geral" ? (E.todas || []) : E.despesas)
      .filter((d) => {
        if (!ct) return true;
        const usaCartao = d.forma_pagamento === FORMA_CARTAO || !!d.cartao_id;
        if (ct === "__cartao") return usaCartao;
        if (ct === "__outros") return !usaCartao;
        if (ct === "__semid") return usaCartao && !d.cartao_id;
        return d.cartao_id === ct;
      })
      .filter((d) => !busca || (d.descricao || "").toLowerCase().includes(busca) || (d.observacao || "").toLowerCase().includes(busca))
      .filter((d) => !cat || (cat === "__sem" ? !d.categoria_id : d.categoria_id === cat))
      .filter((d) => {
        if (!st) return true;
        const s = statusDe(d).cod;
        if (st === "pendente") return !d.pago;
        return s === st;
      })
      .sort((a, b) => (a.pago - b.pago) || a.vencimento.localeCompare(b.vencimento) || a.descricao.localeCompare(b.descricao));
  }

  // valor total da compra parcelada (só visualização)
  function totalCompra(d) {
    if (!(d.total_parcelas > 1)) return Number(d.valor);
    if (d.grupo_parcela) {
      const g = (E.todas || []).filter((x) => x.grupo_parcela === d.grupo_parcela);
      if (g.length === d.total_parcelas) return g.reduce((s, x) => s + Number(x.valor), 0);
    }
    return Number(d.valor) * d.total_parcelas;
  }
  const htmlValorParcela = (d) => d.total_parcelas > 1
    ? `${fmt(d.valor)}<small class="total-compra">parcela · total ${fmt(totalCompra(d))}</small>`
    : fmt(d.valor);

  function linhaDespesa(d) {
    const c = catPorId(d.categoria_id);
    const st = statusDe(d);
    const parc = d.total_parcelas > 1 ? `<span class="chip">${d.parcela}/${d.total_parcelas}</span>` : "";
    const fixa = d.fixa ? `<span class="chip fixa">fixa</span>` : "";
    const obs = (d.data_compra ? `<small>🛍️ compra em ${dataBR(d.data_compra)}${d.venc_manual && d.observacao !== "Importado da fatura" ? " · vencimento ajustado por você" : ""}</small>` : "") + (d.observacao ? `<small>${esc(d.observacao)}</small>` : "");
    const comp = d.comprovante ? ` <button class="clipe" data-acao="comprovante" title="Ver comprovante">📎</button>` : "";
    const sel = E.selecao ? `<input type="checkbox" class="sel-lote" data-acao="selecionar" ${E.selecionadas.has(d.id) ? "checked" : ""} title="Selecionar" />` : "";
    return `<tr class="${d.pago ? "paga" : ""} ${E.selecao && E.selecionadas.has(d.id) ? "selecionada" : ""}" data-id="${d.id}">
      <td class="c-check">${sel || `<button class="toggle-pago ${d.pago ? "on" : ""}" data-acao="pagar" title="${d.pago ? "Marcar como não paga" : "Marcar como paga"}">${d.pago ? "✓" : ""}</button>`}</td>
      <td class="td-venc">${dataBR(d.vencimento)}</td>
      <td class="td-desc"><div class="desc">${esc(d.descricao)}${parc}${fixa}${comp}${obs}</div></td>
      <td class="td-cat"><span class="tag-cat" style="--cor:${c.cor}">${c.icone || ""} ${esc(c.nome)}</span></td>
      <td class="td-forma">${d.cartao_id && cartaoPorId(d.cartao_id) ? `<span class="tag-cat" style="--cor:${cartaoPorId(d.cartao_id).cor}">💳 ${esc(cartaoPorId(d.cartao_id).nome)}</span>` : esc(d.forma_pagamento || "—")}</td>
      <td class="td-valor dir">${htmlValorParcela(d)}</td>
      <td class="td-status"><span class="status ${st.cls}">${st.txt}</span></td>
      <td class="c-acoes">
        <button class="acao" data-acao="editar" title="Editar">✏️</button>
        <button class="acao" data-acao="excluir" title="Excluir">🗑️</button>
      </td>
    </tr>`;
  }

  // Agrupa: cada cartão (parceladas / avulsas) e depois as demais contas
  function gruposDaLista(lista) {
    const usaCartao = (d) => d.forma_pagamento === FORMA_CARTAO || !!d.cartao_id;
    const grupos = [];
    const porData = (a, b) => (a.data_compra || a.vencimento).localeCompare(b.data_compra || b.vencimento) || a.descricao.localeCompare(b.descricao);
    const porDesc = (a, b) => a.descricao.localeCompare(b.descricao) || (a.parcela || 1) - (b.parcela || 1);
    const addCartao = (chave, nome, cor, itens) => {
      if (!itens.length) return;
      grupos.push({
        chave, nome, cor, cartao: true, itens,
        subs: [
          { nome: "🔁 Compras parceladas", itens: itens.filter((d) => d.total_parcelas > 1).sort(porDesc) },
          { nome: "🛍️ Compras à vista (avulsas)", itens: itens.filter((d) => !(d.total_parcelas > 1)).sort(porData) }
        ].filter((s) => s.itens.length)
      });
    };
    E.cartoes.forEach((c) => addCartao(c.id, c.nome, c.cor, lista.filter((d) => d.cartao_id === c.id)));
    addCartao("__semid", "Cartão não informado", "#6b7280", lista.filter((d) => usaCartao(d) && !cartaoPorId(d.cartao_id)));
    const outras = lista.filter((d) => !usaCartao(d)).sort((a, b) => (a.pago - b.pago) || a.vencimento.localeCompare(b.vencimento) || a.descricao.localeCompare(b.descricao));
    if (outras.length) grupos.push({ chave: "__outras", nome: "Contas e outras formas de pagamento", cor: "#1f7a55", cartao: false, itens: outras, subs: [{ nome: null, itens: outras }] });
    return grupos;
  }

  function renderLista() {
    const lista = filtradas();
    const tb = $("lista-despesas");
    const soma = (arr) => arr.reduce((s, d) => s + Number(d.valor), 0);
    tb.innerHTML = gruposDaLista(lista).map((g) => {
      const tot = soma(g.itens), aberto = soma(g.itens.filter((d) => !d.pago));
      const todosPagos = g.itens.every((d) => d.pago);
      const cab = `<tr class="grupo-cab" style="--cor:${g.cor}"><td colspan="8">
          <div class="grupo-linha">
            <span class="grupo-nome">${g.cartao ? "💳" : "🧾"} ${esc(g.nome)} <small>${g.itens.length} lançamento(s)</small></span>
            <span class="grupo-tot">Total <b>${fmt(tot)}</b> · a pagar <b>${fmt(aberto)}</b>
              ${g.cartao && !todosPagos ? `<button class="btn btn-leve btn-mini" data-acao="pagar-grupo" data-grupo="${g.chave}">✓ Marcar fatura como paga</button>` : ""}
            </span>
          </div></td></tr>`;
      const corpo = g.subs.map((s) => (s.nome ? `<tr class="grupo-sub"><td colspan="8"><span>${s.nome}</span><b>${s.itens.length} · ${fmt(soma(s.itens))}</b></td></tr>` : "") + s.itens.map(linhaDespesa).join("")).join("");
      return cab + corpo;
    }).join("");
    $("total-filtrado").textContent = fmt(soma(lista));
    const base = E.periodo === "geral" ? (E.todas || []) : E.despesas;
    $("lista-vazia").classList.toggle("oculto", base.length > 0);
    if (base.length && !lista.length) {
      tb.innerHTML = `<tr><td colspan="8" class="vazio">Nenhuma despesa com esses filtros.</td></tr>`;
    }
  }

  async function pagarGrupo(chave) {
    const lista = filtradas();
    const g = gruposDaLista(lista).find((x) => x.chave === chave);
    if (!g) return;
    const abertas = g.itens.filter((d) => !d.pago);
    if (!abertas.length) return;
    const ok = await confirmar("Marcar fatura como paga",
      `Marcar <b>${abertas.length}</b> lançamento(s) do <b>💳 ${esc(g.nome)}</b> como pagos (total ${fmt(abertas.reduce((s, d) => s + Number(d.valor), 0))})?`,
      [{ txt: "Sim, marcar como paga", valor: true }]);
    if (!ok) return;
    try {
      for (const d of abertas) {
        const patch = { pago: true, data_pagamento: hojeISO() };
        await DB.update("despesas", d.id, patch);
        Object.assign(d, patch);
        const h = E.hist.find((x) => x.id === d.id); if (h) Object.assign(h, patch);
      }
      renderTudo();
      toast("Fatura marcada como paga!");
    } catch (e) { toast("Erro: " + e.message, true); }
  }

  document.querySelectorAll("[data-periodo]").forEach((b) => b.addEventListener("click", () => {
    E.periodo = b.dataset.periodo;
    document.querySelectorAll("[data-periodo]").forEach((x) => x.classList.toggle("ativo", x === b));
    renderLista();
  }));
  document.querySelectorAll("[data-resumo]").forEach((b) => b.addEventListener("click", () => {
    E.resumoPA = b.dataset.resumo;
    document.querySelectorAll("[data-resumo]").forEach((x) => x.classList.toggle("ativo", x === b));
    renderParcAvulsa();
  }));

  ["f-busca", "f-categoria", "f-status", "f-cartao"].forEach((id) => $(id).addEventListener("input", renderLista));

  $("lista-despesas").addEventListener("click", async (ev) => {
    const b = ev.target.closest("[data-acao]");
    if (!b) return;
    if (b.dataset.acao === "pagar-grupo") return pagarGrupo(b.dataset.grupo);
    const id = b.closest("tr").dataset.id;
    const d = (E.todas || E.despesas).find((x) => x.id === id) || E.despesas.find((x) => x.id === id);
    if (!d) return;
    if (b.dataset.acao === "selecionar") {
      if (b.checked) E.selecionadas.add(id); else E.selecionadas.delete(id);
      b.closest("tr").classList.toggle("selecionada", b.checked);
      HOOKS.render.forEach((f) => f("lote"));
      return;
    }
    if (b.dataset.acao === "comprovante") return abrirComprovante(d.comprovante);
    if (b.dataset.acao === "pagar") return alternarPago(d);
    if (b.dataset.acao === "editar") return abrirDespesa(d);
    if (b.dataset.acao === "excluir") return excluirDespesa(d);
  });

  async function alternarPago(d) {
    const patch = d.pago ? { pago: false, data_pagamento: null } : { pago: true, data_pagamento: hojeISO() };
    try {
      await DB.update("despesas", d.id, patch);
      Object.assign(d, patch);
      [E.hist, E.despesas, E.todas].forEach((arr) => { const h = (arr || []).find((x) => x.id === d.id); if (h && h !== d) Object.assign(h, patch); });
      renderTudo();
      toast(patch.pago ? `✔ "${d.descricao}" marcada como paga` : `"${d.descricao}" voltou para a pagar`);
    } catch (e) { toast("Erro: " + e.message, true); }
  }

  function renderSelectsCategoria() {
    const opts = E.categorias.map((c) => `<option value="${c.id}">${c.icone || ""} ${esc(c.nome)}</option>`).join("");
    const optsGasto = E.categorias.filter((c) => !ehCatCartao(c)).map((c) => `<option value="${c.id}">${c.icone || ""} ${esc(c.nome)}</option>`).join("");
    $("d-categoria").innerHTML = `<option value="">— com o que gastou? —</option>${optsGasto}`;
    const atual = $("f-categoria").value;
    $("f-categoria").innerHTML = `<option value="">Todas as categorias</option>${opts}<option value="__sem">❔ Sem categoria</option>`;
    $("f-categoria").value = atual;
  }

  function renderAtalhos() {
    $("atalhos").innerHTML = `<button class="atalho atalho-cartao" style="--cor:#7c3aed" data-cat="__cartao"><span class="emo">💳</span>Compra no cartão</button>` +
      E.categorias.filter((c) => !ehCatCartao(c)).map((c) =>
        `<button class="atalho" style="--cor:${c.cor}" data-cat="${c.id}"><span class="emo">${c.icone || "🏷️"}</span>${esc(c.nome)}</button>`
      ).join("");
  }
  $("atalhos").addEventListener("click", (ev) => {
    const b = ev.target.closest(".atalho");
    if (b) abrirDespesa(null, b.dataset.cat);
  });

  // ---------------- Modal genérico ----------------
  function abrirModal(id) { $(id).classList.remove("oculto"); }
  function fecharModal(id) { $(id).classList.add("oculto"); }
  document.querySelectorAll(".modal").forEach((m) => {
    m.addEventListener("click", (ev) => {
      if (ev.target === m || ev.target.closest("[data-fechar]")) fecharModal(m.id);
    });
  });
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") document.querySelectorAll(".modal:not(.oculto)").forEach((m) => fecharModal(m.id));
  });

  function confirmar(titulo, texto, botoes) {
    // botoes: [{txt, valor, cls}]
    return new Promise((res) => {
      $("conf-titulo").textContent = titulo;
      $("conf-texto").innerHTML = texto;
      const area = $("conf-botoes");
      area.innerHTML = "";
      botoes.concat([{ txt: "Cancelar", valor: null, cls: "btn-leve" }]).forEach((b) => {
        const el = document.createElement("button");
        el.className = "btn " + (b.cls || "btn-primario");
        el.textContent = b.txt;
        el.onclick = () => { fecharModal("modal-confirma"); res(b.valor); };
        area.appendChild(el);
      });
      abrirModal("modal-confirma");
    });
  }

  // ---------------- Nova / editar despesa ----------------
  $("btn-nova").addEventListener("click", () => abrirDespesa());
  $("fab-nova").addEventListener("click", () => (E.aba === "receitas" && window.CG.abrirReceita ? window.CG.abrirReceita() : abrirDespesa()));

  function vencimentoPadrao() {
    // se o mês selecionado é o atual, usa hoje; senão, dia 10 do mês selecionado
    const hoje = hojeISO();
    if (hoje.slice(0, 7) === E.mes) return hoje;
    return `${E.mes}-10`;
  }

  function abrirDespesa(d = null, catId = null) {
    const f = $("form-despesa");
    f.reset();
    $("d-id").value = d ? d.id : "";
    $("titulo-modal").textContent = d ? "Editar despesa" : "Nova despesa";
    $("bloco-parcelas").classList.toggle("oculto", !!d);
    $("info-parcela").classList.add("oculto");
    renderSelectsCategoria();
    E.compArquivo = null; E.compRemover = false;
    $("d-comprovante").value = "";
    $("d-comp-atual").innerHTML = d && d.comprovante ? `<a href="#" id="d-comp-ver">📎 ver comprovante atual</a>` : "nenhum";
    $("d-comp-remover").classList.toggle("oculto", !(d && d.comprovante));
    if (d && d.comprovante) $("d-comp-ver").onclick = (ev) => { ev.preventDefault(); abrirComprovante(d.comprovante); };
    if (d) {
      $("d-descricao").value = d.descricao || "";
      const catD = catPorId(d.categoria_id);
      if (d.categoria_id && ehCatCartao(catD)) $("d-categoria").insertAdjacentHTML("beforeend", `<option value="${d.categoria_id}">${catD.icone || ""} ${esc(catD.nome)} (antiga)</option>`);
      $("d-categoria").value = d.categoria_id || "";
      $("d-forma").value = d.forma_pagamento || (d.cartao_id ? FORMA_CARTAO : "");
      if (d.cartao_id) $("d-cartao").value = d.cartao_id;
      $("d-data-compra").value = d.data_compra || "";
      const calc = vencFatura(cartaoPorId(d.cartao_id), d.data_compra);
      E.ajusteFatura = 0;
      E.vencManual = !!(calc && calc !== d.vencimento);
      $("d-valor").value = valorParaCampo(d.valor);
      $("d-vencimento").value = d.vencimento;
      $("d-fixa").checked = !!d.fixa;
      $("d-pago").checked = !!d.pago;
      $("d-data-pag").value = d.data_pagamento || "";
      $("d-obs").value = d.observacao || "";
      if (d.total_parcelas > 1) {
        $("info-parcela").textContent = `Parcela ${d.parcela} de ${d.total_parcelas}. A alteração vale só para esta parcela.`;
        $("info-parcela").classList.remove("oculto");
      }
    } else {
      const viaCartao = catId === "__cartao";
      const c = catId && !viaCartao ? E.categorias.find((x) => x.id === catId) : null;
      $("d-categoria").value = c ? c.id : "";
      $("d-vencimento").value = vencimentoPadrao();
      $("d-descricao").value = c ? c.nome : "";
      $("d-parcelas").value = 1;
      if (viaCartao) { $("d-forma").value = FORMA_CARTAO; $("d-descricao").value = ""; }
      if (c && /(água|agua|luz|gás|gas|internet|aluguel)/i.test(c.nome)) $("d-fixa").checked = true;
    }
    E.catTocada = !!d;
    if (!d) { E.ajusteFatura = 0; E.vencManual = false; $("d-data-compra").value = hojeISO(); }
    if (!d) $("d-cartao").value = E.cartoes.length ? E.cartoes[0].id : "";
    atualizarCamposModal();
    mostrarIdentificado(null);
    abrirModal("modal-despesa");
    setTimeout(() => (d || !catId || catId === "__cartao" ? $("d-descricao") : $("d-valor")).focus(), 60);
  }

  // ---- identificação automática pela descrição ----
  const chaveDesc = (s) => semAcento(s).replace(/\b(parc\w*|\d{1,2}\s*\/\s*\d{1,2}|\d+)\b/g, " ").replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();
  function categoriaPeloHistorico(desc) {
    const k = chaveDesc(desc);
    if (k.length < 3) return null;
    const hist = (E.todas || []).filter((d) => d.categoria_id && !ehCatCartao(catPorId(d.categoria_id)) && catPorId(d.categoria_id).id)
      .sort((a, b) => String(b.created_at || b.vencimento).localeCompare(String(a.created_at || a.vencimento)));
    let achou = hist.find((d) => chaveDesc(d.descricao) === k);
    if (!achou) {
      const p1 = k.split(" ").filter((w) => w.length >= 4)[0];
      if (p1) achou = hist.find((d) => chaveDesc(d.descricao).split(" ").includes(p1));
    }
    return achou ? catPorId(achou.categoria_id) : null;
  }
  function identificarCategoria(desc) {
    const t = semAcento(desc);
    if (t.length < 2) return null;
    const h = categoriaPeloHistorico(desc);
    if (h) return h;
    for (const [re, alvo] of REGRAS) {
      if (re.test(t)) {
        const c = E.categorias.find((x) => semAcento(x.nome).includes(alvo) && !ehCatCartao(x));
        if (c) return c;
      }
    }
    // nome da própria categoria escrito na descrição
    return E.categorias.find((x) => !ehCatCartao(x) && semAcento(x.nome).length >= 3 && t.includes(semAcento(x.nome))) || null;
  }
  function mostrarIdentificado(c) {
    const el = $("d-identificado");
    if (!c) { el.classList.add("oculto"); return; }
    const cartao = $("d-forma").value === FORMA_CARTAO ? cartaoPorId($("d-cartao").value) : null;
    el.textContent = `🔎 Identificado: ${c.icone || ""} ${c.nome}` + (cartao ? ` · pago no 💳 ${cartao.nome}` : "");
    el.classList.remove("oculto");
  }
  $("d-descricao").addEventListener("input", () => {
    const atual = catPorId($("d-categoria").value);
    const achada = identificarCategoria($("d-descricao").value);
    if (achada && (!E.catTocada || ehCatCartao(atual))) {
      if (ehCatCartao(atual)) $("d-forma").value = FORMA_CARTAO;
      $("d-categoria").value = achada.id;
      atualizarCamposModal();
      mostrarIdentificado(achada);
    } else if (!achada) {
      mostrarIdentificado(null);
    }
  });
  $("d-categoria").addEventListener("change", () => {
    E.catTocada = true;
    if (ehCatCartao(catPorId($("d-categoria").value))) $("d-forma").value = FORMA_CARTAO;
    atualizarCamposModal();
    mostrarIdentificado(null);
  });
  $("d-forma").addEventListener("change", atualizarCamposModal);
  $("d-cartao").addEventListener("change", () => {
    E.ajusteFatura = 0; E.vencManual = false; atualizarFatura();
    const c = identificarCategoria($("d-descricao").value);
    if (c && c.id === $("d-categoria").value) mostrarIdentificado(c);
  });
  $("btn-cartao-rapido").addEventListener("click", async () => {
    const nome = (prompt("Nome do cartão (ex.: Nubank, Itaú, Inter, Caixa):") || "").trim();
    if (!nome) return;
    const ja = E.cartoes.find((c) => c.nome.toLowerCase() === nome.toLowerCase());
    if (ja) { $("d-cartao").value = ja.id; E.ajusteFatura = 0; atualizarFatura(); return; }
    const dias = perguntarDias();
    try {
      const [novo] = await DB.insert("cartoes", [{ nome, cor: "#7c3aed", ordem: E.cartoes.length, ...dias }]);
      await carregarCartoes();
      $("d-cartao").value = novo.id;
      E.ajusteFatura = 0; E.vencManual = false; atualizarFatura();
      toast("Cartão cadastrado!");
    } catch (e) { toast("Erro ao cadastrar cartão: " + e.message, true); }
  });

  function atualizarFatura() {
    const ehCartao = $("d-forma").value === FORMA_CARTAO;
    const cartao = ehCartao ? cartaoPorId($("d-cartao").value) : null;
    $("bloco-compra").classList.toggle("oculto", !ehCartao);
    if (ehCartao && !$("d-data-compra").value) $("d-data-compra").value = hojeISO();
    const base = vencFatura(cartao, $("d-data-compra").value);
    if (!base) {
      $("bloco-fatura").classList.toggle("oculto", !ehCartao);
      if (ehCartao && !cartao) {
        $("fatura-texto").innerHTML = `👆 Escolha (ou cadastre em <b>+ Novo</b>) o cartão usado — o vencimento é calculado pela data da compra.`;
        $("fatura-aviso").classList.add("oculto");
      } else if (ehCartao && cartao) {
        $("fatura-texto").innerHTML = `⚠️ Este cartão está <b>sem o período de cobrança e o dia de vencimento</b> — sem isso o vencimento não é calculado. <button type="button" class="btn btn-primario btn-mini" id="btn-definir-dias">Definir agora</button>`;
        $("btn-definir-dias").onclick = async () => {
          const dias = perguntarDias(cartao);
          if (!dias.dia_fechamento || !dias.dia_vencimento) { toast("Informe os dois dias.", true); return; }
          try { await DB.update("cartoes", cartao.id, dias); await carregarCartoes(); $("d-cartao").value = cartao.id; E.ajusteFatura = 0; E.vencManual = false; atualizarFatura(); renderTudo(); toast("Cartão atualizado!"); }
          catch (e) { toast("Erro: " + e.message, true); }
        };
        $("fatura-aviso").classList.add("oculto");
      }
      $("lbl-venc").textContent = "Vencimento";
      return;
    }
    if (!E.vencManual) $("d-vencimento").value = somaMeses(base, E.ajusteFatura || 0);
    const venc = $("d-vencimento").value || base;
    $("lbl-venc").textContent = E.vencManual ? "Vencimento (alterado por você)" : "Vencimento (automático)";
    const n = parseInt($("d-parcelas").value, 10) || 1;
    $("fatura-texto").innerHTML = `📅 Entra na fatura de <b>${nomeMesAno(venc)}</b> — vence em <b>${dataBR(venc)}</b>` +
      (n > 1 && !$("d-id").value ? ` <small>(parcelas até ${nomeMesAno(somaMeses(venc, n - 1))})</small>` : "") +
      (E.ajusteFatura || E.vencManual ? ` <small>(ajustado manualmente)</small>` : "");
    const dia = +$("d-data-compra").value.slice(8, 10);
    const F = +cartao.dia_fechamento;
    const perto = dia === F - 1 || dia === F;
    $("fatura-aviso").textContent = `⚠️ Compra no dia da virada da fatura (período de cobrança: dia ${String(F).padStart(2, "0")} ao dia ${String(F - 1 || 31).padStart(2, "0")}). Se no app do cartão caiu em outra fatura, ajuste com ◀ ▶.`;
    $("fatura-aviso").classList.toggle("oculto", !perto);
    $("bloco-fatura").classList.remove("oculto");
  }
  $("d-data-compra").addEventListener("input", () => { E.ajusteFatura = 0; E.vencManual = false; atualizarFatura(); });
  $("d-vencimento").addEventListener("input", () => {
    if ($("d-forma").value !== FORMA_CARTAO) return;
    E.vencManual = !!$("d-vencimento").value;
    atualizarFatura();
  });
  $("fat-ant").addEventListener("click", () => { E.vencManual = false; E.ajusteFatura = (E.ajusteFatura || 0) - 1; atualizarFatura(); });
  $("fat-prox").addEventListener("click", () => { E.vencManual = false; E.ajusteFatura = (E.ajusteFatura || 0) + 1; atualizarFatura(); });

  function atualizarCamposModal() {
    // categoria "Cartão" sem forma escolhida -> já assume cartão de crédito
    if (ehCatCartao(catPorId($("d-categoria").value)) && !$("d-forma").value) $("d-forma").value = FORMA_CARTAO;
    if ($("d-forma").value === FORMA_CARTAO && !$("d-cartao").value && E.cartoes.length) $("d-cartao").value = E.cartoes[0].id;
    $("bloco-cartao").classList.toggle("oculto", $("d-forma").value !== FORMA_CARTAO);
    $("bloco-data-pag").classList.toggle("oculto", !$("d-pago").checked);
    if ($("d-pago").checked && !$("d-data-pag").value) $("d-data-pag").value = hojeISO();
    const n = parseInt($("d-parcelas").value, 10) || 1;
    const editando = !!$("d-id").value;
    $("lbl-valor").textContent = !editando && n > 1 ? "Valor de cada parcela (R$)" : "Valor (R$)";
    if (!editando && n > 1) {
      const v = parseValor($("d-valor").value);
      $("info-parcela").textContent = `Serão criadas ${n} despesas, uma por mês a partir do vencimento` +
        (isNaN(v) ? "." : ` — total ${fmt(v * n)}.`);
      $("info-parcela").classList.remove("oculto");
    } else if (!editando) {
      $("info-parcela").classList.add("oculto");
    }
    atualizarFatura();
  }
  ["d-pago", "d-parcelas", "d-valor"].forEach((id) => $(id).addEventListener("input", atualizarCamposModal));

  $("form-despesa").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const valor = parseValor($("d-valor").value);
    if (isNaN(valor) || valor <= 0) { toast("Informe um valor válido.", true); $("d-valor").focus(); return; }
    if ($("d-forma").value === FORMA_CARTAO && !$("d-cartao").value) {
      if (!E.cartoes.length) {
        toast("Cadastre primeiro o seu cartão: clique em “+ Novo” ao lado de “Qual cartão?”.", true);
        $("btn-cartao-rapido").focus();
      } else {
        toast("Escolha qual cartão foi usado.", true);
        $("d-cartao").focus();
      }
      return;
    }
    const id = $("d-id").value;
    if (!$("d-categoria").value) {
      toast("Escolha a categoria: com o que foi o gasto? (o cartão já fica registrado à parte)", true);
      $("d-categoria").focus();
      return;
    }
    const pago = $("d-pago").checked;
    const base = {
      descricao: $("d-descricao").value.trim(),
      categoria_id: $("d-categoria").value || null,
      forma_pagamento: $("d-forma").value || null,
      valor,
      vencimento: $("d-vencimento").value,
      fixa: $("d-fixa").checked,
      pago,
      data_pagamento: pago ? ($("d-data-pag").value || hojeISO()) : null,
      observacao: $("d-obs").value.trim() || null,
      cartao_id: $("d-forma").value === FORMA_CARTAO ? ($("d-cartao").value || null) : null,
      data_compra: $("d-forma").value === FORMA_CARTAO ? ($("d-data-compra").value || null) : null,
      venc_manual: $("d-forma").value === FORMA_CARTAO && !!E.vencManual
    };
    if (E.compRemover) base.comprovante = null;

    // ---- bloqueio de lançamento duplicado ----
    const dup = acharDuplicada(base, id);
    if (dup) {
      const onde = dup.cartao_id && cartaoPorId(dup.cartao_id) ? `no 💳 ${esc(cartaoPorId(dup.cartao_id).nome)}` : `(${esc(dup.forma_pagamento || "sem forma")})`;
      const ok = await confirmar("⚠️ Lançamento duplicado",
        `Já existe um lançamento igual:<br><b>${esc(dup.descricao)}</b> — ${fmt(dup.valor)} ${onde}<br>` +
        (dup.data_compra ? `compra em ${dataBR(dup.data_compra)} · ` : "") + `vencimento ${dataBR(dup.vencimento)}${dup.total_parcelas > 1 ? ` · parcela ${dup.parcela}/${dup.total_parcelas}` : ""}` +
        `<br><br>Por segurança, ele <b>não foi lançado de novo</b>.`,
        [{ txt: "É outra compra igual — lançar mesmo assim", valor: true, cls: "btn-leve" }]);
      if (!ok) return;
    }
    // se ficou na categoria "Cartão" mas a descrição indica o que foi pago, usa a categoria certa
    if (ehCatCartao(catPorId(base.categoria_id))) {
      const achada = identificarCategoria(base.descricao);
      if (achada) base.categoria_id = achada.id;
      base.forma_pagamento = FORMA_CARTAO;
    }
    try {
      let salvas = [];
      if (id) {
        await DB.update("despesas", id, base);
        salvas = [{ id, ...base }];
        toast("Despesa atualizada!");
      } else {
        const n = Math.max(1, Math.min(72, parseInt($("d-parcelas").value, 10) || 1));
        if (n === 1) {
          salvas = await DB.insert("despesas", [marcarHistoricoPago({ ...base, parcela: 1, total_parcelas: 1 })]);
        } else {
          const grupo = uuid();
          const linhas = [];
          for (let i = 0; i < n; i++) {
            linhas.push({
              ...base,
              vencimento: somaMeses(base.vencimento, i),
              pago: i === 0 ? base.pago : false,
              data_pagamento: i === 0 ? base.data_pagamento : null,
              fixa: false,
              parcela: i + 1, total_parcelas: n, grupo_parcela: grupo
            });
          }
          salvas = await DB.insert("despesas", linhas.map(marcarHistoricoPago));
        }
        toast(n > 1 ? `${n} parcelas lançadas!` : "Despesa incluída!");
        // se lançou em outro mês, pula para ele
        const ymNovo = base.vencimento.slice(0, 7);
        if (ymNovo !== E.mes) { E.mes = ymNovo; $("mes-atual").value = ymNovo; }
      }
      if (E.compArquivo && salvas.length) {
        try {
          const caminho = await enviarComprovante(E.compArquivo, salvas[0].id);
          for (const s of salvas) await DB.update("despesas", s.id, { comprovante: caminho });
        } catch (e) { toast("Despesa salva, mas o comprovante não foi enviado: " + e.message, true); }
      }
      fecharModal("modal-despesa");
      await carregarMes();
      HOOKS.salvarDespesa.forEach((f) => f(base));
      if (base.cartao_id) {
        const c = cartaoPorId(base.cartao_id);
        const u = c ? usoCartao(c) : null;
        if (u && u.estourou) setTimeout(() => toast(`⚠️ Limite do ${c.nome} ultrapassado em ${fmt(-u.disp)} (usado ${fmt(u.usado)} de ${fmt(u.lim)}).`, true, null, 6000), 2700);
      }
    } catch (e) { toast("Erro ao salvar: " + e.message, true); }
  });

  // Procura lançamento igual: mesma descrição + mesmo valor +
  //  - cartão: mesmo cartão e mesma data da compra (ou mesmo vencimento, se não tiver data da compra)
  //  - outras formas: mesmo mês de vencimento
  function acharDuplicada(base, idAtual) {
    const desc = chaveDesc(base.descricao) || semAcento(base.descricao).trim();
    return (E.todas || []).find((d) => {
      if (d.id === idAtual) return false;
      if (Math.abs(Number(d.valor) - Number(base.valor)) > 0.009) return false;
      if ((chaveDesc(d.descricao) || semAcento(d.descricao).trim()) !== desc) return false;
      if (base.cartao_id || d.cartao_id) {
        if (d.cartao_id !== base.cartao_id) return false;
        if (base.data_compra && d.data_compra) return d.data_compra === base.data_compra && (d.parcela || 1) === 1;
        return d.vencimento === base.vencimento;
      }
      return String(d.vencimento).slice(0, 7) === String(base.vencimento).slice(0, 7);
    }) || null;
  }

  // ---------------- Comprovantes ----------------
  $("d-comprovante").addEventListener("change", (ev) => {
    const f = ev.target.files[0];
    if (!f) return;
    if (f.size > 8 * 1024 * 1024) { toast("Arquivo muito grande (máx. 8 MB).", true); ev.target.value = ""; return; }
    if (!ONLINE && f.size > 700 * 1024) { toast("No modo local o comprovante pode ter no máx. 700 KB.", true); ev.target.value = ""; return; }
    E.compArquivo = f; E.compRemover = false;
    $("d-comp-atual").textContent = "📎 " + f.name + " (será enviado ao salvar)";
    $("d-comp-remover").classList.remove("oculto");
  });
  $("d-comp-remover").addEventListener("click", () => {
    E.compArquivo = null; E.compRemover = true; $("d-comprovante").value = "";
    $("d-comp-atual").textContent = "será removido ao salvar";
    $("d-comp-remover").classList.add("oculto");
  });
  async function enviarComprovante(arquivo, despesaId) {
    if (!ONLINE) {
      return await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(arquivo); });
    }
    const { data: u } = await sb.auth.getUser();
    const dono = E.donoId || u.user.id;
    const ext = (arquivo.name.split(".").pop() || "bin").toLowerCase().replace(/[^a-z0-9]/g, "");
    const caminho = `${dono}/${despesaId}-${Date.now()}.${ext}`;
    const { error } = await sb.storage.from("comprovantes").upload(caminho, arquivo, { upsert: true, contentType: arquivo.type });
    if (error) throw error;
    return caminho;
  }
  async function abrirComprovante(caminho) {
    if (!caminho) return;
    if (caminho.startsWith("data:")) { const w = window.open(); if (w) w.document.write(`<iframe src="${caminho}" style="border:0;width:100%;height:100vh"></iframe>`); return; }
    const { data, error } = await sb.storage.from("comprovantes").createSignedUrl(caminho, 600);
    if (error) { toast("Não foi possível abrir o comprovante: " + error.message, true); return; }
    window.open(data.signedUrl, "_blank");
  }

  // ---------------- Excluir ----------------
  async function excluirDespesa(d) {
    let escolha;
    if (d.total_parcelas > 1 && d.grupo_parcela) {
      escolha = await confirmar("Excluir despesa parcelada",
        `<b>${esc(d.descricao)}</b> — parcela ${d.parcela}/${d.total_parcelas} (${fmt(d.valor)}).<br>O que deseja excluir?`,
        [
          { txt: "Só esta parcela", valor: "uma", cls: "btn-perigo" },
          { txt: "Esta e as próximas", valor: "futuras", cls: "btn-perigo" },
          { txt: "Todas as parcelas", valor: "todas", cls: "btn-perigo" }
        ]);
    } else if (d.fixa) {
      escolha = await confirmar("Excluir despesa fixa",
        `<b>${esc(d.descricao)}</b> (${fmt(d.valor)}, venc. ${dataBR(d.vencimento)}) é uma despesa <b>fixa</b>, que repete todo mês.`,
        [
          { txt: "Excluir só deste mês", valor: "uma", cls: "btn-perigo" },
          { txt: "Excluir e parar de repetir", valor: "parar", cls: "btn-perigo" }
        ]);
    } else {
      escolha = await confirmar("Excluir despesa",
        `Excluir <b>${esc(d.descricao)}</b> (${fmt(d.valor)}, venc. ${dataBR(d.vencimento)})?`,
        [{ txt: "Sim, excluir", valor: "uma", cls: "btn-perigo" }]);
    }
    if (!escolha) return;
    const todas = E.todas || [];
    let alvo = [];
    if (escolha === "uma" || escolha === "parar") alvo = [d];
    if (escolha === "futuras") alvo = todas.filter((x) => x.grupo_parcela === d.grupo_parcela && x.vencimento >= d.vencimento);
    if (escolha === "todas") alvo = todas.filter((x) => x.grupo_parcela === d.grupo_parcela);
    if (!alvo.length) alvo = [d];
    await excluirComDesfazer(alvo, async () => {
      if (escolha === "parar") {
        const k = (x) => `${(x.descricao || "").toLowerCase()}|${x.categoria_id}`;
        const mesmas = todas.filter((x) => x.fixa && x.id !== d.id && k(x) === k(d));
        for (const x of mesmas) await DB.update("despesas", x.id, { fixa: false });
      }
    });
  }

  // Exclui e oferece "Desfazer" por 10 segundos
  async function excluirComDesfazer(linhas, depois = null) {
    try {
      for (const l of linhas) await DB.remove("despesas", "id", l.id);
      if (depois) await depois();
      await carregarMes();
      const copia = linhas.map((l) => ({ ...l }));
      toast(`${linhas.length > 1 ? linhas.length + " despesas excluídas" : "Despesa excluída"}.`, false, {
        txt: "↶ Desfazer",
        fn: async () => {
          try { await DB.upsert("despesas", copia); await carregarMes(); toast("Exclusão desfeita!"); }
          catch (e) { toast("Erro ao desfazer: " + e.message, true); }
        }
      }, 10000);
    } catch (e) { toast("Erro ao excluir: " + e.message, true); }
  }

  // ---------------- Copiar fixas ----------------
  $("btn-copiar-fixas").addEventListener("click", async () => {
    try {
      const ymAnt = ymSoma(E.mes, -1);
      const [de, ate] = limitesMes(ymAnt);
      const anteriores = (await DB.select("despesas", { de, ate })).filter((d) => d.fixa);
      if (!anteriores.length) { toast(`Nenhuma despesa fixa em ${MESES[+ymAnt.slice(5) - 1]}.`, true); return; }
      const chave = (d) => `${(d.descricao || "").toLowerCase()}|${d.categoria_id}`;
      const existentes = new Set(E.despesas.map(chave));
      const novas = anteriores.filter((d) => !existentes.has(chave(d)));
      if (!novas.length) { toast("As despesas fixas já estão neste mês."); return; }
      const ok = await confirmar("Copiar despesas fixas",
        `Copiar <b>${novas.length}</b> despesa(s) fixa(s) de ${MESES[+ymAnt.slice(5) - 1]} para ${MESES[+E.mes.slice(5) - 1]}?<br><small>Os valores são copiados — depois é só ajustar o valor de cada conta (ex.: luz, água).</small>`,
        [{ txt: "Copiar", valor: true }]);
      if (!ok) return;
      await DB.insert("despesas", novas.map((d) => ({
        descricao: d.descricao, categoria_id: d.categoria_id, forma_pagamento: d.forma_pagamento,
        valor: d.valor, vencimento: somaMeses(d.vencimento, 1), fixa: true, pago: false, cartao_id: d.cartao_id || null,
        data_compra: d.data_compra ? somaMeses(d.data_compra, 1) : null,
        data_pagamento: null, observacao: d.observacao, parcela: 1, total_parcelas: 1
      })));
      toast(`${novas.length} despesa(s) copiada(s)!`);
      await carregarMes();
    } catch (e) { toast("Erro: " + e.message, true); }
  });

  // ---------------- Exportar CSV ----------------
  $("btn-exportar").addEventListener("click", () => {
    const lista = filtradas();
    if (!lista.length) { toast("Nada para exportar.", true); return; }
    const cab = ["Vencimento", "Descrição", "Categoria", "Forma de pagamento / Cartão", "Valor", "Situação", "Data pagamento", "Parcela", "Fixa", "Observação"];
    const linhas = lista.map((d) => [
      dataBR(d.vencimento), d.descricao, catPorId(d.categoria_id).nome, (cartaoPorId(d.cartao_id) ? "Cartão " + cartaoPorId(d.cartao_id).nome : (d.forma_pagamento || "")),
      valorParaCampo(d.valor), d.pago ? "Pago" : statusDe(d).txt, d.data_pagamento ? dataBR(d.data_pagamento) : "",
      d.total_parcelas > 1 ? `${d.parcela}/${d.total_parcelas}` : "", d.fixa ? "Sim" : "", d.observacao || ""
    ]);
    const csv = [cab, ...linhas].map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\r\n");
    const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `gastos-${E.mes}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  });

  // ---------------- Dashboard ----------------
  function somaPorCategoria(lista) {
    const m = new Map();
    lista.forEach((d) => { const k = d.categoria_id || "__sem"; m.set(k, (m.get(k) || 0) + Number(d.valor)); });
    return m;
  }
  const catDaChave = (k) => catPorId(k === "__sem" ? null : k);
  const nomeMes = (ym) => `${MESES[+ym.slice(5) - 1]}/${ym.slice(0, 4)}`;

  function variacao(atual, anterior) {
    if (!anterior && !atual) return `<span class="igual">—</span>`;
    if (!anterior) return `<span class="sobe">novo</span>`;
    const p = ((atual - anterior) / anterior) * 100;
    if (Math.abs(p) < 0.5) return `<span class="igual">= 0%</span>`;
    return p > 0 ? `<span class="sobe">▲ ${p.toFixed(0)}%</span>` : `<span class="desce">▼ ${Math.abs(p).toFixed(0)}%</span>`;
  }

  function renderResumo() {
    const ymAnt = ymSoma(E.mes, -1);
    const anteriores = E.hist.filter((d) => d.vencimento.startsWith(ymAnt));
    const porCat = somaPorCategoria(E.despesas);
    const porCatAnt = somaPorCategoria(anteriores);
    const itens = [...porCat.entries()].map(([k, v]) => ({ k, c: catDaChave(k), v })).sort((a, b) => b.v - a.v);
    const total = itens.reduce((s, i) => s + i.v, 0);
    const totalAnt = anteriores.reduce((s, d) => s + Number(d.valor), 0);

    // ---- Destaques ----
    const top = itens[0];
    const maior = [...E.despesas].sort((a, b) => b.valor - a.valor)[0];
    const dif = total - totalAnt;
    $("destaques").innerHTML = `
      <div class="destaque" style="--cor:${top ? top.c.cor : "#9ca3af"}">
        <div class="emo">${top ? top.c.icone || "🏷️" : "—"}</div>
        <div><span>Onde mais gastei em ${MESES[+E.mes.slice(5) - 1]}</span>
          <b>${top ? esc(top.c.nome) : "Sem despesas"}</b>
          <small>${top ? `${fmt(top.v)} · ${((top.v / total) * 100).toFixed(1)}% do mês` : "Lance despesas para ver"}</small></div>
      </div>
      <div class="destaque" style="--cor:#2563eb">
        <div class="emo">🧾</div>
        <div><span>Maior conta do mês</span>
          <b>${maior ? esc(maior.descricao) : "—"}</b>
          <small>${maior ? `${fmt(maior.valor)} · venc. ${dataBR(maior.vencimento)}` : ""}</small></div>
      </div>
      <div class="destaque" style="--cor:${dif > 0 ? "#c0392b" : "#1f7a55"}">
        <div class="emo">${dif > 0 ? "📈" : "📉"}</div>
        <div><span>Comparado a ${MESES[+ymAnt.slice(5) - 1]}</span>
          <b>${totalAnt ? (dif > 0 ? "+" : "−") + fmt(Math.abs(dif)) : "Sem mês anterior"}</b>
          <small>${totalAnt ? `${variacao(total, totalAnt)} · antes ${fmt(totalAnt)}` : "Sem dados para comparar"}</small></div>
      </div>`;

    // ---- Ranking ----
    $("tab-resumo-cat").innerHTML = itens.length ? itens.map((i, n) => {
      const pct = total ? (i.v / total) * 100 : 0;
      return `<tr><td>${n === 0 ? "🥇" : n === 1 ? "🥈" : n === 2 ? "🥉" : n + 1}</td>
        <td>${i.c.icone || ""} ${esc(i.c.nome)}<div class="barra-pct" style="--cor:${i.c.cor}"><i style="width:${pct}%"></i></div></td>
        <td class="dir">${fmt(i.v)}</td><td class="dir">${pct.toFixed(1)}%</td>
        <td class="dir">${variacao(i.v, porCatAnt.get(i.k) || 0)}</td></tr>`;
    }).join("") + `<tr class="atual"><td></td><td>Total</td><td class="dir">${fmt(total)}</td><td class="dir">100%</td><td class="dir">${variacao(total, totalAnt)}</td></tr>`
      : `<tr><td colspan="5" class="vazio">Sem despesas no mês.</td></tr>`;

    const estreito = window.innerWidth < 820;
    $("graf-categorias").parentElement.classList.toggle("sem-dados", !itens.length);
    desenhar("graf-categorias", {
      type: "doughnut",
      data: {
        labels: itens.map((i) => i.c.nome),
        datasets: [{ data: itens.map((i) => i.v), backgroundColor: itens.map((i) => i.c.cor), borderWidth: 2, borderColor: "#fff", hoverOffset: 10 }]
      },
      options: {
        maintainAspectRatio: false, cutout: "58%",
        plugins: {
          legend: { position: estreito ? "bottom" : "right", labels: { boxWidth: 12, font: { size: 12 } } },
          tooltip: { callbacks: { label: (ctx) => ` ${ctx.label}: ${fmt(ctx.raw)} (${total ? ((ctx.raw / total) * 100).toFixed(1) : 0}%)` } }
        },
        onClick: (_, els) => {
          if (!els.length) return;
          const k = itens[els[0].index].k;
          irParaDespesas(k);
        }
      }
    });

    renderPainelCartoes();
    renderParcAvulsa();

    // ---- 12 meses empilhado por categoria ----
    const meses = Array.from({ length: 12 }, (_, i) => ymSoma(E.mes, i - 11));
    const porMes = meses.map((ym) => somaPorCategoria(E.hist.filter((d) => d.vencimento.startsWith(ym))));
    const chaves = new Map();
    porMes.forEach((m) => m.forEach((v, k) => chaves.set(k, (chaves.get(k) || 0) + v)));
    const ordem = [...chaves.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
    $("graf-meses").parentElement.classList.toggle("sem-dados", !E.hist.length);
    desenhar("graf-meses", {
      type: "bar",
      data: {
        labels: meses.map((ym) => `${MESES_C[+ym.slice(5) - 1]}/${ym.slice(2, 4)}`),
        datasets: ordem.map((k) => {
          const c = catDaChave(k);
          return { label: c.nome, data: porMes.map((m) => m.get(k) || 0), backgroundColor: c.cor, borderRadius: 3 };
        })
      },
      options: {
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        scales: {
          x: { stacked: true, grid: { display: false } },
          y: { stacked: true, ticks: { callback: (v) => "R$ " + Number(v).toLocaleString("pt-BR") } }
        },
        plugins: {
          legend: { position: "bottom", labels: { boxWidth: 12, font: { size: 11 } } },
          tooltip: {
            filter: (it) => it.raw > 0,
            itemSort: (a, b) => b.raw - a.raw,
            callbacks: { label: (ctx) => ` ${ctx.dataset.label}: ${fmt(ctx.raw)}`, footer: (it) => "Total: " + fmt(it.reduce((s, x) => s + x.raw, 0)) }
          }
        },
        onClick: (_, els) => { if (els.length) mudarMes(meses[els[0].index]); }
      }
    });

    // ---- Campeã de cada mês ----
    $("tab-campeas").innerHTML = meses.slice().reverse().map((ym, idx) => {
      const m = porMes[11 - idx];
      const ord = [...m.entries()].sort((a, b) => b[1] - a[1]);
      const tot = ord.reduce((s, [, v]) => s + v, 0);
      if (!tot) return `<tr data-ym="${ym}" class="${ym === E.mes ? "atual" : ""}"><td>${nomeMes(ym)}</td><td class="dir">—</td><td colspan="4" class="igual">sem lançamentos</td></tr>`;
      const [k1, v1] = ord[0];
      const c1 = catDaChave(k1);
      const seg = ord[1] ? `${catDaChave(ord[1][0]).icone || ""} ${esc(catDaChave(ord[1][0]).nome)} (${fmt(ord[1][1])})` : "—";
      return `<tr data-ym="${ym}" class="${ym === E.mes ? "atual" : ""}"><td>${nomeMes(ym)}</td><td class="dir">${fmt(tot)}</td>
        <td><span class="tag-cat" style="--cor:${c1.cor}">${c1.icone || ""} ${esc(c1.nome)}</span></td>
        <td class="dir">${fmt(v1)}</td><td class="dir">${((v1 / tot) * 100).toFixed(1)}%</td><td>${seg}</td></tr>`;
    }).join("");
  }

  function renderPainelCartoes() {
    const usaCartao = (d) => d.forma_pagamento === FORMA_CARTAO || !!d.cartao_id;
    const grupos = E.cartoes.map((c) => ({ id: c.id, nome: c.nome, cor: c.cor, per: periodoFatura(c, E.mes), itens: E.despesas.filter((d) => d.cartao_id === c.id) }));
    const semId = E.despesas.filter((d) => usaCartao(d) && !cartaoPorId(d.cartao_id));
    if (semId.length) grupos.push({ id: "__semid", nome: "Cartão não informado", cor: "#6b7280", itens: semId });
    if (!grupos.length) { $("painel-cartoes").innerHTML = `<p class="vazio">Cadastre seus cartões na aba Categorias e Cartões.</p>`; return; }
    $("painel-cartoes").innerHTML = grupos.map((g) => {
      const tot = g.itens.reduce((s, d) => s + Number(d.valor), 0);
      const per = g.per ? `<div class="periodo-c">Fatura vence ${dataBR(g.per.venc)} · compras de ${dataBR(g.per.ini).slice(0, 5)} a ${dataBR(g.per.fim).slice(0, 5)}</div>` : "";
      const cObj = cartaoPorId(g.id);
      const lim = cObj ? htmlLimite(cObj) : "";
      if (!tot) return `<div class="cartao-box vazio-c" style="--cor:${g.cor}" data-cartao="${g.id}"><div class="topo-c"><span class="nome-c">💳 ${esc(g.nome)}</span><span class="total-c">${fmt(0)}</span></div>${per}<div class="qtd-c">sem compras nesta fatura</div>${lim}</div>`;
      const porCat = [...somaPorCategoria(g.itens).entries()].sort((a, b) => b[1] - a[1]);
      const pago = g.itens.filter((d) => d.pago).reduce((s, d) => s + Number(d.valor), 0);
      return `<div class="cartao-box" style="--cor:${g.cor}" data-cartao="${g.id}">
        <div class="topo-c"><span class="nome-c">💳 ${esc(g.nome)}</span><span class="total-c">${fmt(tot)}</span></div>
        ${per}<div class="qtd-c">${g.itens.length} lançamento(s) · pago ${fmt(pago)} · a pagar ${fmt(tot - pago)}</div>${lim}
        ${porCat.map(([k, v]) => { const c = catDaChave(k); return `<div class="linha-d"><span>${c.icone || ""} ${esc(c.nome)}</span><b>${fmt(v)}</b></div><div class="barra-d"><i style="width:${(v / tot) * 100}%"></i></div>`; }).join("")}
      </div>`;
    }).join("");
  }
  function renderParcAvulsa() {
    const geral = E.resumoPA === "geral";
    const fonte = geral ? (E.todas || []) : E.despesas;
    const hoje = hojeISO();
    const usaCartao = (d) => d.forma_pagamento === FORMA_CARTAO || !!d.cartao_id;
    const linhas = E.cartoes.map((c) => ({ nome: c.nome, cor: c.cor, itens: fonte.filter((d) => d.cartao_id === c.id) }));
    const semId = fonte.filter((d) => usaCartao(d) && !cartaoPorId(d.cartao_id));
    if (semId.length) linhas.push({ nome: "Cartão não informado", cor: "#6b7280", itens: semId });
    const soma = (arr) => arr.reduce((s, d) => s + Number(d.valor), 0);
    const calc = (itens) => {
      const parc = itens.filter((d) => d.total_parcelas > 1), av = itens.filter((d) => !(d.total_parcelas > 1));
      const futuras = itens.filter((d) => d.total_parcelas > 1 && !d.pago && d.vencimento > limitesMes(E.mes)[1]);
      return { av: soma(av), parc: soma(parc), tot: soma(itens), pago: soma(itens.filter((d) => d.pago)), aberto: soma(itens.filter((d) => !d.pago)), fut: soma(futuras), nfut: futuras.length };
    };
    $("th-futuras").textContent = geral ? "Parcelas futuras" : "Parcelas nos próximos meses";
    $("resumo-pa-info").textContent = geral
      ? "Geral: soma de todos os lançamentos de cartão já registrados (todos os meses). \"Parcelas futuras\" = parcelas que vencem depois do mês selecionado e ainda não foram pagas."
      : `Fatura de ${MESES[+E.mes.slice(5) - 1]}/${E.mes.slice(0, 4)}. "Parcelas nos próximos meses" = o que já está comprometido nas faturas seguintes.`;
    const todasCartao = (E.todas || []);
    const linhasHTML = linhas.map((l) => {
      const r = calc(l.itens);
      // no modo mês, as parcelas futuras vêm de todos os lançamentos do cartão
      if (!geral) {
        const cId = (E.cartoes.find((c) => c.nome === l.nome) || {}).id;
        const fut = todasCartao.filter((d) => (cId ? d.cartao_id === cId : (usaCartao(d) && !cartaoPorId(d.cartao_id))) && d.total_parcelas > 1 && !d.pago && d.vencimento > limitesMes(E.mes)[1]);
        r.fut = soma(fut); r.nfut = fut.length;
      }
      const pa = r.tot ? (r.av / r.tot) * 100 : 0;
      const idC = (E.cartoes.find((c) => c.nome === l.nome) || {}).id || "";
      return { l, r, html: `<tr class="${idC ? "linha-clicavel" : ""}" data-cartao="${idC}" title="${idC ? "Ver extrato completo do cartão" : ""}">
        <td><span class="tag-cat" style="--cor:${l.cor}">💳 ${esc(l.nome)}</span></td>
        <td class="dir">${fmt(r.av)}</td>
        <td class="dir">${fmt(r.parc)}</td>
        <td>${r.tot ? `<div class="divisao"><i class="dv-a" style="width:${pa}%"></i><i class="dv-p" style="width:${100 - pa}%"></i></div><div class="leg-div">à vista ${pa.toFixed(0)}% · parcelado ${(100 - pa).toFixed(0)}%</div>` : `<span class="igual">—</span>`}</td>
        <td class="dir"><b>${fmt(r.tot)}</b></td>
        <td class="dir">${fmt(r.pago)}</td>
        <td class="dir">${fmt(r.aberto)}</td>
        <td class="dir">${r.nfut ? `${fmt(r.fut)} <small class="igual">(${r.nfut})</small>` : "—"}</td>
      </tr>` };
    });
    if (!linhasHTML.length) { $("tab-parc-avulsa").innerHTML = `<tr><td colspan="8" class="vazio">Cadastre seus cartões na aba Categorias e Cartões.</td></tr>`; return; }
    const T = linhasHTML.reduce((t, x) => { for (const k of ["av", "parc", "tot", "pago", "aberto", "fut", "nfut"]) t[k] = (t[k] || 0) + x.r[k]; return t; }, {});
    const pa = T.tot ? (T.av / T.tot) * 100 : 0;
    $("tab-parc-avulsa").innerHTML = linhasHTML.map((x) => x.html).join("") + `<tr class="total-geral">
      <td>Total dos cartões</td><td class="dir">${fmt(T.av)}</td><td class="dir">${fmt(T.parc)}</td>
      <td>${T.tot ? `<div class="divisao"><i class="dv-a" style="width:${pa}%"></i><i class="dv-p" style="width:${100 - pa}%"></i></div>` : ""}</td>
      <td class="dir">${fmt(T.tot)}</td><td class="dir">${fmt(T.pago)}</td><td class="dir">${fmt(T.aberto)}</td>
      <td class="dir">${T.nfut ? `${fmt(T.fut)} <small>(${T.nfut})</small>` : "—"}</td></tr>`;
  }

  $("painel-cartoes").addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-cartao]");
    if (!b) return;
    if (window.CG && window.CG.abrirExtrato && b.dataset.cartao !== "__semid") return window.CG.abrirExtrato(b.dataset.cartao);
    $("f-categoria").value = "";
    $("f-cartao").value = b.dataset.cartao;
    document.querySelector('.aba[data-aba="despesas"]').click();
    renderLista();
  });

  $("tab-parc-avulsa").addEventListener("click", (ev) => {
    const tr = ev.target.closest("tr[data-cartao]");
    if (tr && tr.dataset.cartao && window.CG.abrirExtrato) window.CG.abrirExtrato(tr.dataset.cartao);
  });

  $("tab-campeas").addEventListener("click", (ev) => {
    const tr = ev.target.closest("tr[data-ym]");
    if (tr && tr.dataset.ym !== E.mes) mudarMes(tr.dataset.ym);
  });

  function irParaDespesas(catKey) {
    $("f-categoria").value = catKey || "";
    $("f-cartao").value = "";
    document.querySelector('.aba[data-aba="despesas"]').click();
    renderLista();
  }

  function desenhar(id, cfg) {
    if (!window.Chart) return;
    const escuro = document.documentElement.dataset.tema === "escuro";
    Chart.defaults.color = escuro ? "#c9d4cf" : "#4b5753";
    Chart.defaults.borderColor = escuro ? "rgba(255,255,255,.08)" : "rgba(0,0,0,.08)";
    if (E.graficos[id]) E.graficos[id].destroy();
    E.graficos[id] = new Chart($(id), cfg);
  }

  // ---------------- Categorias ----------------
  $("btn-cat-rapida").addEventListener("click", async () => {
    const nome = (prompt("Nome da nova categoria:") || "").trim();
    if (!nome) return;
    const existente = E.categorias.find((c) => c.nome.toLowerCase() === nome.toLowerCase());
    if (existente) { $("d-categoria").value = existente.id; return; }
    const icone = (prompt("Emoji da categoria (opcional, ex.: 🐶 🚗 💊):", "🏷️") || "🏷️").trim();
    try {
      const [nova] = await DB.insert("categorias", [{ nome, icone, cor: "#2e7d5b", ordem: E.categorias.length }]);
      await carregarCategorias();
      $("d-categoria").value = nova.id;
      toast("Categoria criada!");
    } catch (e) { toast("Erro ao criar categoria: " + e.message, true); }
  });

  function lerDia(txt) { const n = parseInt(txt, 10); return n >= 1 && n <= 31 ? n : null; }
  function perguntarDias(c = {}) {
    const f = lerDia(prompt("Dia em que COMEÇA o período de cobrança (ex.: 4 para compras do dia 04 ao dia 03):", c.dia_fechamento || "") || "");
    const v = lerDia(prompt("Dia de VENCIMENTO da fatura (1 a 31):", c.dia_vencimento || "") || "");
    return { dia_fechamento: f, dia_vencimento: v };
  }
  const diasTxt = (c) => c.dia_fechamento && c.dia_vencimento
    ? `compras do dia ${String(c.dia_fechamento).padStart(2, "0")} ao dia ${String((c.dia_fechamento - 1) || 31).padStart(2, "0")} · vence dia ${String(c.dia_vencimento).padStart(2, "0")}`
    : "⚠️ sem dias de fechamento/vencimento";

  // ---------------- Recalcular faturas de um cartão ----------------
  async function abrirRecalculo(cartao) {
    if (!cartao.dia_fechamento || !cartao.dia_vencimento) {
      const dias = perguntarDias(cartao);
      if (!dias.dia_fechamento || !dias.dia_vencimento) { toast("Defina o período e o vencimento do cartão primeiro.", true); return; }
      await DB.update("cartoes", cartao.id, dias);
      await carregarCartoes();
      cartao = cartaoPorId(cartao.id);
    }
    let todas;
    try { todas = (await DB.select("despesas")).filter((d) => d.cartao_id === cartao.id); }
    catch (e) { toast("Erro: " + e.message, true); return; }
    const V = +cartao.dia_vencimento;
    E.recalc = todas.map((d) => {
      const p = Math.max(1, d.parcela || 1);
      const compra = d.data_compra || somaMeses(d.vencimento, -(p - 1));
      const novo = somaMeses(vencFatura(cartao, compra), p - 1);
      const jaFatura = d.venc_manual || (!d.data_compra && +d.vencimento.slice(8, 10) === V); // ajustado à mão ou já é data de fatura
      const autoPago = d.pago && d.data_pagamento === d.vencimento;       // marcado pago automaticamente
      let pago = d.pago, data_pagamento = d.data_pagamento;
      if (autoPago && novo >= CORTE_PAGOS_CARTAO) { pago = false; data_pagamento = null; }
      if (!d.pago && novo < CORTE_PAGOS_CARTAO) { pago = true; data_pagamento = novo; }
      if (pago && data_pagamento === d.vencimento) data_pagamento = novo;
      const muda = novo !== d.vencimento || pago !== d.pago || !d.data_compra;
      return { d, compra, novo, pago, data_pagamento, muda, marcado: muda && !jaFatura, jaFatura };
    }).sort((a, b) => a.compra.localeCompare(b.compra) || (a.d.parcela || 1) - (b.d.parcela || 1));
    const qtd = E.recalc.filter((r) => r.marcado).length;
    $("recalc-titulo").textContent = `Recalcular faturas — 💳 ${cartao.nome}`;
    $("recalc-info").innerHTML = `Período de cobrança: dia <b>${String(cartao.dia_fechamento).padStart(2, "0")}</b> ao dia <b>${String((cartao.dia_fechamento - 1) || 31).padStart(2, "0")}</b>, vencimento dia <b>${String(V).padStart(2, "0")}</b>. ` +
      `<b>${qtd}</b> lançamento(s) serão corrigidos. Confira e desmarque o que não quiser alterar.` +
      (E.recalc.some((r) => r.jaFatura) ? `<br><small>Itens desmarcados: vencimento ajustado por você (mantido) ou que já parecem estar na fatura certa.</small>` : "");
    $("recalc-lista").innerHTML = E.recalc.map((r, i) => `
      <tr class="${r.muda ? "" : "sem-mudanca"}">
        <td><input type="checkbox" data-i="${i}" ${r.marcado ? "checked" : ""} ${r.muda ? "" : "disabled"} /></td>
        <td>${esc(r.d.descricao)}${r.d.total_parcelas > 1 ? ` <span class="chip">${r.d.parcela}/${r.d.total_parcelas}</span>` : ""}</td>
        <td>${dataBR(r.compra)}</td>
        <td>${dataBR(r.d.vencimento)}</td>
        <td class="${r.novo !== r.d.vencimento ? "muda" : ""}">${dataBR(r.novo)}</td>
        <td>${r.pago === r.d.pago ? (r.pago ? "✔ Pago" : "A pagar") : `<span class="muda">${r.pago ? "→ ✔ Pago" : "→ A pagar"}</span>`}</td>
      </tr>`).join("") || `<tr><td colspan="6" class="vazio">Nenhuma compra neste cartão.</td></tr>`;
    $("recalc-todos").checked = true;
    abrirModal("modal-recalc");
  }
  $("recalc-todos").addEventListener("change", (ev) => {
    document.querySelectorAll('#recalc-lista input[type=checkbox]:not(:disabled)').forEach((c) => { c.checked = ev.target.checked; });
  });
  $("recalc-aplicar").addEventListener("click", async () => {
    const marcados = [...document.querySelectorAll('#recalc-lista input[type=checkbox]:checked')].map((c) => E.recalc[+c.dataset.i]);
    if (!marcados.length) { toast("Nenhum lançamento marcado.", true); return; }
    const btn = $("recalc-aplicar"); btn.disabled = true; btn.textContent = "Aplicando...";
    let ok = 0;
    try {
      for (const r of marcados) {
        await DB.update("despesas", r.d.id, { vencimento: r.novo, data_compra: r.compra, pago: r.pago, data_pagamento: r.pago ? r.data_pagamento : null, forma_pagamento: FORMA_CARTAO });
        ok++;
      }
      fecharModal("modal-recalc");
      toast(`${ok} lançamento(s) corrigido(s)!`);
      await carregarMes();
    } catch (e) { toast(`Erro após ${ok} correções: ` + e.message, true); }
    btn.disabled = false; btn.textContent = "Aplicar correções";
  });

  function renderCartoesLista() {
    $("lista-cartoes").innerHTML = E.cartoes.length ? E.cartoes.map((c) => `
      <li style="--cor:${c.cor}" data-id="${c.id}">
        <span class="emo">💳</span>
        <span class="nome">${esc(c.nome)}<small>${diasTxt(c)}</small><small>${Number(c.limite) ? `limite ${fmt(c.limite)} · usado ${fmt(usoCartao(c).usado)}` : "sem limite cadastrado"}</small></span>
        <input type="color" value="${c.cor}" data-acao="cor" title="Mudar cor" style="width:38px;height:32px;padding:2px" />
        <button class="acao" data-acao="extrato" title="Ver extrato completo (todos os meses)">📄</button>
        <button class="acao" data-acao="recalcular" title="Recalcular faturas das compras deste cartão">🔄</button>
        <button class="acao" data-acao="renomear" title="Editar nome e dias">✏️</button>
        <button class="acao" data-acao="excluir" title="Excluir">🗑️</button>
      </li>`).join("") : `<li class="vazio">Nenhum cartão cadastrado.</li>`;
  }
  $("form-cartao").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const nome = $("cartao-nome").value.trim();
    if (!nome) return;
    if (E.cartoes.some((c) => c.nome.toLowerCase() === nome.toLowerCase())) { toast("Esse cartão já existe.", true); return; }
    try {
      await DB.insert("cartoes", [{ nome, cor: $("cartao-cor").value, ordem: E.cartoes.length,
        dia_fechamento: lerDia($("cartao-fech").value), dia_vencimento: lerDia($("cartao-venc").value),
        limite: isNaN(parseValor($("cartao-limite").value)) ? null : parseValor($("cartao-limite").value) }]);
      ev.target.reset(); $("cartao-cor").value = "#7c3aed";
      await carregarCartoes(); renderTudo();
      toast("Cartão adicionado!");
    } catch (e) { toast("Erro: " + e.message, true); }
  });
  $("lista-cartoes").addEventListener("change", async (ev) => {
    if (ev.target.dataset.acao !== "cor") return;
    const id = ev.target.closest("li").dataset.id;
    try { await DB.update("cartoes", id, { cor: ev.target.value }); await carregarCartoes(); renderTudo(); }
    catch (e) { toast("Erro: " + e.message, true); }
  });
  $("lista-cartoes").addEventListener("click", async (ev) => {
    const b = ev.target.closest("button[data-acao]");
    if (!b) return;
    const id = b.closest("li").dataset.id;
    const c = cartaoPorId(id);
    if (b.dataset.acao === "extrato") return window.CG.abrirExtrato(c.id);
    if (b.dataset.acao === "recalcular") return abrirRecalculo(c);
    if (b.dataset.acao === "renomear") {
      const novo = (prompt("Nome do cartão:", c.nome) || "").trim();
      if (!novo) return;
      const dias = perguntarDias(c);
      const limTxt = prompt("Limite do cartão em R$ (deixe em branco se não quiser controlar):", Number(c.limite) ? valorParaCampo(c.limite) : "");
      const limite = limTxt === null ? (c.limite ?? null) : (isNaN(parseValor(limTxt)) ? null : parseValor(limTxt));
      try { await DB.update("cartoes", id, { nome: novo, ...dias, limite }); await carregarCartoes(); renderTudo(); toast("Cartão atualizado!"); }
      catch (e) { toast("Erro: " + e.message, true); }
    }
    if (b.dataset.acao === "excluir") {
      const qtd = await DB.contarRef("cartao_id", id);
      const ok = await confirmar("Excluir cartão",
        `Excluir <b>${esc(c.nome)}</b>?` + (qtd ? `<br><small>${qtd} despesa(s) usam este cartão e ficarão como "Cartão não informado" (não serão apagadas).</small>` : ""),
        [{ txt: "Sim, excluir", valor: true, cls: "btn-perigo" }]);
      if (!ok) return;
      try {
        if (qtd) await DB.limparRef("cartao_id", id);
        await DB.remove("cartoes", "id", id);
        await carregarCartoes(); await carregarMes();
        toast("Cartão excluído.");
      } catch (e) { toast("Erro: " + e.message, true); }
    }
  });

  function renderCategorias() {
    $("lista-categorias").innerHTML = E.categorias.map((c) => `
      <li style="--cor:${c.cor}" data-id="${c.id}">
        <span class="emo">${c.icone || "🏷️"}</span>
        <span class="nome">${esc(c.nome)}</span>
        <input type="color" value="${c.cor}" data-acao="cor" title="Mudar cor" style="width:38px;height:32px;padding:2px" />
        <button class="acao" data-acao="renomear" title="Renomear">✏️</button>
        <button class="acao" data-acao="excluir" title="Excluir">🗑️</button>
      </li>`).join("");
  }

  $("form-categoria").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const nome = $("cat-nome").value.trim();
    if (!nome) return;
    if (E.categorias.some((c) => c.nome.toLowerCase() === nome.toLowerCase())) { toast("Essa categoria já existe.", true); return; }
    try {
      await DB.insert("categorias", [{ nome, icone: $("cat-icone").value.trim() || "🏷️", cor: $("cat-cor").value, ordem: E.categorias.length }]);
      ev.target.reset(); $("cat-cor").value = "#2e7d5b";
      await carregarCategorias();
      toast("Categoria adicionada!");
    } catch (e) { toast("Erro: " + e.message, true); }
  });

  $("lista-categorias").addEventListener("change", async (ev) => {
    if (ev.target.dataset.acao !== "cor") return;
    const id = ev.target.closest("li").dataset.id;
    try { await DB.update("categorias", id, { cor: ev.target.value }); await carregarCategorias(); renderTudo(); }
    catch (e) { toast("Erro: " + e.message, true); }
  });

  $("lista-categorias").addEventListener("click", async (ev) => {
    const b = ev.target.closest("button[data-acao]");
    if (!b) return;
    const id = b.closest("li").dataset.id;
    const c = E.categorias.find((x) => x.id === id);
    if (b.dataset.acao === "renomear") {
      const novo = prompt("Novo nome da categoria:", c.nome);
      if (!novo || !novo.trim()) return;
      const icone = prompt("Emoji (opcional):", c.icone || "") ?? c.icone;
      try { await DB.update("categorias", id, { nome: novo.trim(), icone: icone.trim() || c.icone }); await carregarCategorias(); renderTudo(); toast("Categoria atualizada!"); }
      catch (e) { toast("Erro: " + e.message, true); }
    }
    if (b.dataset.acao === "excluir") {
      const qtd = await DB.contarPorCategoria(id);
      const ok = await confirmar("Excluir categoria",
        `Excluir <b>${esc(c.nome)}</b>?` + (qtd ? `<br><small>${qtd} despesa(s) usam esta categoria e ficarão como "Sem categoria" (não serão apagadas).</small>` : ""),
        [{ txt: "Sim, excluir", valor: true, cls: "btn-perigo" }]);
      if (!ok) return;
      try {
        if (qtd) await DB.limparCategoria(id);
        await DB.remove("categorias", "id", id);
        await carregarCategorias();
        await carregarMes();
        toast("Categoria excluída.");
      } catch (e) { toast("Erro: " + e.message, true); }
    }
  });

  // API interna para js/modulos.js
  window.CG = {
    E, DB, HOOKS, ONLINE, sb, CFG, FORMA_CARTAO, CORTE_PAGOS_CARTAO, CORTE_PAGOS_OUTROS,
    $, fmt, esc, uuid, hojeISO, dataBR, parseValor, valorParaCampo, somaMeses, limitesMes, ymSoma, diasAte, somaDias,
    MESES, MESES_C, nomeMesAno, nomeMes, semAcento, ehCatCartao, catPorId, cartaoPorId, usoCartao, vencFatura, periodoFatura,
    toast, confirmar, abrirModal, fecharModal, desenhar, renderTudo, carregarMes, carregarCartoes, carregarCategorias, mudarMes,
    filtradas, gruposDaLista, renderLista, identificarCategoria, marcarHistoricoPago, statusDe, excluirComDesfazer, abrirDespesa,
    somaPorCategoria, catDaChave, renderResumo, totalCompra, htmlValorParcela
  };

  // espera os módulos extras (js/modulos.js) se registrarem antes de iniciar
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
  else setTimeout(iniciar, 0);
})();
