"use strict";
/* SINODO — caixa da igreja.
   Modo de teste: dados no aparelho (localStorage), espaço separado por igreja.
   Modo real: config.js preenchido liga ao banco com regras de acesso por
   igreja e papel (ver migracao-sinodo.sql e README.md). */
const CATEGORIAS_ENTRADA = ["Dízimo", "Oferta", "Missões", "Campanha", "Outra entrada"];
const CATEGORIAS_SAIDA = ["Aluguel", "Prebenda", "Ajuda pastoral", "Água", "Luz", "Manutenção", "Missões", "Obra social", "Outra saída"];
const PAPEIS = { editar: "Editar e excluir", lancar: "Lançar e ver", ver: "Só ver" };
const TIPOS = { financeiro: "Financeiro", administrativo: "Administrativo", membro: "Membro" };
const CHAVE = "sinodo-v1";

/* ---------- funções puras (testáveis) ---------- */
function pode(papel, acao) {
  if (acao === "ver") return ["ver", "lancar", "editar"].includes(papel);
  if (acao === "lancar") return ["lancar", "editar"].includes(papel);
  if (acao === "editar" || acao === "excluir") return papel === "editar";
  return false; // autorizar pessoas e unidades: só principal
}
/* Três logins separados + modelo de venda:
   financeiro liberado na compra; administrativo e membro só com plano. */
