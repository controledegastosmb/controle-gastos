// ============================================================
//  CONTROLE DE GASTOS — módulos extras (v2)
//  Receitas · Fixas automáticas · Orçamento · Previsão · Parcelado
//  Metas · Avisos · Importar fatura · Relatórios/Exportar
//  Seleção em lote · Tema escuro · Backup · Compartilhamento
// ============================================================
(() => {
  "use strict";
  const C = window.CG;
  if (!C) return;
  const { E, DB, HOOKS, $, fmt, esc, hojeISO, dataBR, parseValor, valorParaCampo, somaMeses, ymSoma, diasAte,
          MESES, MESES_C, semAcento, ehCatCartao, catPorId, cartaoPorId, toast, confirmar, abrirModal, fecharModal } = C;

  const ym = (iso) => String(iso || "").slice(0, 7);
  const hojeYM = () => hojeISO().slice(0, 7);
  const rotuloMes = (m) => `${MESES_C[+m.slice(5) - 1]}/${m.slice(2, 4)}`;
  const soma = (arr, campo = "valor") => arr.reduce((s, d) => s + Number(d[campo] || 0), 0);
  const chaveSerie = (x) => `${semAcento(x.descricao || "")}|${x.categoria_id || x.tipo || ""}`;
  let avisouTabela = false;
  function avisarTabela(e) {
    console.error(e);
    if (avisouTabela) return;
    avisouTabela = true;
    toast("Algumas novidades precisam do banco atualizado: rode o arquivo supabase/atualizacao-v2.sql no Supabase.", true, null, 7000);
  }

  // ============================================================
  //  COMPARTILHAMENTO (preparado) — se este login for convidado, usa os dados do dono
  // ============================================================
  HOOKS.inicio.push(async () => {
    if (!C.ONLINE) return;
    try {
      const { data: u } = await C.sb.auth.getUser();
      const { data } = await C.sb.from("compartilhamentos").select("dono").eq("convidado", u.user.id).limit(1);
      if (data && data.length) E.donoId = data[0].dono;
    } catch (e) { /* tabela ainda não existe: ignora */ }
  });

  // ============================================================
  //  METAS — carregar
  // ============================================================
  HOOKS.inicio.push(async () => {
    try { E.metas = await DB.select("metas"); } catch (e) { E.metas = []; avisarTabela(e); }
  });

  // ============================================================
  //  FIXAS AUTOMÁTICAS (despesas e receitas) + carregar receitas
  // ============================================================
  async function gerarFixas(tabela, campoData, lista) {
    const atual = hojeYM();
    const ate = E.mes > ymSoma(atual, 1) ? ymSoma(atual, 1) : (E.mes > atual ? E.mes : atual);
    let mudou = false;
    for (let m = ymSoma(atual, -2); m <= ate; m = ymSoma(m, 1)) {
      const ant = ymSoma(m, -1);
      const fontes = lista.filter((x) => x.fixa && ym(x[campoData]) === ant && (!x.repetido_ate || x.repetido_ate < m));
      if (!fontes.length) continue;
      const novos = [];
      for (const f of fontes) {
        const existe = lista.some((x) => ym(x[campoData]) === m && chaveSerie(x) === chaveSerie(f));
        if (!existe) {
          if (tabela === "despesas") {
            novos.push(C.marcarHistoricoPago({
              descricao: f.descricao, categoria_id: f.categoria_id, forma_pagamento: f.forma_pagamento, valor: f.valor,
              vencimento: somaMeses(f.vencimento, 1), fixa: true, pago: false, data_pagamento: null,
              observacao: f.observacao, cartao_id: f.cartao_id || null,
              data_compra: f.data_compra ? somaMeses(f.data_compra, 1) : null, parcela: 1, total_parcelas: 1
            }));
          } else {
            novos.push({ descricao: f.descricao, tipo: f.tipo, valor: f.valor, data: somaMeses(f.data, 1),
                         recebido: false, fixa: true, observacao: f.observacao });
          }
        }
      }
      if (novos.length) {
        const ins = await DB.insert(tabela, novos);
        lista.push(...ins);
      }
      for (const f of fontes) { await DB.update(tabela, f.id, { repetido_ate: m }); f.repetido_ate = m; }
      mudou = true;
    }
    return mudou;
  }

  // despesas fixas: devolve true para o app recarregar a lista
  HOOKS.carregar.push(async () => {
    try { return await gerarFixas("despesas", "vencimento", E.todas); }
    catch (e) { avisarTabela(e); return false; }
  });

  // receitas: carrega todas + gera fixas
  HOOKS.carregar.push(async () => {
    try {
      E.receitas = await DB.select("receitas");
      await gerarFixas("receitas", "data", E.receitas);
    } catch (e) { E.receitas = []; avisarTabela(e); }
    E.receitasMes = E.receitas.filter((r) => ym(r.data) === E.mes);
    return false;
  });

  // ============================================================
  //  INDICADORES: receitas e saldo
  // ============================================================
  function renderIndicadoresExtra() {
    const rec = soma(E.receitasMes || []);
    const desp = soma(E.despesas || []);
    const saldo = rec - desp;
    $("ind-receitas").textContent = fmt(rec);
    $("ind-receitas-qtd").textContent = `${(E.receitasMes || []).length} entrada(s) · recebido ${fmt(soma((E.receitasMes || []).filter((r) => r.recebido)))}`;
    $("ind-saldo").textContent = fmt(saldo);
    $("ind-saldo").classList.toggle("neg", saldo < 0);
    $("ind-saldo-txt").textContent = rec ? (saldo >= 0 ? `sobra ${Math.round((saldo / rec) * 100)}% das receitas` : "gastos maiores que as receitas") : "lance suas receitas";
  }

  // ============================================================
  //  RECEITAS (aba)
  // ============================================================
  function renderReceitas() {
    const lista = (E.receitasMes || []).slice().sort((a, b) => a.data.localeCompare(b.data));
    $("lista-receitas").innerHTML = lista.map((r) => `
      <tr class="${r.recebido ? "paga" : ""}" data-id="${r.id}">
        <td class="c-check"><button class="toggle-pago ${r.recebido ? "on" : ""}" data-racao="receber" title="${r.recebido ? "Marcar como não recebido" : "Marcar como recebido"}">${r.recebido ? "✓" : ""}</button></td>
        <td>${dataBR(r.data)}</td>
        <td><div class="desc">${esc(r.descricao)}${r.fixa ? `<span class="chip fixa">fixa</span>` : ""}${r.observacao ? `<small>${esc(r.observacao)}</small>` : ""}</div></td>
        <td><span class="tag-cat" style="--cor:#16a34a">💵 ${esc(r.tipo || "Receita")}</span></td>
        <td class="dir"><b class="valor-receita">${fmt(r.valor)}</b></td>
        <td class="c-acoes"><button class="acao" data-racao="editar" title="Editar">✏️</button><button class="acao" data-racao="excluir" title="Excluir">🗑️</button></td>
      </tr>`).join("");
    $("total-receitas").textContent = fmt(soma(lista));
    $("receitas-vazia").classList.toggle("oculto", lista.length > 0);
  }

  function abrirReceita(r = null) {
    $("form-receita").reset();
    $("r-id").value = r ? r.id : "";
    $("titulo-receita").textContent = r ? "Editar receita" : "Nova receita";
    $("r-descricao").value = r ? r.descricao : "";
    $("r-tipo").value = r ? (r.tipo || "Outros") : "Salário";
    $("r-valor").value = r ? valorParaCampo(r.valor) : "";
    $("r-data").value = r ? r.data : (hojeYM() === E.mes ? hojeISO() : `${E.mes}-05`);
    $("r-recebido").checked = r ? !!r.recebido : false;
    $("r-fixa").checked = r ? !!r.fixa : false;
    $("r-obs").value = r ? (r.observacao || "") : "";
    abrirModal("modal-receita");
    setTimeout(() => $("r-descricao").focus(), 60);
  }
  C.abrirReceita = abrirReceita;
  $("btn-nova-receita").addEventListener("click", () => abrirReceita());
  $("r-descricao").addEventListener("input", () => {
    if ($("r-id").value) return;
    if (/salari|holerite|pagamento empresa/i.test(semAcento($("r-descricao").value))) { $("r-tipo").value = "Salário"; $("r-fixa").checked = true; }
  });

  $("form-receita").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const valor = parseValor($("r-valor").value);
    if (isNaN(valor) || valor <= 0) { toast("Informe um valor válido.", true); return; }
    const dados = {
      descricao: $("r-descricao").value.trim(), tipo: $("r-tipo").value, valor, data: $("r-data").value,
      recebido: $("r-recebido").checked, fixa: $("r-fixa").checked, observacao: $("r-obs").value.trim() || null
    };
    const dupR = (E.receitas || []).find((r) => r.id !== $("r-id").value && Math.abs(Number(r.valor) - valor) < 0.01 &&
      semAcento(r.descricao).trim() === semAcento(dados.descricao).trim() && ym(r.data) === ym(dados.data));
    if (dupR) {
      const ok = await confirmar("⚠️ Receita duplicada",
        `Já existe <b>${esc(dupR.descricao)}</b> de ${fmt(dupR.valor)} em ${dataBR(dupR.data)}.<br><br>Por segurança, ela <b>não foi lançada de novo</b>.`,
        [{ txt: "É outra receita igual — lançar mesmo assim", valor: true, cls: "btn-leve" }]);
      if (!ok) return;
    }
    try {
      if ($("r-id").value) await DB.update("receitas", $("r-id").value, dados);
      else await DB.insert("receitas", [dados]);
      fecharModal("modal-receita");
      toast($("r-id").value ? "Receita atualizada!" : "Receita incluída!");
      if (ym(dados.data) !== E.mes) { C.mudarMes(ym(dados.data)); return; }
      await C.carregarMes();
    } catch (e) { toast("Erro ao salvar receita: " + e.message, true); avisarTabela(e); }
  });

  $("lista-receitas").addEventListener("click", async (ev) => {
    const b = ev.target.closest("[data-racao]");
    if (!b) return;
    const r = (E.receitas || []).find((x) => x.id === b.closest("tr").dataset.id);
    if (!r) return;
    if (b.dataset.racao === "editar") return abrirReceita(r);
    if (b.dataset.racao === "receber") {
      try { await DB.update("receitas", r.id, { recebido: !r.recebido }); r.recebido = !r.recebido; C.renderTudo(); }
      catch (e) { toast("Erro: " + e.message, true); }
      return;
    }
    if (b.dataset.racao === "excluir") {
      const botoes = r.fixa
        ? [{ txt: "Excluir só deste mês", valor: "uma", cls: "btn-perigo" }, { txt: "Excluir e parar de repetir", valor: "parar", cls: "btn-perigo" }]
        : [{ txt: "Sim, excluir", valor: "uma", cls: "btn-perigo" }];
      const esc1 = await confirmar("Excluir receita", `Excluir <b>${esc(r.descricao)}</b> (${fmt(r.valor)})?`, botoes);
      if (!esc1) return;
      try {
        await DB.remove("receitas", "id", r.id);
        if (esc1 === "parar") for (const x of E.receitas.filter((x) => x.fixa && x.id !== r.id && chaveSerie(x) === chaveSerie(r))) await DB.update("receitas", x.id, { fixa: false });
        await C.carregarMes();
        const copia = { ...r };
        toast("Receita excluída.", false, { txt: "↶ Desfazer", fn: async () => { await DB.upsert("receitas", [copia]); await C.carregarMes(); toast("Exclusão desfeita!"); } }, 10000);
      } catch (e) { toast("Erro ao excluir: " + e.message, true); }
    }
  });

  // ============================================================
  //  ORÇAMENTO POR CATEGORIA
  // ============================================================
  function gastoPorCategoriaMes(m) {
    const mapa = new Map();
    (E.todas || []).filter((d) => ym(d.vencimento) === m).forEach((d) => mapa.set(d.categoria_id || "__sem", (mapa.get(d.categoria_id || "__sem") || 0) + Number(d.valor)));
    return mapa;
  }
  function statusOrc(gasto, lim) {
    if (!lim) return { cls: "", pct: 0 };
    const pct = (gasto / lim) * 100;
    return { pct, cls: pct >= 100 ? "estourou" : pct >= 80 ? "atencao" : "ok" };
  }
  function renderOrcamento() {
    const gastos = gastoPorCategoriaMes(E.mes);
    const cats = E.categorias.filter((c) => !ehCatCartao(c));
    const comLimite = cats.filter((c) => Number(c.limite_mensal) > 0);
    const totLim = soma(comLimite, "limite_mensal");
    const totGasto = comLimite.reduce((s, c) => s + (gastos.get(c.id) || 0), 0);
    $("orcamento-lista").innerHTML = (totLim ? `<div class="orc-total">Total orçado: <b>${fmt(totLim)}</b> · gasto nessas categorias: <b>${fmt(totGasto)}</b> · ${totGasto > totLim ? `<b class="neg">acima ${fmt(totGasto - totLim)}</b>` : `disponível <b>${fmt(totLim - totGasto)}</b>`}</div>` : `<div class="orc-total">Digite um limite mensal nas categorias que quer controlar (ex.: Mercado 800). Deixe em branco as que não quiser.</div>`) +
      cats.map((c) => {
        const g = gastos.get(c.id) || 0;
        const lim = Number(c.limite_mensal) || 0;
        const s = statusOrc(g, lim);
        return `<div class="orc-item ${s.cls} ${!lim && !g ? "orc-vazio" : ""}" data-id="${c.id}">
          <div class="orc-cab"><span>${c.icone || "🏷️"} ${esc(c.nome)}</span>
            <span class="orc-valores">${fmt(g)}${lim ? ` de ${fmt(lim)}` : ""}</span></div>
          <div class="orc-barra"><i style="width:${lim ? Math.min(100, s.pct) : 0}%"></i></div>
          <div class="orc-pe">
            <span>${lim ? (s.pct >= 100 ? `⚠️ estourou ${fmt(g - lim)}` : s.pct >= 80 ? `⚠️ ${s.pct.toFixed(0)}% usado — resta ${fmt(lim - g)}` : `${s.pct.toFixed(0)}% usado — resta ${fmt(lim - g)}`) : "sem limite"}</span>
            <label>Limite/mês R$ <input type="text" inputmode="decimal" class="orc-input" value="${lim ? valorParaCampo(lim) : ""}" placeholder="—" /></label>
          </div>
        </div>`;
      }).join("") +
      `<button type="button" class="btn btn-leve orc-mais so-celular" data-orcmais="1">${$("orcamento-lista").classList.contains("todas") ? "▲ Mostrar só as categorias com gasto ou limite" : "▼ Mostrar todas as categorias (para definir limites)"}</button>`;
  }
  $("orcamento-lista").addEventListener("click", (ev) => {
    if (!ev.target.closest("[data-orcmais]")) return;
    $("orcamento-lista").classList.toggle("todas");
    renderOrcamento();
  });
  $("orcamento-lista").addEventListener("change", async (ev) => {
    if (!ev.target.classList.contains("orc-input")) return;
    const id = ev.target.closest(".orc-item").dataset.id;
    const v = ev.target.value.trim() ? parseValor(ev.target.value) : null;
    if (v !== null && isNaN(v)) { toast("Valor inválido.", true); return; }
    try {
      await DB.update("categorias", id, { limite_mensal: v });
      const c = E.categorias.find((x) => x.id === id); if (c) c.limite_mensal = v;
      renderOrcamento(); renderAlertas();
      toast(v ? `Limite de ${c.nome}: ${fmt(v)}/mês` : "Limite removido.");
    } catch (e) { toast("Erro: " + e.message, true); avisarTabela(e); }
  });

  // ============================================================
  //  PREVISÃO DOS PRÓXIMOS 12 MESES
  // ============================================================
  function seriesFixasAtivas(lista, campoData) {
    const ult = new Map();
    lista.filter((x) => x.fixa).forEach((x) => {
      const k = chaveSerie(x);
      if (!ult.has(k) || x[campoData] > ult.get(k)[campoData]) ult.set(k, x);
    });
    return [...ult.values()];
  }
  function previsao() {
    const ini = hojeYM();
    const meses = Array.from({ length: 12 }, (_, i) => ymSoma(ini, i));
    const fixD = seriesFixasAtivas(E.todas || [], "vencimento");
    const fixR = seriesFixasAtivas(E.receitas || [], "data");
    return meses.map((m) => {
      const doMes = (E.todas || []).filter((d) => ym(d.vencimento) === m);
      const parc = soma(doMes.filter((d) => d.total_parcelas > 1));
      let fixas = soma(doMes.filter((d) => d.fixa && !(d.total_parcelas > 1)));
      fixD.forEach((s) => { if (ym(s.vencimento) < m && !doMes.some((d) => chaveSerie(d) === chaveSerie(s))) fixas += Number(s.valor); });
      const outras = soma(doMes.filter((d) => !d.fixa && !(d.total_parcelas > 1)));
      const recMes = (E.receitas || []).filter((r) => ym(r.data) === m);
      let rec = soma(recMes);
      fixR.forEach((s) => { if (ym(s.data) < m && !recMes.some((r) => chaveSerie(r) === chaveSerie(s))) rec += Number(s.valor); });
      const tot = parc + fixas + outras;
      return { m, parc, fixas, outras, tot, rec, saldo: rec - tot };
    });
  }
  function renderPrevisao() {
    const p = previsao();
    $("graf-previsao").parentElement.classList.toggle("sem-dados", !p.some((x) => x.tot || x.rec));
    C.desenhar("graf-previsao", {
      type: "bar",
      data: {
        labels: p.map((x) => rotuloMes(x.m)),
        datasets: [
          { label: "🔁 Parcelas", data: p.map((x) => x.parc), backgroundColor: "#7c3aed", stack: "d", borderRadius: 3 },
          { label: "📌 Fixas", data: p.map((x) => x.fixas), backgroundColor: "#0ea5e9", stack: "d", borderRadius: 3 },
          { label: "🛍️ Outras já lançadas", data: p.map((x) => x.outras), backgroundColor: "#f59e0b", stack: "d", borderRadius: 3 },
          { label: "💵 Receitas previstas", data: p.map((x) => x.rec), type: "line", borderColor: "#16a34a", backgroundColor: "#16a34a", tension: .3, pointRadius: 4, borderWidth: 3 }
        ]
      },
      options: {
        maintainAspectRatio: false, interaction: { mode: "index", intersect: false },
        scales: { x: { stacked: true, grid: { display: false } }, y: { stacked: true, ticks: { callback: (v) => "R$ " + Number(v).toLocaleString("pt-BR") } } },
        plugins: { legend: { position: "bottom" }, tooltip: { callbacks: { label: (c) => ` ${c.dataset.label}: ${fmt(c.raw)}` } } }
      }
    });
    $("tab-previsao").innerHTML = p.map((x) => `<tr class="${x.m === E.mes ? "atual" : ""}">
      <td>${MESES[+x.m.slice(5) - 1]}/${x.m.slice(0, 4)}</td><td class="dir">${fmt(x.parc)}</td><td class="dir">${fmt(x.fixas)}</td><td class="dir">${fmt(x.outras)}</td>
      <td class="dir"><b>${fmt(x.tot)}</b></td><td class="dir">${x.rec ? fmt(x.rec) : "—"}</td>
      <td class="dir"><b class="${x.saldo < 0 ? "neg" : "pos"}">${x.rec ? fmt(x.saldo) : "—"}</b></td></tr>`).join("");
  }

  // ============================================================
  //  PARCELADO: evolução e o que falta pagar
  // ============================================================
  function gruposParcelados() {
    const mapa = new Map();
    (E.todas || []).filter((d) => d.total_parcelas > 1).forEach((d) => {
      const k = d.grupo_parcela || `${d.cartao_id}|${semAcento(d.descricao)}|${d.total_parcelas}|${d.valor}`;
      if (!mapa.has(k)) mapa.set(k, []);
      mapa.get(k).push(d);
    });
    return [...mapa.values()].map((rows) => {
      rows.sort((a, b) => (a.parcela || 1) - (b.parcela || 1));
      const n = rows[0].total_parcelas;
      const pagas = rows.filter((r) => r.pago).length + Math.max(0, n - rows.length); // parcelas não lançadas = já pagas antes
      const falta = soma(rows.filter((r) => !r.pago));
      const total = rows.length === n ? soma(rows) : Number(rows[0].valor) * n;
      const ultima = rows.reduce((m, r) => (r.vencimento > m ? r.vencimento : m), rows[0].vencimento);
      return { d: rows[0], rows, n, pagas, falta, total, ultima };
    });
  }
  function renderParcelado() {
    const gs = gruposParcelados();
    const andamento = gs.filter((g) => g.falta > 0).sort((a, b) => a.ultima.localeCompare(b.ultima));
    const parcRows = (E.todas || []).filter((d) => d.total_parcelas > 1);
    const faltaTot = soma(parcRows.filter((d) => !d.pago));
    const atual = hojeYM();
    const doMes = soma(parcRows.filter((d) => ym(d.vencimento) === E.mes));
    const fim = andamento.reduce((m, g) => (g.ultima > m ? g.ultima : m), "");
    $("parcelado-resumo").innerHTML = `
      <div class="destaque" style="--cor:#7c3aed"><div class="emo">💸</div><div><span>Falta pagar em parcelas</span><b>${fmt(faltaTot)}</b><small>${andamento.length} compra(s) em andamento</small></div></div>
      <div class="destaque" style="--cor:#0ea5e9"><div class="emo">📅</div><div><span>Parcelas em ${MESES[+E.mes.slice(5) - 1]}</span><b>${fmt(doMes)}</b><small>${parcRows.filter((d) => ym(d.vencimento) === E.mes).length} parcela(s)</small></div></div>
      <div class="destaque" style="--cor:#16a34a"><div class="emo">🏁</div><div><span>Livre das parcelas em</span><b>${fim ? `${MESES[+fim.slice(5, 7) - 1]}/${fim.slice(0, 4)}` : "—"}</b><small>${fim ? "se não fizer novas compras parceladas" : "nenhuma parcela em aberto"}</small></div></div>`;
    // gráfico: saldo devedor + parcelas do mês
    const ultimoMes = fim ? ym(fim) : ymSoma(atual, 6);
    const meses = [];
    for (let m = ymSoma(atual, -5); m <= ultimoMes && meses.length < 30; m = ymSoma(m, 1)) meses.push(m);
    const devedor = meses.map((m) => soma(parcRows.filter((d) => ym(d.vencimento) >= m && (m < atual ? true : !d.pago))));
    const porMes = meses.map((m) => soma(parcRows.filter((d) => ym(d.vencimento) === m)));
    $("graf-parcelado").parentElement.classList.toggle("sem-dados", !parcRows.length);
    C.desenhar("graf-parcelado", {
      type: "bar",
      data: {
        labels: meses.map(rotuloMes),
        datasets: [
          { label: "Saldo devedor (falta pagar)", data: devedor, type: "line", borderColor: "#7c3aed", backgroundColor: "rgba(124,58,237,.12)", fill: true, tension: .3, pointRadius: 3, yAxisID: "y" },
          { label: "Parcelas que vencem no mês", data: porMes, backgroundColor: meses.map((m) => (m < atual ? "#c4b5fd" : "#f59e0b")), borderRadius: 3, yAxisID: "y" }
        ]
      },
      options: {
        maintainAspectRatio: false, interaction: { mode: "index", intersect: false },
        scales: { x: { grid: { display: false } }, y: { ticks: { callback: (v) => "R$ " + Number(v).toLocaleString("pt-BR") } } },
        plugins: { legend: { position: "bottom" }, tooltip: { callbacks: { label: (c) => ` ${c.dataset.label}: ${fmt(c.raw)}` } } }
      }
    });
    $("tab-parceladas").innerHTML = andamento.length ? andamento.map((g) => {
      const c = cartaoPorId(g.d.cartao_id);
      const pct = (g.pagas / g.n) * 100;
      return `<tr><td><b>${esc(g.d.descricao)}</b>${g.d.data_compra ? `<small class="leg"> · compra ${dataBR(g.d.data_compra)}</small>` : ""}</td>
        <td>${c ? `<span class="tag-cat" style="--cor:${c.cor}">💳 ${esc(c.nome)}</span>` : esc(g.d.forma_pagamento || "—")}</td>
        <td class="dir">${fmt(g.d.valor)}</td>
        <td><div class="andamento"><i style="width:${pct}%"></i></div><small class="leg">${g.pagas} de ${g.n} pagas · faltam ${g.n - g.pagas}</small></td>
        <td class="dir">${fmt(g.total)}</td><td class="dir"><b>${fmt(g.falta)}</b></td>
        <td>${MESES[+g.ultima.slice(5, 7) - 1]}/${g.ultima.slice(0, 4)}</td></tr>`;
    }).join("") + `<tr class="total-geral"><td colspan="5">Total que falta pagar</td><td class="dir">${fmt(soma(andamento, "falta"))}</td><td></td></tr>`
      : `<tr><td colspan="7" class="vazio">Nenhuma compra parcelada em aberto. 🎉</td></tr>`;
  }

  // ============================================================
  //  METAS DE ECONOMIA
  // ============================================================
  function renderMetas() {
    const ms = E.metas || [];
    $("metas-lista").innerHTML = ms.length ? ms.map((m) => {
      const alvo = Number(m.valor_alvo) || 0, atual = Number(m.valor_atual) || 0;
      const pct = alvo ? Math.min(100, (atual / alvo) * 100) : 0;
      let ritmo = "";
      if (m.prazo && atual < alvo) {
        const meses = Math.max(1, (+m.prazo.slice(0, 4) - +hojeISO().slice(0, 4)) * 12 + (+m.prazo.slice(5, 7) - +hojeISO().slice(5, 7)));
        ritmo = `guarde <b>${fmt((alvo - atual) / meses)}</b>/mês para chegar até ${dataBR(m.prazo)}`;
      }
      return `<div class="meta-card" style="--cor:${m.cor || "#1f7a55"}" data-id="${m.id}">
        <div class="meta-cab"><span class="meta-emo">${m.icone || "🎯"}</span><div><b>${esc(m.nome)}</b><small>${atual >= alvo && alvo ? "🎉 Meta atingida!" : ritmo || (m.prazo ? `prazo ${dataBR(m.prazo)}` : "sem prazo")}</small></div></div>
        <div class="meta-valores"><b>${fmt(atual)}</b> de ${fmt(alvo)} <span>${pct.toFixed(0)}%</span></div>
        <div class="meta-barra"><i style="width:${pct}%"></i></div>
        <div class="meta-acoes">
          <button class="btn btn-primario btn-mini" data-macao="guardar">+ Guardar</button>
          <button class="btn btn-leve btn-mini" data-macao="retirar">− Retirar</button>
          <button class="acao" data-macao="editar" title="Editar">✏️</button>
          <button class="acao" data-macao="excluir" title="Excluir">🗑️</button>
        </div></div>`;
    }).join("") : `<p class="vazio">Nenhuma meta ainda. Crie uma (ex.: reserva de emergência, viagem, troca do carro).</p>`;
  }
  function abrirMeta(m = null) {
    $("form-meta").reset();
    $("m-id").value = m ? m.id : "";
    $("titulo-meta").textContent = m ? "Editar meta" : "Nova meta";
    $("m-nome").value = m ? m.nome : "";
    $("m-icone").value = m ? (m.icone || "🎯") : "🎯";
    $("m-cor").value = m ? (m.cor || "#1f7a55") : "#1f7a55";
    $("m-alvo").value = m ? valorParaCampo(m.valor_alvo) : "";
    $("m-atual").value = m ? valorParaCampo(m.valor_atual) : "";
    $("m-prazo").value = m ? (m.prazo || "") : "";
    abrirModal("modal-meta");
  }
  async function recarregarMetas() { E.metas = await DB.select("metas"); renderMetas(); }
  $("btn-nova-meta").addEventListener("click", () => abrirMeta());
  $("form-meta").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const alvo = parseValor($("m-alvo").value);
    if (isNaN(alvo) || alvo <= 0) { toast("Informe quanto quer juntar.", true); return; }
    const atual = $("m-atual").value.trim() ? parseValor($("m-atual").value) : 0;
    const dados = { nome: $("m-nome").value.trim(), icone: $("m-icone").value.trim() || "🎯", cor: $("m-cor").value,
                    valor_alvo: alvo, valor_atual: isNaN(atual) ? 0 : atual, prazo: $("m-prazo").value || null };
    try {
      if ($("m-id").value) await DB.update("metas", $("m-id").value, dados); else await DB.insert("metas", [dados]);
      fecharModal("modal-meta"); await recarregarMetas(); toast("Meta salva!");
    } catch (e) { toast("Erro: " + e.message, true); avisarTabela(e); }
  });
  $("metas-lista").addEventListener("click", async (ev) => {
    const b = ev.target.closest("[data-macao]");
    if (!b) return;
    const m = (E.metas || []).find((x) => x.id === b.closest(".meta-card").dataset.id);
    if (!m) return;
    const acao = b.dataset.macao;
    if (acao === "editar") return abrirMeta(m);
    if (acao === "guardar" || acao === "retirar") {
      const v = parseValor(prompt(acao === "guardar" ? `Quanto guardou para "${m.nome}"? (R$)` : `Quanto retirou de "${m.nome}"? (R$)`) || "");
      if (isNaN(v) || v <= 0) return;
      const novo = Math.max(0, Number(m.valor_atual || 0) + (acao === "guardar" ? v : -v));
      try {
        await DB.update("metas", m.id, { valor_atual: novo }); await recarregarMetas();
        toast(novo >= Number(m.valor_alvo) ? `🎉 Parabéns! Meta "${m.nome}" atingida!` : `${acao === "guardar" ? "Guardado" : "Retirado"} ${fmt(v)} — total ${fmt(novo)}`);
      } catch (e) { toast("Erro: " + e.message, true); }
    }
    if (acao === "excluir") {
      const ok = await confirmar("Excluir meta", `Excluir a meta <b>${esc(m.nome)}</b>?`, [{ txt: "Sim, excluir", valor: true, cls: "btn-perigo" }]);
      if (!ok) return;
      try {
        await DB.remove("metas", "id", m.id); await recarregarMetas();
        const copia = { ...m };
        toast("Meta excluída.", false, { txt: "↶ Desfazer", fn: async () => { await DB.upsert("metas", [copia]); await recarregarMetas(); } }, 10000);
      } catch (e) { toast("Erro: " + e.message, true); }
    }
  });

  // ============================================================
  //  AVISOS (vencimentos, orçamento, limite, backup)
  // ============================================================
  E.alertasFechados = new Set();
  function renderAlertas() {
    const hoje = hojeISO();
    const itens = [];
    const naoPagas = (E.todas || []).filter((d) => !d.pago);
    // faturas de cartão por vencimento
    const faturas = new Map();
    naoPagas.filter((d) => d.cartao_id).forEach((d) => {
      const k = `${d.cartao_id}|${d.vencimento}`;
      faturas.set(k, (faturas.get(k) || 0) + Number(d.valor));
    });
    faturas.forEach((v, k) => {
      const [cid, venc] = k.split("|");
      const dias = diasAte(venc);
      const c = cartaoPorId(cid);
      if (dias < 0) itens.push({ tipo: "perigo", k: "fv" + k, txt: `💳 Fatura <b>${esc(c ? c.nome : "cartão")}</b> venceu em ${dataBR(venc)} — <b>${fmt(v)}</b> em aberto` });
      else if (dias <= 3) itens.push({ tipo: "alerta", k: "fa" + k, txt: `💳 Fatura <b>${esc(c ? c.nome : "cartão")}</b> ${dias === 0 ? "vence <b>hoje</b>" : `vence em <b>${dias} dia(s)</b>`} (${dataBR(venc)}) — <b>${fmt(v)}</b>` });
    });
    // contas (fora do cartão)
    const contas = naoPagas.filter((d) => !d.cartao_id);
    const vencidas = contas.filter((d) => d.vencimento < hoje);
    if (vencidas.length) itens.push({ tipo: "perigo", k: "cv" + vencidas.length, txt: `🧾 <b>${vencidas.length}</b> conta(s) vencida(s) — <b>${fmt(soma(vencidas))}</b>: ${vencidas.slice(0, 3).map((d) => esc(d.descricao)).join(", ")}${vencidas.length > 3 ? "…" : ""}` });
    contas.filter((d) => d.vencimento >= hoje && diasAte(d.vencimento) <= 3).forEach((d) => {
      const dias = diasAte(d.vencimento);
      itens.push({ tipo: "alerta", k: "ca" + d.id, txt: `🧾 <b>${esc(d.descricao)}</b> ${dias === 0 ? "vence <b>hoje</b>" : `vence em <b>${dias} dia(s)</b>`} — ${fmt(d.valor)}` });
    });
    // orçamento do mês atual
    const gastos = gastoPorCategoriaMes(hojeYM());
    E.categorias.filter((c) => Number(c.limite_mensal) > 0).forEach((c) => {
      const s = statusOrc(gastos.get(c.id) || 0, Number(c.limite_mensal));
      if (s.pct >= 100) itens.push({ tipo: "perigo", k: "ob" + c.id, txt: `🎯 Orçamento de <b>${esc(c.nome)}</b> estourou: ${fmt(gastos.get(c.id))} de ${fmt(c.limite_mensal)}` });
      else if (s.pct >= 80) itens.push({ tipo: "alerta", k: "oa" + c.id, txt: `🎯 Orçamento de <b>${esc(c.nome)}</b> em ${s.pct.toFixed(0)}%: ${fmt(gastos.get(c.id))} de ${fmt(c.limite_mensal)}` });
    });
    // limite de cartões
    E.cartoes.forEach((c) => {
      const u = C.usoCartao(c);
      if (u.estourou) itens.push({ tipo: "perigo", k: "lc" + c.id, txt: `💳 Limite do <b>${esc(c.nome)}</b> ultrapassado em <b>${fmt(-u.disp)}</b> (usado ${fmt(u.usado)} de ${fmt(u.lim)})` });
    });
    // banco desatualizado
    if (E.colunasAusentes && E.colunasAusentes.size) itens.push({ tipo: "perigo", k: "sql", txt: `🛠️ O banco do Supabase está desatualizado (faltam: ${[...E.colunasAusentes].join(", ")}). Seus lançamentos estão sendo salvos, mas rode o arquivo <b>supabase/atualizacao-v2.sql</b> no Supabase para liberar todas as funções.` });
    // backup
    if (E.lembrarBackup) itens.push({ tipo: "info", k: "bk", txt: `💾 ${E.lembrarBackup} <button class="btn btn-primario btn-mini" data-alerta="backup">Baixar backup agora</button>` });

    const visiveis = itens.filter((i) => !E.alertasFechados.has(i.k));
    const box = $("alertas");
    box.classList.toggle("oculto", !visiveis.length);
    // no celular mostra só o mais importante + botão para ver os outros
    const ordem = { perigo: 0, alerta: 1, info: 2 };
    visiveis.sort((a, b) => ordem[a.tipo] - ordem[b.tipo]);
    const cel = document.documentElement.classList.contains("cel");
    const mostrar = cel && !E.alertasExpandidos ? visiveis.slice(0, 1) : visiveis;
    box.innerHTML = mostrar.map((i) => `<div class="alerta-item ${i.tipo}" data-k="${esc(i.k)}"><span>${i.txt}</span><button class="alerta-x" title="Dispensar">✕</button></div>`).join("") +
      (cel && visiveis.length > 1 ? `<button class="alerta-mais" data-alerta="mais">${E.alertasExpandidos ? "▲ esconder avisos" : `🔔 ver mais ${visiveis.length - 1} aviso(s)`}</button>` : "");
  }
  $("alertas").addEventListener("click", (ev) => {
    if (ev.target.closest("[data-alerta=backup]")) { baixarBackup(); return; }
    if (ev.target.closest("[data-alerta=mais]")) { E.alertasExpandidos = !E.alertasExpandidos; renderAlertas(); return; }
    const x = ev.target.closest(".alerta-x");
    if (!x) return;
    E.alertasFechados.add(x.closest(".alerta-item").dataset.k);
    renderAlertas();
  });

  // ============================================================
  //  SELEÇÃO EM LOTE
  // ============================================================
  function atualizarBarraLote() {
    const sel = [...E.selecionadas].map((id) => (E.todas || []).find((d) => d.id === id)).filter(Boolean);
    $("barra-lote").classList.toggle("oculto", !E.selecao);
    $("lote-info").innerHTML = `<b>${sel.length}</b> selecionada(s) · ${fmt(soma(sel))} <button class="btn btn-leve btn-mini" data-lote="todas">Selecionar todas da lista</button>`;
    document.body.classList.toggle("com-lote", E.selecao);
  }
  $("btn-selecionar").addEventListener("click", () => {
    E.selecao = !E.selecao; E.selecionadas.clear();
    $("btn-selecionar").classList.toggle("ativo-sel", E.selecao);
    $("btn-selecionar").textContent = E.selecao ? "✕ Cancelar seleção" : "☑️ Selecionar várias";
    C.renderLista(); atualizarBarraLote();
  });
  function escolher(titulo, texto, opcoes) {
    return new Promise((res) => {
      $("esc-titulo").textContent = titulo;
      $("esc-texto").textContent = texto;
      $("esc-select").innerHTML = opcoes.map((o) => `<option value="${esc(o.valor)}">${esc(o.txt)}</option>`).join("");
      const fim = (v) => { fecharModal("modal-escolher"); $("esc-ok").onclick = $("esc-cancelar").onclick = null; res(v); };
      $("esc-ok").onclick = () => fim($("esc-select").value);
      $("esc-cancelar").onclick = () => fim(null);
      abrirModal("modal-escolher");
    });
  }
  $("barra-lote").addEventListener("click", async (ev) => {
    const b = ev.target.closest("[data-lote]");
    if (!b) return;
    const acao = b.dataset.lote;
    if (acao === "sair") { $("btn-selecionar").click(); return; }
    if (acao === "todas") { C.filtradas().forEach((d) => E.selecionadas.add(d.id)); C.renderLista(); atualizarBarraLote(); return; }
    const sel = [...E.selecionadas].map((id) => (E.todas || []).find((d) => d.id === id)).filter(Boolean);
    if (!sel.length) { toast("Selecione pelo menos uma despesa.", true); return; }
    try {
      if (acao === "pagar" || acao === "apagar") {
        for (const d of sel) await DB.update("despesas", d.id, acao === "pagar" ? { pago: true, data_pagamento: d.data_pagamento || hojeISO() } : { pago: false, data_pagamento: null });
        toast(`${sel.length} despesa(s) marcada(s) como ${acao === "pagar" ? "paga(s)" : "a pagar"}.`);
      }
      if (acao === "categoria") {
        const v = await escolher("Mudar categoria", `Nova categoria para ${sel.length} despesa(s):`, E.categorias.filter((c) => !ehCatCartao(c)).map((c) => ({ valor: c.id, txt: `${c.icone || ""} ${c.nome}` })));
        if (!v) return;
        for (const d of sel) await DB.update("despesas", d.id, { categoria_id: v });
        toast("Categoria alterada!");
      }
      if (acao === "cartao") {
        const v = await escolher("Mudar cartão", `Cartão usado em ${sel.length} despesa(s):`, [...E.cartoes.map((c) => ({ valor: c.id, txt: `💳 ${c.nome}` })), { valor: "__nenhum", txt: "Não foi no cartão" }]);
        if (!v) return;
        for (const d of sel) await DB.update("despesas", d.id, v === "__nenhum" ? { cartao_id: null, forma_pagamento: d.forma_pagamento === C.FORMA_CARTAO ? null : d.forma_pagamento } : { cartao_id: v, forma_pagamento: C.FORMA_CARTAO });
        toast("Cartão alterado!");
      }
      if (acao === "excluir") {
        const ok = await confirmar("Excluir selecionadas", `Excluir <b>${sel.length}</b> despesa(s) (${fmt(soma(sel))})? Você poderá desfazer por 10 segundos.`, [{ txt: "Sim, excluir", valor: true, cls: "btn-perigo" }]);
        if (!ok) return;
        E.selecionadas.clear();
        await C.excluirComDesfazer(sel);
        atualizarBarraLote();
        return;
      }
      E.selecionadas.clear();
      await C.carregarMes();
      atualizarBarraLote();
    } catch (e) { toast("Erro: " + e.message, true); }
  });

  // ============================================================
  //  IMPORTAR FATURA (CSV / OFX)
  // ============================================================
  const lerArquivoTexto = (f) => new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => {
      let t = r.result;
      if (t.includes("�")) { const r2 = new FileReader(); r2.onload = () => res(r2.result); r2.onerror = rej; r2.readAsText(f, "ISO-8859-1"); return; }
      res(t);
    };
    r.onerror = rej; r.readAsText(f, "UTF-8");
  });
  function dataParaISO(s) {
    s = String(s || "").trim();
    let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})/); if (m) { const a = m[3].length === 2 ? "20" + m[3] : m[3]; return `${a}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`; }
    m = s.match(/^(\d{4})(\d{2})(\d{2})/); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    m = s.match(/^(\d{1,2})[\/.-](\d{1,2})$/); if (m) { const a = hojeISO().slice(0, 4); return `${a}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`; }
    return null;
  }
  function valorNum(s) {
    s = String(s || "").replace(/[R$\s]/g, "");
    if (!s) return NaN;
    if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
    else s = s.replace(/,/g, "");
    return parseFloat(s);
  }
  function detectarParcela(desc) {
    const t = String(desc || "");
    let m = t.match(/parc(?:ela)?\.?\s*(\d{1,2})\s*(?:\/|de)\s*(\d{1,2})/i) || t.match(/\b(\d{1,2})\s*\/\s*(\d{1,2})\b/) || t.match(/\b(\d{1,2})\s+de\s+(\d{1,2})\b/i);
    if (m) { const p = +m[1], n = +m[2]; if (n > 1 && p >= 1 && p <= n && n <= 72) return { p, n, limpa: t.replace(m[0], "").replace(/\s{2,}/g, " ").replace(/[-–\s]+$/, "").trim() }; }
    return { p: 1, n: 1, limpa: t.trim() };
  }
  function parseOFX(txt) {
    const out = [];
    const blocos = txt.split(/<STMTTRN>/i).slice(1);
    blocos.forEach((b) => {
      const tag = (n) => { const m = b.match(new RegExp(`<${n}>([^<\\r\\n]*)`, "i")); return m ? m[1].trim() : ""; };
      const valor = valorNum(tag("TRNAMT"));
      out.push({ data: dataParaISO(tag("DTPOSTED")), desc: tag("MEMO") || tag("NAME"), valor });
    });
    // em OFX de cartão, compras costumam vir negativas
    const neg = out.filter((x) => x.valor < 0).length, pos = out.filter((x) => x.valor > 0).length;
    return out.map((x) => ({ ...x, credito: neg >= pos ? x.valor > 0 : x.valor < 0, valor: Math.abs(x.valor) }));
  }
  function parseCSV(txt) {
    const linhas = txt.split(/\r?\n/).filter((l) => l.trim());
    if (!linhas.length) return [];
    const sep = [";", "\t", ","].map((s) => [s, (linhas[0].match(new RegExp(s === "\t" ? "\t" : "\\" + s, "g")) || []).length]).sort((a, b) => b[1] - a[1])[0][0];
    const cortar = (l) => { const r = []; let cur = "", q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === sep && !q) { r.push(cur); cur = ""; } else cur += ch; } r.push(cur); return r.map((x) => x.trim()); };
    const rows = linhas.map(cortar);
    let iData = -1, iDesc = -1, iValor = -1, inicio = 0;
    const cab = rows[0].map((c) => semAcento(c));
    if (cab.some((c) => /data|date/.test(c)) && cab.some((c) => /valor|amount|r\$|quantia/.test(c))) {
      iData = cab.findIndex((c) => /data|date/.test(c));
      iDesc = cab.findIndex((c) => /descri|estabelec|lancamento|historico|title|titulo|loja|memo/.test(c));
      iValor = cab.findIndex((c) => /valor|amount|r\$|quantia/.test(c) && !/dolar|us\$|usd/.test(c));
      inicio = 1;
    } else {
      const ex = rows[0];
      iData = ex.findIndex((c) => dataParaISO(c));
      iValor = ex.length - 1; while (iValor >= 0 && isNaN(valorNum(ex[iValor]))) iValor--;
      iDesc = ex.findIndex((c, i) => i !== iData && i !== iValor && /[a-z]/i.test(c));
    }
    if (iDesc < 0) iDesc = iData === 1 ? 0 : 1;
    const out = rows.slice(inicio).map((r) => ({ data: dataParaISO(r[iData]), desc: r[iDesc] || "", valor: valorNum(r[iValor]) }))
      .filter((x) => x.data && !isNaN(x.valor) && x.valor !== 0);
    const neg = out.filter((x) => x.valor < 0).length, pos = out.filter((x) => x.valor > 0).length;
    return out.map((x) => ({ ...x, credito: pos >= neg ? x.valor < 0 : x.valor > 0, valor: Math.abs(x.valor) }));
  }
  function opcoesFatura(cartao) {
    const base = hojeYM();
    const v = cartao && cartao.dia_vencimento ? +cartao.dia_vencimento : 10;
    return Array.from({ length: 15 }, (_, i) => ymSoma(base, i - 6)).map((m) => `${m}-${String(Math.min(v, new Date(+m.slice(0, 4), +m.slice(5), 0).getDate())).padStart(2, "0")}`);
  }
  function preencherImportCabecalho() {
    $("imp-cartao").innerHTML = E.cartoes.map((c) => `<option value="${c.id}">💳 ${esc(c.nome)}</option>`).join("") || `<option value="">(cadastre um cartão primeiro)</option>`;
    atualizarFaturasImport();
  }
  function atualizarFaturasImport(sugerida) {
    const c = cartaoPorId($("imp-cartao").value);
    const ops = opcoesFatura(c);
    $("imp-fatura").innerHTML = ops.map((o) => `<option value="${o}">${dataBR(o)} (${MESES[+o.slice(5, 7) - 1]}/${o.slice(0, 4)})</option>`).join("");
    $("imp-fatura").value = sugerida && ops.includes(sugerida) ? sugerida : (ops.find((o) => o >= hojeISO()) || ops[ops.length - 1]);
  }
  $("btn-importar").addEventListener("click", () => {
    if (!E.cartoes.length) { toast("Cadastre um cartão primeiro (aba Cadastros).", true); return; }
    E.importacao = [];
    $("imp-arquivo").value = "";
    $("imp-lista").innerHTML = `<tr><td colspan="7" class="vazio">Escolha o arquivo da fatura.</td></tr>`;
    $("imp-resumo").textContent = "";
    preencherImportCabecalho();
    abrirModal("modal-importar");
  });
  $("imp-cartao").addEventListener("change", () => { atualizarFaturasImport(); marcarDuplicadas(); renderImport(); });
  $("imp-fatura").addEventListener("change", () => { marcarDuplicadas(); renderImport(); });
  $("imp-arquivo").addEventListener("change", async (ev) => {
    const f = ev.target.files[0];
    if (!f) return;
    try {
      const txt = await lerArquivoTexto(f);
      const brutos = /<OFX>|<STMTTRN>/i.test(txt) ? parseOFX(txt) : parseCSV(txt);
      if (!brutos.length) { toast("Não encontrei compras nesse arquivo. Confira se é CSV ou OFX da fatura.", true); return; }
      E.importacao = brutos.map((x, i) => {
        const pc = detectarParcela(x.desc);
        const pagamento = x.credito || /\b(pagamento|pgto|estorno|credito de|devolucao)\b/.test(semAcento(x.desc));
        const cat = C.identificarCategoria(pc.limpa);
        return { i, data: x.data, desc: pc.limpa || x.desc, p: pc.p, n: pc.n, valor: x.valor, cat: cat ? cat.id : "", credito: !!pagamento, marcado: !pagamento, dup: false };
      });
      // fatura sugerida: a do cartão para a compra à vista mais recente
      const c = cartaoPorId($("imp-cartao").value);
      const ult = E.importacao.filter((x) => x.n === 1 && !x.credito).map((x) => x.data).sort().pop();
      if (c && ult) atualizarFaturasImport(C.vencFatura(c, ult));
      marcarDuplicadas();
      renderImport();
    } catch (e) { toast("Não consegui ler o arquivo: " + e.message, true); }
  });
  function marcarDuplicadas() {
    const cid = $("imp-cartao").value, venc = $("imp-fatura").value;
    (E.importacao || []).forEach((x) => {
      x.dup = (E.todas || []).some((d) => d.cartao_id === cid && d.vencimento === venc && Math.abs(Number(d.valor) - x.valor) < 0.01 && semAcento(d.descricao).slice(0, 8) === semAcento(x.desc).slice(0, 8));
      if (x.dup) x.marcado = false;
    });
  }
  function renderImport() {
    const L = E.importacao || [];
    const opts = `<option value="">— escolha —</option>` + E.categorias.filter((c) => !ehCatCartao(c)).map((c) => `<option value="${c.id}">${c.icone || ""} ${esc(c.nome)}</option>`).join("");
    $("imp-lista").innerHTML = L.map((x) => `<tr class="${x.credito || x.dup ? "sem-mudanca" : ""}">
      <td><input type="checkbox" data-imp="${x.i}" ${x.marcado ? "checked" : ""} /></td>
      <td>${dataBR(x.data)}</td>
      <td><input type="text" class="imp-desc" data-impdesc="${x.i}" value="${esc(x.desc)}" /></td>
      <td><select data-impcat="${x.i}">${opts.replace(`value="${x.cat}"`, `value="${x.cat}" selected`)}</select></td>
      <td class="dir">${x.n > 1 ? `${x.p}/${x.n}` : "à vista"}</td>
      <td class="dir">${fmt(x.valor)}</td>
      <td>${x.credito ? "💳 pagamento/estorno (não lançar)" : x.dup ? "⚠️ já lançada" : x.cat ? "" : "❔ escolha a categoria"}</td></tr>`).join("");
    const sel = L.filter((x) => x.marcado);
    const futuras = $("imp-futuras").checked ? sel.reduce((s, x) => s + (x.n - x.p), 0) : 0;
    $("imp-resumo").innerHTML = `${L.length} linha(s) no arquivo · <b>${sel.length}</b> selecionada(s) · total ${fmt(soma(sel))}${futuras ? ` · + ${futuras} parcela(s) futura(s)` : ""}`;
  }
  $("imp-lista").addEventListener("change", (ev) => {
    const t = ev.target;
    const L = E.importacao || [];
    if (t.dataset.imp !== undefined) L[+t.dataset.imp].marcado = t.checked;
    if (t.dataset.impcat !== undefined) L[+t.dataset.impcat].cat = t.value;
    if (t.dataset.impdesc !== undefined) L[+t.dataset.impdesc].desc = t.value;
    renderImport();
  });
  $("imp-todos").addEventListener("change", (ev) => { (E.importacao || []).forEach((x) => { if (!x.credito) x.marcado = ev.target.checked; }); renderImport(); });
  $("imp-futuras").addEventListener("change", renderImport);
  $("imp-aplicar").addEventListener("click", async () => {
    const sel = (E.importacao || []).filter((x) => x.marcado);
    if (!sel.length) { toast("Nenhuma compra selecionada.", true); return; }
    const semCat = sel.filter((x) => !x.cat);
    if (semCat.length) { toast(`Escolha a categoria de ${semCat.length} compra(s) antes de lançar.`, true); return; }
    const cid = $("imp-cartao").value, venc = $("imp-fatura").value;
    const futuras = $("imp-futuras").checked;
    const linhas = [];
    sel.forEach((x) => {
      const grupo = x.n > 1 ? C.uuid() : null;
      const ultimaParcela = futuras ? x.n : x.p;
      for (let p = x.p; p <= ultimaParcela; p++) {
        linhas.push(C.marcarHistoricoPago({
          descricao: x.desc, categoria_id: x.cat, forma_pagamento: C.FORMA_CARTAO, cartao_id: cid, valor: x.valor,
          vencimento: somaMeses(venc, p - x.p), data_compra: x.data, venc_manual: true, fixa: false, pago: false, data_pagamento: null,
          parcela: p, total_parcelas: x.n, grupo_parcela: grupo, observacao: "Importado da fatura"
        }));
      }
    });
    const btn = $("imp-aplicar"); btn.disabled = true; btn.textContent = "Lançando...";
    try {
      for (let i = 0; i < linhas.length; i += 200) await DB.insert("despesas", linhas.slice(i, i + 200));
      fecharModal("modal-importar");
      toast(`${linhas.length} lançamento(s) importado(s)!`);
      if (ym(venc) !== E.mes) C.mudarMes(ym(venc)); else await C.carregarMes();
    } catch (e) { toast("Erro ao importar: " + e.message, true); }
    btn.disabled = false; btn.textContent = "Lançar selecionadas";
  });

  // ============================================================
  //  EXTRATO DO CARTÃO — todos os lançamentos, separados por mês (fatura)
  // ============================================================
  const EXT = { id: null, filtro: "todos", busca: "", abertos: new Set() };
  function abrirExtrato(cartaoId) {
    EXT.id = cartaoId; EXT.filtro = "todos"; EXT.busca = ""; EXT.abertos = new Set(); EXT.inicial = true;
    $("ext-busca").value = "";
    document.querySelectorAll("[data-ext]").forEach((x) => x.classList.toggle("ativo", x.dataset.ext === "todos"));
    $("ext-cartao").innerHTML = E.cartoes.map((c) => `<option value="${c.id}">💳 ${esc(c.nome)}</option>`).join("");
    $("ext-cartao").value = cartaoId;
    abrirModal("modal-extrato");
    renderExtrato();
    setTimeout(() => { const at = document.querySelector(".ext-mes.atual"); if (at) at.scrollIntoView({ block: "start", behavior: "smooth" }); }, 250);
  }
  C.abrirExtrato = abrirExtrato;

  function itensExtrato() {
    return (E.todas || []).filter((d) => d.cartao_id === EXT.id);
  }
  function renderExtrato() {
    const c = cartaoPorId(EXT.id);
    if (!c) return;
    const caixa = document.querySelector(".modal-caixa.extrato");
    caixa.style.setProperty("--cor", c.cor || "#7c3aed");
    $("ext-titulo").textContent = `💳 ${c.nome} — extrato completo`;
    const per = c.dia_fechamento && c.dia_vencimento ? `compras do dia ${String(c.dia_fechamento).padStart(2, "0")} ao dia ${String((c.dia_fechamento - 1) || 31).padStart(2, "0")} · vence dia ${String(c.dia_vencimento).padStart(2, "0")}` : "período da fatura não configurado";
    const u = C.usoCartao(c);
    $("ext-sub").textContent = per + (u.lim ? ` · limite ${fmt(u.lim)} (disponível ${fmt(u.disp)})` : "");

    const todos = itensExtrato();
    const hoje = hojeISO(), mesHoje = hojeYM();
    const futuras = todos.filter((d) => !d.pago && ym(d.vencimento) > mesHoje);
    $("ext-resumo").innerHTML = `
      <div class="ind"><span>Total lançado (geral)</span><b>${fmt(soma(todos))}</b><small>${todos.length} lançamento(s)</small></div>
      <div class="ind ok"><span>Pago</span><b>${fmt(soma(todos.filter((d) => d.pago)))}</b><small>${todos.filter((d) => d.pago).length} lançamento(s)</small></div>
      <div class="ind alerta"><span>A pagar</span><b>${fmt(soma(todos.filter((d) => !d.pago)))}</b><small>${todos.filter((d) => !d.pago).length} lançamento(s)</small></div>
      <div class="ind"><span>Faturas futuras</span><b>${fmt(soma(futuras))}</b><small>depois de ${MESES[+mesHoje.slice(5) - 1]}</small></div>
      <div class="ind"><span>À vista × Parcelado</span><b style="font-size:16px">${fmt(soma(todos.filter((d) => !(d.total_parcelas > 1))))} × ${fmt(soma(todos.filter((d) => d.total_parcelas > 1)))}</b><small>geral</small></div>`;

    // agrupa por mês da fatura (vencimento)
    const meses = [...new Set(todos.map((d) => ym(d.vencimento)))].sort();
    const porMes = meses.map((m) => ({ m, itens: todos.filter((d) => ym(d.vencimento) === m) }));

    // gráfico por mês
    $("graf-extrato").parentElement.classList.toggle("sem-dados", !meses.length);
    C.desenhar("graf-extrato", {
      type: "bar",
      data: { labels: meses.map(rotuloMes), datasets: [
        { label: "Pago", data: porMes.map((x) => soma(x.itens.filter((d) => d.pago))), backgroundColor: "#16a34a", stack: "a", borderRadius: 3 },
        { label: "A pagar", data: porMes.map((x) => soma(x.itens.filter((d) => !d.pago))), backgroundColor: c.cor || "#7c3aed", stack: "a", borderRadius: 3 }
      ] },
      options: { maintainAspectRatio: false, interaction: { mode: "index", intersect: false },
        scales: { x: { stacked: true, grid: { display: false } }, y: { stacked: true, ticks: { callback: (v) => "R$ " + Number(v).toLocaleString("pt-BR") } } },
        plugins: { legend: { position: "bottom", labels: { boxWidth: 12 } }, tooltip: { callbacks: { label: (x) => ` ${x.dataset.label}: ${fmt(x.raw)}`, footer: (it) => "Fatura: " + fmt(it.reduce((s2, k) => s2 + k.raw, 0)) } } },
        onClick: (_, els) => { if (!els.length) return; const m = meses[els[0].index]; EXT.abertos.add(m); renderExtrato(); setTimeout(() => { const el = document.querySelector(`.ext-mes[data-m="${m}"]`); if (el) el.scrollIntoView({ block: "start", behavior: "smooth" }); }, 50); } }
    });

    // filtros
    const busca = semAcento(EXT.busca);
    const passa = (d) => (EXT.filtro === "todos" || (EXT.filtro === "pagos" ? d.pago : !d.pago)) && (!busca || semAcento(d.descricao).includes(busca));
    if (EXT.inicial) { meses.filter((m) => m >= mesHoje).slice(0, 2).forEach((m) => EXT.abertos.add(m)); if (!EXT.abertos.size && meses.length) EXT.abertos.add(meses[meses.length - 1]); EXT.inicial = false; }

    const linha = (d) => {
      const cat = catPorId(d.categoria_id);
      return `<tr class="${d.pago ? "paga" : ""}" data-id="${d.id}">
        <td class="c-check"><button class="toggle-pago ${d.pago ? "on" : ""}" data-exac="pagar" title="${d.pago ? "Marcar como não paga" : "Marcar como paga"}">${d.pago ? "✓" : ""}</button></td>
        <td class="e-hide">${d.data_compra ? dataBR(d.data_compra) : "—"}</td>
        <td><div class="desc">${esc(d.descricao)}${d.total_parcelas > 1 ? ` <span class="chip">${d.parcela}/${d.total_parcelas}</span>` : ""}<small class="so-cel">${d.data_compra ? "compra " + dataBR(d.data_compra) : ""}</small></div></td>
        <td class="e-hide"><span class="tag-cat" style="--cor:${cat.cor}">${cat.icone || ""} ${esc(cat.nome)}</span></td>
        <td class="e-hide">${d.total_parcelas > 1 ? `Parcela ${d.parcela} de ${d.total_parcelas}<small class="total-compra">compra total ${fmt(C.totalCompra(d))}</small>` : "À vista"}</td>
        <td class="dir"><b>${fmt(d.valor)}</b>${d.total_parcelas > 1 ? `<small class="total-compra so-cel">total ${fmt(C.totalCompra(d))}</small>` : ""}</td>
        <td class="e-hide"><span class="status ${C.statusDe(d).cls}">${C.statusDe(d).txt}</span></td>
      </tr>`;
    };

    $("ext-meses").innerHTML = porMes.length ? porMes.map(({ m, itens }) => {
      const vis = itens.filter(passa);
      if (!vis.length) return "";
      const tot = soma(itens), pago = soma(itens.filter((d) => d.pago)), aberto = tot - pago;
      const venc = itens[0].vencimento;
      const pf = C.periodoFatura(c, m);
      let st = { cls: "paga", txt: "✔ Paga" };
      if (aberto > 0.004) st = venc < hoje ? { cls: "vencida", txt: "Vencida" } : (m > mesHoje ? { cls: "futura", txt: "Futura" } : { cls: "aberta", txt: "Em aberto" });
      const parc = vis.filter((d) => d.total_parcelas > 1).sort((a, b) => a.descricao.localeCompare(b.descricao));
      const av = vis.filter((d) => !(d.total_parcelas > 1)).sort((a, b) => String(a.data_compra || a.vencimento).localeCompare(String(b.data_compra || b.vencimento)));
      const aberto0 = EXT.abertos.has(m) || EXT.busca || EXT.filtro !== "todos";
      return `<details class="ext-mes ${m === mesHoje ? "atual" : ""}" data-m="${m}" ${aberto0 ? "open" : ""}>
        <summary>
          <span class="ext-mes-nome">📅 Fatura de ${MESES[+m.slice(5) - 1]}/${m.slice(0, 4)}${m === mesHoje ? " · mês atual" : ""}
            <small>vence ${dataBR(venc)}${pf ? ` · compras de ${dataBR(pf.ini)} a ${dataBR(pf.fim)}` : ""} · ${itens.length} lançamento(s): ${itens.filter((d) => !(d.total_parcelas > 1)).length} à vista, ${itens.filter((d) => d.total_parcelas > 1).length} parcela(s)</small></span>
          <span class="ext-mes-vals">
            <span>à vista ${fmt(soma(itens.filter((d) => !(d.total_parcelas > 1))))}</span>
            <span>parcelas ${fmt(soma(itens.filter((d) => d.total_parcelas > 1)))}</span>
            <span>pago ${fmt(pago)}</span>
            <b class="tot">${fmt(tot)}</b>
            <span class="ext-st ${st.cls}">${st.txt}</span>
            ${aberto > 0.004 ? `<button type="button" class="btn btn-leve btn-mini" data-exmes="${m}">✓ Marcar fatura paga</button>` : ""}
          </span>
        </summary>
        <table class="tabela compacta sem-card">
          <thead><tr><th class="c-check">Pago</th><th>Compra</th><th>Descrição</th><th>Categoria</th><th>Tipo</th><th class="dir">Valor</th><th>Situação</th></tr></thead>
          <tbody>
            ${parc.length ? `<tr class="sub-tot"><td colspan="5">🔁 Compras parceladas (${parc.length})</td><td class="dir">${fmt(soma(parc))}</td><td class="e-hide"></td></tr>${parc.map(linha).join("")}` : ""}
            ${av.length ? `<tr class="sub-tot"><td colspan="5">🛍️ Compras à vista (${av.length})</td><td class="dir">${fmt(soma(av))}</td><td class="e-hide"></td></tr>${av.map(linha).join("")}` : ""}
          </tbody>
        </table>
      </details>`;
    }).join("") + `<div class="ext-total">Total geral${EXT.filtro !== "todos" || EXT.busca ? " (filtrado)" : ""}: <b>${fmt(soma(todos.filter(passa)))}</b></div>`
      : `<p class="vazio">Nenhum lançamento neste cartão ainda.</p>`;
  }
  $("ext-cartao").addEventListener("change", (ev) => { EXT.id = ev.target.value; EXT.abertos = new Set(); EXT.inicial = true; renderExtrato(); });
  document.querySelectorAll("[data-ext]").forEach((b) => b.addEventListener("click", () => {
    EXT.filtro = b.dataset.ext;
    document.querySelectorAll("[data-ext]").forEach((x) => x.classList.toggle("ativo", x === b));
    renderExtrato();
  }));
  $("ext-busca").addEventListener("input", (ev) => { EXT.busca = ev.target.value; renderExtrato(); });
  $("ext-expandir").addEventListener("click", () => {
    const todosAbertos = [...document.querySelectorAll(".ext-mes")].every((d) => d.open);
    document.querySelectorAll(".ext-mes").forEach((d) => { d.open = !todosAbertos; if (!todosAbertos) EXT.abertos.add(d.dataset.m); else EXT.abertos.delete(d.dataset.m); });
    $("ext-expandir").textContent = todosAbertos ? "Abrir todos os meses" : "Fechar todos os meses";
  });
  $("ext-meses").addEventListener("toggle", (ev) => {
    const d = ev.target.closest && ev.target.closest(".ext-mes");
    if (d) { if (d.open) EXT.abertos.add(d.dataset.m); else EXT.abertos.delete(d.dataset.m); }
  }, true);
  $("ext-meses").addEventListener("click", async (ev) => {
    const bm = ev.target.closest("[data-exmes]");
    if (bm) {
      ev.preventDefault(); ev.stopPropagation();
      const m = bm.dataset.exmes;
      const abertas = itensExtrato().filter((d) => ym(d.vencimento) === m && !d.pago);
      const ok = await confirmar("Marcar fatura como paga", `Marcar <b>${abertas.length}</b> lançamento(s) da fatura de <b>${MESES[+m.slice(5) - 1]}/${m.slice(0, 4)}</b> como pagos (${fmt(soma(abertas))})?`, [{ txt: "Sim, marcar como paga", valor: true }]);
      if (!ok) return;
      try {
        for (const d of abertas) await DB.update("despesas", d.id, { pago: true, data_pagamento: hojeISO() });
        await C.carregarMes(); renderExtrato(); toast("Fatura marcada como paga!");
      } catch (e) { toast("Erro: " + e.message, true); }
      return;
    }
    const b = ev.target.closest("[data-exac=pagar]");
    if (!b) return;
    const d = (E.todas || []).find((x) => x.id === b.closest("tr").dataset.id);
    if (!d) return;
    try {
      await DB.update("despesas", d.id, d.pago ? { pago: false, data_pagamento: null } : { pago: true, data_pagamento: hojeISO() });
      await C.carregarMes(); renderExtrato();
    } catch (e) { toast("Erro: " + e.message, true); }
  });
  $("ext-xlsx").addEventListener("click", comErroExt(async () => {
    await carregarScript(URL_XLSX);
    const c = cartaoPorId(EXT.id);
    const rows = itensExtrato().sort((a, b) => a.vencimento.localeCompare(b.vencimento) || a.descricao.localeCompare(b.descricao)).map((d) => ({
      "Fatura (mês)": `${MESES[+d.vencimento.slice(5, 7) - 1]}/${d.vencimento.slice(0, 4)}`, "Vencimento": dataBR(d.vencimento),
      "Data da compra": d.data_compra ? dataBR(d.data_compra) : "", "Descrição": d.descricao,
      "Tipo": d.total_parcelas > 1 ? `Parcela ${d.parcela}/${d.total_parcelas}` : "À vista",
      "Categoria": catPorId(d.categoria_id).nome, "Valor": Number(d.valor),
      "Total da compra": d.total_parcelas > 1 ? +C.totalCompra(d).toFixed(2) : Number(d.valor), "Situação": d.pago ? "Pago" : "A pagar" }));
    const meses = [...new Set(itensExtrato().map((d) => ym(d.vencimento)))].sort();
    const resumo = meses.map((m) => { const it = itensExtrato().filter((d) => ym(d.vencimento) === m); return { "Fatura (mês)": `${MESES[+m.slice(5) - 1]}/${m.slice(0, 4)}`, "À vista": soma(it.filter((d) => !(d.total_parcelas > 1))), "Parcelas": soma(it.filter((d) => d.total_parcelas > 1)), "Total": soma(it), "Pago": soma(it.filter((d) => d.pago)), "A pagar": soma(it.filter((d) => !d.pago)) }; });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(resumo.length ? resumo : [{ Aviso: "Sem lançamentos" }]), "Resumo por mês");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows.length ? rows : [{ Aviso: "Sem lançamentos" }]), "Lançamentos");
    XLSX.writeFile(wb, `Extrato ${c.nome}.xlsx`);
  }));
  function comErroExt(fn) { return async () => { try { toast("Gerando arquivo..."); await fn(); } catch (e) { toast("Erro ao exportar: " + e.message, true); } }; }
  HOOKS.render.push(() => { if (!$("modal-extrato").classList.contains("oculto")) renderExtrato(); });

  // ============================================================
  //  RELATÓRIO ANUAL
  // ============================================================
  function anoSelecionado() { return $("rel-ano").value || E.mes.slice(0, 4); }
  function preencherAnos() {
    const anos = new Set([E.mes.slice(0, 4), hojeISO().slice(0, 4)]);
    (E.todas || []).forEach((d) => anos.add(d.vencimento.slice(0, 4)));
    (E.receitas || []).forEach((r) => anos.add(r.data.slice(0, 4)));
    const atual = $("rel-ano").value || E.mes.slice(0, 4);
    $("rel-ano").innerHTML = [...anos].sort().reverse().map((a) => `<option ${a === atual ? "selected" : ""}>${a}</option>`).join("");
  }
  function dadosAnuais(ano) {
    const meses = Array.from({ length: 12 }, (_, i) => `${ano}-${String(i + 1).padStart(2, "0")}`);
    const desp = (E.todas || []).filter((d) => d.vencimento.startsWith(ano));
    const cats = new Map();
    desp.forEach((d) => {
      const k = d.categoria_id || "__sem";
      if (!cats.has(k)) cats.set(k, Array(12).fill(0));
      cats.get(k)[+d.vencimento.slice(5, 7) - 1] += Number(d.valor);
    });
    const linhas = [...cats.entries()].map(([k, v]) => ({ c: C.catDaChave(k), v, tot: v.reduce((a, b) => a + b, 0) })).sort((a, b) => b.tot - a.tot);
    const totMes = meses.map((_, i) => linhas.reduce((s, l) => s + l.v[i], 0));
    const recMes = meses.map((m) => soma((E.receitas || []).filter((r) => ym(r.data) === m)));
    const ativos = totMes.filter((v) => v > 0).length || 1;
    return { meses, linhas, totMes, recMes, ativos };
  }
  function renderAnual() {
    preencherAnos();
    const ano = anoSelecionado();
    const D = dadosAnuais(ano);
    $("anual-head").innerHTML = `<tr><th>Categoria</th>${D.meses.map((m) => `<th class="dir">${MESES_C[+m.slice(5) - 1]}</th>`).join("")}<th class="dir">Total</th><th class="dir">Média/mês</th></tr>`;
    $("anual-body").innerHTML = D.linhas.length ? D.linhas.map((l) => `<tr><td>${l.c.icone || ""} ${esc(l.c.nome)}</td>${l.v.map((v) => `<td class="dir">${v ? fmt(v).replace("R$", "").trim() : "—"}</td>`).join("")}<td class="dir"><b>${fmt(l.tot)}</b></td><td class="dir">${fmt(l.tot / D.ativos)}</td></tr>`).join("")
      : `<tr><td colspan="15" class="vazio">Sem despesas em ${ano}.</td></tr>`;
    const tot = D.totMes.reduce((a, b) => a + b, 0), rec = D.recMes.reduce((a, b) => a + b, 0);
    $("anual-foot").innerHTML = `
      <tr class="total-geral"><td>Total despesas</td>${D.totMes.map((v) => `<td class="dir">${v ? fmt(v).replace("R$", "").trim() : "—"}</td>`).join("")}<td class="dir">${fmt(tot)}</td><td class="dir">${fmt(tot / D.ativos)}</td></tr>
      <tr class="linha-receita"><td>💵 Receitas</td>${D.recMes.map((v) => `<td class="dir">${v ? fmt(v).replace("R$", "").trim() : "—"}</td>`).join("")}<td class="dir">${fmt(rec)}</td><td class="dir">${fmt(rec / D.ativos)}</td></tr>
      <tr class="linha-saldo"><td>Saldo</td>${D.meses.map((_, i) => { const s = D.recMes[i] - D.totMes[i]; return `<td class="dir ${s < 0 ? "neg" : "pos"}">${D.recMes[i] || D.totMes[i] ? fmt(s).replace("R$", "").trim() : "—"}</td>`; }).join("")}<td class="dir ${rec - tot < 0 ? "neg" : "pos"}">${fmt(rec - tot)}</td><td></td></tr>`;
    $("exp-cartao").innerHTML = E.cartoes.map((c) => `<option value="${c.id}">💳 ${esc(c.nome)}</option>`).join("") || `<option value="">(nenhum cartão)</option>`;
  }
  $("rel-ano").addEventListener("change", renderAnual);

  // ============================================================
  //  EXPORTAR EXCEL / PDF (bibliotecas carregadas só quando usar)
  // ============================================================
  const scripts = {};
  function carregarScript(url) {
    if (!scripts[url]) scripts[url] = new Promise((res, rej) => { const s = document.createElement("script"); s.src = url; s.onload = res; s.onerror = () => rej(new Error("não foi possível carregar " + url)); document.head.appendChild(s); });
    return scripts[url];
  }
  const URL_XLSX = "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js";
  const URL_JSPDF = "https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js";
  const URL_AUTOTABLE = "https://cdn.jsdelivr.net/npm/jspdf-autotable@3.8.2/dist/jspdf.plugin.autotable.min.js";
  const nomeArqMes = () => `${MESES[+E.mes.slice(5) - 1]}-${E.mes.slice(0, 4)}`;

  function linhasDespesasExport(lista) {
    const out = [];
    C.gruposDaLista(lista).forEach((g) => {
      g.subs.forEach((s) => s.itens.forEach((d) => out.push({
        "Cartão / Forma": g.cartao ? g.nome : (d.forma_pagamento || "—"),
        "Tipo": g.cartao ? (d.total_parcelas > 1 ? "Parcelada" : "À vista") : (d.fixa ? "Fixa" : "Conta"),
        "Vencimento": dataBR(d.vencimento), "Data da compra": d.data_compra ? dataBR(d.data_compra) : "",
        "Descrição": d.descricao, "Parcela": d.total_parcelas > 1 ? `${d.parcela}/${d.total_parcelas}` : "",
        "Categoria": catPorId(d.categoria_id).nome, "Valor": Number(d.valor),
        "Total da compra": d.total_parcelas > 1 ? +C.totalCompra(d).toFixed(2) : Number(d.valor), "Situação": d.pago ? "Pago" : C.statusDe(d).txt
      })));
    });
    return out;
  }
  async function excelMes() {
    await carregarScript(URL_XLSX);
    const wb = XLSX.utils.book_new();
    const desp = linhasDespesasExport(E.despesas);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(desp.length ? desp : [{ Aviso: "Sem despesas" }]), "Despesas");
    const rec = (E.receitasMes || []).map((r) => ({ Data: dataBR(r.data), Descrição: r.descricao, Tipo: r.tipo, Valor: Number(r.valor), Situação: r.recebido ? "Recebido" : "A receber" }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rec.length ? rec : [{ Aviso: "Sem receitas" }]), "Receitas");
    const res = E.cartoes.map((c) => { const it = E.despesas.filter((d) => d.cartao_id === c.id); return { Cartão: c.nome, "À vista": soma(it.filter((d) => !(d.total_parcelas > 1))), Parceladas: soma(it.filter((d) => d.total_parcelas > 1)), Total: soma(it), Pago: soma(it.filter((d) => d.pago)), "A pagar": soma(it.filter((d) => !d.pago)) }; });
    res.push({ Cartão: "Receitas do mês", Total: soma(E.receitasMes || []) }, { Cartão: "Despesas do mês", Total: soma(E.despesas) }, { Cartão: "Saldo", Total: soma(E.receitasMes || []) - soma(E.despesas) });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(res), "Resumo");
    XLSX.writeFile(wb, `Gastos ${nomeArqMes()}.xlsx`);
  }
  async function excelFatura() {
    const c = cartaoPorId($("exp-cartao").value);
    if (!c) { toast("Escolha o cartão.", true); return; }
    await carregarScript(URL_XLSX);
    const it = E.despesas.filter((d) => d.cartao_id === c.id);
    const wb = XLSX.utils.book_new();
    const rows = linhasDespesasExport(it);
    rows.push({ Descrição: "TOTAL DA FATURA", Valor: soma(it) });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), "Fatura");
    XLSX.writeFile(wb, `Fatura ${c.nome} ${nomeArqMes()}.xlsx`);
  }
  async function excelAno() {
    await carregarScript(URL_XLSX);
    const ano = anoSelecionado();
    const D = dadosAnuais(ano);
    const rows = D.linhas.map((l) => { const o = { Categoria: l.c.nome }; D.meses.forEach((m, i) => { o[MESES_C[+m.slice(5) - 1]] = l.v[i]; }); o.Total = l.tot; o["Média/mês"] = +(l.tot / D.ativos).toFixed(2); return o; });
    const tot = { Categoria: "TOTAL DESPESAS" }, rec = { Categoria: "RECEITAS" }, sal = { Categoria: "SALDO" };
    D.meses.forEach((m, i) => { const k = MESES_C[+m.slice(5) - 1]; tot[k] = D.totMes[i]; rec[k] = D.recMes[i]; sal[k] = D.recMes[i] - D.totMes[i]; });
    tot.Total = D.totMes.reduce((a, b) => a + b, 0); rec.Total = D.recMes.reduce((a, b) => a + b, 0); sal.Total = rec.Total - tot.Total;
    rows.push(tot, rec, sal);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), `Ano ${ano}`);
    XLSX.writeFile(wb, `Relatório anual ${ano}.xlsx`);
  }
  async function novoPDF(titulo, sub) {
    await carregarScript(URL_JSPDF);
    await carregarScript(URL_AUTOTABLE);
    const doc = new window.jspdf.jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
    doc.setFillColor(31, 122, 85); doc.rect(0, 0, 297, 22, "F");
    doc.setTextColor(255); doc.setFontSize(16); doc.text(titulo, 12, 14);
    doc.setFontSize(9); doc.text(sub, 285, 14, { align: "right" });
    doc.setTextColor(30);
    return doc;
  }
  function tabelaPDF(doc, startY, titulo, linhas, cor) {
    doc.setFontSize(12); doc.text(titulo, 12, startY);
    doc.autoTable({
      startY: startY + 3, head: [["Vencimento", "Compra", "Descrição", "Parcela", "Categoria", "Tipo", "Situação", "Valor"]],
      body: linhas.map((r) => [r["Vencimento"], r["Data da compra"], r["Descrição"], r["Parcela"] ? `${r["Parcela"]} (total ${fmt(r["Total da compra"])})` : "", r["Categoria"], r["Tipo"], r["Situação"], fmt(r["Valor"])]),
      foot: [["", "", "", "", "", "", "Total", fmt(soma(linhas, "Valor"))]],
      styles: { fontSize: 8.5 }, headStyles: { fillColor: cor }, footStyles: { fillColor: [230, 244, 238], textColor: 20, fontStyle: "bold" },
      columnStyles: { 7: { halign: "right" } }, margin: { left: 12, right: 12 }
    });
    return doc.lastAutoTable.finalY + 10;
  }
  const hexRgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  async function pdfMes() {
    const doc = await novoPDF(`Controle de Gastos — ${MESES[+E.mes.slice(5) - 1]}/${E.mes.slice(0, 4)}`, `gerado em ${dataBR(hojeISO())}`);
    const rec = soma(E.receitasMes || []), desp = soma(E.despesas);
    doc.setFontSize(10);
    doc.text(`Receitas: ${fmt(rec)}    Despesas: ${fmt(desp)}    Saldo: ${fmt(rec - desp)}    Pago: ${fmt(soma(E.despesas.filter((d) => d.pago)))}    A pagar: ${fmt(soma(E.despesas.filter((d) => !d.pago)))}`, 12, 30);
    let y = 40;
    C.gruposDaLista(E.despesas).forEach((g) => {
      const linhas = linhasDespesasExport(g.itens);
      if (y > 170) { doc.addPage(); y = 20; }
      y = tabelaPDF(doc, y, `${g.cartao && !/^cart/i.test(g.nome) ? "Cartão " : ""}${g.nome}`, linhas, hexRgb(g.cor || "#1f7a55"));
    });
    if ((E.receitasMes || []).length) {
      if (y > 170) { doc.addPage(); y = 20; }
      doc.setFontSize(12); doc.text("Receitas", 12, y);
      doc.autoTable({ startY: y + 3, head: [["Data", "Descrição", "Tipo", "Situação", "Valor"]],
        body: E.receitasMes.map((r) => [dataBR(r.data), r.descricao, r.tipo || "", r.recebido ? "Recebido" : "A receber", fmt(r.valor)]),
        foot: [["", "", "", "Total", fmt(rec)]], styles: { fontSize: 8.5 }, headStyles: { fillColor: [22, 163, 74] }, footStyles: { fillColor: [230, 244, 238], textColor: 20 }, margin: { left: 12, right: 12 } });
    }
    doc.save(`Gastos ${nomeArqMes()}.pdf`);
  }
  async function pdfFatura() {
    const c = cartaoPorId($("exp-cartao").value);
    if (!c) { toast("Escolha o cartão.", true); return; }
    const it = E.despesas.filter((d) => d.cartao_id === c.id);
    const per = C.periodoFatura(c, E.mes);
    const doc = await novoPDF(`Fatura ${c.nome} — ${MESES[+E.mes.slice(5) - 1]}/${E.mes.slice(0, 4)}`, per ? `vence ${dataBR(per.venc)} · compras de ${dataBR(per.ini)} a ${dataBR(per.fim)}` : "");
    doc.setFontSize(10);
    doc.text(`Total: ${fmt(soma(it))}    À vista: ${fmt(soma(it.filter((d) => !(d.total_parcelas > 1))))}    Parceladas: ${fmt(soma(it.filter((d) => d.total_parcelas > 1)))}    Pago: ${fmt(soma(it.filter((d) => d.pago)))}`, 12, 30);
    const g = C.gruposDaLista(it).find((x) => x.cartao);
    let y = 40;
    if (g) g.subs.forEach((s) => { y = tabelaPDF(doc, y, s.nome.replace(/^[^A-Za-zÀ-ú]+/, ""), linhasDespesasExport(s.itens), hexRgb(c.cor || "#7c3aed")); });
    else { doc.text("Sem compras nesta fatura.", 12, 45); }
    doc.save(`Fatura ${c.nome} ${nomeArqMes()}.pdf`);
  }
  const comErro = (fn) => async () => { try { toast("Gerando arquivo..."); await fn(); } catch (e) { toast("Erro ao exportar: " + e.message, true); } };
  $("btn-xlsx-mes").addEventListener("click", comErro(excelMes));
  $("btn-pdf-mes").addEventListener("click", comErro(pdfMes));
  $("btn-xlsx-fatura").addEventListener("click", comErro(excelFatura));
  $("btn-pdf-fatura").addEventListener("click", comErro(pdfFatura));
  $("btn-xlsx-ano").addEventListener("click", comErro(excelAno));

  // ============================================================
  //  TEMA ESCURO
  // ============================================================
  function aplicarTema(t) {
    if (t === "escuro") document.documentElement.dataset.tema = "escuro"; else delete document.documentElement.dataset.tema;
    try { localStorage.setItem("cg_tema", t); } catch (e) {}
    $("btn-tema").textContent = t === "escuro" ? "☀️" : "🌙";
    document.querySelector('meta[name="theme-color"]').content = t === "escuro" ? "#0f1714" : "#1f7a55";
    C.renderTudo();
  }
  const alternarTema = () => aplicarTema(document.documentElement.dataset.tema === "escuro" ? "claro" : "escuro");
  $("btn-tema").addEventListener("click", alternarTema);
  $("btn-tema2").addEventListener("click", alternarTema);
  $("btn-tema").textContent = document.documentElement.dataset.tema === "escuro" ? "☀️" : "🌙";

  // ============================================================
  //  BACKUP (lembrete mensal) / RESTAURAR
  // ============================================================
  async function dataUltimoBackup() {
    if (C.ONLINE) { try { const { data } = await C.sb.auth.getUser(); return data.user.user_metadata?.ultimo_backup || null; } catch (e) { return null; } }
    try { return localStorage.getItem("cg_ultimo_backup"); } catch (e) { return null; }
  }
  async function salvarDataBackup(iso) {
    if (C.ONLINE) { try { await C.sb.auth.updateUser({ data: { ultimo_backup: iso } }); } catch (e) {} }
    try { localStorage.setItem("cg_ultimo_backup", iso); } catch (e) {}
  }
  async function baixarBackup() {
    try {
      const pacote = { sistema: "Controle de Gastos", versao: 2, gerado_em: new Date().toISOString() };
      for (const t of ["categorias", "cartoes", "despesas", "receitas", "metas"]) {
        try { pacote[t] = await DB.select(t); } catch (e) { pacote[t] = []; }
      }
      const blob = new Blob([JSON.stringify(pacote, null, 1)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `Backup Controle de Gastos ${hojeISO()}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      await salvarDataBackup(hojeISO());
      E.lembrarBackup = null;
      $("backup-info").textContent = `Último backup: ${dataBR(hojeISO())}. O sistema lembra você todo mês.`;
      renderAlertas();
      toast("Backup baixado! Guarde o arquivo num lugar seguro (Drive, e-mail, pen drive).");
    } catch (e) { toast("Erro no backup: " + e.message, true); }
  }
  $("btn-backup").addEventListener("click", baixarBackup);
  $("inp-restaurar").addEventListener("change", async (ev) => {
    const f = ev.target.files[0];
    ev.target.value = "";
    if (!f) return;
    let pacote;
    try { pacote = JSON.parse(await f.text()); } catch (e) { toast("Arquivo de backup inválido.", true); return; }
    if (!pacote || !Array.isArray(pacote.despesas)) { toast("Esse arquivo não é um backup do Controle de Gastos.", true); return; }
    const ok = await confirmar("Restaurar backup",
      `Backup de <b>${dataBR(String(pacote.gerado_em || "").slice(0, 10))}</b> com ${pacote.despesas.length} despesa(s) e ${(pacote.receitas || []).length} receita(s).<br><small>Os lançamentos do backup voltam para o sistema. O que já existe com o mesmo código é atualizado; nada é apagado.</small>`,
      [{ txt: "Restaurar", valor: true }]);
    if (!ok) return;
    try {
      for (const t of ["categorias", "cartoes", "despesas", "receitas", "metas"]) {
        const linhas = pacote[t] || [];
        for (let i = 0; i < linhas.length; i += 200) await DB.upsert(t, linhas.slice(i, i + 200));
      }
      toast("Backup restaurado!");
      await C.carregarCategorias(); await C.carregarCartoes(); E.metas = await DB.select("metas"); await C.carregarMes();
    } catch (e) { toast("Erro ao restaurar: " + e.message, true); }
  });
  HOOKS.inicio.push(async () => {
    const ult = await dataUltimoBackup();
    $("backup-info").textContent = ult ? `Último backup: ${dataBR(ult)}. O sistema lembra você todo mês.` : "Você ainda não fez backup. O sistema lembra você todo mês.";
    if (!ult) E.lembrarBackup = "Faça seu primeiro backup mensal (cópia de segurança dos seus dados).";
    else if (diasAte(ult) <= -30) E.lembrarBackup = `Seu último backup foi em ${dataBR(ult)} — hora do backup mensal.`;
  });

  // ============================================================
  //  LIGAÇÃO COM O APP
  // ============================================================
  function renderAbaAtual(aba = E.aba) {
    if (aba === "receitas") renderReceitas();
    if (aba === "planejamento") { renderOrcamento(); renderPrevisao(); renderParcelado(); renderMetas(); }
    if (aba === "relatorios") renderAnual();
  }
  HOOKS.render.push((motivo) => {
    if (motivo === "lote") { atualizarBarraLote(); return; }
    renderIndicadoresExtra();
    renderAlertas();
    renderAbaAtual();
    if (E.selecao) atualizarBarraLote();
  });
  // ============================================================
  //  MODO CELULAR: barra inferior, menu, mês em português, filtros recolhíveis
  // ============================================================
  const ehCel = () => document.documentElement.classList.contains("cel");
  function atualizarRotuloMes() {
    const m = E.mes;
    $("mes-rotulo").textContent = `${MESES[+m.slice(5) - 1]} ${m.slice(0, 4)}`;
  }
  $("mes-rotulo").addEventListener("click", () => {
    const inp = $("mes-atual");
    try { if (inp.showPicker) { inp.showPicker(); return; } } catch (e) {}
    inp.focus(); inp.click();
  });
  document.querySelectorAll("[data-nav]").forEach((b) => b.addEventListener("click", () => {
    const alvo = b.dataset.nav;
    if (alvo === "mais") { abrirMenuCel(); return; }
    const aba = document.querySelector(`.aba[data-aba="${alvo}"]`);
    if (aba) aba.click();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }));
  function marcarNav(aba) {
    const mapa = { relatorios: "mais", categorias: "mais" };
    const alvo = mapa[aba] || aba;
    document.querySelectorAll("[data-nav]").forEach((x) => x.classList.toggle("ativo", x.dataset.nav === alvo));
  }
  function abrirMenuCel() {
    $("menu-cel-nome").textContent = $("usuario-nome").textContent || "—";
    $("menu-cel").classList.remove("oculto");
  }
  $("btn-menu-cel").addEventListener("click", abrirMenuCel);
  $("menu-cel").addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-menu]");
    if (!b && ev.target.closest(".menu-cel-caixa")) return;
    $("menu-cel").classList.add("oculto");
    if (!b) return;
    const acao = b.dataset.menu;
    if (acao === "tema") alternarTema();
    if (acao === "backup") baixarBackup();
    if (acao === "senha") $("btn-senha").click();
    if (acao === "sair") $("btn-sair").click();
    if (acao === "relatorios" || acao === "categorias") { document.querySelector(`.aba[data-aba="${acao}"]`).click(); window.scrollTo({ top: 0 }); }
  });
  $("btn-filtros-cel").addEventListener("click", () => {
    document.querySelector("#aba-despesas .filtros").classList.toggle("aberto");
  });
  function contarFiltros() {
    const n = ["f-busca", "f-categoria", "f-cartao", "f-status"].filter((id) => $(id).value).length;
    $("filtros-ativos").textContent = n ? `(${n} ativo${n > 1 ? "s" : ""})` : "";
  }
  ["f-busca", "f-categoria", "f-cartao", "f-status"].forEach((id) => $(id).addEventListener("input", contarFiltros));
  HOOKS.render.push((motivo) => {
    if (motivo === "lote") return;
    atualizarRotuloMes();
    $("nav-cel").classList.remove("oculto");
    contarFiltros();
  });
  HOOKS.aba.push((aba) => { marcarNav(aba); document.documentElement.dataset.aba = aba; });
  document.documentElement.dataset.aba = "resumo";
  window.addEventListener("resize", () => { clearTimeout(E._rs); E._rs = setTimeout(() => renderAlertas(), 200); });

  // atalho do ícone do celular: "Nova despesa"
  let atalhoFeito = false;
  HOOKS.render.push(() => {
    if (atalhoFeito) return;
    atalhoFeito = true;
    if (new URLSearchParams(location.search).get("acao") === "nova") setTimeout(() => C.abrirDespesa(), 300);
  });
  HOOKS.aba.push((aba) => {
    renderAbaAtual(aba);
    if (aba !== "despesas" && E.selecao) $("btn-selecionar").click();
  });
})();
