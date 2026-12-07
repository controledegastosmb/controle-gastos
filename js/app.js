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
    { nome: "Cartão de Crédito", icone: "💳", cor: "#7c3aed" },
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
    { nome: "Outros",            icone: "📦", cor: "#6b7280" }
  ];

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
  function toast(msg, erro = false) {
    const t = $("toast");
    t.textContent = msg;
    t.classList.toggle("erro-t", erro);
    t.classList.add("mostrar");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("mostrar"), 2600);
  }

  // ---------------- Camada de dados ----------------
  // Online = Supabase | Local = localStorage (para teste)
  const Local = {
    ler(t) { try { return JSON.parse(localStorage.getItem("cg_" + t)) || []; } catch { return []; } },
    gravar(t, dados) { localStorage.setItem("cg_" + t, JSON.stringify(dados)); }
  };

  const DB = {
    async select(tabela, { de, ate } = {}) {
      if (ONLINE) {
        let q = sb.from(tabela).select("*");
        if (de) q = q.gte("vencimento", de);
        if (ate) q = q.lte("vencimento", ate);
        const { data, error } = await q;
        if (error) throw error;
        return data;
      }
      let dados = Local.ler(tabela);
      if (de) dados = dados.filter((r) => r.vencimento >= de);
      if (ate) dados = dados.filter((r) => r.vencimento <= ate);
      return dados;
    },
    async insert(tabela, linhas) {
      if (ONLINE) {
        const { data, error } = await sb.from(tabela).insert(linhas).select();
        if (error) throw error;
        return data;
      }
      const dados = Local.ler(tabela);
      const novas = linhas.map((l) => ({ id: uuid(), created_at: new Date().toISOString(), ...l }));
      Local.gravar(tabela, dados.concat(novas));
      return novas;
    },
    async update(tabela, id, patch) {
      if (ONLINE) {
        const { error } = await sb.from(tabela).update(patch).eq("id", id);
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
    async limparCategoria(catId) {
      if (ONLINE) {
        const { error } = await sb.from("despesas").update({ categoria_id: null }).eq("categoria_id", catId);
        if (error) throw error;
        return;
      }
      Local.gravar("despesas", Local.ler("despesas").map((r) => (r.categoria_id === catId ? { ...r, categoria_id: null } : r)));
    },
    async contarPorCategoria(catId) {
      if (ONLINE) {
        const { count, error } = await sb.from("despesas").select("id", { count: "exact", head: true }).eq("categoria_id", catId);
        if (error) throw error;
        return count || 0;
      }
      return Local.ler("despesas").filter((r) => r.categoria_id === catId).length;
    }
  };

  // ---------------- Estado ----------------
  const E = {
    mes: hojeISO().slice(0, 7),
    categorias: [],
    despesas: [],      // do mês atual
    hist: [],          // últimos 12 meses (para gráfico)
    graficos: {}
  };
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
      await carregarMes();
    } catch (e) {
      console.error(e);
      toast("Erro ao carregar dados: " + (e.message || e), true);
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

  async function carregarMes() {
    const [de, ate] = limitesMes(E.mes);
    const inicioHist = limitesMes(ymSoma(E.mes, -11))[0];
    E.hist = await DB.select("despesas", { de: inicioHist, ate });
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
    if (b.dataset.aba === "resumo") renderResumo();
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
    return E.despesas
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

  function renderLista() {
    const lista = filtradas();
    const tb = $("lista-despesas");
    tb.innerHTML = lista.map((d) => {
      const c = catPorId(d.categoria_id);
      const st = statusDe(d);
      const parc = d.total_parcelas > 1 ? `<span class="chip">${d.parcela}/${d.total_parcelas}</span>` : "";
      const fixa = d.fixa ? `<span class="chip fixa">fixa</span>` : "";
      const obs = d.observacao ? `<small>${esc(d.observacao)}</small>` : "";
      return `<tr class="${d.pago ? "paga" : ""}" data-id="${d.id}">
        <td class="c-check"><button class="toggle-pago ${d.pago ? "on" : ""}" data-acao="pagar" title="${d.pago ? "Marcar como não paga" : "Marcar como paga"}">${d.pago ? "✓" : ""}</button></td>
        <td class="td-venc">${dataBR(d.vencimento)}</td>
        <td class="td-desc"><div class="desc">${esc(d.descricao)}${parc}${fixa}${obs}</div></td>
        <td class="td-cat"><span class="tag-cat" style="--cor:${c.cor}">${c.icone || ""} ${esc(c.nome)}</span></td>
        <td class="td-forma">${esc(d.forma_pagamento || "—")}</td>
        <td class="td-valor dir">${fmt(d.valor)}</td>
        <td class="td-status"><span class="status ${st.cls}">${st.txt}</span></td>
        <td class="c-acoes">
          <button class="acao" data-acao="editar" title="Editar">✏️</button>
          <button class="acao" data-acao="excluir" title="Excluir">🗑️</button>
        </td>
      </tr>`;
    }).join("");
    $("total-filtrado").textContent = fmt(lista.reduce((s, d) => s + Number(d.valor), 0));
    $("lista-vazia").classList.toggle("oculto", E.despesas.length > 0);
    if (E.despesas.length && !lista.length) {
      tb.innerHTML = `<tr><td colspan="8" class="vazio">Nenhuma despesa com esses filtros.</td></tr>`;
    }
  }

  ["f-busca", "f-categoria", "f-status"].forEach((id) => $(id).addEventListener("input", renderLista));

  $("lista-despesas").addEventListener("click", async (ev) => {
    const b = ev.target.closest("[data-acao]");
    if (!b) return;
    const id = b.closest("tr").dataset.id;
    const d = E.despesas.find((x) => x.id === id);
    if (!d) return;
    if (b.dataset.acao === "pagar") return alternarPago(d);
    if (b.dataset.acao === "editar") return abrirDespesa(d);
    if (b.dataset.acao === "excluir") return excluirDespesa(d);
  });

  async function alternarPago(d) {
    const patch = d.pago ? { pago: false, data_pagamento: null } : { pago: true, data_pagamento: hojeISO() };
    try {
      await DB.update("despesas", d.id, patch);
      Object.assign(d, patch);
      const h = E.hist.find((x) => x.id === d.id); if (h) Object.assign(h, patch);
      renderTudo();
      toast(patch.pago ? `✔ "${d.descricao}" marcada como paga` : `"${d.descricao}" voltou para a pagar`);
    } catch (e) { toast("Erro: " + e.message, true); }
  }

  function renderSelectsCategoria() {
    const opts = E.categorias.map((c) => `<option value="${c.id}">${c.icone || ""} ${esc(c.nome)}</option>`).join("");
    $("d-categoria").innerHTML = opts;
    const atual = $("f-categoria").value;
    $("f-categoria").innerHTML = `<option value="">Todas as categorias</option>${opts}<option value="__sem">❔ Sem categoria</option>`;
    $("f-categoria").value = atual;
  }

  function renderAtalhos() {
    $("atalhos").innerHTML = E.categorias.map((c) =>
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
  $("fab-nova").addEventListener("click", () => abrirDespesa());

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
    if (d) {
      $("d-descricao").value = d.descricao || "";
      $("d-categoria").value = d.categoria_id || E.categorias[0]?.id || "";
      $("d-forma").value = d.forma_pagamento || "";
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
      const c = catId ? E.categorias.find((x) => x.id === catId) : null;
      $("d-categoria").value = catId || E.categorias[0]?.id || "";
      $("d-vencimento").value = vencimentoPadrao();
      $("d-descricao").value = c ? c.nome : "";
      $("d-parcelas").value = 1;
      if (c && /cart[aã]o/i.test(c.nome)) $("d-forma").value = "Cartão de crédito";
      if (c && /(água|agua|luz|gás|gas|internet|aluguel)/i.test(c.nome)) $("d-fixa").checked = true;
    }
    atualizarCamposModal();
    abrirModal("modal-despesa");
    setTimeout(() => (d || !catId ? $("d-descricao") : $("d-valor")).focus(), 60);
  }

  function atualizarCamposModal() {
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
  }
  ["d-pago", "d-parcelas", "d-valor"].forEach((id) => $(id).addEventListener("input", atualizarCamposModal));

  $("form-despesa").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const valor = parseValor($("d-valor").value);
    if (isNaN(valor) || valor <= 0) { toast("Informe um valor válido.", true); $("d-valor").focus(); return; }
    const id = $("d-id").value;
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
      observacao: $("d-obs").value.trim() || null
    };
    try {
      if (id) {
        await DB.update("despesas", id, base);
        toast("Despesa atualizada!");
      } else {
        const n = Math.max(1, Math.min(72, parseInt($("d-parcelas").value, 10) || 1));
        if (n === 1) {
          await DB.insert("despesas", [{ ...base, parcela: 1, total_parcelas: 1 }]);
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
          await DB.insert("despesas", linhas);
        }
        toast(n > 1 ? `${n} parcelas lançadas!` : "Despesa incluída!");
        // se lançou em outro mês, pula para ele
        const ymNovo = base.vencimento.slice(0, 7);
        if (ymNovo !== E.mes) { E.mes = ymNovo; $("mes-atual").value = ymNovo; }
      }
      fecharModal("modal-despesa");
      await carregarMes();
    } catch (e) { toast("Erro ao salvar: " + e.message, true); }
  });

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
    } else {
      escolha = await confirmar("Excluir despesa",
        `Excluir <b>${esc(d.descricao)}</b> (${fmt(d.valor)}, venc. ${dataBR(d.vencimento)})?`,
        [{ txt: "Sim, excluir", valor: "uma", cls: "btn-perigo" }]);
    }
    if (!escolha) return;
    try {
      if (escolha === "uma") await DB.remove("despesas", "id", d.id);
      if (escolha === "futuras") await DB.remove("despesas", "grupo_parcela", d.grupo_parcela, { gteVenc: d.vencimento });
      if (escolha === "todas") await DB.remove("despesas", "grupo_parcela", d.grupo_parcela);
      toast("Despesa excluída.");
      await carregarMes();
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
        valor: d.valor, vencimento: somaMeses(d.vencimento, 1), fixa: true, pago: false,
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
    const cab = ["Vencimento", "Descrição", "Categoria", "Forma de pagamento", "Valor", "Situação", "Data pagamento", "Parcela", "Fixa", "Observação"];
    const linhas = lista.map((d) => [
      dataBR(d.vencimento), d.descricao, catPorId(d.categoria_id).nome, d.forma_pagamento || "",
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

    // ---- 12 meses empilhado por categoria ----
    const meses = Array.from({ length: 12 }, (_, i) => ymSoma(E.mes, i - 11));
    const porMes = meses.map((ym) => somaPorCategoria(E.hist.filter((d) => d.vencimento.startsWith(ym))));
    const chaves = new Map();
    porMes.forEach((m) => m.forEach((v, k) => chaves.set(k, (chaves.get(k) || 0) + v)));
    const ordem = [...chaves.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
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

  $("tab-campeas").addEventListener("click", (ev) => {
    const tr = ev.target.closest("tr[data-ym]");
    if (tr && tr.dataset.ym !== E.mes) mudarMes(tr.dataset.ym);
  });

  function irParaDespesas(catKey) {
    $("f-categoria").value = catKey || "";
    document.querySelector('.aba[data-aba="despesas"]').click();
    renderLista();
  }

  function desenhar(id, cfg) {
    if (!window.Chart) return;
    if (E.graficos[id]) E.graficos[id].destroy();
    E.graficos[id] = new Chart($(id), cfg);
  }

  // ---------------- Categorias ----------------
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

  iniciar();
})();