function areaDoTipo(tipo) {
  return { financeiro: ["painel", "lancamentos", "relatorio"],
           administrativo: ["acesso"], membro: ["membro"] }[tipo] || [];
}
function planoAtivo(igreja, hoje) {
  if (!igreja || !igreja.plano) return false;
  if (!igreja.planoAte) return true;
  return igreja.planoAte >= (hoje || new Date().toISOString().slice(0, 10));
}
function acessoLiberado(usuario, igreja, hoje) {
  if (!usuario) return false;
  if (usuario.tipo === "financeiro") return true; // liberado na compra
  return planoAtivo(igreja, hoje); // administrativo e membro: plano mensal/anual
}
function mesDe(dataISO) { return String(dataISO || "").slice(0, 7); }
function doMes(lancamentos, mes) { return lancamentos.filter(l => mesDe(l.data) === mes); }
function somar(lancamentos, tipo) {
  return lancamentos.filter(l => !tipo || l.tipo === tipo)
    .reduce((s, l) => s + (Number(l.valor) || 0), 0);
}
function resumoMes(lancamentos, mes) {
  const lista = doMes(lancamentos, mes);
  const entradas = somar(lista, "entrada"), saidas = somar(lista, "saida");
  const acumulado = lancamentos.filter(l => mesDe(l.data) <= mes);
  return { entradas, saidas, saldo: entradas - saidas,
           saldoAcumulado: somar(acumulado, "entrada") - somar(acumulado, "saida") };
}
function porCategoria(lancamentos, mes, tipo) {
  const mapa = {};
  doMes(lancamentos, mes).filter(l => l.tipo === tipo)
    .forEach(l => { mapa[l.categoria] = (mapa[l.categoria] || 0) + (Number(l.valor) || 0); });
  return Object.entries(mapa).map(([categoria, valor]) => ({ categoria, valor }))
    .sort((a, b) => b.valor - a.valor);
}
function porUnidade(lancamentos, mes, unidades) {
  const nomes = [...new Set([...(unidades || []), ...doMes(lancamentos, mes).map(l => l.unidade)])];
  return nomes.map(unidade => {
    const lista = doMes(lancamentos, mes).filter(l => l.unidade === unidade);
    const entradas = somar(lista, "entrada"), saidas = somar(lista, "saida");
    return { unidade, entradas, saidas, saldo: entradas - saidas };
  });
}
function ultimosMeses(lancamentos, mesFinal, quantidade) {
  const [ano, mes] = mesFinal.split("-").map(Number);
  const resultado = [];
  for (let i = (quantidade || 6) - 1; i >= 0; i--) {
    const d = new Date(ano, mes - 1 - i, 1);
    const chave = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
    const lista = doMes(lancamentos, chave);
    resultado.push({ mes: chave, entradas: somar(lista, "entrada"), saidas: somar(lista, "saida") });
  }
  return resultado;
}
function fmt(valor) {
  return (Number(valor) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}
function escaparCSV(texto) {
  const t = String(texto == null ? "" : texto);
  return /[";\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
}
function gerarCSV(lancamentos, mes) {
  const linhas = [["Data", "Tipo", "Categoria", "Valor", "Unidade", "Forma", "Nome", "Observação", "Exemplo"]];
  doMes(lancamentos, mes).slice().sort((a, b) => a.data.localeCompare(b.data)).forEach(l => {
    linhas.push([l.data.split("-").reverse().join("/"), l.tipo === "entrada" ? "Entrada" : "Saída",
      l.categoria, (Number(l.valor) || 0).toFixed(2).replace(".", ","), l.unidade, l.forma,
      l.nome || "", l.obs || "", l.exemplo ? "EXEMPLO" : ""]);
  });
  return "\ufeff" + linhas.map(l => l.map(escaparCSV).join(";")).join("\r\n");
}
if (typeof module !== "undefined" && module.exports) {
  module.exports = { pode, areaDoTipo, planoAtivo, acessoLiberado, mesDe, doMes, somar, resumoMes, porCategoria, porUnidade,
    ultimosMeses, fmt, escaparCSV, gerarCSV, CATEGORIAS_ENTRADA, CATEGORIAS_SAIDA };
}

/* ---------- aplicativo no navegador ---------- */
if (typeof document !== "undefined") {
const $ = id => document.getElementById(id);
const esc = t => String(t == null ? "" : t).replace(/[&<>"']/g,
  c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
const hojeISO = () => { const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const mesAtual = () => hojeISO().slice(0, 7);
const nomeMes = mes => { const [a, m] = mes.split("-").map(Number);
  return new Date(a, m - 1, 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" }); };
const dataBR = iso => iso ? iso.split("-").reverse().join("/") : "";

let estado = carregar();
let comprovanteAtual = "";

function exemplos() {
  const lista = [];
  const base = new Date(); base.setDate(10);
  const lancar = (mesesAtras, dia, tipo, categoria, valor, unidade, forma, obs) => {
    const d = new Date(base.getFullYear(), base.getMonth() - mesesAtras, dia);
    lista.push({ id: uid() + lista.length, igrejaId: "igreja-exemplo", tipo, categoria, valor,
      data: d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"),
      unidade, forma, nome: "", obs: obs + " (EXEMPLO)", comprovante: "", exemplo: true });
  };
  for (let m = 5; m >= 0; m--) {
    const fator = 1 + (5 - m) * 0.06;
    lancar(m, 7, "entrada", "Dízimo", Math.round(3200 * fator), "Sede", "Pix", "Cultos do mês");
    lancar(m, 14, "entrada", "Oferta", Math.round(850 * fator), "Sede", "Dinheiro", "Ofertas dos cultos");
    lancar(m, 7, "entrada", "Dízimo", Math.round(2100 * fator), "Filial", "Pix", "Cultos do mês");
    lancar(m, 21, "entrada", "Missões", 420, "Filial", "Pix", "Oferta missionária");
    lancar(m, 10, "saida", "Aluguel", 1200, "Sede", "Transferência", "Aluguel do templo");
    lancar(m, 10, "saida", "Aluguel", 950, "Filial", "Transferência", "Aluguel do templo");
    lancar(m, 15, "saida", "Prebenda", 600, "Sede", "Pix", "Prebenda pastoral");
    lancar(m, 18, "saida", "Luz", 286.40, "Sede", "Boleto", "Conta de energia");
    lancar(m, 18, "saida", "Água", 132.75, "Filial", "Boleto", "Conta de água");
    lancar(m, 25, "saida", "Missões", 400, "Sede", "Pix", "Sustento missionário");
    lancar(m, 25, "saida", "Obra social", 350, "Filial", "Dinheiro", "Cestas para famílias");
  }
  lancar(0, 3, "entrada", "Campanha", 640, "Sede", "Cartão", "Campanha de construção");
  lancar(0, 12, "saida", "Manutenção", 480, "Sede", "Pix", "Reparo do telhado");
  return lista;
}
function estadoInicial() {
  return {
    igrejas: [{ id: "igreja-exemplo", nome: "Igreja Exemplo (demonstração)", unidades: ["Sede", "Filial"],
      plano: "anual", planoAte: "2027-12-31",
      aviso: "Graça e Paz! Neste domingo teremos Santa Ceia. Traga sua família. (EXEMPLO)",
      horarios: "Domingo 19h — Culto da família\nQuarta 20h — Culto da Palavra (EXEMPLO)" }],
    usuarios: [
      { id: "u-admin", igrejaId: "igreja-exemplo", nome: "Secretaria Exemplo", email: "admin@exemplo.com", senha: "exemplo123", tipo: "administrativo", papel: null },
      { id: "u-financeiro", igrejaId: "igreja-exemplo", nome: "Tesoureira Exemplo", email: "financeiro@exemplo.com", senha: "exemplo123", tipo: "financeiro", papel: "editar" },
      { id: "u-lancar", igrejaId: "igreja-exemplo", nome: "Auxiliar Exemplo", email: "lancar@exemplo.com", senha: "exemplo123", tipo: "financeiro", papel: "lancar" },
      { id: "u-ver", igrejaId: "igreja-exemplo", nome: "Conselho Exemplo", email: "ver@exemplo.com", senha: "exemplo123", tipo: "financeiro", papel: "ver" },
      { id: "u-membro", igrejaId: "igreja-exemplo", nome: "Maria Exemplo", email: "membro@exemplo.com", senha: "exemplo123", tipo: "membro", papel: null }
    ],
    lancamentos: exemplos(),
    pedidos: [],
    sessaoUsuarioId: null
  };
}
function carregar() {
  try {
    const bruto = localStorage.getItem(CHAVE);
    if (bruto) { const e = JSON.parse(bruto);
      if (e && e.igrejas && e.usuarios && e.usuarios.every(u => u.tipo)) { e.pedidos = e.pedidos || []; return e; } }
  } catch (_) { /* começa de novo */ }
  return estadoInicial();
}
function salvar() { try { localStorage.setItem(CHAVE, JSON.stringify(estado)); } catch (_) { recado("Não consegui guardar neste aparelho. Comprovante muito grande?"); } }
const usuarioAtual = () => estado.usuarios.find(u => u.id === estado.sessaoUsuarioId) || null;
const igrejaAtual = () => { const u = usuarioAtual(); return u ? estado.igrejas.find(i => i.id === u.igrejaId) : null; };
const lancamentosDaIgreja = () => { const i = igrejaAtual();
  return i ? estado.lancamentos.filter(l => l.igrejaId === i.id) : []; };

function recado(texto) {
  const el = $("recado"); el.textContent = texto; el.hidden = false;
  clearTimeout(recado._t); recado._t = setTimeout(() => { el.hidden = true; }, 3400);
}

/* ---------- acesso ---------- */
function mostrarAcesso() {
  $("app").hidden = true; $("tela-acesso").hidden = false;
  $("aba-entrar").classList.add("ativa"); $("aba-criar").classList.remove("ativa");
  $("form-entrar").hidden = false; $("form-criar").hidden = true;
  const teste = !(window.SINODO_CONFIG && window.SINODO_CONFIG.supabaseUrl);
  $("aviso-teste").hidden = !teste;
}
function entrarComo(usuario) {
  estado.sessaoUsuarioId = usuario.id; salvar();
  $("tela-acesso").hidden = true; $("app").hidden = false;
  const teste = !(window.SINODO_CONFIG && window.SINODO_CONFIG.supabaseUrl);
  $("faixa-teste").hidden = !teste;
  ["painel-mes", "lista-mes", "relatorio-mes"].forEach(id => { if (!$(id).value) $(id).value = mesAtual(); });
  const liberado = acessoLiberado(usuario, igrejaAtual(), hojeISO());
  $("tela-planos").hidden = liberado;
  $("conteudo-app").hidden = !liberado;
  document.querySelector(".menu").hidden = !liberado;
  if (!liberado) {
    $("planos-titulo").textContent = usuario.tipo === "membro"
      ? "A área do membro faz parte do plano SINODO"
      : "O administrativo faz parte do plano SINODO";
    $("planos-texto").textContent = usuario.tipo === "membro"
      ? "Sua igreja ainda não tem plano mensal ou anual ativo. O financeiro já está liberado na compra; para a área do membro, peça à liderança da igreja para assinar o plano."
      : "Sua igreja ainda não tem plano mensal ou anual ativo. O financeiro já está liberado na compra do aplicativo; assine o plano para gerenciar usuários, acessos e a área do membro.";
    document.querySelectorAll("#tela-planos [data-plano]").forEach(b => { b.hidden = usuario.tipo === "membro"; });
    $("planos-nota").hidden = usuario.tipo === "membro";
  }
  trocarTela(areaDoTipo(usuario.tipo)[0] || "painel"); atualizarTudo();
  recado("Graça e Paz, " + usuario.nome.split(" ")[0] + "!");
}
$("aba-entrar").addEventListener("click", () => {
  $("aba-entrar").classList.add("ativa"); $("aba-criar").classList.remove("ativa");
  $("form-entrar").hidden = false; $("form-criar").hidden = true;
});
$("aba-criar").addEventListener("click", () => {
  $("aba-criar").classList.add("ativa"); $("aba-entrar").classList.remove("ativa");
  $("form-criar").hidden = false; $("form-entrar").hidden = true;
});
document.querySelectorAll("[data-tipo-login]").forEach(botao => botao.addEventListener("click", () => {
  document.querySelectorAll("[data-tipo-login]").forEach(b => b.classList.toggle("ativa", b === botao));
  $("entrar-tipo").value = botao.dataset.tipoLogin;
}));
$("form-entrar").addEventListener("submit", ev => {
  ev.preventDefault();
  const email = $("entrar-email").value.trim().toLowerCase(), senha = $("entrar-senha").value;
  const tipo = $("entrar-tipo").value;
  const usuario = estado.usuarios.find(u => u.email.toLowerCase() === email && u.senha === senha && u.tipo === tipo);
  if (!usuario) { $("entrar-erro").textContent = "E-mail, senha ou tipo de login não conferem. Confira se escolheu Financeiro, Administrativo ou Membro certo."; $("entrar-erro").hidden = false; return; }
  $("entrar-erro").hidden = true; entrarComo(usuario);
});
$("form-criar").addEventListener("submit", ev => {
  ev.preventDefault();
  const email = $("criar-email").value.trim().toLowerCase();
  if (estado.usuarios.some(u => u.email.toLowerCase() === email)) {
    $("criar-erro").textContent = "Já existe acesso com este e-mail. Use a aba Entrar."; $("criar-erro").hidden = false; return;
  }
  const igreja = { id: uid(), nome: $("criar-igreja").value.trim(), unidades: ["Sede"],
    plano: null, planoAte: null, aviso: "Graça e Paz! Seja bem-vindo à nossa igreja.",
    horarios: "Domingo 19h — Culto da família" };
  const usuario = { id: uid(), igrejaId: igreja.id, nome: $("criar-nome").value.trim(),
    email, senha: $("criar-senha").value, tipo: "administrativo", papel: null };
  estado.igrejas.push(igreja); estado.usuarios.push(usuario); salvar();
  entrarComo(usuario);
});
document.querySelectorAll("[data-demo]").forEach(botao => botao.addEventListener("click", () => {
  const mapa = { financeiro: "u-financeiro", administrativo: "u-admin", membro: "u-membro" };
  const usuario = estado.usuarios.find(u => u.id === mapa[botao.dataset.demo]);
  if (usuario) entrarComo(usuario);
}));
$("botao-sair").addEventListener("click", () => {
  estado.sessaoUsuarioId = null; salvar(); mostrarAcesso();
});

/* ---------- navegação ---------- */
function trocarTela(nome) {
  document.querySelectorAll(".menu button").forEach(b => b.classList.toggle("ativo", b.dataset.tela === nome));
  $("tela-painel").hidden = nome !== "painel";
  $("tela-lancamentos").hidden = nome !== "lancamentos";
  $("tela-relatorio").hidden = nome !== "relatorio";
  $("tela-acesso-usuarios").hidden = nome !== "acesso";
  $("tela-membro").hidden = nome !== "membro";
}
document.querySelectorAll(".menu button").forEach(b =>
  b.addEventListener("click", () => { trocarTela(b.dataset.tela); atualizarTudo(); }));

function atualizarTudo() {
  const usuario = usuarioAtual(), igreja = igrejaAtual();
  if (!usuario || !igreja) return;
  $("topo-igreja").textContent = igreja.nome;
  $("topo-nome").textContent = usuario.nome + " · " + TIPOS[usuario.tipo]
    + (usuario.tipo === "financeiro" ? " (" + PAPEIS[usuario.papel] + ")" : "");
  document.querySelectorAll(".menu button").forEach(b => {
    b.hidden = b.dataset.area !== usuario.tipo;
  });
  $("acoes-lancar").hidden = !pode(usuario.papel, "lancar");
  $("aviso-so-ver").hidden = pode(usuario.papel, "lancar");
  if (usuario.tipo === "financeiro") { desenharPainel(); desenharLista(); desenharRelatorio(); }
  if (usuario.tipo === "administrativo") desenharAcesso();
  if (usuario.tipo === "membro") desenharMembro();
}

/* ---------- painel ---------- */
function desenharPainel() {
  const mes = $("painel-mes").value || mesAtual();
  const lista = lancamentosDaIgreja(), igreja = igrejaAtual();
  const r = resumoMes(lista, mes);
  $("total-entradas").textContent = fmt(r.entradas);
  $("total-saidas").textContent = fmt(r.saidas);
  $("total-saldo").textContent = fmt(r.saldo);
  $("total-saldo").style.color = r.saldo < 0 ? "var(--vermelho)" : "var(--azul)";
  $("saldo-acumulado").textContent = "Acumulado até este mês: " + fmt(r.saldoAcumulado);
  $("tabela-unidades").innerHTML = porUnidade(lista, mes, igreja.unidades).map(u =>
    `<tr><td>${esc(u.unidade)}</td><td>${fmt(u.entradas)}</td><td>${fmt(u.saidas)}</td><td><strong>${fmt(u.saldo)}</strong></td></tr>`).join("")
    + `<tr class="total-linha"><td>Total</td><td>${fmt(r.entradas)}</td><td>${fmt(r.saidas)}</td><td>${fmt(r.saldo)}</td></tr>`;
  const meses = ultimosMeses(lista, mes, 6);
  const maior = Math.max(1, ...meses.flatMap(m => [m.entradas, m.saidas]));
  $("grafico").innerHTML = meses.map(m => {
    const rotulo = new Date(m.mes + "-02").toLocaleDateString("pt-BR", { month: "short" }).replace(".", "");
    return `<div class="mes-grafico" title="${esc(nomeMes(m.mes))}: entradas ${fmt(m.entradas)}, saídas ${fmt(m.saidas)}">
      <div class="barras">
        <div class="barra entrada" style="height:${Math.max(2, m.entradas / maior * 140)}px"></div>
        <div class="barra saida" style="height:${Math.max(2, m.saidas / maior * 140)}px"></div>
      </div><small>${esc(rotulo)}</small></div>`;
  }).join("");
}
$("painel-mes").addEventListener("change", () => {
  $("lista-mes").value = $("painel-mes").value; $("relatorio-mes").value = $("painel-mes").value;
  atualizarTudo();
});

/* ---------- lançamentos ---------- */
function preencherFiltros() {
  const igreja = igrejaAtual(); if (!igreja) return;
  const unidadeAtual = $("filtro-unidade").value, categoriaAtual = $("filtro-categoria").value;
  $("filtro-unidade").innerHTML = '<option value="">Todas as unidades</option>'
    + igreja.unidades.map(u => `<option>${esc(u)}</option>`).join("");
  $("filtro-categoria").innerHTML = '<option value="">Todas as categorias</option>'
    + [...CATEGORIAS_ENTRADA, ...CATEGORIAS_SAIDA].filter((c, i, a) => a.indexOf(c) === i)
      .map(c => `<option>${esc(c)}</option>`).join("");
  $("filtro-unidade").value = unidadeAtual; $("filtro-categoria").value = categoriaAtual;
}
function desenharLista() {
  preencherFiltros();
  const usuario = usuarioAtual();
  const mes = $("lista-mes").value || mesAtual();
  const busca = $("busca").value.trim().toLowerCase();
  let lista = doMes(lancamentosDaIgreja(), mes);
  if ($("filtro-tipo").value) lista = lista.filter(l => l.tipo === $("filtro-tipo").value);
  if ($("filtro-unidade").value) lista = lista.filter(l => l.unidade === $("filtro-unidade").value);
  if ($("filtro-categoria").value) lista = lista.filter(l => l.categoria === $("filtro-categoria").value);
  if (busca) lista = lista.filter(l => [l.categoria, l.obs, l.unidade, l.forma, l.nome]
    .join(" ").toLowerCase().includes(busca));
  lista.sort((a, b) => b.data.localeCompare(a.data) || b.valor - a.valor);
  $("lista-resumo").textContent = lista.length + " lançamento(s) em " + nomeMes(mes)
    + " · entradas " + fmt(somar(lista, "entrada")) + " · saídas " + fmt(somar(lista, "saida"));
  $("lista-vazia").hidden = lista.length > 0;
  $("lista").innerHTML = lista.map(l => `<li>
    <div class="info">
      <div class="titulo">${esc(l.categoria)} ${l.exemplo ? '<span class="etiqueta">EXEMPLO</span>' : ""}</div>
      <div class="detalhe">${dataBR(l.data)} · ${esc(l.unidade)} · ${esc(l.forma)}${l.nome ? " · " + esc(l.nome) : ""}${l.obs ? "<br>" + esc(l.obs) : ""}</div>
    </div>
    <div>
      <div class="valor ${l.tipo}">${l.tipo === "entrada" ? "+" : "−"} ${fmt(l.valor)}</div>
      <div class="item-acoes">
        ${l.comprovante ? `<button type="button" data-acao="comprovante" data-id="${l.id}">Comprovante</button>` : ""}
        ${pode(usuario.papel, "editar") ? `<button type="button" data-acao="editar" data-id="${l.id}">Editar</button>
        <button type="button" class="perigo" data-acao="excluir" data-id="${l.id}">Excluir</button>` : ""}
      </div>
    </div></li>`).join("");
}
["lista-mes", "busca", "filtro-tipo", "filtro-unidade", "filtro-categoria"].forEach(id =>
  $(id).addEventListener("input", desenharLista));
$("lista").addEventListener("click", ev => {
  const botao = ev.target.closest("button[data-acao]"); if (!botao) return;
  const lanc = estado.lancamentos.find(l => l.id === botao.dataset.id); if (!lanc) return;
  if (botao.dataset.acao === "comprovante") {
    $("comprovante-img").src = lanc.comprovante; $("modal-comprovante").hidden = false;
  } else if (botao.dataset.acao === "editar") {
    abrirFormulario(lanc.tipo, lanc);
  } else if (botao.dataset.acao === "excluir") {
    if (confirm("Excluir este lançamento de " + fmt(lanc.valor) + " (" + lanc.categoria + ", " + dataBR(lanc.data) + ")?")) {
      estado.lancamentos = estado.lancamentos.filter(l => l.id !== lanc.id);
      salvar(); atualizarTudo(); recado("Lançamento excluído.");
    }
  }
});
$("botao-fechar-comprovante").addEventListener("click", () => { $("modal-comprovante").hidden = true; });

/* ---------- formulário de lançamento ---------- */
function abrirFormulario(tipo, lanc) {
  const igreja = igrejaAtual();
  $("modal-titulo").textContent = (lanc ? "Editar " : "Nova ") + (tipo === "entrada" ? "entrada" : "saída");
  $("lanc-id").value = lanc ? lanc.id : "";
  $("lanc-tipo").value = tipo;
  const categorias = tipo === "entrada" ? CATEGORIAS_ENTRADA : CATEGORIAS_SAIDA;
  $("lanc-categoria").innerHTML = categorias.map(c => `<option>${esc(c)}</option>`).join("");
  $("lanc-unidade").innerHTML = igreja.unidades.map(u => `<option>${esc(u)}</option>`).join("");
  $("lanc-categoria").value = lanc ? lanc.categoria : categorias[0];
  $("lanc-valor").value = lanc ? lanc.valor : "";
  $("lanc-data").value = lanc ? lanc.data : hojeISO();
  $("lanc-unidade").value = lanc ? lanc.unidade : igreja.unidades[0];
  $("lanc-forma").value = lanc ? lanc.forma : "Pix";
  $("lanc-nome").value = lanc ? (lanc.nome || "") : "";
  $("lanc-obs").value = lanc ? (lanc.obs || "") : "";
  $("campo-nome").hidden = tipo !== "entrada";
  comprovanteAtual = lanc ? (lanc.comprovante || "") : "";
  $("lanc-comprovante").value = "";
  $("lanc-previa").hidden = !comprovanteAtual;
  if (comprovanteAtual) $("lanc-previa").src = comprovanteAtual;
  $("lanc-erro").hidden = true;
  $("modal-lancamento").hidden = false;
  $("lanc-valor").focus();
}
function fecharFormulario() { $("modal-lancamento").hidden = true; }
$("botao-nova-entrada").addEventListener("click", () => abrirFormulario("entrada"));
$("botao-nova-saida").addEventListener("click", () => abrirFormulario("saida"));
$("botao-cancelar-lancamento").addEventListener("click", fecharFormulario);
$("lanc-comprovante").addEventListener("change", () => {
  const arquivo = $("lanc-comprovante").files[0]; if (!arquivo) return;
  const img = new Image();
  img.onload = () => {
    const escala = Math.min(1, 900 / Math.max(img.width, img.height));
    const tela = document.createElement("canvas");
    tela.width = Math.round(img.width * escala); tela.height = Math.round(img.height * escala);
    tela.getContext("2d").drawImage(img, 0, 0, tela.width, tela.height);
    comprovanteAtual = tela.toDataURL("image/jpeg", 0.8);
    $("lanc-previa").src = comprovanteAtual; $("lanc-previa").hidden = false;
    URL.revokeObjectURL(img.src);
  };
  img.src = URL.createObjectURL(arquivo);
});
$("form-lancamento").addEventListener("submit", ev => {
  ev.preventDefault();
  const usuario = usuarioAtual(), igreja = igrejaAtual();
  const id = $("lanc-id").value;
  if (id && !pode(usuario.papel, "editar")) return;
  if (!id && !pode(usuario.papel, "lancar")) return;
  const valor = Number(String($("lanc-valor").value).replace(",", "."));
  if (!(valor > 0)) { $("lanc-erro").textContent = "Informe um valor maior que zero."; $("lanc-erro").hidden = false; return; }
  const dados = { igrejaId: igreja.id, tipo: $("lanc-tipo").value, categoria: $("lanc-categoria").value,
    valor: Math.round(valor * 100) / 100, data: $("lanc-data").value, unidade: $("lanc-unidade").value,
    forma: $("lanc-forma").value, nome: $("lanc-tipo").value === "entrada" ? $("lanc-nome").value.trim() : "",
    obs: $("lanc-obs").value.trim(), comprovante: comprovanteAtual };
  if (id) {
    const i = estado.lancamentos.findIndex(l => l.id === id);
    if (i >= 0) estado.lancamentos[i] = { ...estado.lancamentos[i], ...dados };
    recado("Lançamento atualizado.");
  } else {
    estado.lancamentos.push({ id: uid(), exemplo: false, ...dados });
    recado(dados.tipo === "entrada" ? "Entrada lançada. Deus abençoe!" : "Saída lançada.");
  }
  const mes = mesDe(dados.data);
  ["painel-mes", "lista-mes", "relatorio-mes"].forEach(campo => { $(campo).value = mes; });
  salvar(); fecharFormulario(); atualizarTudo();
});

/* ---------- relatório ---------- */
function tabelaCategorias(titulo, itens, total) {
  if (!itens.length) return `<div class="bloco"><h3>${titulo}</h3><p class="nota">Nada lançado neste mês.</p></div>`;
  return `<div class="bloco"><h3>${titulo}</h3><div class="tabela-rolavel">
    <table class="relatorio-tabela"><tbody>
    ${itens.map(i => `<tr><td>${esc(i.categoria)}</td><td>${fmt(i.valor)}</td>
      <td>${total ? Math.round(i.valor / total * 100) : 0}%</td></tr>`).join("")}
    <tr class="total-linha"><td>Total</td><td>${fmt(total)}</td><td>100%</td></tr>
    </tbody></table></div></div>`;
}
function desenharRelatorio() {
  const mes = $("relatorio-mes").value || mesAtual();
  const lista = lancamentosDaIgreja(), igreja = igrejaAtual();
  const r = resumoMes(lista, mes);
  $("relatorio-conteudo").innerHTML =
    `<div class="bloco"><h3>${esc(igreja.nome)} — ${esc(nomeMes(mes))}</h3>
     <p>Entradas <strong>${fmt(r.entradas)}</strong> · Saídas <strong>${fmt(r.saidas)}</strong> ·
     Saldo do mês <strong>${fmt(r.saldo)}</strong><br>
     <span class="nota">Saldo acumulado até o fim deste mês: ${fmt(r.saldoAcumulado)}</span></p></div>`
    + tabelaCategorias("Entradas por categoria", porCategoria(lista, mes, "entrada"), r.entradas)
    + tabelaCategorias("Saídas por categoria", porCategoria(lista, mes, "saida"), r.saidas)
    + `<div class="bloco"><h3>Saldo por congregação ou unidade</h3><div class="tabela-rolavel"><table>
       <thead><tr><th>Unidade</th><th>Entradas</th><th>Saídas</th><th>Saldo</th></tr></thead><tbody>
       ${porUnidade(lista, mes, igreja.unidades).map(u =>
         `<tr><td>${esc(u.unidade)}</td><td>${fmt(u.entradas)}</td><td>${fmt(u.saidas)}</td><td><strong>${fmt(u.saldo)}</strong></td></tr>`).join("")}
       </tbody></table></div></div>`;
}
$("relatorio-mes").addEventListener("change", desenharRelatorio);
$("botao-csv").addEventListener("click", () => {
  const mes = $("relatorio-mes").value || mesAtual();
  const blob = new Blob([gerarCSV(lancamentosDaIgreja(), mes)], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = "sinodo-caixa-" + mes + ".csv"; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  recado("Planilha do mês gerada.");
});
$("botao-pdf").addEventListener("click", () => {
  const mes = $("relatorio-mes").value || mesAtual(), igreja = igrejaAtual();
  const janela = window.open("", "_blank");
  if (!janela) { recado("O navegador bloqueou a janela do PDF. Libere e tente de novo."); return; }
  janela.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8">
    <title>SINODO — Relatório ${esc(nomeMes(mes))}</title>
    <style>body{font-family:Georgia,serif;color:#1d2430;margin:40px}h1{color:#12294d;letter-spacing:.15em}
    h2{color:#12294d;border-bottom:2px solid #c9a227;padding-bottom:6px}
    table{width:100%;border-collapse:collapse;margin:10px 0 24px}
    td,th{padding:7px;border-bottom:1px solid #ddd;text-align:right}td:first-child,th:first-child{text-align:left}
    .total td{font-weight:bold;border-top:2px solid #c9a227}</style></head><body>
    <h1>SINODO</h1><p><strong>${esc(igreja.nome)}</strong> · Relatório do caixa — ${esc(nomeMes(mes))}</p>
    ${$("relatorio-conteudo").innerHTML.replace(/class="bloco"/g, "").replace(/class="tabela-rolavel"/g, "")
      .replace(/class="relatorio-tabela"/g, "").replace(/class="total-linha"/g, 'class="total"').replace(/class="nota"/g, "")}
    <p>Gerado em ${dataBR(hojeISO())}.</p></body></html>`);
  janela.document.close(); janela.focus();
  setTimeout(() => janela.print(), 350);
});

/* ---------- acesso e unidades ---------- */
function desenharAcesso() {
  const usuario = usuarioAtual(), igreja = igrejaAtual();
  const administrativo = usuario.tipo === "administrativo";
  $("form-usuario").hidden = !administrativo;
  $("bloco-unidades").hidden = !administrativo;
  $("form-igreja").hidden = !administrativo;
  $("bloco-pedidos").hidden = !administrativo;
  $("plano-status").textContent = planoAtivo(igreja, hojeISO())
    ? "Plano " + igreja.plano + " ativo" + (igreja.planoAte ? " até " + dataBR(igreja.planoAte) : "")
      + " — administrativo e área do membro liberados."
    : "Sem plano ativo — administrativo e área do membro bloqueados. O financeiro continua liberado na compra.";
  $("igreja-nome").value = igreja.nome;
  $("igreja-aviso").value = igreja.aviso || "";
  $("igreja-horarios").value = igreja.horarios || "";
  const pessoas = estado.usuarios.filter(u => u.igrejaId === igreja.id);
  $("lista-usuarios").innerHTML = pessoas.map(u => `<li>
    <div class="info"><div class="titulo">${esc(u.nome)} <span class="etiqueta papel">${esc(TIPOS[u.tipo])}${u.tipo === "financeiro" ? " · " + esc(PAPEIS[u.papel]) : ""}</span></div>
    <div class="detalhe">${esc(u.email)}${u.id === usuario.id ? " · você" : ""}</div></div>
    ${administrativo && u.id !== usuario.id ? `<div class="item-acoes">
      ${u.tipo === "financeiro" ? `<select data-papel="${u.id}" aria-label="Papel financeiro de ${esc(u.nome)}">
        ${["ver", "lancar", "editar"].map(papel => `<option value="${papel}"${u.papel === papel ? " selected" : ""}>${PAPEIS[papel]}</option>`).join("")}
      </select>` : ""}
      <button type="button" class="perigo" data-remover="${u.id}">Retirar acesso</button></div>` : ""}
    </li>`).join("");
  $("lista-unidades").innerHTML = igreja.unidades.map(u => `<li>
    <span class="titulo">${esc(u)}</span>
    ${administrativo && igreja.unidades.length > 1 ? `<button type="button" class="perigo" data-unidade="${esc(u)}" style="border:1px solid var(--borda);background:#fff;border-radius:9px;padding:.4rem .65rem;font-weight:700">Remover</button>` : ""}
    </li>`).join("");
  const pedidos = (estado.pedidos || []).filter(pedido => pedido.igrejaId === igreja.id)
    .slice().sort((a, b) => b.data.localeCompare(a.data));
  $("pedidos-vazio").hidden = pedidos.length > 0;
  $("lista-pedidos").innerHTML = pedidos.map(pedido => `<li><div class="info">
    <div class="titulo">${esc(pedido.nome)}</div>
    <div class="detalhe">${dataBR(pedido.data)}<br>${esc(pedido.texto)}</div></div></li>`).join("");
}
function desenharMembro() {
  const usuario = usuarioAtual(), igreja = igrejaAtual();
  $("membro-saudacao").textContent = "Graça e Paz, " + usuario.nome.split(" ")[0] + "!";
  $("membro-aviso").textContent = igreja.aviso || "Graça e Paz! Seja bem-vindo.";
  $("membro-horarios").textContent = igreja.horarios || "";
}
$("form-oracao").addEventListener("submit", ev => {
  ev.preventDefault();
  const usuario = usuarioAtual(), igreja = igrejaAtual();
  estado.pedidos = estado.pedidos || [];
  estado.pedidos.push({ id: uid(), igrejaId: igreja.id, nome: usuario.nome,
    texto: $("oracao-texto").value.trim(), data: hojeISO() });
  ev.target.reset(); salvar();
  recado("Pedido enviado. Estamos orando por você!");
});
$("form-igreja").addEventListener("submit", ev => {
  ev.preventDefault();
  const igreja = igrejaAtual();
  igreja.nome = $("igreja-nome").value.trim();
  igreja.aviso = $("igreja-aviso").value.trim();
  igreja.horarios = $("igreja-horarios").value.trim();
  salvar(); atualizarTudo(); recado("Dados da igreja salvos.");
});
/* planos: no teste, assinar só simula a ativação, sem cobrança real */
document.querySelectorAll("[data-plano]").forEach(botao => botao.addEventListener("click", () => {
  const usuario = usuarioAtual(), igreja = igrejaAtual();
  if (!igreja || usuario.tipo === "membro") return;
  const fim = new Date();
  if (botao.dataset.plano === "mensal") fim.setMonth(fim.getMonth() + 1); else fim.setFullYear(fim.getFullYear() + 1);
  igreja.plano = botao.dataset.plano;
  igreja.planoAte = fim.getFullYear() + "-" + String(fim.getMonth() + 1).padStart(2, "0") + "-" + String(fim.getDate()).padStart(2, "0");
  salvar(); entrarComo(usuario);
  recado("Plano " + igreja.plano + " ativado no teste, sem cobrança. Administrativo e membro liberados!");
}));
$("botao-cancelar-plano").addEventListener("click", () => {
  const igreja = igrejaAtual();
  if (!confirm("Cancelar o plano no teste? Administrativo e membro voltam a ficar bloqueados. O financeiro continua liberado na compra.")) return;
  igreja.plano = null; igreja.planoAte = null; salvar(); entrarComo(usuarioAtual());
});
$("lista-usuarios").addEventListener("change", ev => {
  const select = ev.target.closest("select[data-papel]"); if (!select) return;
  const pessoa = estado.usuarios.find(u => u.id === select.dataset.papel);
  if (pessoa) { pessoa.papel = select.value; salvar(); atualizarTudo(); recado("Papel de " + pessoa.nome + " atualizado."); }
});
$("lista-usuarios").addEventListener("click", ev => {
  const botao = ev.target.closest("button[data-remover]"); if (!botao) return;
  const pessoa = estado.usuarios.find(u => u.id === botao.dataset.remover);
  if (pessoa && confirm("Retirar o acesso de " + pessoa.nome + " ao caixa?")) {
    estado.usuarios = estado.usuarios.filter(u => u.id !== pessoa.id);
    salvar(); atualizarTudo(); recado("Acesso retirado.");
  }
});
$("form-usuario").addEventListener("submit", ev => {
  ev.preventDefault();
  const igreja = igrejaAtual();
  const email = $("usuario-email").value.trim().toLowerCase();
  if (estado.usuarios.some(u => u.email.toLowerCase() === email)) {
    $("usuario-erro").textContent = "Já existe acesso com este e-mail."; $("usuario-erro").hidden = false; return;
  }
  const tipo = $("usuario-tipo").value;
  estado.usuarios.push({ id: uid(), igrejaId: igreja.id, nome: $("usuario-nome").value.trim(),
    email, senha: $("usuario-senha").value, tipo,
    papel: tipo === "financeiro" ? $("usuario-papel").value : null });
  $("usuario-erro").hidden = true; ev.target.reset(); salvar(); atualizarTudo();
  recado("Pessoa autorizada. Entregue o e-mail e a senha inicial a ela.");
});
$("usuario-tipo").addEventListener("change", () => {
  $("campo-papel").hidden = $("usuario-tipo").value !== "financeiro";
});
$("form-unidade").addEventListener("submit", ev => {
  ev.preventDefault();
  const igreja = igrejaAtual(), nome = $("unidade-nome").value.trim();
  if (!nome || igreja.unidades.includes(nome)) return;
  igreja.unidades.push(nome); ev.target.reset(); salvar(); atualizarTudo();
  recado("Unidade adicionada.");
});
$("lista-unidades").addEventListener("click", ev => {
  const botao = ev.target.closest("button[data-unidade]"); if (!botao) return;
  const igreja = igrejaAtual();
  if (confirm("Remover a unidade " + botao.dataset.unidade + "? Lançamentos antigos continuam no histórico.")) {
    igreja.unidades = igreja.unidades.filter(u => u !== botao.dataset.unidade);
    salvar(); atualizarTudo();
  }
});
$("botao-carregar-exemplos").addEventListener("click", () => {
  const igreja = igrejaAtual();
  const novos = exemplos().map(l => ({ ...l, id: uid() + Math.random().toString(36).slice(2, 6), igrejaId: igreja.id }));
  estado.lancamentos.push(...novos); salvar(); atualizarTudo();
  recado("Exemplos carregados, marcados como EXEMPLO.");
});
$("botao-remover-exemplos").addEventListener("click", () => {
  const igreja = igrejaAtual();
  if (!confirm("Remover todos os lançamentos de exemplo desta igreja?")) return;
  estado.lancamentos = estado.lancamentos.filter(l => !(l.igrejaId === igreja.id && l.exemplo));
  salvar(); atualizarTudo(); recado("Exemplos removidos.");
});

/* ---------- início ---------- */
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
const sessao = usuarioAtual();
if (sessao) entrarComo(sessao); else mostrarAcesso();
}
