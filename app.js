"use strict";
/* SINODO — caixa da igreja.
   Modo de teste: dados no aparelho (localStorage), espaço separado por igreja.
   Modo real: config.js preenchido liga ao banco com regras de acesso por
   igreja e papel (ver migracao-sinodo.sql e README.md). */
const CATEGORIAS_ENTRADA = ["Dízimo", "Oferta", "Missões", "Campanha", "Outra entrada"];
const CATEGORIAS_SAIDA = ["Aluguel", "Prebenda", "Ajuda pastoral", "Água", "Luz", "Manutenção", "Missões", "Obra social", "Outra saída"];
const PAPEIS = { editar: "Editar e excluir", lancar: "Lançar e ver", ver: "Só ver" };
const TIPOS = { financeiro: "Suporte", administrativo: "Pastoral", membro: "Membro" };
const NIVEIS_PASTORAL = { moderador: "Moderador/publicador",
  gerenciador: "Gerenciador", principal: "Pastor principal" };
const CHAVE = "sinodo-v1";

/* ---------- funções puras (testáveis) ---------- */
function pode(papel, acao) {
  if (acao === "ver") return ["ver", "lancar", "editar"].includes(papel);
  if (acao === "lancar") return ["lancar", "editar"].includes(papel);
  if (acao === "editar" || acao === "excluir") return papel === "editar";
  return false; // autorizar pessoas e unidades: só principal
}
/* Planos da igreja (Junio, 30/12/2026): o plano é da igreja, não
   por pessoa. Só dois planos: Grátis completo até 30 usuários, com
   limites de uso, e Plano completo mensal ou anual por faixa de
   usuários com acesso (31-70, 71-110, 111-260, 261-510, 511-1010,
   1011-2510, 2511-5010), com Suporte, Pastoral e Membro e sem
   limites de congregações, lançamentos, documentos nem
   armazenamento geral: a faixa de usuários define o preço e só o
   limite de episódios de podcast/vídeo guardados: 25 em todas as
   faixas do completo (por link/YouTube, ilimitado). A partir de 5
   guardados, a Pastoral é avisada para converter os antigos para
   link do YouTube e liberar espaço. Ajuste final de 31/12/2026. Anual
   equivale a pagar 10 meses e ganhar 2.
   Sem plano simples: igreja antiga gravada como simples conta como
   completo, sem perder acesso nem vencimento já pago. Igreja vencida ou
   bloqueada por Desenvolvedor: Angel, K. não entra em nenhuma
   área, sem afetar as outras igrejas. Valores só no portal e no
   desenvolvedor; na entrada e na Pastoral, só as faixas. */
const FAIXAS_PLANO_COMPLETO = [
  { minimo: 31, maximo: 70, rotulo: "31 a 70", valor: 50, podcastEpisodios: 25 },
  { minimo: 71, maximo: 110, rotulo: "71 a 110", valor: 64, podcastEpisodios: 25 },
  { minimo: 111, maximo: 260, rotulo: "111 a 260", valor: 69, podcastEpisodios: 25 },
  { minimo: 261, maximo: 510, rotulo: "261 a 510", valor: 84, podcastEpisodios: 25 },
  { minimo: 511, maximo: 1010, rotulo: "511 a 1010", valor: 94, podcastEpisodios: 25 },
  { minimo: 1011, maximo: 2510, rotulo: "1011 a 2510", valor: 184, podcastEpisodios: 25 },
  { minimo: 2511, maximo: 5010, rotulo: "2511 a 5010", valor: 234, podcastEpisodios: 25 }
];
const PLANOS = {
  gratis: { rotulo: "Plano Grátis",
    areas: ["financeiro", "administrativo", "membro"],
    valores: { mensal: 0, anual: 0 } },
  completo: { rotulo: "Plano completo",
    areas: ["financeiro", "administrativo", "membro"],
    faixas: FAIXAS_PLANO_COMPLETO }
};
function faixaPlanoCompleto(usuarios) {
  const total = Number(usuarios);
  if (!Number.isInteger(total) || total < 31) return null;
  if (total > 5010) return { minimo: 5011, maximo: null,
    rotulo: "valor manual", valor: null, orcamento: true };
  return FAIXAS_PLANO_COMPLETO.find(faixa =>
    total >= faixa.minimo && total <= faixa.maximo) || null;
}
function valorSugeridoCompleto(usuarios, periodo) {
  const faixa = faixaPlanoCompleto(usuarios);
  if (!faixa || faixa.valor == null) return null;
  return periodo === "anual" ? faixa.valor * 10 : faixa.valor;
}
function rotuloFaixaPlano(igreja) {
  const faixa = faixaPlanoCompleto(igreja && igreja.planoUsuarios);
  return faixa && !faixa.orcamento ? faixa.rotulo + " usuários" : "";
}
/* Limites do Plano Grátis (Junio, 30/12/2026): justos para a igreja
   pequena usar de verdade e claros para crescer ao Plano completo.
   Mural, avisos, cultos, orações, devocional e podcast por link não
   têm limite artificial. Desenvolvedor: Angel, K. pode conceder
   exceção manual mudando estes limites só daquela igreja, só no
   grátis. Plano completo não tem limites de recursos. */
const LIMITES_GRATIS = { usuarios: 30, lancamentosMes: 100,
  documentosMes: 20, unidades: 2, podcastEpisodios: 3,
  armazenamentoMB: 100 };
function normalizarLimitesGratis(limites) {
  const fonte = limites && typeof limites === "object" ? limites : {};
  const saida = {};
  Object.keys(LIMITES_GRATIS).forEach(chave => {
    const valor = Number(fonte[chave]);
    saida[chave] = Number.isInteger(valor) && valor > 0
      ? valor : LIMITES_GRATIS[chave];
  });
  return saida;
}
function limitesGratis(igreja) {
  return normalizarLimitesGratis(igreja && igreja.planoGratisLimites);
}
/* Único limite do Plano completo: 25 episódios de podcast/vídeo
   guardados em todas as faixas. Por link/YouTube, ilimitado.
   Desenvolvedor: Angel, K. pode conceder exceção manual
   de episódios guardados só daquela igreja
   (planoLimitesExcecao.podcastEpisodios, só amplia a faixa),
   preservada ao marcar pago, editar ou criar. No grátis, a exceção
   continua em planoGratisLimites, junto dos demais limites. */
function excecaoPodcastGuardado(igreja) {
  const fonte = igreja && igreja.planoLimitesExcecao;
  const valor = Number(fonte && fonte.podcastEpisodios);
  return Number.isInteger(valor) && valor > 0 ? valor : null;
}
function normalizarExcecaoPodcast(valor, base) {
  const numero = Number(valor && typeof valor === "object"
    ? valor.podcastEpisodios : valor);
  return Number.isInteger(numero) && numero > (Number(base) || 0)
    ? { podcastEpisodios: numero } : {};
}
function faixaPodcastGuardado(igreja) {
  if (!igreja || ehPlanoGratis(igreja)
      || tipoPlano(igreja) !== "completo" || !igreja.plano) return null;
  const usuarios = Number(igreja.planoUsuarios);
  let faixa = FAIXAS_PLANO_COMPLETO.find(f =>
    Number.isInteger(usuarios) && usuarios >= f.minimo
      && usuarios <= f.maximo);
  if (!faixa) faixa = usuarios > 5010
    ? FAIXAS_PLANO_COMPLETO[FAIXAS_PLANO_COMPLETO.length - 1]
    : FAIXAS_PLANO_COMPLETO[0];
  return { faixa, base: 25, proxima: null };
}
function limitePodcastGuardado(igreja) {
  if (ehPlanoGratis(igreja)) return limitesGratis(igreja).podcastEpisodios;
  const info = faixaPodcastGuardado(igreja);
  if (!info) return null;
  return Math.max(info.base, excecaoPodcastGuardado(igreja) || 0);
}
function formatarNumeroLimite(valor) {
  return (Number(valor) || 0).toLocaleString("pt-BR");
}
function avisoPodcastGuardado(igreja, uso, limite) {
  /* Aviso antes do limite (Junio, 31/12/2026): completo a partir
     de 5 guardados; grátis ao chegar a 2 de 3. O caminho é colar o
     link do YouTube do episódio guardado mais antigo: libera 1
     espaço e o episódio continua tocando pelo link. */
  if (limite == null || !uso) return "";
  const gratis = ehPlanoGratis(igreja);
  const limiar = gratis ? Math.max(1, limite - 1) : 5;
  if (uso < limiar) return "";
  const antigo = episodioGuardadoMaisAntigo(igreja);
  const nome = antigo ? " (\""
    + String(antigo.titulo || "episódio mais antigo") + "\")" : "";
  if (uso >= limite) {
    return " Limite de episódios guardados atingido: cole o link do "
      + "YouTube do episódio guardado mais antigo" + nome
      + " no botão Converter para link, para liberar 1 espaço. "
      + "O episódio continua tocando pelo link e nada é apagado "
      + "sem link válido.";
  }
  return " Aviso: para não travar nos próximos episódios, cole o "
    + "link do YouTube do episódio guardado mais antigo" + nome
    + " no botão Converter para link. Libera 1 espaço e o episódio "
    + "continua tocando pelo link.";
}
function textoUsoPodcast(igreja, dados, hoje) {
  const limite = limitePodcastGuardado(igreja);
  if (limite == null) return "";
  const remoto = Number(igreja && igreja.podcastGuardadosRemoto);
  const uso = Number.isInteger(remoto) && remoto >= 0
    && !(dados && (igreja.podcasts || []).length)
    ? remoto
    : usoPlanoGratis(igreja, dados, hoje).podcastEpisodios;
  const info = faixaPodcastGuardado(igreja);
  const excecao = info && limite > info.base
    ? ", com exceção manual do desenvolvedor (limite do completo: "
      + formatarNumeroLimite(info.base) + ")" : "";
  return "Episódios de podcast/vídeo guardados: "
    + formatarNumeroLimite(uso) + " de " + formatarNumeroLimite(limite)
    + excecao + ". Por link/YouTube, ilimitado."
    + avisoPodcastGuardado(igreja, uso, limite);
}
/* Episódio guardado mais antigo (data, depois criação): é ele que a
   Pastoral converte para link do YouTube para liberar espaço. */
function episodioGuardadoMaisAntigo(igreja) {
  const guardados = ((igreja && igreja.podcasts) || [])
    .filter(episodioGuardado);
  if (!guardados.length) return null;
  return guardados.slice().sort((a, b) =>
    String(a.data || "").localeCompare(String(b.data || ""))
    || String(a.criadoEm || "").localeCompare(String(b.criadoEm || "")))[0];
}
/* Troca o arquivo guardado pelo link do YouTube, só com link
   válido: sem link válido, nada muda e nada é apagado. Devolve o
   arquivo local e o caminho do storage para a tela apagar DEPOIS
   de salvar o link. O episódio continua publicado e tocando. */
function converterEpisodioParaLink(igreja, episodioId, link) {
  const episodio = ((igreja && igreja.podcasts) || [])
    .find(e => e.id === episodioId);
  if (!episodio || !episodioGuardado(episodio)) {
    return { ok: false, mensagem: "Escolha um episódio guardado para converter." };
  }
  const texto = String(link || "").trim();
  if (!youtubeIdPodcast(texto)) {
    return { ok: false,
      mensagem: "Cole um link válido do YouTube deste episódio. "
        + "Sem link válido, o arquivo guardado continua como está "
        + "e nada é apagado." };
  }
  const arquivoLocalId = episodio.videoId || episodio.audioId || "";
  const caminhoStorage = episodio.videoCaminho || episodio.audioCaminho || "";
  episodio.tipoMidia = "video";
  episodio.videoUrl = texto;
  episodio.audioUrl = "";
  episodio.audioId = ""; episodio.videoId = "";
  episodio.audioCaminho = ""; episodio.videoCaminho = "";
  episodio.arquivoNome = ""; episodio.arquivoTamanho = 0;
  return { ok: true, episodio, arquivoLocalId, caminhoStorage };
}
function ehPlanoGratis(igreja) {
  return !!(igreja && (igreja.planoGratis || igreja.planoTeste
    || igreja.planoTipo === "gratis"));
}
function tipoPlano(igreja) {
  /* Grátis é completo nas três áreas, dentro dos limites de uso.
     planoTeste é o nome antigo, convertido para grátis ao carregar.
     Igreja antiga gravada como simples conta como completo, nas
     três áreas, sem perder acesso. */
  if (ehPlanoGratis(igreja)) return "gratis";
  if (igreja && (igreja.planoTipo === "completo"
      || igreja.planoTipo === "simples")) return "completo";
  return igreja && igreja.plano ? "completo" : null;
}
/* Valor sugerido: grátis é zero; completo sai da faixa de usuários
   com acesso, mensal ou anual (pague 10 meses, ganhe 2). */
function valorPlano(tipo, usuarios, periodo) {
  if (tipo === "gratis") return 0;
  if (tipo === "completo" || tipo === "simples") {
    return valorSugeridoCompleto(usuarios, periodo);
  }
  return null;
}
const AREAS_TESTE = ["financeiro", "administrativo", "membro"];
function normalizarAreasTeste(areas) {
  const lista = Array.isArray(areas) ? areas : [];
  return AREAS_TESTE.filter(area => lista.includes(area));
}
function areasTeste(igreja) {
  /* Nome antigo mantido para dados guardados: grátis libera tudo. */
  if (ehPlanoGratis(igreja)) return AREAS_TESTE.slice();
  if (!igreja || !igreja.planoTeste) return [];
  const areas = normalizarAreasTeste(igreja.planoTesteAreas);
  return areas.length ? areas : AREAS_TESTE.slice();
}
function rotuloAreas(areas) {
  const nomes = normalizarAreasTeste(areas).map(area => TIPOS[area]);
  if (!nomes.length) return "nenhuma área";
  if (nomes.length === 1) return nomes[0];
  return nomes.slice(0, -1).join(", ") + " e " + nomes[nomes.length - 1];
}
function diasTeste(igreja) {
  const dias = Number(igreja && igreja.planoTesteDias);
  return Number.isInteger(dias) && dias > 0 ? dias : 7;
}
function rotuloPlano(igreja) {
  if (ehPlanoGratis(igreja)) {
    return "Plano Grátis — completo até "
      + limitesGratis(igreja).usuarios + " usuários";
  }
  const tipo = tipoPlano(igreja);
  if (!tipo || !igreja.plano) return "Sem plano cadastrado";
  const faixa = rotuloFaixaPlano(igreja);
  return PLANOS[tipo].rotulo + " " + (igreja.plano === "anual" ? "anual" : "mensal")
    + (faixa ? " · faixa de " + faixa : "");
}

/* Uso do Plano Grátis: conta só quem tem acesso, lançamentos e
   documentos do mês de referência, unidades e episódios de podcast
   com áudio guardado (link não conta). Ao atingir o limite, nada é
   apagado e ninguém é trancado: só o novo excedente espera o Plano
   completo ou uma exceção do desenvolvedor. Plano completo não tem
   trava de uso: a faixa de usuários só define o preço. */
function contarUsuariosComAcesso(usuarios, igrejaId) {
  return (usuarios || []).filter(u => u.igrejaId === igrejaId
    && areasDoUsuario(u).length).length;
}
function bytesImagemGuardada(valor) {
  const texto = String(valor || "");
  if (!texto.startsWith("data:")) return 0;
  const base64 = texto.slice(texto.indexOf(",") + 1);
  return Math.round(base64.length * 3 / 4);
}
function usoArmazenamentoMB(igreja, dados) {
  const fonte = dados || {};
  const id = igreja && igreja.id;
  let bytes = bytesImagemGuardada(igreja && igreja.documentoLogo)
    + bytesImagemGuardada(igreja && igreja.documentoImagem);
  Object.values((igreja && igreja.unidadesInfo) || {}).forEach(info => {
    bytes += bytesImagemGuardada(info && info.foto)
      + bytesImagemGuardada(info && info.logoAplicativo);
  });
  ((igreja && igreja.podcasts) || []).forEach(e => {
    bytes += bytesImagemGuardada(e.capa);
    if (e.audioId || e.audioCaminho || e.videoId || e.videoCaminho) {
      bytes += Number(e.arquivoTamanho) || 0;
    }
  });
  (fonte.lancamentos || []).filter(l => l.igrejaId === id)
    .forEach(l => { bytes += bytesImagemGuardada(l.comprovante); });
  (fonte.documentos || []).filter(d => d.igrejaId === id)
    .forEach(d => {
      bytes += bytesImagemGuardada(d.logo)
        + bytesImagemGuardada(d.imagemMarca);
    });
  (fonte.modulos || []).filter(m => m.igrejaId === id && m.modulo === "patrimonio")
    .forEach(m => { bytes += bytesImagemGuardada((m.dados || {}).foto); });
  return bytes / (1024 * 1024);
}
function usoPlanoGratis(igreja, dados, hoje) {
  const fonte = dados || {};
  const mes = String(hoje || new Date().toISOString().slice(0, 10)).slice(0, 7);
  const doMesRef = data => String(data || "").slice(0, 7) === mes;
  return {
    usuarios: contarUsuariosComAcesso(fonte.usuarios, igreja && igreja.id),
    lancamentosMes: (fonte.lancamentos || []).filter(l =>
      l.igrejaId === (igreja && igreja.id) && doMesRef(l.data)).length,
    documentosMes: (fonte.documentos || []).filter(d =>
      d.igrejaId === (igreja && igreja.id)
      && doMesRef(d.dataEmissao || d.emitidoEm)).length,
    unidades: ((igreja && igreja.unidades) || []).length,
    podcastEpisodios: ((igreja && igreja.podcasts) || []).filter(e =>
      e.audioId || e.audioCaminho || e.videoId || e.videoCaminho).length,
    armazenamentoMB: Math.round(usoArmazenamentoMB(igreja, fonte) * 10) / 10
  };
}
const ROTULOS_LIMITE_GRATIS = { usuarios: "usuários com acesso",
  lancamentosMes: "lançamentos financeiros neste mês",
  documentosMes: "documentos emitidos neste mês",
  unidades: "unidades", podcastEpisodios: "episódios de podcast guardados",
  armazenamentoMB: "MB de fotos e comprovantes" };
function mensagemLimitePodcastCompleto(igreja, limite) {
  const antigo = episodioGuardadoMaisAntigo(igreja);
  return "Sua igreja atingiu o limite do Plano completo de "
    + formatarNumeroLimite(limite)
    + " episódios de podcast/vídeo guardados. "
    + "Cole o link do YouTube do episódio guardado mais antigo"
    + (antigo ? " (\"" + String(antigo.titulo || "") + "\")" : "")
    + " no botão Converter para link, na tela Podcast: libera 1 "
    + "espaço e o episódio continua tocando pelo link. "
    + "Episódio por link/YouTube é ilimitado. "
    + "Quem já usa continua entrando e nada foi apagado sem link válido.";
}
function usoUsuariosPlano(igreja, dados) {
  /* Avisos de usuários do Plano Grátis (Junio, 31/12/2026): ao
     chegar a 20 de 30, avisa que ainda tem mais 10; no limite, o
     próximo cadastro espera a migração para o plano pago/Completo,
     sem trancar quem já usa. Exceção manual muda o limite e o
     aviso acompanha (limite menos 10). */
  const uso = contarUsuariosComAcesso((dados || {}).usuarios,
    igreja && igreja.id);
  if (!ehPlanoGratis(igreja)) {
    return { uso, limite: null, restam: null, aviso: "" };
  }
  const limite = limitesGratis(igreja).usuarios;
  const restam = Math.max(0, limite - uso);
  const aviso = restam > 0 && restam <= 10
    ? "Aviso: sua igreja ainda tem mais " + restam
      + (restam === 1 ? " usuário" : " usuários")
      + " no Plano Grátis (" + uso + " de " + limite + ")."
    : restam === 0
      ? "Limite do Plano Grátis atingido (" + uso + " de " + limite
        + " usuários). Para cadastrar mais pessoas, é necessário "
        + "migrar para o plano pago (Plano completo). Fale com o "
        + "desenvolvedor. Quem já usa continua entrando."
      : "";
  return { uso, limite, restam, aviso };
}
function avisoAoCadastrarUsuario(igreja, dados) {
  /* Só no cadastro que chega ao limiar (20º de 30): o aviso fica
     também fixo no uso de usuários da Pastoral. */
  const info = usoUsuariosPlano(igreja, dados);
  return info.limite != null && info.uso === info.limite - 10
    ? info.aviso : "";
}
function textoUsoUsuarios(igreja, dados) {
  const info = usoUsuariosPlano(igreja, dados);
  if (info.limite == null) {
    return "Usuários com acesso: " + info.uso + ".";
  }
  return "Usuários com acesso: " + info.uso + " de " + info.limite
    + " no Plano Grátis · restam " + info.restam + "."
    + (info.aviso ? " " + info.aviso : "");
}
function mensagemLimiteGratis(recurso, limite) {
  const caminho = recurso === "usuarios"
    ? "Para cadastrar mais pessoas, é necessário migrar para o "
      + "plano pago (Plano completo). Fale com o desenvolvedor. "
      + "Quem já usa continua entrando e nada foi apagado."
    : recurso === "podcastEpisodios"
    ? "Para continuar, fale com o desenvolvedor sobre o Plano "
      + "completo, com 25 episódios guardados e link/YouTube "
      + "ilimitado, ou converta o episódio guardado mais antigo "
      + "para link do YouTube e libere 1 espaço. "
      + "Quem já usa continua entrando e nada foi apagado."
    : "Para continuar, fale com o desenvolvedor sobre o "
      + "Plano completo, sem limites de congregações, lançamentos, "
      + "documentos e armazenamento geral. "
      + "Quem já usa continua entrando e nada foi apagado.";
  const textos = {
    usuarios: "Sua igreja cresceu e atingiu o limite do Plano Grátis de "
      + limite + " usuários com acesso. ",
    lancamentosMes: "Sua igreja atingiu o limite do Plano Grátis de "
      + limite + " lançamentos financeiros neste mês. Os lançamentos "
      + "já feitos continuam guardados. ",
    documentosMes: "Sua igreja atingiu o limite do Plano Grátis de "
      + limite + " documentos emitidos neste mês. O histórico continua "
      + "guardado e pode ser reimpresso. ",
    unidades: "Sua igreja atingiu o limite do Plano Grátis de "
      + limite + " unidades. ",
    podcastEpisodios: "Sua igreja atingiu o limite do Plano Grátis de "
      + limite + " episódios de podcast com áudio ou vídeo guardado. "
      + "Episódio por link continua liberado. ",
    armazenamentoMB: "Sua igreja atingiu o limite do Plano Grátis de "
      + limite + " MB de fotos e comprovantes guardados. "
      + "O que já está guardado continua acessível. "
  };
  return (textos[recurso] || "Limite do Plano Grátis atingido. ") + caminho;
}
function verificarLimiteGratis(igreja, recurso, dados, hoje, quantidade) {
  /* Nome antigo mantido. Travas do grátis em todos os recursos;
     no Plano completo, só episódios de podcast/vídeo guardados,
     em todas as faixas (link/YouTube ilimitado). Congregações,
     lançamentos, documentos, armazenamento geral e usuários não
     têm trava no completo: a faixa define preço e podcast. */
  const novos = Number(quantidade) > 0 ? Number(quantidade) : 1;
  if (!ehPlanoGratis(igreja)) {
    if (recurso !== "podcastEpisodios") {
      return { ok: true, uso: 0, limite: null, mensagem: "" };
    }
    const limite = limitePodcastGuardado(igreja);
    if (limite == null) {
      return { ok: true, uso: 0, limite: null, mensagem: "" };
    }
    const uso = usoPlanoGratis(igreja, dados, hoje).podcastEpisodios || 0;
    const ok = uso + novos <= limite;
    return { ok, uso, limite,
      mensagem: ok ? "" : mensagemLimitePodcastCompleto(igreja, limite) };
  }
  const limites = limitesGratis(igreja);
  const limite = limites[recurso];
  if (limite == null) {
    return { ok: true, uso: 0, limite: null, mensagem: "" };
  }
  const uso = usoPlanoGratis(igreja, dados, hoje)[recurso] || 0;
  const ok = uso + novos <= limite;
  return { ok, uso, limite,
    mensagem: ok ? "" : mensagemLimiteGratis(recurso, limite) };
}
function resumoUsoGratis(igreja, dados, hoje) {
  const uso = usoPlanoGratis(igreja, dados, hoje);
  const limites = limitesGratis(igreja);
  return Object.keys(LIMITES_GRATIS).map(chave =>
    ROTULOS_LIMITE_GRATIS[chave] + ": "
    + String(uso[chave]).replace(".", ",") + " de " + limites[chave]
  ).join(" · ");
}
const TELAS_COMUNIDADE = ["inicio", "mural", "avisos", "eventos", "oracao",
  "devocional", "podcast", "dizimo", "departamentos", "grupos", "kids",
  "ensino", "mural-ministerio", "visitas", "ficha"];
/* Permissões acumuláveis por pessoa (Junio, 30/12/2026): a mesma
   conta pode ser Membro, ter Suporte com papel e ter Pastoral como
   moderador/publicador ou gerenciador, sem uma permissão apagar a
   outra. Moderador publica conteúdo e vê orações particulares, mas
   não gerencia usuários, fichas restritas, documentos nem senhas, e
   não exclui nada. Gerenciador tem acesso total à Pastoral. O pastor
   principal (cadastro antigo administrativo) continua nos três
   níveis: Suporte editar, Pastoral total e Membro.
   Correção do mesmo dia: membro com Suporte só vê ou lança e vê;
   nunca edita nem exclui lançamento, nem o próprio. Editar/excluir
   caixa é só de gerenciador/principal com papel editar explícito. */
function permissoesUsuario(usuario) {
  if (!usuario) return { membro: false, suporte: null, pastoral: null };
  const explicito = usuario.acessoMembro !== undefined
    || usuario.acessoSuporte !== undefined
    || usuario.acessoPastoral !== undefined;
  let membro, suporte, pastoral;
  if (explicito) {
    membro = !!usuario.acessoMembro;
    suporte = PAPEIS[usuario.acessoSuporte] ? usuario.acessoSuporte : null;
    pastoral = NIVEIS_PASTORAL[usuario.acessoPastoral]
      ? usuario.acessoPastoral : null;
  } else if (usuario.tipo === "administrativo") {
    membro = true; suporte = "editar"; pastoral = "principal";
  } else if (usuario.tipo === "financeiro") {
    membro = false;
    suporte = PAPEIS[usuario.papel] ? usuario.papel : "ver";
    pastoral = null;
  } else if (usuario.tipo === "membro") {
    membro = true; suporte = null; pastoral = null;
  } else {
    membro = false; suporte = null; pastoral = null;
  }
  if (pastoral === "principal") { membro = true; suporte = "editar"; }
  if (suporte === "editar" && pastoral !== "gerenciador"
      && pastoral !== "principal") suporte = "lancar";
  return { membro, suporte, pastoral };
}
function aplicarPermissoes(usuario, permissoes) {
  if (!usuario) return usuario;
  const p = permissoesUsuario({ acessoMembro: !!(permissoes && permissoes.membro),
    acessoSuporte: permissoes && permissoes.suporte,
    acessoPastoral: permissoes && permissoes.pastoral });
  usuario.acessoMembro = p.membro;
  usuario.acessoSuporte = p.suporte;
  usuario.acessoPastoral = p.pastoral;
  usuario.tipo = p.pastoral ? "administrativo"
    : p.membro ? "membro" : "financeiro";
  usuario.papel = p.suporte;
  return usuario;
}
function normalizarPermissoesUsuario(usuario) {
  return aplicarPermissoes(usuario, permissoesUsuario(usuario));
}
function rotuloPermissoes(usuario) {
  const p = permissoesUsuario(usuario);
  if (p.pastoral === "principal") {
    return "Pastor principal · Suporte, Pastoral e Membro";
  }
  const partes = [];
  if (p.membro) partes.push("Membro");
  if (p.suporte) partes.push("Suporte: " + PAPEIS[p.suporte]);
  if (p.pastoral) partes.push("Pastoral: " + NIVEIS_PASTORAL[p.pastoral]);
  return partes.join(" · ") || "Sem acesso";
}
const ehPastoralUsuario = usuario => !!permissoesUsuario(usuario).pastoral;
const ehModeradorUsuario = usuario =>
  permissoesUsuario(usuario).pastoral === "moderador";
const ehGerenciadorUsuario = usuario =>
  ["gerenciador", "principal"].includes(permissoesUsuario(usuario).pastoral);
function areasDoUsuario(usuario) {
  const p = permissoesUsuario(usuario);
  const areas = [];
  if (p.suporte) areas.push("financeiro");
  if (p.pastoral) areas.push("administrativo");
  if (p.membro) areas.push("membro");
  return areas;
}
function areasDoPlano(igreja) {
  if (!igreja) return [];
  if (ehPlanoGratis(igreja)) return AREAS_TESTE.slice();
  const tipo = tipoPlano(igreja);
  return tipo && PLANOS[tipo] ? PLANOS[tipo].areas.slice() : [];
}
function areasLiberadasUsuario(usuario, igreja, hoje) {
  if (!usuario || !planoAtivo(igreja, hoje)) return [];
  const doPlano = areasDoPlano(igreja);
  return areasDoUsuario(usuario).filter(area => doPlano.includes(area));
}
/* Entrada só com e-mail e senha (Junio, 30/12/2026): pastor
   gerenciador/principal com os três acessos cai primeiro na Pastoral;
   membro com Suporte, membro moderador e membro com Pastoral+Suporte
   sem ser gerenciador caem primeiro no Membro; quem só tem uma área
   cai nela. Plano/teste pode fechar a preferida: cai na próxima
   liberada, e o seletor dentro do app mostra só as liberadas. */
function areaInicialUsuario(usuario, liberadas) {
  const p = permissoesUsuario(usuario);
  let ordem;
  if ((p.pastoral === "gerenciador" || p.pastoral === "principal")
      && p.membro && p.suporte) {
    ordem = ["administrativo", "membro", "financeiro"];
  } else if (p.membro) {
    ordem = ["membro", "administrativo", "financeiro"];
  } else if (p.pastoral) {
    ordem = ["administrativo", "financeiro"];
  } else {
    ordem = ["financeiro"];
  }
  const doUsuario = areasDoUsuario(usuario);
  const candidatas = ordem.filter(area => doUsuario.includes(area));
  if (!liberadas) return candidatas[0] || null;
  return candidatas.find(area => liberadas.includes(area)) || null;
}
function papelEfetivo(usuario, area) {
  if (!usuario || area !== "financeiro") return null;
  return permissoesUsuario(usuario).suporte;
}
/* Devocional publicado pela Pastoral (Junio, 29/12/2026): lista com
   título, versículo, texto e data. O membro vê em destaque o do dia;
   sem devocional de hoje, o publicado mais recente até hoje. Data
   futura fica agendada e o membro ainda não vê. */
function ordenarDevocionais(devocionais) {
  return (devocionais || []).slice().sort((a, b) =>
    String(b.data || "").localeCompare(String(a.data || ""))
    || String(b.criadoEm || "").localeCompare(String(a.criadoEm || "")));
}
function devocionaisPublicados(igreja, hoje) {
  const ref = hoje || new Date().toISOString().slice(0, 10);
  return ordenarDevocionais((igreja && igreja.devocionais || [])
    .filter(d => d.publicado !== false && d.titulo && (!d.data || d.data <= ref)));
}
function devocionalDoDia(igreja, hoje) {
  const ref = hoje || new Date().toISOString().slice(0, 10);
  const publicados = devocionaisPublicados(igreja, ref);
  return publicados.find(d => d.data === ref) || publicados[0] || null;
}
function normalizarDevocional(dados, hoje) {
  const titulo = String((dados && dados.titulo) || "").trim();
  const versiculo = String((dados && dados.versiculo) || "").trim();
  const texto = String((dados && dados.texto) || "").trim();
  const data = String((dados && dados.data) || "").trim()
    || hoje || new Date().toISOString().slice(0, 10);
  if (!titulo || !texto || !/^\d{4}-\d{2}-\d{2}$/.test(data)) return null;
  return { titulo, versiculo, texto, data, publicado: true };
}
/* Número de registro único do membro (Junio, 30/12/2026):
   exemplo 02.026.001-01. O primeiro zero só preenche espaço, depois
   vem o ano do cadastro (2026 vira 02.026), os três números seguintes
   são pessoais do membro (001, 002 até 999) e os dois últimos são o
   bloco: passou de 999 cadastros no mesmo ano e na mesma igreja, o
   bloco muda de 01 para 02 e cabem mais 999, e assim por diante.
   Vale para quem está na lista de membros e fichas (Pastoral e
   Membro); quem é só Suporte não recebe número de membro. */
function ehMembroRegistravel(usuario) {
  const p = permissoesUsuario(usuario);
  return !!usuario && (p.membro || !!p.pastoral);
}
function anoCadastroMembro(usuario, hoje) {
  const bruto = usuario && (usuario.cadastroEm || usuario.criadoEm
    || usuario.dataCadastro || usuario.registradoEm);
  const ano = Number(String(bruto || "").slice(0, 4));
  if (Number.isInteger(ano) && ano >= 1000 && ano <= 9999) return ano;
  const ref = Number(String(hoje || "").slice(0, 4));
  return Number.isInteger(ref) && ref >= 1000 ? ref : new Date().getFullYear();
}
function formatarNumeroRegistro(ano, sequencia) {
  const a = Number(ano), seq = Number(sequencia);
  if (!Number.isInteger(a) || a < 1000 || a > 9999
      || !Number.isInteger(seq) || seq < 1) return "";
  const prefixo = "0" + String(a).padStart(4, "0");
  const pessoal = ((seq - 1) % 999) + 1;
  const bloco = Math.floor((seq - 1) / 999) + 1;
  return prefixo.slice(0, 2) + "." + prefixo.slice(2) + "."
    + String(pessoal).padStart(3, "0") + "-"
    + String(bloco).padStart(2, "0");
}
function analisarNumeroRegistro(numero) {
  const partes = String(numero || "").trim()
    .match(/^(\d{2})\.(\d{3})\.(\d{3})-(\d{2,})$/);
  if (!partes || partes[1][0] !== "0") return null;
  const ano = Number((partes[1] + partes[2]).slice(1));
  const pessoal = Number(partes[3]), bloco = Number(partes[4]);
  if (!ano || pessoal < 1 || pessoal > 999 || bloco < 1) return null;
  return { ano, pessoal, bloco, sequencia: (bloco - 1) * 999 + pessoal };
}
function maiorSequenciaRegistro(usuarios, igrejaId, ano, ignorarId) {
  let maior = 0;
  (usuarios || []).forEach(usuario => {
    if (!ehMembroRegistravel(usuario) || usuario.igrejaId !== igrejaId
        || (ignorarId && usuario.id === ignorarId)) return;
    const analisado = analisarNumeroRegistro(usuario.numeroRegistro);
    if (analisado && analisado.ano === Number(ano)) {
      maior = Math.max(maior, analisado.sequencia);
    } else if (Number(usuario.registroAno) === Number(ano)
        && Number.isInteger(Number(usuario.registroSequencia))) {
      maior = Math.max(maior, Number(usuario.registroSequencia));
    }
  });
  return maior;
}
function proximoNumeroRegistro(usuarios, igrejaId, ano) {
  return formatarNumeroRegistro(ano,
    maiorSequenciaRegistro(usuarios, igrejaId, ano) + 1);
}
function atribuirNumeroRegistro(usuario, usuarios, hoje) {
  if (!ehMembroRegistravel(usuario)) return "";
  const lista = usuarios || [];
  const atual = analisarNumeroRegistro(usuario.numeroRegistro);
  const repetido = atual && lista.some(outro => outro !== usuario
    && outro.id !== usuario.id && ehMembroRegistravel(outro)
    && outro.igrejaId === usuario.igrejaId
    && analisarNumeroRegistro(outro.numeroRegistro)
    && analisarNumeroRegistro(outro.numeroRegistro).ano === atual.ano
    && analisarNumeroRegistro(outro.numeroRegistro).sequencia === atual.sequencia);
  if (atual && !repetido) {
    usuario.registroAno = atual.ano;
    usuario.registroSequencia = atual.sequencia;
    return usuario.numeroRegistro;
  }
  const ano = atual && repetido ? atual.ano : anoCadastroMembro(usuario, hoje);
  const sequencia = maiorSequenciaRegistro(lista, usuario.igrejaId, ano,
    usuario.id) + 1;
  usuario.numeroRegistro = formatarNumeroRegistro(ano, sequencia);
  usuario.registroAno = ano;
  usuario.registroSequencia = sequencia;
  if (!usuario.cadastroEm) {
    usuario.cadastroEm = hoje || new Date().toISOString().slice(0, 10);
  }
  return usuario.numeroRegistro;
}
/* Membro antigo sem número recebe na ordem de cadastro (ordem da
   lista), sem repetir na mesma igreja e ano. Número válido já
   existente é reservado antes, para ninguém perder o seu. */
function garantirNumerosRegistro(usuarios, hoje) {
  const lista = usuarios || [];
  const reservados = new Set();
  lista.forEach(usuario => {
    if (!ehMembroRegistravel(usuario)) return;
    const analisado = analisarNumeroRegistro(usuario.numeroRegistro);
    if (!analisado) return;
    const chave = usuario.igrejaId + "|" + analisado.ano + "|" + analisado.sequencia;
    if (reservados.has(chave)) return;
    reservados.add(chave);
    usuario.registroAno = analisado.ano;
    usuario.registroSequencia = analisado.sequencia;
  });
  lista.forEach(usuario => {
    if (!ehMembroRegistravel(usuario)) return;
    const analisado = analisarNumeroRegistro(usuario.numeroRegistro);
    const chave = analisado && usuario.igrejaId + "|" + analisado.ano
      + "|" + analisado.sequencia;
    if (analisado && reservados.has(chave)
        && lista.find(outro => ehMembroRegistravel(outro)
          && outro.igrejaId === usuario.igrejaId
          && analisarNumeroRegistro(outro.numeroRegistro)
          && analisarNumeroRegistro(outro.numeroRegistro).ano === analisado.ano
          && analisarNumeroRegistro(outro.numeroRegistro).sequencia
            === analisado.sequencia) === usuario) return;
    if (analisado) usuario.numeroRegistro = "";
    atribuirNumeroRegistro(usuario, lista, hoje);
  });
  return lista;
}
/* Ficha em PDF (Junio, 29/12/2026): mesmos dados da ficha e do CSV.
   Telefone e endereço só saem na exportação da Pastoral. */
/* Esqueci minha senha (Junio, 29/12/2026): pedido registrado com
   código para criar senha nova, sem mostrar a senha de ninguém.
   Neste teste local o envio real de e-mail não está ligado e nada
   finge que enviou: o pedido aparece para a Pastoral da igreja, que
   redefine a senha de todos da igreja dela, e para Desenvolvedor:
   Angel, K., que redefine a senha do pastor. Na versão real o
   link ou código chega no e-mail da pessoa (porta em config.js:
   redefinicaoSenhaEmail). */
function normalizarPedidoSenha(usuario, igreja, codigo, hoje) {
  const cod = String(codigo || "").replace(/\D/g, "");
  if (!usuario || cod.length < 6) return null;
  const data = hoje || new Date().toISOString().slice(0, 10);
  return { usuarioId: usuario.id, igrejaId: usuario.igrejaId,
    nome: usuario.nome || "", email: String(usuario.email || "").toLowerCase(),
    tipo: usuario.tipo, permissoes: rotuloPermissoes(usuario),
    pastoralNivel: permissoesUsuario(usuario).pastoral,
    igrejaNome: igreja ? igreja.nome : "",
    codigo: cod, data, expiraEm: somarDiasISO(data, 1), status: "novo" };
}
function pedidoSenhaValido(pedido, codigo, hoje) {
  if (!pedido || pedido.status === "atendido") return false;
  const ref = hoje || new Date().toISOString().slice(0, 10);
  return String(codigo || "").replace(/\D/g, "") === String(pedido.codigo || "")
    && (!pedido.expiraEm || ref <= pedido.expiraEm);
}
function redefinirSenhaUsuario(usuario, novaSenha) {
  const senha = String(novaSenha || "");
  if (!usuario || senha.length < 6) return false;
  usuario.senha = senha;
  return true;
}
function camposFicha(membro, formatarData) {
  const f = (membro && membro.ficha) || {};
  const data = f.nascimento
    ? (formatarData ? formatarData(f.nascimento) : f.nascimento) : "";
  return [["Nome", (membro && membro.nome) || ""],
    ["Número de registro", (membro && membro.numeroRegistro) || ""],
    ["E-mail", (membro && membro.email) || ""],
    ["Acessos", membro ? rotuloPermissoes(membro) : ""],
    ["Nascimento", data], ["Telefone", f.telefone || ""],
    ["Endereço", f.endereco || ""], ["Congregação", f.congregacao || ""],
    ["Batismo", f.batismo || ""], ["Cargo", f.cargo || ""],
    ["Ministério", f.ministerio || ""], ["Estado civil", f.estadoCivil || ""],
    ["Como conheceu", f.comoConheceu || ""]];
}
function areaDoTipo(tipo, usuario) {
  if (tipo === "administrativo" && usuario && ehModeradorUsuario(usuario)) {
    return [...TELAS_COMUNIDADE];
  }
  return { financeiro: ["painel", "lancamentos", "relatorio", "patrimonio", "contas"],
           administrativo: ["acesso", "documentos", "membros", "patrimonio", ...TELAS_COMUNIDADE],
           membro: [...TELAS_COMUNIDADE] }[tipo] || [];
}
/* Aniversário: quem faz aniversário hoje (29/02 celebra em 28/02 fora de bissexto). */
function fazAniversario(nascimento, hojeISO) {
  if (!nascimento || !hojeISO) return false;
  const [, mesN, diaN] = nascimento.split("-").map(Number);
  const [ano, mes, dia] = hojeISO.split("-").map(Number);
  if (mesN === mes && diaN === dia) return true;
  const bissexto = (ano % 4 === 0 && ano % 100 !== 0) || ano % 400 === 0;
  return mesN === 2 && diaN === 29 && mes === 2 && dia === 28 && !bissexto;
}
function aniversariantesDoDia(usuarios, hojeISO) {
  return (usuarios || []).filter(u => u.ficha && fazAniversario(u.ficha.nascimento, hojeISO));
}
function aniversariantesDoMes(usuarios, mes) {
  return (usuarios || []).filter(u => u.ficha && u.ficha.nascimento
    && Number(u.ficha.nascimento.slice(5, 7)) === Number(mes))
    .sort((a, b) => a.ficha.nascimento.slice(8, 10).localeCompare(b.ficha.nascimento.slice(8, 10)));
}
/* Próximo encontro: culto semanal ou evento; evento hoje/amanhã ganha destaque. */
function proximoEncontro(cultos, eventos, agora) {
  const base = agora ? new Date(agora) : new Date();
  const candidatos = [];
  (cultos || []).forEach(culto => {
    const [hora, minuto] = String(culto.hora || "19:00").split(":").map(Number);
    for (let somar = 0; somar < 8; somar++) {
      const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + somar, hora, minuto || 0);
      if (d.getDay() === Number(culto.diaSemana) && d >= base) {
        candidatos.push({ tipo: "culto", titulo: culto.nome, quando: d,
          unidade: culto.unidade || "", endereco: culto.endereco || "",
          descricao: culto.descricao || "", id: culto.id });
        break;
      }
    }
  });
  (eventos || []).forEach(evento => {
    const [hora, minuto] = String(evento.hora || "19:00").split(":").map(Number);
    const [ano, mes, dia] = String(evento.data || "").split("-").map(Number);
    if (!ano) return;
    const d = new Date(ano, mes - 1, dia, hora, minuto || 0);
    if (d >= new Date(base.getFullYear(), base.getMonth(), base.getDate())) {
      candidatos.push({ tipo: "evento", titulo: evento.titulo, quando: d,
        unidade: evento.unidade || "", endereco: evento.endereco || "",
        descricao: evento.descricao || "", id: evento.id });
    }
  });
  candidatos.sort((a, b) => a.quando - b.quando);
  const hoje = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  const dias = d => Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - hoje) / 86400000);
  const eventoDestaque = candidatos.find(c => c.tipo === "evento" && dias(c.quando) <= 1);
  const escolhido = eventoDestaque || candidatos[0] || null;
  if (escolhido) {
    escolhido.dias = dias(escolhido.quando);
    escolhido.destaque = escolhido.dias <= 1;
    escolhido.quandoISO = escolhido.quando.getFullYear() + "-"
      + String(escolhido.quando.getMonth() + 1).padStart(2, "0") + "-"
      + String(escolhido.quando.getDate()).padStart(2, "0");
    escolhido.hora = String(escolhido.quando.getHours()).padStart(2, "0") + ":"
      + String(escolhido.quando.getMinutes()).padStart(2, "0");
  }
  return escolhido;
}
/* Cultos e eventos em um lugar só (Junio, 30/12/2026): antes havia dois
   campos na Pastoral, o texto livre "Cultos e encontros" (igreja.horarios)
   e as linhas "Cultos semanais" (igreja.cultos), além da tela de eventos.
   Agora a tela Cultos e eventos é a única: culto semanal e evento com
   data no mesmo formulário e na mesma lista, e o membro vê igual.
   O texto livre antigo é unido aos cultos sem apagar nada: linha com dia
   e hora vira culto semanal (se já existir igual, não duplica) e o que
   não der para converter fica como observação geral dos horários. */
const DIAS_SEMANA_CULTOS = ["Domingo", "Segunda", "Terça", "Quarta",
  "Quinta", "Sexta", "Sábado"];
function normalizarHoraCulto(valor) {
  const m = String(valor || "").trim().match(/^(\d{1,2})(?:[:h](\d{2})?)?h?$/i);
  if (!m) return "";
  const hora = Number(m[1]), minuto = Number(m[2] || 0);
  if (hora > 23 || minuto > 59) return "";
  return String(hora).padStart(2, "0") + ":" + String(minuto).padStart(2, "0");
}
function analisarLinhaHorario(linha) {
  const texto = String(linha || "").trim();
  if (!texto) return null;
  const simples = semAcento(texto);
  let dia = -1;
  DIAS_SEMANA_CULTOS.forEach((nomeDia, i) => {
    if (dia >= 0) return;
    if (new RegExp("\\b" + semAcento(nomeDia) + "(?:-feira)?\\b").test(simples)) dia = i;
  });
  if (dia < 0) return null;
  const mh = simples.match(/\b(\d{1,2})h(\d{2})\b|\b(\d{1,2}):(\d{2})\b|\b(\d{1,2})\s*h\b/);
  if (!mh) return null;
  const hora = normalizarHoraCulto((mh[1] || mh[3] || mh[5]) + ":"
    + (mh[2] || mh[4] || "00"));
  if (!hora) return null;
  const ehTrechoHorario = trecho => {
    const s = semAcento(trecho);
    return s.includes(semAcento(DIAS_SEMANA_CULTOS[dia])) && /\d/.test(s);
  };
  let nome = texto.split(/\s+[—–-]\s+|,\s+/)
    .filter(trecho => trecho.trim() && !ehTrechoHorario(trecho))
    .join(", ").trim();
  if (!nome) {
    nome = texto
      .replace(new RegExp("\\b" + DIAS_SEMANA_CULTOS[dia] + "(?:-feira)?\\b", "i"), " ")
      .replace(/\b\d{1,2}(?:[:h]\d{2})?\s*h?\b/i, " ")
      .replace(/\bàs\b/i, " ").replace(/\s+/g, " ")
      .replace(/^[\s,;:—–-]+|[\s,;:—–-]+$/g, "").trim();
  }
  return { nome: nome || "Culto", diaSemana: dia, hora };
}
function idCultoLivre(cultos, base) {
  let id = base, n = 2;
  while ((cultos || []).some(c => c.id === id)) id = base + "-" + (n++);
  return id;
}
function unificarHorariosIgreja(igreja) {
  if (!igreja) return igreja;
  igreja.cultos = Array.isArray(igreja.cultos) ? igreja.cultos : [];
  igreja.cultos.forEach((culto, i) => {
    culto.nome = culto.nome || "Culto";
    culto.hora = normalizarHoraCulto(culto.hora) || culto.hora || "19:00";
    if (!culto.id) culto.id = idCultoLivre(igreja.cultos,
      "culto-" + culto.diaSemana + "-" + culto.hora.replace(":", "") + "-" + (i + 1));
  });
  const observacoes = String(igreja.horariosObservacao || "")
    .split("\n").map(s => s.trim()).filter(Boolean);
  const unidadePadrao = (igreja.unidades && igreja.unidades[0]) || "Sede";
  const nomeLimpo = nome => semAcento(nome).replace(/\(exemplo\)/g, "").trim();
  String(igreja.horarios || "").split(/\n|;|·/)
    .map(s => s.trim()).filter(Boolean).forEach(linha => {
      const analisado = analisarLinhaHorario(linha);
      if (!analisado) {
        if (!observacoes.includes(linha)) observacoes.push(linha);
        return;
      }
      const jaTem = igreja.cultos.some(culto =>
        Number(culto.diaSemana) === analisado.diaSemana
        && normalizarHoraCulto(culto.hora) === analisado.hora
        && (analisado.nome === "Culto"
          || nomeLimpo(culto.nome) === nomeLimpo(analisado.nome)));
      if (!jaTem) igreja.cultos.push({
        id: idCultoLivre(igreja.cultos, "culto-horario-" + analisado.diaSemana
          + "-" + analisado.hora.replace(":", "")),
        nome: analisado.nome, diaSemana: analisado.diaSemana,
        hora: analisado.hora, unidade: unidadePadrao, endereco: "",
        descricao: "" });
    });
  igreja.horariosObservacao = observacoes.join("\n");
  /* O campo livre antigo foi unido acima; não fica segunda fonte. */
  igreja.horarios = "";
  return igreja;
}
function ordenarCultos(cultos) {
  return (cultos || []).slice().sort((a, b) =>
    Number(a.diaSemana) - Number(b.diaSemana)
    || String(a.hora).localeCompare(String(b.hora))
    || String(a.nome).localeCompare(String(b.nome), "pt-BR"));
}
function textoHorariosCultos(igreja) {
  if (!igreja) return "";
  const linhas = ordenarCultos(igreja.cultos).map(culto =>
    DIAS_SEMANA_CULTOS[Number(culto.diaSemana)] + " às " + culto.hora
    + " — " + culto.nome + (culto.unidade ? " · " + culto.unidade : ""));
  if (igreja.horariosObservacao) linhas.push(igreja.horariosObservacao);
  return linhas.join("\n");
}
function enderecoEncontro(igreja, unidade, endereco) {
  if (endereco) return endereco;
  const info = ((igreja && igreja.unidadesInfo) || {})[unidade] || {};
  return info.endereco || "";
}
function semAcento(texto) {
  return String(texto || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}
function buscar(termo, itens) {
  const palavras = semAcento(termo).split(/\s+/).filter(Boolean);
  if (!palavras.length) return [];
  return (itens || []).filter(item => {
    const texto = semAcento([item.titulo, item.texto, item.tela].join(" "));
    return palavras.every(p => texto.includes(p));
  });
}
function diasEntreISO(deISO, ateISO) {
  const [a1, m1, d1] = String(deISO || "").split("-").map(Number);
  const [a2, m2, d2] = String(ateISO || "").split("-").map(Number);
  if (!a1 || !a2) return null;
  return Math.round((Date.UTC(a2, m2 - 1, d2) - Date.UTC(a1, m1 - 1, d1)) / 86400000);
}
function somarDiasISO(dataISO, dias) {
  const [ano, mes, dia] = String(dataISO || "").split("-").map(Number);
  if (!ano || !mes || !dia) return "";
  const data = new Date(Date.UTC(ano, mes - 1, dia + Number(dias || 0)));
  return data.getUTCFullYear() + "-" + String(data.getUTCMonth() + 1).padStart(2, "0")
    + "-" + String(data.getUTCDate()).padStart(2, "0");
}
function vencimentoTeste7Dias(inicioISO) { return somarDiasISO(inicioISO, 7); }
function diasRestantesTeste(igreja, hoje) {
  if (!igreja || !igreja.planoTeste || !igreja.planoAte) return null;
  const ref = hoje || new Date().toISOString().slice(0, 10);
  return diasEntreISO(ref, igreja.planoAte);
}
/* Situação do plano da igreja: grátis, em dia, vencendo (até 7
   dias), atrasado (sem plano ou vencido) ou bloqueado por
   Desenvolvedor: Angel, K.. */
function situacaoPlano(igreja, hoje) {
  if (!igreja) return "atrasado";
  if (igreja.planoBloqueado) return "bloqueado";
  const ref = hoje || new Date().toISOString().slice(0, 10);
  if (ehPlanoGratis(igreja)) return "grátis";
  if (!igreja.plano || !igreja.planoAte || igreja.planoAte < ref) return "atrasado";
  return diasEntreISO(ref, igreja.planoAte) <= 7 ? "vencendo" : "em dia";
}
function planoAtivo(igreja, hoje) {
  const situacao = situacaoPlano(igreja, hoje);
  return situacao === "em dia" || situacao === "vencendo"
    || situacao === "grátis";
}
function acessoLiberado(usuario, igreja, hoje, area) {
  if (!usuario || !planoAtivo(igreja, hoje)) return false;
  /* Sem área pedida vale o tipo do login, como antes. Com área pedida,
     pastor (administrativo) entra nos três níveis pelo e-mail dele,
     sempre respeitando o plano da igreja. */
  const alvo = area || areasDoUsuario(usuario)[0];
  if (!areasDoUsuario(usuario).includes(alvo)) return false;
  return areasDoPlano(igreja).includes(alvo);
}
/* Por que a pessoa não entrou: bloqueado, atrasado, sem-acesso
   (a pessoa não tem aquela área) ou null. Grátis e completo
   liberam as três áreas para quem a igreja autorizou. */
function motivoBloqueio(usuario, igreja, hoje, area) {
  const situacao = situacaoPlano(igreja, hoje);
  if (situacao === "bloqueado") return "bloqueado";
  if (!planoAtivo(igreja, hoje)) return "atrasado";
  if (usuario && !acessoLiberado(usuario, igreja, hoje, area)) {
    return "sem-acesso";
  }
  return null;
}
/* Vencimento a partir do pagamento: mensal soma 1 mês e anual soma
   1 ano, sem passar do último dia do mês (31/01 vence 28/02;
   29/02 em ano bissexto vence 28/02 no ano seguinte). */
function vencimentoDoPlano(plano, pagamentoISO) {
  const [ano, mes, dia] = String(pagamentoISO || "").split("-").map(Number);
  if (!ano || !mes || !dia || !["mensal", "anual"].includes(plano)) return "";
  const meses = plano === "anual" ? 12 : 1;
  const totalMeses = (mes - 1) + meses;
  const anoAlvo = ano + Math.floor(totalMeses / 12);
  const mesAlvo = (totalMeses % 12) + 1;
  const ultimoDia = new Date(Date.UTC(anoAlvo, mesAlvo, 0)).getUTCDate();
  return anoAlvo + "-" + String(mesAlvo).padStart(2, "0") + "-"
    + String(Math.min(dia, ultimoDia)).padStart(2, "0");
}
/* Desenvolvedor: Angel, K. informa que a igreja pagou: registra plano, valor, pagamento e
   vencimento, e libera o acesso (tira o bloqueio manual). */
function marcarPago(igreja, dados, hoje) {
  /* Pago é sempre Plano completo mensal ou anual, na faixa de
     usuários com acesso informada; valor sugerido da faixa,
     editável pelo dono. Anual: pague 10 meses, ganhe 2. */
  igreja.planoTipo = "completo";
  igreja.plano = dados.plano === "anual" ? "anual" : "mensal";
  const usuarios = Number(dados.usuarios);
  igreja.planoUsuarios = Number.isInteger(usuarios) && usuarios > 0
    ? usuarios : (igreja.planoUsuarios || null);
  igreja.planoValor = dados.valor == null || dados.valor === "" ? null : Number(dados.valor);
  igreja.planoPagamentoEm = dados.pagamentoEm || null;
  igreja.planoAte = dados.vencimento
    || vencimentoDoPlano(igreja.plano, dados.pagamentoEm) || null;
  igreja.planoBloqueado = false;
  /* Marcar pago sai do grátis e remove os limites do grátis. No
     completo só fica o limite de episódios guardados da faixa, com
     a exceção manual de podcast preservada: dados.excecaoPodcast
     (número ou objeto) manda; sem ele, vale a exceção já concedida
     ou a exceção de podcast que a igreja tinha no grátis. */
  const excecaoAnterior = excecaoPodcastGuardado(igreja)
    || (ehPlanoGratis(igreja)
      && limitesGratis(igreja).podcastEpisodios > LIMITES_GRATIS.podcastEpisodios
      ? limitesGratis(igreja).podcastEpisodios : null);
  igreja.planoGratis = false;
  igreja.planoGratisLimites = null;
  igreja.planoLimitesExcecao = normalizarExcecaoPodcast(
    dados.excecaoPodcast !== undefined && dados.excecaoPodcast !== null
      ? dados.excecaoPodcast : excecaoAnterior,
    (faixaPodcastGuardado(igreja) || {}).base);
  igreja.planoTeste = false;
  igreja.planoTesteInicio = null;
  igreja.planoTesteDias = null;
  igreja.planoTesteAreas = [];
  if (igreja.solicitacaoTeste && igreja.solicitacaoTeste.status === "pendente") {
    igreja.solicitacaoTeste = { ...igreja.solicitacaoTeste, status: "convertida" };
  }
  return situacaoPlano(igreja, hoje);
}
function iniciarGratis(igreja, limites) {
  if (!igreja) return null;
  /* Exceção de podcast do completo entra nos limites do grátis
     quando o desenvolvedor não informa limites novos. */
  const excecaoPodcastAnterior = excecaoPodcastGuardado(igreja);
  igreja.planoTipo = "completo"; /* no banco, grátis é completo com a marca */
  igreja.plano = null;
  igreja.planoUsuarios = null;
  igreja.planoValor = null;
  igreja.planoPagamentoEm = null;
  igreja.planoAte = null;
  igreja.planoGratis = true;
  igreja.planoLimitesExcecao = {};
  igreja.planoGratisLimites = normalizarLimitesGratis(
    limites && typeof limites === "object" ? limites
      : excecaoPodcastAnterior
        ? { podcastEpisodios: excecaoPodcastAnterior } : limites);
  igreja.planoTeste = false;
  igreja.planoTesteInicio = null;
  igreja.planoTesteDias = null;
  igreja.planoTesteAreas = [];
  igreja.planoBloqueado = false;
  if (igreja.solicitacaoTeste
      && igreja.solicitacaoTeste.status === "pendente") {
    igreja.solicitacaoTeste = { ...igreja.solicitacaoTeste,
      status: "convertida" };
  }
  return situacaoPlano(igreja);
}
/* Nomes antigos do teste de 7 dias, mantidos só para converter
   dados guardados: qualquer um deles agora vira Plano Grátis. */
function iniciarTeste(igreja) { return iniciarGratis(igreja); }
function iniciarTeste7Dias(igreja) { return iniciarGratis(igreja); }
function solicitarTeste7Dias(igreja) { return iniciarGratis(igreja); }
function aprovarSolicitacaoTeste(igreja) { return iniciarGratis(igreja); }
function recusarSolicitacaoTeste() { return null; }
function bloquearIgreja(igreja) { igreja.planoBloqueado = true; return "bloqueado"; }
function liberarIgreja(igreja, hoje) {
  igreja.planoBloqueado = false;
  return situacaoPlano(igreja, hoje); // vencida continua atrasada
}
function normalizarContatoDesenvolvedor(dados, hoje) {
  const nome = String((dados && dados.nome) || "").trim();
  const telefone = String((dados && dados.telefone) || "").trim();
  const email = String((dados && dados.email) || "").trim().toLowerCase();
  const igreja = String((dados && dados.igreja) || "").trim();
  const cargo = String((dados && dados.cargo) || "").trim();
  const mensagem = String((dados && dados.mensagem) || "").trim();
  if (!nome || !igreja || !cargo || !mensagem
      || telefone.replace(/\D/g, "").length < 8
      || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return { nome, telefone, email, igreja, cargo, mensagem,
    data: hoje || new Date().toISOString().slice(0, 10), status: "novo" };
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
function gerarCSVLista(lancamentos) {
  const linhas = [["Data", "Tipo", "Categoria", "Valor", "Unidade", "Forma", "Nome", "Observação", "Exemplo"]];
  (lancamentos || []).slice().sort((a, b) => a.data.localeCompare(b.data)).forEach(l => {
    linhas.push([l.data.split("-").reverse().join("/"), l.tipo === "entrada" ? "Entrada" : "Saída",
      l.categoria, (Number(l.valor) || 0).toFixed(2).replace(".", ","), l.unidade, l.forma,
      l.nome || "", l.obs || "", l.exemplo ? "EXEMPLO" : ""]);
  });
  return "\ufeff" + linhas.map(l => l.map(escaparCSV).join(";")).join("\r\n");
}
function gerarCSV(lancamentos, mes) {
  return gerarCSVLista(doMes(lancamentos, mes));
}
/* Relatório do Suporte por período (Junio, 31/12/2026): atalhos como
   no aplicativo da Baluarte, período personalizado e filtros de
   unidade, tipo e categoria. Totais, lista, PDF e CSV usam a mesma
   lista filtrada. */
function periodoRelatorio(opcao, hoje, inicio, fim) {
  const ref = /^\d{4}-\d{2}-\d{2}$/.test(String(hoje || ""))
    ? hoje : new Date().toISOString().slice(0, 10);
  const [ano, mes, dia] = ref.split("-").map(Number);
  const iso = (a, m, d) => a + "-" + String(m).padStart(2, "0")
    + "-" + String(d).padStart(2, "0");
  const ultimoDia = (a, m) => new Date(Date.UTC(a, m, 0)).getUTCDate();
  if (opcao === "hoje") return { inicio: ref, fim: ref };
  if (opcao === "esta-semana") {
    const diaSemana = new Date(Date.UTC(ano, mes - 1, dia)).getUTCDay();
    const segunda = somarDiasISO(ref, -((diaSemana + 6) % 7));
    return { inicio: segunda, fim: somarDiasISO(segunda, 6) };
  }
  if (opcao === "mes-passado") {
    const anterior = new Date(Date.UTC(ano, mes - 2, 1));
    const a = anterior.getUTCFullYear(), m = anterior.getUTCMonth() + 1;
    return { inicio: iso(a, m, 1), fim: iso(a, m, ultimoDia(a, m)) };
  }
  if (opcao === "ultimos-30-dias") {
    return { inicio: somarDiasISO(ref, -29), fim: ref };
  }
  if (opcao === "este-ano") return { inicio: iso(ano, 1, 1), fim: iso(ano, 12, 31) };
  if (opcao === "personalizado") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(inicio || ""))
        || !/^\d{4}-\d{2}-\d{2}$/.test(String(fim || ""))
        || inicio > fim) return null;
    return { inicio, fim };
  }
  return { inicio: iso(ano, mes, 1), fim: iso(ano, mes, ultimoDia(ano, mes)) };
}
function filtrarLancamentosRelatorio(lancamentos, filtros) {
  const f = filtros || {};
  if (!f.inicio || !f.fim || f.inicio > f.fim) return [];
  return (lancamentos || []).filter(l =>
    l.data >= f.inicio && l.data <= f.fim
    && (!f.tipo || l.tipo === f.tipo)
    && (!f.unidade || l.unidade === f.unidade)
    && (!f.categoria || l.categoria === f.categoria));
}
function porCategoriaPeriodo(lancamentos, tipo) {
  const mapa = {};
  (lancamentos || []).filter(l => l.tipo === tipo)
    .forEach(l => { mapa[l.categoria] = (mapa[l.categoria] || 0) + (Number(l.valor) || 0); });
  return Object.entries(mapa).map(([categoria, valor]) => ({ categoria, valor }))
    .sort((a, b) => b.valor - a.valor);
}
function porUnidadePeriodo(lancamentos, unidades) {
  const nomes = [...new Set([...(unidades || []),
    ...(lancamentos || []).map(l => l.unidade)])];
  return nomes.map(unidade => {
    const lista = (lancamentos || []).filter(l => l.unidade === unidade);
    const entradas = somar(lista, "entrada"), saidas = somar(lista, "saida");
    return { unidade, entradas, saidas, saldo: entradas - saidas };
  });
}
/* Podcast: episódios publicados, um em destaque como episódio da semana. */
function ordenarEpisodios(episodios) {
  return (episodios || []).slice().sort((a, b) =>
    String(b.data || "").localeCompare(String(a.data || ""))
    || String(b.criadoEm || "").localeCompare(String(a.criadoEm || "")));
}
function episodiosPublicados(igreja) {
  return ordenarEpisodios((igreja && igreja.podcasts || []).filter(e => e.publicado !== false));
}
function episodioDaSemana(igreja) {
  const publicados = episodiosPublicados(igreja);
  return publicados.find(e => e.semana) || publicados[0] || null;
}
function episodiosAnteriores(igreja) {
  const semana = episodioDaSemana(igreja);
  return episodiosPublicados(igreja).filter(e => !semana || e.id !== semana.id);
}
function marcarEpisodioDaSemana(igreja, episodioId) {
  (igreja.podcasts || []).forEach(e => { e.semana = e.id === episodioId; });
  return episodioDaSemana(igreja);
}
/* Mídias reais da igreja de exemplo (Junio, 30/12/2026): dois
   áudios e um vídeo com som, publicados junto do aplicativo. */
const PODCAST_EXEMPLO_SEMANA = {
  id: "podcast-exemplo-semana", tipoMidia: "audio",
  titulo: "Êxodo significa saída (EXEMPLO)",
  descricao: "Graça e Paz! Êxodo significa saída: Deus tem uma palavra "
    + "de saída para a sua vida, para sair da dor e da situação "
    + "problemática. Áudio real enviado para a demonstração. (EXEMPLO)",
  audioUrl: "podcast-exemplo-1.mp3", videoUrl: "",
  arquivoNome: "podcast-exemplo-1.mp3"
};
const PODCAST_EXEMPLO_ANTERIOR = {
  id: "podcast-exemplo-anterior", tipoMidia: "audio",
  titulo: "Gratidão pelo aniversário da igreja (EXEMPLO)",
  descricao: "Graça e Paz! Uma palavra de gratidão pelo aniversário "
    + "da igreja, em devocional de teste mostrando a funcionalidade "
    + "do podcast. Áudio real enviado para a demonstração. (EXEMPLO)",
  audioUrl: "podcast-exemplo-2.mp3", videoUrl: "",
  arquivoNome: "podcast-exemplo-2.mp3"
};
const PODCAST_EXEMPLO_VIDEO = {
  id: "podcast-exemplo-antigo", tipoMidia: "video",
  titulo: "Exemplo aos fiéis (EXEMPLO)",
  descricao: "Palavra em 1 Timóteo 4:12-15: ninguém despreze a tua "
    + "mocidade; sê o exemplo dos fiéis na palavra, no trato, no amor, "
    + "no espírito, na fé e na pureza. Vídeo real enviado para a "
    + "demonstração, para assistir aqui dentro do aplicativo. (EXEMPLO)",
  audioUrl: "", videoUrl: "podcast-exemplo-3.mp4",
  arquivoNome: "podcast-exemplo-3.mp4"
};
function ehAudioDemoGerado(episodio) {
  return !!episodio && (episodio.arquivoNome === "episodio-exemplo.wav"
    || String(episodio.audioUrl || "").startsWith("data:audio/wav"));
}
/* Episódio pode ser áudio ou vídeo (Junio, 30/12/2026): arquivo do
   aparelho, link direto MP4/WebM ou YouTube incorporado. */
function youtubeIdPodcast(url) {
  const texto = String(url || "").trim();
  const padroes = [
    /(?:youtube\.com\/(?:watch\?[^#]*\bv=|shorts\/|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/,
    /youtube-nocookie\.com\/embed\/([A-Za-z0-9_-]{6,})/
  ];
  for (const padrao of padroes) {
    const achou = texto.match(padrao);
    if (achou) return achou[1];
  }
  return "";
}
function urlIncorporadaYouTube(url) {
  const id = youtubeIdPodcast(url);
  return id ? "https://www.youtube-nocookie.com/embed/" + id + "?rel=0" : "";
}
function classificarLinkPodcast(link) {
  const texto = String(link || "").trim();
  if (youtubeIdPodcast(texto)) return { tipoMidia: "video", youtube: true };
  if (/\.(mp4|webm|mov)(\?|#|$)/i.test(texto)) {
    return { tipoMidia: "video", youtube: false };
  }
  if (/\.(mp3|m4a|wav|ogg|opus)(\?|#|$)/i.test(texto)) {
    return { tipoMidia: "audio", youtube: false };
  }
  return { tipoMidia: "", youtube: false };
}
function tipoMidiaEpisodio(episodio) {
  if (!episodio) return "audio";
  if (episodio.tipoMidia === "video" || episodio.tipoMidia === "audio") {
    return episodio.tipoMidia;
  }
  if (episodio.videoUrl || episodio.videoCaminho || episodio.videoId) return "video";
  const link = classificarLinkPodcast(episodio.audioUrl || "");
  if (link.tipoMidia) return link.tipoMidia;
  if (/\.(mp4|webm|mov)$/i.test(episodio.arquivoNome || "")) return "video";
  return "audio";
}
function episodioGuardado(episodio) {
  return !!(episodio && (episodio.audioId || episodio.audioCaminho
    || episodio.videoId || episodio.videoCaminho));
}
/* Migra a demo já semeada neste aparelho: só troca o episódio de
   exemplo quando ele ainda está com o áudio gerado de demonstração
   (ou sem mídia, nas versões antigas). Mídia que o visitante colocou,
   episódio que ele trocou de semana e os outros episódios ficam
   exatamente como estão. */
function migrarPodcastExemplo(igreja, modelo) {
  if (!igreja || (igreja.id && igreja.id !== "igreja-exemplo")) return false;
  const episodio = (igreja.podcasts || []).find(e => e.id === modelo.id);
  if (!episodio || episodioGuardado(episodio)) return false;
  const semMidia = !episodio.audioUrl && !episodio.videoUrl
    && (!episodio.arquivoNome || episodio.arquivoNome === "episodio-exemplo.wav");
  if (!ehAudioDemoGerado(episodio) && !semMidia) return false;
  episodio.titulo = modelo.titulo;
  episodio.descricao = modelo.descricao;
  episodio.tipoMidia = modelo.tipoMidia;
  episodio.audioUrl = modelo.audioUrl || "";
  episodio.videoUrl = modelo.videoUrl || "";
  episodio.audioId = ""; episodio.videoId = "";
  episodio.arquivoNome = modelo.arquivoNome || "";
  episodio.exemplo = true;
  return true;
}
function migrarPodcastExemploSemana(igreja) {
  return migrarPodcastExemplo(igreja, PODCAST_EXEMPLO_SEMANA);
}
function migrarPodcastExemploAnterior(igreja) {
  return migrarPodcastExemplo(igreja, PODCAST_EXEMPLO_ANTERIOR);
}
function migrarPodcastExemploVideo(igreja) {
  return migrarPodcastExemplo(igreja, PODCAST_EXEMPLO_VIDEO);
}
/* Documentos da igreja (Junio, 29/12/2026): sessão só da Pastoral,
   com modelos editáveis para certificados, atas, instrumento, cartas,
   declarações, ofício e convite oficial. Texto curto e direto, sem
   travessão. Nenhum dado de pessoa real vem preenchido no modelo. */
const MESES_DOCUMENTO = ["janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
function dataDocumentoExtenso(iso) {
  const [ano, mes, dia] = String(iso || "").split("-").map(Number);
  if (!ano || !mes || !dia || !MESES_DOCUMENTO[mes - 1]) return "";
  return dia + " de " + MESES_DOCUMENTO[mes - 1] + " de " + ano;
}
function dataDocumentoBR(iso) {
  return iso ? String(iso).split("-").reverse().join("/") : "";
}
const campoDoc = (chave, rotulo, tipo, obrigatorio, placeholder, opcoes) => ({
  chave, rotulo, tipo: tipo || "text", obrigatorio: !!obrigatorio,
  placeholder: placeholder || "", opcoes: opcoes || null
});
const campoIgrejaDoc = () => campoDoc("igreja", "Nome da igreja", "text", true, "Nome completo da igreja");
const campoCidadeDoc = () => campoDoc("cidade", "Cidade e UF", "text", true, "Ex.: Belo Horizonte/MG");
const campoEmissaoDoc = () => campoDoc("dataEmissao", "Data de emissão", "date", true);
const campoPastorDoc = () => campoDoc("pastor", "Pastor responsável", "text", true, "Nome do pastor");
const campoSecretariaDoc = () => campoDoc("secretaria", "Secretaria (opcional)", "text", false, "Nome de quem assina pela secretaria");
/* Número de registro (Junio, 30/12/2026): automático e travado.
   Ninguém digita nem altera, nem membro, nem Pastoral, nem
   desenvolvedor: o documento puxa do cadastro pelo nome. */
const campoRegistroDoc = () => ({ ...campoDoc("numeroRegistro",
  "Número de registro 🔒 automático, não editável", "text", false,
  "Preenchido pelo cadastro ao digitar o nome"), travado: true });
const trechoRegistroDoc = dados => trechoDoc(valorDoc(dados, "numeroRegistro"),
  " Número de registro: " + valorDoc(dados, "numeroRegistro") + ".");
const valorDoc = (dados, chave, alternativa) =>
  String((dados && dados[chave]) || "").trim() || alternativa || "";
const dataDoc = (dados, chave, alternativa) =>
  dataDocumentoExtenso(valorDoc(dados, chave)) || alternativa || "";
const trechoDoc = (condicao, texto) => condicao ? texto : "";
function cabecalhoDoc(dados, titulo) {
  return [valorDoc(dados, "igreja", "[nome da igreja]").toUpperCase(),
    titulo.toUpperCase(), ""];
}
function fechoDoc(dados, assinaturas) {
  const cidade = valorDoc(dados, "cidade", "[cidade/UF]");
  const data = dataDoc(dados, "dataEmissao", "[data de emissão]");
  const linhas = ["", cidade + ", " + data + ".", ""];
  (assinaturas || []).filter(Boolean).forEach((assinatura, indice) => {
    if (indice) linhas.push("");
    linhas.push("________________________________________");
    linhas.push(assinatura.nome || "[assinatura]");
    if (assinatura.cargo) linhas.push(assinatura.cargo);
  });
  return linhas;
}
const assinaturaPastorDoc = dados => ({
  nome: valorDoc(dados, "pastor", "[pastor responsável]"),
  cargo: valorDoc(dados, "cargoPastor", "Pastor responsável")
});
const assinaturaSecretariaDoc = dados => valorDoc(dados, "secretaria")
  ? { nome: valorDoc(dados, "secretaria"), cargo: "Secretaria" } : null;

const MODELOS_DOCUMENTO = [
  {
    id: "certificado-batismo", titulo: "Certificado de batismo",
    descricao: "Para entregar a quem foi batizado nas águas.",
    referencia: "nome",
    campos: [
      campoDoc("nome", "Nome de quem foi batizado", "text", true, "Nome completo"),
      campoDoc("nascimento", "Data de nascimento (opcional)", "date"),
      campoDoc("dataBatismo", "Data do batismo", "date", true),
      campoDoc("localBatismo", "Local do batismo", "text", false, "Ex.: templo da igreja"),
      campoDoc("versiculo", "Versículo (opcional)", "text", false, "Ex.: Marcos 16:16"),
      campoIgrejaDoc(), campoCidadeDoc(), campoEmissaoDoc(), campoPastorDoc(),
      campoDoc("cargoPastor", "Cargo do pastor", "text", false, "Ex.: Pastor presidente"),
      campoSecretariaDoc()
    ],
    gerar(dados) {
      const nome = valorDoc(dados, "nome", "[nome]");
      const igreja = valorDoc(dados, "igreja", "[nome da igreja]");
      const nascimento = dataDoc(dados, "nascimento");
      const local = valorDoc(dados, "localBatismo");
      return [...cabecalhoDoc(dados, "Certificado de batismo"),
        "Certificamos que " + nome
          + trechoDoc(nascimento, ", nascido(a) em " + nascimento + ",")
          + " foi batizado(a) nas águas em "
          + dataDoc(dados, "dataBatismo", "[data do batismo]")
          + trechoDoc(local, ", em " + local)
          + ", em nome do Pai, do Filho e do Espírito Santo, na " + igreja + ".",
        "",
        "Recebemos esta vida com alegria na comunhão da igreja e oramos para que permaneça firme na fé, na Palavra e no serviço ao Senhor.",
        trechoDoc(valorDoc(dados, "versiculo"), "\n" + valorDoc(dados, "versiculo")),
        ...fechoDoc(dados, [assinaturaPastorDoc(dados), assinaturaSecretariaDoc(dados)])];
    }
  },
  {
    id: "certificado-membro", titulo: "Certificado de membro",
    descricao: "Para comprovar a recepção de uma pessoa como membro da igreja.",
    referencia: "nome",
    campos: [
      campoDoc("nome", "Nome do membro", "text", true, "Nome completo"),
      campoRegistroDoc(),
      campoDoc("dataAdmissao", "Data de admissão", "date", true),
      campoDoc("formaAdmissao", "Forma de admissão", "select", true, "", ["Batismo", "Transferência", "Profissão de fé", "Aclamação", "Reconciliação"]),
      campoDoc("congregacao", "Congregação ou unidade (opcional)", "text", false, "Ex.: Sede"),
      campoIgrejaDoc(), campoCidadeDoc(), campoEmissaoDoc(), campoPastorDoc(),
      campoDoc("cargoPastor", "Cargo do pastor", "text", false, "Ex.: Pastor presidente"),
      campoSecretariaDoc()
    ],
    gerar(dados) {
      const nome = valorDoc(dados, "nome", "[nome]");
      const igreja = valorDoc(dados, "igreja", "[nome da igreja]");
      const congregacao = valorDoc(dados, "congregacao");
      return [...cabecalhoDoc(dados, "Certificado de membro"),
        "Certificamos que " + nome + " foi recebido(a) como membro da " + igreja
          + trechoDoc(congregacao, ", congregação " + congregacao)
          + ", em " + dataDoc(dados, "dataAdmissao", "[data de admissão]")
          + ", por " + valorDoc(dados, "formaAdmissao", "[forma de admissão]").toLowerCase() + "."
          + trechoRegistroDoc(dados),
        "",
        "Que o Senhor fortaleça esta vida na comunhão, na santidade e no serviço à igreja.",
        ...fechoDoc(dados, [assinaturaPastorDoc(dados), assinaturaSecretariaDoc(dados)])];
    }
  },
  {
    id: "certificado-apresentacao-crianca", titulo: "Certificado de apresentação de criança",
    descricao: "Para a apresentação e consagração de criança diante da igreja.",
    referencia: "nome",
    campos: [
      campoDoc("nome", "Nome da criança", "text", true, "Nome completo da criança"),
      campoDoc("nascimento", "Data de nascimento (opcional)", "date"),
      campoDoc("pai", "Nome do pai (opcional)", "text", false, "Nome do pai"),
      campoDoc("mae", "Nome da mãe (opcional)", "text", false, "Nome da mãe"),
      campoDoc("dataApresentacao", "Data da apresentação", "date", true),
      campoDoc("versiculo", "Versículo (opcional)", "text", false, "Ex.: Lucas 2:22"),
      campoIgrejaDoc(), campoCidadeDoc(), campoEmissaoDoc(), campoPastorDoc(),
      campoDoc("cargoPastor", "Cargo do pastor", "text", false, "Ex.: Pastor presidente"),
      campoSecretariaDoc()
    ],
    gerar(dados) {
      const nome = valorDoc(dados, "nome", "[nome da criança]");
      const igreja = valorDoc(dados, "igreja", "[nome da igreja]");
      const nascimento = dataDoc(dados, "nascimento");
      const pai = valorDoc(dados, "pai"), mae = valorDoc(dados, "mae");
      const pais = pai && mae ? pai + " e " + mae : pai || mae;
      return [...cabecalhoDoc(dados, "Certificado de apresentação de criança"),
        "Certificamos que " + nome
          + trechoDoc(nascimento, ", nascido(a) em " + nascimento)
          + trechoDoc(pais, ", filho(a) de " + pais + ",")
          + trechoDoc(nascimento && !pais, ",")
          + " foi apresentado(a) e consagrado(a) ao Senhor em "
          + dataDoc(dados, "dataApresentacao", "[data da apresentação]")
          + ", na " + igreja + ".",
        "",
        "A igreja orou por esta criança e por sua família, pedindo a bênção, a proteção e a direção de Deus em cada etapa da vida.",
        trechoDoc(valorDoc(dados, "versiculo"), "\n" + valorDoc(dados, "versiculo")),
        ...fechoDoc(dados, [assinaturaPastorDoc(dados), assinaturaSecretariaDoc(dados)])];
    }
  },
  {
    id: "ata-reuniao", titulo: "Ata de reunião",
    descricao: "Para registrar reunião de liderança, ministério ou diretoria.",
    referencia: "numeroAta",
    campos: [
      campoDoc("numeroAta", "Número da ata (opcional)", "text", false, "Ex.: 01/2026"),
      campoDoc("dataReuniao", "Data da reunião", "date", true),
      campoDoc("horaInicio", "Hora de início", "time", false),
      campoDoc("horaFim", "Hora de encerramento (opcional)", "time"),
      campoDoc("local", "Local", "text", false, "Ex.: sala da secretaria"),
      campoDoc("presidente", "Presidente da reunião", "text", true, "Nome de quem presidiu"),
      campoDoc("secretario", "Secretário(a) da reunião", "text", true, "Nome de quem lavrou a ata"),
      campoDoc("presentes", "Presentes", "textarea", false, "Um nome por linha"),
      campoDoc("pauta", "Pauta", "textarea", true, "Assuntos tratados, um por linha"),
      campoDoc("deliberacoes", "Deliberações e decisões", "textarea", true, "O que foi decidido, um item por linha"),
      campoIgrejaDoc(), campoCidadeDoc(), campoEmissaoDoc(), campoPastorDoc()
    ],
    gerar(dados) {
      const numero = valorDoc(dados, "numeroAta");
      const igreja = valorDoc(dados, "igreja", "[nome da igreja]");
      const hora = valorDoc(dados, "horaInicio");
      const local = valorDoc(dados, "local");
      return [...cabecalhoDoc(dados, "Ata de reunião" + trechoDoc(numero, " nº " + numero)),
        "Aos " + dataDoc(dados, "dataReuniao", "[data da reunião]")
          + trechoDoc(hora, ", às " + hora)
          + trechoDoc(local, ", em " + local)
          + ", reuniu-se a liderança da " + igreja
          + ", sob a presidência de " + valorDoc(dados, "presidente", "[presidente]")
          + ", com a secretaria de " + valorDoc(dados, "secretario", "[secretário(a)]") + ".",
        trechoDoc(valorDoc(dados, "presentes"), "\nPresentes:\n" + valorDoc(dados, "presentes")),
        "",
        "Pauta:",
        valorDoc(dados, "pauta", "[pauta]"),
        "",
        "Deliberações e decisões:",
        valorDoc(dados, "deliberacoes", "[deliberações]"),
        "",
        "Nada mais havendo a tratar, a reunião foi encerrada"
          + trechoDoc(valorDoc(dados, "horaFim"), " às " + valorDoc(dados, "horaFim"))
          + ", com oração. Eu, " + valorDoc(dados, "secretario", "[secretário(a)]")
          + ", lavrei a presente ata, que segue assinada.",
        ...fechoDoc(dados, [
          { nome: valorDoc(dados, "presidente", "[presidente]"), cargo: "Presidente da reunião" },
          { nome: valorDoc(dados, "secretario", "[secretário(a)]"), cargo: "Secretário(a) da reunião" },
          assinaturaPastorDoc(dados)])];
    }
  },
  {
    id: "ata-assembleia", titulo: "Ata de assembleia",
    descricao: "Para assembleia ordinária ou extraordinária da igreja.",
    referencia: "numeroAta",
    campos: [
      campoDoc("numeroAta", "Número da ata (opcional)", "text", false, "Ex.: 01/2026"),
      campoDoc("tipoAssembleia", "Tipo de assembleia", "select", true, "", ["Ordinária", "Extraordinária"]),
      campoDoc("dataAssembleia", "Data da assembleia", "date", true),
      campoDoc("horaInicio", "Hora de início", "time", false),
      campoDoc("horaFim", "Hora de encerramento (opcional)", "time"),
      campoDoc("local", "Local", "text", false, "Ex.: templo da igreja"),
      campoDoc("presidente", "Presidente da assembleia", "text", true, "Nome de quem presidiu"),
      campoDoc("secretario", "Secretário(a) da assembleia", "text", true, "Nome de quem lavrou a ata"),
      campoDoc("quorum", "Quórum e presença (opcional)", "text", false, "Ex.: 42 membros presentes"),
      campoDoc("presentes", "Presentes (opcional)", "textarea", false, "Um nome por linha, ou remeta à lista de presença"),
      campoDoc("pauta", "Pauta e ordem do dia", "textarea", true, "Assuntos tratados, um por linha"),
      campoDoc("deliberacoes", "Deliberações, votações e resultados", "textarea", true, "Decisões e resultados, um item por linha"),
      campoIgrejaDoc(), campoCidadeDoc(), campoEmissaoDoc(), campoPastorDoc()
    ],
    gerar(dados) {
      const numero = valorDoc(dados, "numeroAta");
      const igreja = valorDoc(dados, "igreja", "[nome da igreja]");
      const tipo = valorDoc(dados, "tipoAssembleia", "[tipo]").toLowerCase();
      const hora = valorDoc(dados, "horaInicio");
      const local = valorDoc(dados, "local");
      return [...cabecalhoDoc(dados, "Ata de assembleia " + tipo + trechoDoc(numero, " nº " + numero)),
        "Aos " + dataDoc(dados, "dataAssembleia", "[data da assembleia]")
          + trechoDoc(hora, ", às " + hora)
          + trechoDoc(local, ", em " + local)
          + ", reuniu-se em assembleia " + tipo + " a " + igreja
          + ", sob a presidência de " + valorDoc(dados, "presidente", "[presidente]")
          + ", com a secretaria de " + valorDoc(dados, "secretario", "[secretário(a)]") + ".",
        trechoDoc(valorDoc(dados, "quorum"), "\nPresença e quórum: " + valorDoc(dados, "quorum") + "."),
        trechoDoc(valorDoc(dados, "presentes"), "\nPresentes:\n" + valorDoc(dados, "presentes")),
        "",
        "Pauta e ordem do dia:",
        valorDoc(dados, "pauta", "[pauta]"),
        "",
        "Deliberações, votações e resultados:",
        valorDoc(dados, "deliberacoes", "[deliberações]"),
        "",
        "Nada mais havendo a tratar, a assembleia foi encerrada"
          + trechoDoc(valorDoc(dados, "horaFim"), " às " + valorDoc(dados, "horaFim"))
          + ", com oração. Eu, " + valorDoc(dados, "secretario", "[secretário(a)]")
          + ", lavrei a presente ata, que segue assinada.",
        ...fechoDoc(dados, [
          { nome: valorDoc(dados, "presidente", "[presidente]"), cargo: "Presidente da assembleia" },
          { nome: valorDoc(dados, "secretario", "[secretário(a)]"), cargo: "Secretário(a) da assembleia" },
          assinaturaPastorDoc(dados)])];
    }
  },
  {
    id: "instrumento-nomeacao-posse", titulo: "Instrumento de nomeação ou posse",
    descricao: "Para nomear ou dar posse a líder, obreiro ou responsável por área.",
    referencia: "nome",
    campos: [
      campoDoc("nome", "Nome da pessoa", "text", true, "Nome completo"),
      campoDoc("cargo", "Cargo ou função", "text", true, "Ex.: líder do ministério de louvor"),
      campoDoc("area", "Área, ministério ou congregação (opcional)", "text", false, "Ex.: Sede"),
      campoDoc("dataInicio", "Data de início ou posse", "date", true),
      campoDoc("periodo", "Período ou validade (opcional)", "text", false, "Ex.: 1 ano, renovável"),
      campoDoc("atribuicoes", "Atribuições (opcional)", "textarea", false, "Responsabilidades da função, uma por linha"),
      campoIgrejaDoc(), campoCidadeDoc(), campoEmissaoDoc(), campoPastorDoc(),
      campoDoc("cargoPastor", "Cargo do pastor", "text", false, "Ex.: Pastor presidente"),
      campoSecretariaDoc()
    ],
    gerar(dados) {
      const nome = valorDoc(dados, "nome", "[nome]");
      const igreja = valorDoc(dados, "igreja", "[nome da igreja]");
      const area = valorDoc(dados, "area");
      const periodo = valorDoc(dados, "periodo");
      return [...cabecalhoDoc(dados, "Instrumento de nomeação e posse"),
        "Pelo presente instrumento, a " + igreja + " nomeia e dá posse a " + nome
          + " na função de " + valorDoc(dados, "cargo", "[cargo ou função]")
          + trechoDoc(area, ", na área de " + area)
          + ", a partir de " + dataDoc(dados, "dataInicio", "[data de início]")
          + trechoDoc(periodo, ", pelo período de " + periodo) + ".",
        trechoDoc(valorDoc(dados, "atribuicoes"), "\nAtribuições:\n" + valorDoc(dados, "atribuicoes")),
        "",
        "A pessoa nomeada assume o compromisso de servir com fidelidade, zelo e submissão à Palavra de Deus e à liderança da igreja.",
        ...fechoDoc(dados, [assinaturaPastorDoc(dados),
          { nome, cargo: valorDoc(dados, "cargo", "[cargo ou função]") },
          assinaturaSecretariaDoc(dados)])];
    }
  },
  {
    id: "carta-recomendacao", titulo: "Carta de recomendação",
    descricao: "Para recomendar uma pessoa a outra igreja ou instituição.",
    referencia: "nome",
    campos: [
      campoDoc("nome", "Nome da pessoa recomendada", "text", true, "Nome completo"),
      campoRegistroDoc(),
      campoDoc("destinatario", "Destinatário", "text", false, "Ex.: à igreja ou instituição de destino"),
      campoDoc("tempoMembro", "Tempo de membro ou serviço (opcional)", "text", false, "Ex.: membro desde 2020"),
      campoDoc("qualidades", "Testemunho e qualidades", "textarea", true, "Caráter, serviço e dons observados"),
      campoDoc("motivo", "Motivo da recomendação (opcional)", "textarea", false, "Para que a carta será usada"),
      campoIgrejaDoc(), campoCidadeDoc(), campoEmissaoDoc(), campoPastorDoc(),
      campoDoc("cargoPastor", "Cargo do pastor", "text", false, "Ex.: Pastor presidente"),
      campoSecretariaDoc()
    ],
    gerar(dados) {
      const nome = valorDoc(dados, "nome", "[nome]");
      const igreja = valorDoc(dados, "igreja", "[nome da igreja]");
      const destinatario = valorDoc(dados, "destinatario");
      const tempo = valorDoc(dados, "tempoMembro");
      return [...cabecalhoDoc(dados, "Carta de recomendação"),
        trechoDoc(destinatario, destinatario + "\n"),
        "Graça e Paz!",
        "",
        "Apresentamos e recomendamos " + nome
          + trechoRegistroDoc(dados)
          + trechoDoc(tempo, ", " + tempo)
          + ", da " + igreja + ".",
        "",
        valorDoc(dados, "qualidades", "[testemunho e qualidades]"),
        trechoDoc(valorDoc(dados, "motivo"), "\n" + valorDoc(dados, "motivo")),
        "",
        "Pedimos que esta vida seja recebida com amor e confiança. Estamos à disposição para qualquer esclarecimento.",
        ...fechoDoc(dados, [assinaturaPastorDoc(dados), assinaturaSecretariaDoc(dados)])];
    }
  },
  {
    id: "carta-transferencia", titulo: "Carta de transferência",
    descricao: "Para transferir um membro para outra igreja.",
    referencia: "nome",
    campos: [
      campoDoc("nome", "Nome do membro", "text", true, "Nome completo"),
      campoRegistroDoc(),
      campoDoc("igrejaDestino", "Igreja de destino", "text", true, "Nome da igreja que vai receber"),
      campoDoc("cidadeDestino", "Cidade da igreja de destino (opcional)", "text", false, "Ex.: Belo Horizonte/MG"),
      campoDoc("dataAdmissao", "Membro desde (opcional)", "date"),
      campoDoc("situacao", "Situação do membro", "select", true, "", ["Em comunhão", "Em comunhão e em atividade", "Com observações abaixo"]),
      campoDoc("observacoes", "Observações (opcional)", "textarea", false, "Ministério exercido ou outra informação útil"),
      campoIgrejaDoc(), campoCidadeDoc(), campoEmissaoDoc(), campoPastorDoc(),
      campoDoc("cargoPastor", "Cargo do pastor", "text", false, "Ex.: Pastor presidente"),
      campoSecretariaDoc()
    ],
    gerar(dados) {
      const nome = valorDoc(dados, "nome", "[nome]");
      const igreja = valorDoc(dados, "igreja", "[nome da igreja]");
      const destino = valorDoc(dados, "igrejaDestino", "[igreja de destino]");
      const cidadeDestino = valorDoc(dados, "cidadeDestino");
      const desde = dataDoc(dados, "dataAdmissao");
      return [...cabecalhoDoc(dados, "Carta de transferência"),
        "À " + destino + trechoDoc(cidadeDestino, ", " + cidadeDestino) + ".",
        "",
        "Graça e Paz!",
        "",
        "Transferimos para essa igreja o(a) irmão(ã) " + nome
          + trechoRegistroDoc(dados)
          + trechoDoc(desde, ", membro da " + igreja + " desde " + desde)
          + ", atualmente " + valorDoc(dados, "situacao", "[situação]").toLowerCase() + ".",
        trechoDoc(valorDoc(dados, "observacoes"), "\n" + valorDoc(dados, "observacoes")),
        "",
        "Pedimos que seja recebido(a) com amor, cuidado pastoral e oportunidade de servir. Que Deus abençoe essa nova etapa.",
        ...fechoDoc(dados, [assinaturaPastorDoc(dados), assinaturaSecretariaDoc(dados)])];
    }
  },
  {
    id: "declaracao-membro", titulo: "Declaração de membro",
    descricao: "Para declarar que uma pessoa é membro da igreja.",
    referencia: "nome",
    campos: [
      campoDoc("nome", "Nome do membro", "text", true, "Nome completo"),
      campoRegistroDoc(),
      campoDoc("dataAdmissao", "Membro desde (opcional)", "date"),
      campoDoc("congregacao", "Congregação ou unidade (opcional)", "text", false, "Ex.: Sede"),
      campoDoc("situacao", "Situação", "select", true, "", ["Membro ativo", "Membro em comunhão", "Membro em atividade"]),
      campoDoc("finalidade", "Finalidade (opcional)", "text", false, "Ex.: comprovação junto a instituição"),
      campoIgrejaDoc(), campoCidadeDoc(), campoEmissaoDoc(), campoPastorDoc(),
      campoDoc("cargoPastor", "Cargo do pastor", "text", false, "Ex.: Pastor presidente"),
      campoSecretariaDoc()
    ],
    gerar(dados) {
      const nome = valorDoc(dados, "nome", "[nome]");
      const igreja = valorDoc(dados, "igreja", "[nome da igreja]");
      const desde = dataDoc(dados, "dataAdmissao");
      const congregacao = valorDoc(dados, "congregacao");
      const finalidade = valorDoc(dados, "finalidade");
      return [...cabecalhoDoc(dados, "Declaração de membro"),
        "Declaramos, para os devidos fins"
          + trechoDoc(finalidade, " de " + finalidade)
          + ", que " + nome + " é "
          + valorDoc(dados, "situacao", "[situação]").toLowerCase()
          + " da " + igreja
          + trechoDoc(congregacao, ", congregação " + congregacao)
          + trechoDoc(desde, ", desde " + desde) + "."
          + trechoRegistroDoc(dados),
        "",
        "Por ser verdade, firmamos a presente declaração.",
        ...fechoDoc(dados, [assinaturaPastorDoc(dados), assinaturaSecretariaDoc(dados)])];
    }
  },
  {
    id: "declaracao-pastor", titulo: "Declaração de pastor",
    descricao: "Para declarar o exercício pastoral de uma pessoa na igreja.",
    referencia: "nome",
    campos: [
      campoDoc("nome", "Nome do pastor ou da pastora", "text", true, "Nome completo"),
      campoRegistroDoc(),
      campoDoc("cargo", "Cargo pastoral", "text", true, "Ex.: pastor presidente"),
      campoDoc("dataInicio", "Exerce a função desde (opcional)", "date"),
      campoDoc("documento", "Documento de identificação (opcional)", "text", false, "Somente se a finalidade exigir"),
      campoDoc("finalidade", "Finalidade (opcional)", "text", false, "Ex.: comprovação junto a instituição"),
      campoIgrejaDoc(), campoCidadeDoc(), campoEmissaoDoc(),
      campoDoc("pastor", "Quem assina a declaração", "text", true, "Nome de quem assina"),
      campoDoc("cargoPastor", "Cargo de quem assina", "text", false, "Ex.: Pastor presidente"),
      campoSecretariaDoc()
    ],
    gerar(dados) {
      const nome = valorDoc(dados, "nome", "[nome]");
      const igreja = valorDoc(dados, "igreja", "[nome da igreja]");
      const desde = dataDoc(dados, "dataInicio");
      const documento = valorDoc(dados, "documento");
      const finalidade = valorDoc(dados, "finalidade");
      return [...cabecalhoDoc(dados, "Declaração de pastor"),
        "Declaramos, para os devidos fins"
          + trechoDoc(finalidade, " de " + finalidade)
          + ", que " + nome
          + trechoRegistroDoc(dados)
          + trechoDoc(documento, ", documento " + documento)
          + ", exerce a função de " + valorDoc(dados, "cargo", "[cargo pastoral]")
          + " na " + igreja
          + trechoDoc(desde, ", desde " + desde) + ".",
        "",
        "Por ser verdade, firmamos a presente declaração.",
        ...fechoDoc(dados, [assinaturaPastorDoc(dados), assinaturaSecretariaDoc(dados)])];
    }
  },
  {
    id: "oficio", titulo: "Ofício",
    descricao: "Para comunicação oficial da igreja a pessoa ou instituição.",
    referencia: "numeroOficio",
    campos: [
      campoDoc("numeroOficio", "Número do ofício (opcional)", "text", false, "Ex.: 01/2026"),
      campoDoc("destinatario", "Destinatário", "text", true, "Nome da pessoa ou instituição"),
      campoDoc("cargoDestinatario", "Cargo do destinatário (opcional)", "text", false, "Ex.: diretor, secretário, pastor"),
      campoDoc("assunto", "Assunto", "text", true, "Resumo do assunto"),
      campoDoc("texto", "Texto do ofício", "textarea", true, "Escreva o pedido ou comunicado"),
      campoIgrejaDoc(), campoCidadeDoc(), campoEmissaoDoc(), campoPastorDoc(),
      campoDoc("cargoPastor", "Cargo do pastor", "text", false, "Ex.: Pastor presidente"),
      campoSecretariaDoc()
    ],
    gerar(dados) {
      const numero = valorDoc(dados, "numeroOficio");
      const cargo = valorDoc(dados, "cargoDestinatario");
      return [...cabecalhoDoc(dados, "Ofício" + trechoDoc(numero, " nº " + numero)),
        "A " + valorDoc(dados, "destinatario", "[destinatário]")
          + trechoDoc(cargo, ", " + cargo) + ".",
        "",
        "Assunto: " + valorDoc(dados, "assunto", "[assunto]") + ".",
        "",
        "Graça e Paz!",
        "",
        valorDoc(dados, "texto", "[texto do ofício]"),
        "",
        "Agradecemos a atenção e ficamos à disposição.",
        ...fechoDoc(dados, [assinaturaPastorDoc(dados), assinaturaSecretariaDoc(dados)])];
    }
  },
  {
    id: "convite-oficial", titulo: "Convite oficial",
    descricao: "Para convidar pessoa ou instituição para culto ou evento da igreja.",
    referencia: "convidado",
    campos: [
      campoDoc("convidado", "Convidado", "text", true, "Nome da pessoa ou instituição"),
      campoDoc("evento", "Evento", "text", true, "Ex.: culto de aniversário da igreja"),
      campoDoc("dataEvento", "Data do evento", "date", true),
      campoDoc("horaEvento", "Hora do evento", "time", false),
      campoDoc("local", "Local", "text", false, "Ex.: templo da igreja"),
      campoDoc("endereco", "Endereço (opcional)", "text", false, "Rua, número, bairro e cidade"),
      campoDoc("mensagem", "Mensagem do convite (opcional)", "textarea", false, "Uma palavra de honra ao convidado"),
      campoIgrejaDoc(), campoCidadeDoc(), campoEmissaoDoc(), campoPastorDoc(),
      campoDoc("cargoPastor", "Cargo do pastor", "text", false, "Ex.: Pastor presidente"),
      campoSecretariaDoc()
    ],
    gerar(dados) {
      const igreja = valorDoc(dados, "igreja", "[nome da igreja]");
      const hora = valorDoc(dados, "horaEvento");
      const local = valorDoc(dados, "local");
      const endereco = valorDoc(dados, "endereco");
      return [...cabecalhoDoc(dados, "Convite oficial"),
        "A " + valorDoc(dados, "convidado", "[convidado]") + ".",
        "",
        "Graça e Paz!",
        "",
        "A " + igreja + " tem a honra de convidar para "
          + valorDoc(dados, "evento", "[evento]")
          + ", no dia " + dataDoc(dados, "dataEvento", "[data do evento]")
          + trechoDoc(hora, ", às " + hora)
          + trechoDoc(local, ", em " + local)
          + trechoDoc(endereco, ", " + endereco) + ".",
        trechoDoc(valorDoc(dados, "mensagem"), "\n" + valorDoc(dados, "mensagem")),
        "",
        "Será uma alegria receber você e sua família. Contamos com a sua presença.",
        ...fechoDoc(dados, [assinaturaPastorDoc(dados), assinaturaSecretariaDoc(dados)])];
    }
  }
];
function modeloDocumento(id) {
  return MODELOS_DOCUMENTO.find(modelo => modelo.id === id) || MODELOS_DOCUMENTO[0];
}
function montarDocumento(modeloId, dados) {
  const modelo = modeloDocumento(modeloId);
  const texto = modelo.gerar(dados || {})
    .join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return { modeloId: modelo.id, titulo: modelo.titulo,
    referencia: valorDoc(dados, modelo.referencia), texto };
}
/* Logo da instituição nos documentos (Junio, 29/12/2026): a Pastoral
   envia a imagem do aparelho, usa no topo e como marca d'água discreta
   no fundo, com intensidade, e escolhe por documento logo, marca
   d'água, os dois ou nenhum. Sem logo, o documento continua limpo. */
const USOS_LOGO_DOCUMENTO = ["ambos", "logo", "marca", "nenhum"];
function usoLogoDocumento(uso, temLogo) {
  if (!temLogo) return "nenhum";
  return USOS_LOGO_DOCUMENTO.includes(uso) ? uso : "ambos";
}
function intensidadeMarcaDocumento(valor) {
  const numero = Number(valor);
  if (!Number.isFinite(numero)) return 12;
  return Math.min(30, Math.max(4, Math.round(numero)));
}
function rotuloUsoLogoDocumento(uso, temLogo) {
  return { ambos: "Com logo no topo e marca d'água",
    logo: "Com logo no topo", marca: "Com marca d'água",
    nenhum: "Sem logo, documento limpo" }[usoLogoDocumento(uso, temLogo)];
}
/* Modelos prontos (Junio, 29/12/2026): layouts e arabescos em azul
   marinho e dourado e opções neutras, sem presépio nem imagem católica.
   A igreja envia a própria imagem ou usa o modelo pronto e só inclui
   a logo, que nunca é redesenhada. Marca d'água central, de cabeçalho
   e de rodapé, escolhidas por documento. */
const LAYOUTS_DOCUMENTO = {
  "classico": "Clássico azul marinho e dourado",
  "certificado": "Certificado dourado",
  "moderno": "Moderno azul marinho",
  "neutro-elegante": "Neutro elegante",
  "neutro-minimalista": "Neutro minimalista",
  "limpo": "Limpo, sem moldura"
};
const ARABESCOS_DOCUMENTO = {
  "cantos-dourados": "Cantos dourados",
  "cantos-azul-dourado": "Cantos azul marinho e dourado",
  "cantos-neutros": "Cantos neutros",
  "faixas-douradas": "Faixas douradas no topo e no rodapé",
  "moldura-completa": "Moldura completa com arabescos",
  "nenhum": "Nenhum arabesco"
};
const POSICOES_MARCA_DOCUMENTO = ["central", "cabecalho", "rodape"];
function layoutDocumento(layout) {
  return LAYOUTS_DOCUMENTO[layout] ? layout : "classico";
}
function arabescoDocumento(arabesco) {
  return ARABESCOS_DOCUMENTO[arabesco] ? arabesco : "cantos-dourados";
}
function posicoesMarcaDocumento(posicoes) {
  const lista = Array.isArray(posicoes) ? posicoes : [];
  return POSICOES_MARCA_DOCUMENTO.filter(p => lista.includes(p));
}
function personalizacaoDocumento(doc) {
  const d = doc || {};
  /* Documentos emitidos antes dos modelos prontos guardavam usoLogo. */
  const antigo = d.mostrarLogoTopo === undefined && d.marcaPosicoes === undefined;
  const uso = usoLogoDocumento(d.usoLogo, true);
  return {
    mostrarLogoTopo: antigo ? (uso === "ambos" || uso === "logo")
      : !!d.mostrarLogoTopo,
    marcaPosicoes: antigo
      ? ((uso === "ambos" || uso === "marca") ? ["central"] : [])
      : posicoesMarcaDocumento(d.marcaPosicoes),
    intensidadeMarca: intensidadeMarcaDocumento(d.intensidadeMarca),
    layout: layoutDocumento(d.layout),
    arabesco: arabescoDocumento(d.arabesco)
  };
}
function rotuloPersonalizacaoDocumento(doc) {
  const p = personalizacaoDocumento(doc);
  const temImagem = !!(doc && (doc.logo || doc.imagemMarca));
  const partes = [];
  if (temImagem && p.mostrarLogoTopo && doc.logo) partes.push("logo no topo");
  if (temImagem && p.marcaPosicoes.includes("central")) partes.push("marca central");
  if (temImagem && p.marcaPosicoes.includes("cabecalho")) partes.push("marca de cabeçalho");
  if (temImagem && p.marcaPosicoes.includes("rodape")) partes.push("marca de rodapé");
  partes.push("layout " + LAYOUTS_DOCUMENTO[p.layout].toLowerCase());
  partes.push(p.arabesco === "nenhum" ? "sem arabesco"
    : "arabesco " + ARABESCOS_DOCUMENTO[p.arabesco].toLowerCase());
  return partes.join(" · ");
}
/* Mesmo editando o texto livre do documento, o número de registro
   não muda: qualquer número nesse formato sai trocado pelo do
   cadastro, e sem cadastro correspondente ele não sai inventado. */
function protegerNumeroRegistroTexto(modeloId, dados, texto) {
  const modelo = modeloDocumento(modeloId);
  if (!modelo.campos.some(campo => campo.chave === "numeroRegistro")) {
    return String(texto || "");
  }
  const certo = valorDoc(dados, "numeroRegistro");
  const padrao = /\b\d{2}\.\d{3}\.\d{3}-\d{2,}\b/g;
  if (certo) return String(texto || "").replace(padrao, certo);
  return String(texto || "")
    .replace(/\s*Número de registro:\s*\d{2}\.\d{3}\.\d{3}-\d{2,}\.?/g, "")
    .replace(padrao, "");
}
function camposFaltandoDocumento(modeloId, dados) {
  return modeloDocumento(modeloId).campos
    .filter(campo => campo.obrigatorio && !valorDoc(dados, campo.chave))
    .map(campo => campo.rotulo);
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { pode, areaDoTipo, areasDoUsuario, areasDoPlano,
    permissoesUsuario, aplicarPermissoes, normalizarPermissoesUsuario,
    rotuloPermissoes, areaInicialUsuario, ehPastoralUsuario, ehModeradorUsuario,
    ehGerenciadorUsuario, NIVEIS_PASTORAL,
    areasLiberadasUsuario, papelEfetivo, ordenarDevocionais,
    devocionaisPublicados, devocionalDoDia, normalizarDevocional, camposFicha,
    normalizarPedidoSenha, pedidoSenhaValido, redefinirSenhaUsuario,
    ehMembroRegistravel, anoCadastroMembro, formatarNumeroRegistro,
    analisarNumeroRegistro, maiorSequenciaRegistro, proximoNumeroRegistro,
    atribuirNumeroRegistro, garantirNumerosRegistro,
    PLANOS, FAIXAS_PLANO_COMPLETO, faixaPlanoCompleto,
    valorSugeridoCompleto, rotuloFaixaPlano,
    tipoPlano, valorPlano, rotuloPlano,
    planoAtivo, acessoLiberado, motivoBloqueio, situacaoPlano, diasEntreISO,
    AREAS_TESTE, normalizarAreasTeste, areasTeste, rotuloAreas, diasTeste,
    LIMITES_GRATIS, normalizarLimitesGratis, limitesGratis, ehPlanoGratis,
    excecaoPodcastGuardado, normalizarExcecaoPodcast,
    faixaPodcastGuardado, limitePodcastGuardado, formatarNumeroLimite,
    textoUsoPodcast, avisoPodcastGuardado, episodioGuardadoMaisAntigo,
    converterEpisodioParaLink, mensagemLimitePodcastCompleto,
    contarUsuariosComAcesso, usoPlanoGratis, verificarLimiteGratis,
    usoUsuariosPlano, textoUsoUsuarios, avisoAoCadastrarUsuario,
    bytesImagemGuardada, usoArmazenamentoMB,
    mensagemLimiteGratis, resumoUsoGratis, iniciarGratis,
    somarDiasISO, vencimentoTeste7Dias, diasRestantesTeste, iniciarTeste,
    iniciarTeste7Dias, solicitarTeste7Dias, aprovarSolicitacaoTeste,
    recusarSolicitacaoTeste, normalizarContatoDesenvolvedor,
    vencimentoDoPlano, marcarPago, bloquearIgreja, liberarIgreja,
    mesDe, doMes, somar, resumoMes, porCategoria, porUnidade,
    ultimosMeses, fmt, escaparCSV, gerarCSV, gerarCSVLista,
    periodoRelatorio, filtrarLancamentosRelatorio,
    porCategoriaPeriodo, porUnidadePeriodo, CATEGORIAS_ENTRADA, CATEGORIAS_SAIDA,
    fazAniversario, aniversariantesDoDia, aniversariantesDoMes, proximoEncontro,
    DIAS_SEMANA_CULTOS, normalizarHoraCulto, analisarLinhaHorario,
    unificarHorariosIgreja, ordenarCultos, textoHorariosCultos,
    enderecoEncontro, semAcento, buscar,
    ordenarEpisodios, episodiosPublicados, episodioDaSemana, episodiosAnteriores, marcarEpisodioDaSemana,
    PODCAST_EXEMPLO_SEMANA, PODCAST_EXEMPLO_ANTERIOR, PODCAST_EXEMPLO_VIDEO,
    ehAudioDemoGerado, migrarPodcastExemplo, migrarPodcastExemploSemana,
    migrarPodcastExemploAnterior, migrarPodcastExemploVideo,
    youtubeIdPodcast, urlIncorporadaYouTube,
    classificarLinkPodcast, tipoMidiaEpisodio, episodioGuardado,
    MODELOS_DOCUMENTO, modeloDocumento, montarDocumento, camposFaltandoDocumento,
    usoLogoDocumento, intensidadeMarcaDocumento, rotuloUsoLogoDocumento,
    LAYOUTS_DOCUMENTO, ARABESCOS_DOCUMENTO, layoutDocumento, arabescoDocumento,
    posicoesMarcaDocumento, personalizacaoDocumento, rotuloPersonalizacaoDocumento,
    protegerNumeroRegistroTexto,
    dataDocumentoExtenso, dataDocumentoBR };
}

/* ---------- aplicativo no navegador ---------- */
if (typeof document !== "undefined") {
const $ = id => document.getElementById(id);
const esc = t => String(t == null ? "" : t).replace(/[&<>"']/g,
  c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => (window.crypto && crypto.randomUUID)
  ? crypto.randomUUID()
  : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => {
      const r = Math.random() * 16 | 0;
      return (c === "x" ? r : (r & 0x3 | 0x8)).toString(16); });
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

function fotoExemplo(unidade, cor1, cor2) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="420">`
    + `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">`
    + `<stop offset="0" stop-color="${cor1}"/><stop offset="1" stop-color="${cor2}"/></linearGradient></defs>`
    + `<rect width="960" height="420" fill="url(#g)"/>`
    + `<g fill="#ffffff" opacity="0.92"><rect x="400" y="190" width="160" height="150" rx="6"/>`
    + `<path d="M385 195 L480 120 L575 195 Z"/><rect x="468" y="70" width="24" height="70"/>`
    + `<rect x="448" y="92" width="64" height="20"/><rect x="455" y="265" width="50" height="75" fill="${cor1}"/></g>`
    + `<text x="480" y="385" text-anchor="middle" font-family="Georgia,serif" font-size="34" fill="#e8c766">${unidade} (EXEMPLO)</text></svg>`;
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}
function padroesIgreja(igreja) {
  if (igreja.planoTipo === undefined) igreja.planoTipo = tipoPlano(igreja);
  /* Migração local da nova precificação (30/12/2026): igreja antiga
     gravada como simples vira completo nas três áreas, sem perder
     acesso, valor, período nem o vencimento já pago. */
  if (igreja.planoTipo === "simples") igreja.planoTipo = "completo";
  if (igreja.plano && !["mensal", "anual"].includes(igreja.plano)) igreja.plano = "mensal";
  const usuariosPlano = Number(igreja.planoUsuarios);
  igreja.planoUsuarios = Number.isInteger(usuariosPlano) && usuariosPlano > 0
    ? usuariosPlano : null;
  if (igreja.planoValor === undefined) igreja.planoValor = null;
  if (igreja.planoPagamentoEm === undefined) igreja.planoPagamentoEm = null;
  if (igreja.solicitacaoTeste === undefined) igreja.solicitacaoTeste = null;
  /* Conversão do teste antigo (30/12/2026): igreja em teste ou com
     solicitação pendente, sem plano pago, vira Plano Grátis sem
     perder dados. Igreja paga não é tocada. */
  const solicitacaoPendente = igreja.solicitacaoTeste
    && igreja.solicitacaoTeste.status === "pendente";
  if (!igreja.plano && (igreja.planoTeste || solicitacaoPendente)) {
    igreja.planoGratis = true;
  }
  igreja.planoGratis = !!igreja.planoGratis;
  igreja.planoGratisLimites = igreja.planoGratis
    ? normalizarLimitesGratis(igreja.planoGratisLimites) : null;
  /* Exceção manual de episódios guardados do completo: só o número
     acima da faixa fica gravado; no grátis ela mora nos limites. */
  igreja.planoLimitesExcecao = igreja.planoGratis ? {}
    : normalizarExcecaoPodcast(igreja.planoLimitesExcecao,
        (faixaPodcastGuardado(igreja) || {}).base);
  if (igreja.planoGratis) {
    igreja.planoTipo = "completo";
    igreja.plano = null; igreja.planoUsuarios = null; igreja.planoValor = null;
    igreja.planoPagamentoEm = null; igreja.planoAte = null;
    if (solicitacaoPendente) {
      igreja.solicitacaoTeste = { ...igreja.solicitacaoTeste,
        status: "convertida" };
    }
  }
  igreja.planoTeste = false;
  igreja.planoTesteInicio = null;
  igreja.planoTesteDias = null;
  igreja.planoTesteAreas = [];
  igreja.planoBloqueado = !!igreja.planoBloqueado;
  igreja.unidades = igreja.unidades && igreja.unidades.length ? igreja.unidades : ["Sede"];
  igreja.unidadesInfo = igreja.unidadesInfo || {};
  igreja.unidades.forEach(unidade => {
    igreja.unidadesInfo[unidade] = igreja.unidadesInfo[unidade] || { endereco: "", foto: "" };
  });
  igreja.cultos = igreja.cultos || [];
  /* Horários em um lugar só: une o texto livre antigo aos cultos
     semanais, sem apagar nada (Junio, 30/12/2026). */
  unificarHorariosIgreja(igreja);
  igreja.pix = igreja.pix || { chave: "", nome: "", banco: "" };
  igreja.devocional = igreja.devocional || { data: "", titulo: "", versiculo: "", texto: "" };
  igreja.devocionais = Array.isArray(igreja.devocionais) ? igreja.devocionais : [];
  /* Versões anteriores guardavam um devocional só em igreja.devocional:
     ele entra na lista publicada, sem perder nada. */
  if (!igreja.devocionais.length && igreja.devocional.titulo) {
    igreja.devocionais = [{ id: "devocional-legado-" + igreja.id,
      data: igreja.devocional.data || "", titulo: igreja.devocional.titulo,
      versiculo: igreja.devocional.versiculo || "",
      texto: igreja.devocional.texto || "", autor: "", publicado: true,
      criadoEm: igreja.devocional.data || "" }];
  }
  sincronizarDevocionalLegado(igreja);
  igreja.podcast = igreja.podcast || { titulo: "", descricao: "", audioUrl: "",
    videoUrl: "", tipoMidia: "audio", data: "" };
  igreja.podcasts = Array.isArray(igreja.podcasts) ? igreja.podcasts : [];
  if (typeof igreja.documentoLogo !== "string") igreja.documentoLogo = "";
  if (typeof igreja.documentoImagem !== "string") igreja.documentoImagem = "";
  /* Versões anteriores guardavam um episódio só em igreja.podcast:
     ele vira o episódio da semana da lista, sem perder nada. */
  if (!igreja.podcasts.length && igreja.podcast.titulo) {
    igreja.podcasts = [{ id: "podcast-legado-" + igreja.id, titulo: igreja.podcast.titulo,
      descricao: igreja.podcast.descricao || "", data: igreja.podcast.data || "",
      tipoMidia: igreja.podcast.tipoMidia || "audio",
      audioUrl: igreja.podcast.audioUrl || "",
      videoUrl: igreja.podcast.videoUrl || "",
      audioId: "", videoId: "", arquivoNome: "", capa: "",
      publicado: true, semana: true, criadoEm: igreja.podcast.data || "" }];
  }
  sincronizarPodcastLegado(igreja);
  return igreja;
}
function sincronizarDevocionalLegado(igreja) {
  const doDia = devocionalDoDia(igreja, hojeISO());
  igreja.devocional = doDia
    ? { data: doDia.data || "", titulo: doDia.titulo || "",
        versiculo: doDia.versiculo || "", texto: doDia.texto || "" }
    : { data: "", titulo: "", versiculo: "", texto: "" };
  return igreja.devocional;
}
function sincronizarPodcastLegado(igreja) {
  const semana = episodioDaSemana(igreja);
  igreja.podcast = semana
    ? { titulo: semana.titulo || "", descricao: semana.descricao || "",
        tipoMidia: tipoMidiaEpisodio(semana),
        audioUrl: semana.audioUrl || "", videoUrl: semana.videoUrl || "",
        data: semana.data || "" }
    : { titulo: "", descricao: "", tipoMidia: "audio",
        audioUrl: "", videoUrl: "", data: "" };
  return igreja.podcast;
}

/* Igreja de exemplo completa (Junio, 30/12/2026): demonstração rica,
   claramente fictícia e só neste aparelho. Nada daqui entra no banco
   real nem mistura com igreja de cliente: a igreja é marcada exemplo,
   os ids não são UUID de banco e a sincronização real só grava a
   igreja real da sessão. Ao clicar em Conhecer, o visitante entra
   direto como Pastor Exemplo (principal) e troca de área para testar
   Pastoral, Suporte e Membro sem senha visível. */
function semearDemoCompleta(estado, datas) {
  const { hoje, iso, amanha, emDias } = datas;
  const igreja = estado.igrejas.find(i => i.id === "igreja-exemplo");
  if (!igreja) return estado;
  igreja.exemplo = true;
  igreja.nome = "Igreja Exemplo (demonstração)";
  igreja.planoTipo = "completo"; igreja.plano = "mensal";
  igreja.planoUsuarios = 45; igreja.planoValor = 50;
  igreja.planoAte = emDias(30); igreja.planoBloqueado = false;
  igreja.planoTeste = false; igreja.planoGratis = false;
  if (!igreja.aviso) igreja.aviso =
    "Graça e Paz! Neste domingo teremos Santa Ceia. Traga sua família. (EXEMPLO)";
  igreja.unidades = ["Sede", "Filial"];
  padroesIgreja(igreja);
  if (!igreja.unidadesInfo.Sede.foto) igreja.unidadesInfo.Sede.foto =
    fotoExemplo("Sede", "#12294d", "#1b3a6b");
  if (!igreja.unidadesInfo.Filial.foto) igreja.unidadesInfo.Filial.foto =
    fotoExemplo("Filial", "#5b3a12", "#8a5a1d");
  if (!igreja.pix.chave) igreja.pix =
    { chave: "igreja@exemplo.com", nome: "Igreja Exemplo (EXEMPLO)", banco: "Banco Exemplo" };
  if (!igreja.documentoLogo) igreja.documentoLogo =
    fotoExemplo("SINODO", "#12294d", "#1b3a6b");
  if (!igreja.documentoImagem) igreja.documentoImagem = igreja.documentoLogo;

  const fichaDemo = (nascimento, congregacao, cargo, ministerio) => ({
    nascimento, telefone: "(31) 90000-0000 (EXEMPLO)",
    endereco: "Rua Exemplo, 100, Centro (EXEMPLO)", congregacao,
    batismo: "Sim", cargo, ministerio, estadoCivil: "Casado(a)",
    comoConheceu: "Convite de um irmão (EXEMPLO)" });
  const pessoas = [
    ["u-pastor", "Pastor Exemplo", "pastor@exemplo.com",
      { membro: true, suporte: "editar", pastoral: "principal" },
      fichaDemo("1980-05-10", "Sede", "Pastor presidente", "Pastoral")],
    ["u-admin", "Secretaria Exemplo", "admin@exemplo.com",
      { membro: true, suporte: "editar", pastoral: "principal" },
      fichaDemo("1985-03-15", "Sede", "Secretária", "Secretaria")],
    ["u-moderadora", "Pastora Moderadora Exemplo", "moderadora@exemplo.com",
      { membro: true, suporte: null, pastoral: "moderador" },
      fichaDemo("1987-07-20", "Filial", "Pastora auxiliar", "Intercessão")],
    ["u-financeiro", "Tesoureira Exemplo", "financeiro@exemplo.com",
      { membro: false, suporte: "lancar", pastoral: null },
      fichaDemo("1990-09-02", "Sede", "Tesoureira", "Tesouraria")],
    ["u-lancar", "Auxiliar Exemplo", "lancar@exemplo.com",
      { membro: true, suporte: "ver", pastoral: null },
      fichaDemo("1994-11-11", "Filial", "Auxiliar de tesouraria", "Tesouraria")],
    ["u-ver", "Conselho Exemplo", "ver@exemplo.com",
      { membro: false, suporte: "ver", pastoral: null },
      fichaDemo("1978-01-25", "Sede", "Conselho fiscal", "Conselho")],
    ["u-membro", "Maria Exemplo", "membro@exemplo.com",
      { membro: true, suporte: null, pastoral: null },
      fichaDemo("1990-" + iso(hoje).slice(5), "Sede", "Membro", "Louvor")],
    ["u-membro2", "João Exemplo", "joao@exemplo.com",
      { membro: true, suporte: null, pastoral: null },
      fichaDemo("1988-" + iso(amanha).slice(5), "Filial", "Membro", "Recepção")],
    ["u-ana", "Ana Exemplo", "ana@exemplo.com",
      { membro: true, suporte: null, pastoral: null },
      fichaDemo("1996-" + iso(hoje).slice(5, 7) + "-15", "Sede", "Membro", "Crianças")],
    ["u-pedro", "Pedro Exemplo", "pedro@exemplo.com",
      { membro: true, suporte: "lancar", pastoral: null },
      fichaDemo("1992-06-18", "Filial", "Diácono", "Diaconia")],
    ["u-lucia", "Lúcia Exemplo", "lucia@exemplo.com",
      { membro: true, suporte: null, pastoral: "moderador" },
      fichaDemo("1989-10-05", "Sede", "Líder de jovens", "Jovens")],
    ["u-rafael", "Rafael Exemplo", "rafael@exemplo.com",
      { membro: true, suporte: null, pastoral: null },
      fichaDemo("2001-02-14", "Filial", "Membro", "Mídia")]
  ];
  pessoas.forEach(([id, nome, email, permissoes, ficha]) => {
    let usuario = estado.usuarios.find(u => u.id === id);
    if (!usuario) {
      usuario = { id, igrejaId: "igreja-exemplo", nome, email,
        senha: "igreja", ficha, cadastroEm: emDias(-180) };
      estado.usuarios.push(usuario);
    }
    usuario.igrejaId = "igreja-exemplo";
    usuario.nome = nome; usuario.email = email;
    if (!usuario.ficha || !usuario.ficha.nascimento) usuario.ficha = ficha;
    if (!igreja.demoPermissoesSemeadas) aplicarPermissoes(usuario, permissoes);
  });
  igreja.demoPermissoesSemeadas = true;
  estado.usuarios.forEach(normalizarPermissoesUsuario);
  garantirNumerosRegistro(estado.usuarios, iso(hoje));
  const porId = id => estado.usuarios.find(u => u.id === id);

  const garantir = (lista, itens) => {
    const atuais = Array.isArray(estado[lista]) ? estado[lista] : [];
    itens.forEach(item => {
      if (!atuais.some(atual => atual.id === item.id)) atuais.push(item);
    });
    estado[lista] = atuais;
  };

  if (!estado.lancamentos.some(l => l.igrejaId === "igreja-exemplo")) {
    estado.lancamentos.push(...exemplos());
  }
  garantir("lancamentos", [
    { id: "lanc-demo-dizimo-maria", igrejaId: "igreja-exemplo", tipo: "entrada",
      categoria: "Dízimo", valor: 350, data: emDias(-2), unidade: "Sede",
      forma: "Pix", nome: "Maria Exemplo", obs: "Dízimo do mês (EXEMPLO)",
      comprovante: "", exemplo: true },
    { id: "lanc-demo-dizimo-joao", igrejaId: "igreja-exemplo", tipo: "entrada",
      categoria: "Dízimo", valor: 420, data: emDias(-2), unidade: "Filial",
      forma: "Pix", nome: "João Exemplo", obs: "Dízimo do mês (EXEMPLO)",
      comprovante: "", exemplo: true },
    { id: "lanc-demo-oferta-culto", igrejaId: "igreja-exemplo", tipo: "entrada",
      categoria: "Oferta", valor: 685.50, data: emDias(-2), unidade: "Sede",
      forma: "Dinheiro", nome: "", obs: "Oferta do culto de domingo (EXEMPLO)",
      comprovante: "", exemplo: true },
    { id: "lanc-demo-missoes", igrejaId: "igreja-exemplo", tipo: "entrada",
      categoria: "Missões", valor: 510, data: emDias(-5), unidade: "Filial",
      forma: "Pix", nome: "", obs: "Oferta missionária (EXEMPLO)",
      comprovante: "", exemplo: true },
    { id: "lanc-demo-campanha", igrejaId: "igreja-exemplo", tipo: "entrada",
      categoria: "Campanha", valor: 1240, data: emDias(-8), unidade: "Sede",
      forma: "Cartão", nome: "", obs: "Campanha de construção (EXEMPLO)",
      comprovante: "", exemplo: true },
    { id: "lanc-demo-aluguel", igrejaId: "igreja-exemplo", tipo: "saida",
      categoria: "Aluguel", valor: 1200, data: emDias(-10), unidade: "Sede",
      forma: "Transferência", nome: "", obs: "Aluguel do templo (EXEMPLO)",
      comprovante: "", exemplo: true },
    { id: "lanc-demo-prebenda", igrejaId: "igreja-exemplo", tipo: "saida",
      categoria: "Prebenda", valor: 600, data: emDias(-9), unidade: "Sede",
      forma: "Pix", nome: "", obs: "Prebenda pastoral (EXEMPLO)",
      comprovante: "", exemplo: true },
    { id: "lanc-demo-obra-social", igrejaId: "igreja-exemplo", tipo: "saida",
      categoria: "Obra social", valor: 380, data: emDias(-6), unidade: "Filial",
      forma: "Dinheiro", nome: "", obs: "Cestas para famílias (EXEMPLO)",
      comprovante: "", exemplo: true }
  ]);

  garantir("postagens", [
    { id: "post-exemplo-1", igrejaId: "igreja-exemplo", autorId: "u-pastor",
      nome: "Pastor Exemplo", cargo: "Pastor presidente",
      texto: "Graça e Paz, igreja! Domingo teremos Santa Ceia. Prepare o coração e traga sua família. (EXEMPLO)",
      data: iso(hoje), curtidas: ["u-membro", "u-membro2", "u-ana"], exemplo: true,
      comentarios: [
        { id: "com-exemplo-1", autorId: "u-membro", nome: "Maria Exemplo", cargo: "Membro",
          texto: "Amém! Estaremos lá. (EXEMPLO)", data: iso(hoje) },
        { id: "com-exemplo-2", autorId: "u-ana", nome: "Ana Exemplo", cargo: "Membro",
          texto: "Vou convidar minha vizinha. (EXEMPLO)", data: iso(hoje) }] },
    { id: "post-exemplo-2", igrejaId: "igreja-exemplo", autorId: "u-membro2",
      nome: "João Exemplo", cargo: "Membro",
      texto: "Agradeço a Deus pela semana de oração. Foi bênção! (EXEMPLO)",
      data: emDias(-1), curtidas: ["u-pastor", "u-membro"], exemplo: true,
      comentarios: [{ id: "com-exemplo-3", autorId: "u-pastor", nome: "Pastor Exemplo",
        cargo: "Pastor presidente", texto: "Glória a Deus! Seguimos firmes. (EXEMPLO)",
        data: emDias(-1) }] },
    { id: "post-exemplo-3", igrejaId: "igreja-exemplo", autorId: "u-lucia",
      nome: "Lúcia Exemplo", cargo: "Líder de jovens",
      texto: "Jovens, sábado tem ensaio às 16h na Sede. Não faltem! (EXEMPLO)",
      data: emDias(-2), curtidas: ["u-rafael", "u-ana"], exemplo: true, comentarios: [] }
  ]);
  garantir("avisos", [
    { id: "aviso-exemplo-1", igrejaId: "igreja-exemplo",
      titulo: "Santa Ceia neste domingo (EXEMPLO)",
      texto: "Neste domingo teremos Santa Ceia nos cultos da Sede e da Filial. Chegue um pouco mais cedo para orarmos juntos.",
      data: iso(hoje), autor: "Secretaria Exemplo", exemplo: true },
    { id: "aviso-exemplo-2", igrejaId: "igreja-exemplo",
      titulo: "Ensaio do louvor (EXEMPLO)",
      texto: "O ensaio do ministério de louvor será no sábado, às 16h, na Sede.",
      data: emDias(-2), autor: "Secretaria Exemplo", exemplo: true },
    { id: "aviso-exemplo-3", igrejaId: "igreja-exemplo",
      titulo: "Campanha de cestas básicas (EXEMPLO)",
      texto: "Estamos arrecadando alimentos não perecíveis até o fim do mês, na recepção das duas congregações.",
      data: emDias(-4), autor: "Pastora Moderadora Exemplo", exemplo: true }
  ]);
  garantir("eventos", [
    { id: "evento-exemplo-1", igrejaId: "igreja-exemplo", titulo: "Vigília de Oração (EXEMPLO)",
      data: emDias(1), hora: "22:00", unidade: "Sede",
      endereco: "Rua Exemplo, 100, Centro (EXEMPLO)",
      descricao: "Uma noite de oração, louvor e Palavra. Traga sua Bíblia.", exemplo: true },
    { id: "evento-exemplo-2", igrejaId: "igreja-exemplo", titulo: "Batismo nas Águas (EXEMPLO)",
      data: emDias(9), hora: "09:00", unidade: "Filial",
      endereco: "Av. Exemplo, 200, Bairro Exemplo (EXEMPLO)",
      descricao: "Celebração do batismo dos novos irmãos. Convide sua família.", exemplo: true },
    { id: "evento-exemplo-3", igrejaId: "igreja-exemplo", titulo: "Conferência da Família (EXEMPLO)",
      data: emDias(16), hora: "19:30", unidade: "Sede",
      endereco: "Rua Exemplo, 100, Centro (EXEMPLO)",
      descricao: "Palavra e louvor para toda a família. Entrada gratuita.", exemplo: true }
  ]);
  garantir("pedidos", [
    { id: "pedido-exemplo-1", igrejaId: "igreja-exemplo", autorId: "u-membro2",
      nome: "João Exemplo", texto: "Peço oração pela saúde da minha mãe. (EXEMPLO)",
      data: iso(hoje), visibilidade: "publica",
      orando: ["u-membro", "u-pastor", "u-ana"], exemplo: true },
    { id: "pedido-exemplo-2", igrejaId: "igreja-exemplo", autorId: "u-ana",
      nome: "Ana Exemplo", texto: "Orem pela minha família e pelo novo emprego. (EXEMPLO)",
      data: emDias(-1), visibilidade: "publica", orando: ["u-lucia"], exemplo: true },
    { id: "pedido-exemplo-particular", igrejaId: "igreja-exemplo", autorId: "u-membro",
      nome: "Maria Exemplo",
      texto: "Pedido particular de exemplo: só a Pastoral vê este pedido. (EXEMPLO)",
      data: emDias(-1), visibilidade: "particular", orando: ["u-pastor"], exemplo: true }
  ]);
  garantir("notificacoes", [
    { id: "notif-exemplo-1", igrejaId: "igreja-exemplo",
      titulo: "Santa Ceia neste domingo (EXEMPLO)",
      texto: "Chegue um pouco mais cedo para orarmos juntos.",
      data: iso(hoje), lidaPor: [], exemplo: true },
    { id: "notif-exemplo-2", igrejaId: "igreja-exemplo",
      titulo: "Novo episódio do podcast (EXEMPLO)",
      texto: "Episódio da semana já disponível para ouvir.",
      data: emDias(-1), lidaPor: ["u-pastor"], exemplo: true }
  ]);
  garantir("parabens", [
    { id: "parabens-exemplo-1", igrejaId: "igreja-exemplo", deId: "u-membro2",
      deNome: "João Exemplo", paraId: "u-membro", paraNome: "Maria Exemplo",
      texto: "Feliz aniversário, Maria! Que Deus abençoe o seu novo ano. (EXEMPLO)",
      data: iso(hoje), exemplo: true }
  ]);

  const devocionaisDemo = [
    ["devocional-exemplo-hoje", iso(hoje), "Firmes na fé (EXEMPLO)", "Salmos 27:4",
      "Graça e Paz! Uma coisa peço ao Senhor: habitar na casa do Senhor todos os dias da minha vida. Comece o dia buscando a presença de Deus antes de qualquer outra coisa. FIQUE NA FÉ (EXEMPLO)"],
    ["devocional-exemplo-ontem", emDias(-1), "Deus cuida de você (EXEMPLO)", "1 Pedro 5:7",
      "Graça e Paz! Lançando sobre ele toda a vossa ansiedade, porque ele tem cuidado de vós. Descanse no cuidado do Senhor. FIQUE NA FÉ (EXEMPLO)"],
    ["devocional-exemplo-amanha", emDias(1), "Força para continuar (EXEMPLO)", "Josué 1:9",
      "Graça e Paz! Sê forte e corajoso; não temas, nem te espantes, porque o Senhor, teu Deus, é contigo. FIQUE NA FÉ (EXEMPLO)"]
  ];
  igreja.devocionais = Array.isArray(igreja.devocionais) ? igreja.devocionais : [];
  devocionaisDemo.forEach(([id, data, titulo, versiculo, texto]) => {
    if (!igreja.devocionais.some(d => d.id === id)) igreja.devocionais.push({
      id, data, titulo, versiculo, texto, autor: "Pastor Exemplo",
      publicado: true, criadoEm: data, exemplo: true });
  });
  sincronizarDevocionalLegado(igreja);

  const podcastsDemo = [
    [PODCAST_EXEMPLO_SEMANA, iso(hoje), true],
    [PODCAST_EXEMPLO_ANTERIOR, emDias(-7), false],
    [PODCAST_EXEMPLO_VIDEO, emDias(-14), false]
  ];
  igreja.podcasts = Array.isArray(igreja.podcasts) ? igreja.podcasts : [];
  podcastsDemo.forEach(([modelo, data, semana]) => {
    let episodio = igreja.podcasts.find(e => e.id === modelo.id);
    if (!episodio) {
      episodio = { id: modelo.id, titulo: modelo.titulo,
        descricao: modelo.descricao, data, tipoMidia: modelo.tipoMidia,
        audioUrl: modelo.audioUrl || "", videoUrl: modelo.videoUrl || "",
        audioId: "", videoId: "", arquivoNome: modelo.arquivoNome || "",
        capa: fotoExemplo("Podcast", "#12294d", "#5b3a12"),
        publicado: true, semana, criadoEm: data, exemplo: true };
      igreja.podcasts.push(episodio);
    } else {
      /* Demo já semeada com o áudio gerado: migra para a mídia real
         sem tocar em mídia do visitante nem nos outros episódios. */
      migrarPodcastExemplo(igreja, modelo);
    }
  });
  sincronizarPodcastLegado(igreja);

  const baseDoc = { igreja: "Igreja Exemplo (demonstração) (EXEMPLO)",
    cidade: "Cidade Exemplo", pastor: "Pastor Exemplo",
    cargoPastor: "Pastor presidente", secretaria: "Secretaria Exemplo" };
  const documentoDemo = (id, modeloId, dados, dataEmissao, layout, arabesco) => {
    const montado = montarDocumento(modeloId, dados);
    return { id, igrejaId: "igreja-exemplo", modeloId,
      modeloTitulo: modeloDocumento(modeloId).titulo,
      referencia: montado.referencia, dataEmissao, dados,
      texto: protegerNumeroRegistroTexto(modeloId, dados, montado.texto),
      logo: igreja.documentoLogo, imagemMarca: igreja.documentoImagem,
      mostrarLogoTopo: true, marcaPosicoes: ["central", "cabecalho", "rodape"],
      intensidadeMarca: 10, layout, arabesco,
      emitidoPor: "Secretaria Exemplo", emitidoEm: dataEmissao + "T10:00:00.000Z",
      exemplo: true };
  };
  const maria = porId("u-membro"), joao = porId("u-membro2"), ana = porId("u-ana");
  garantir("documentos", [
    documentoDemo("doc-exemplo-certificado-batismo", "certificado-batismo",
      { ...baseDoc, nome: "Ana Exemplo", nascimento: ana.ficha.nascimento,
        dataBatismo: emDias(-30), localBatismo: "templo da Sede (EXEMPLO)",
        versiculo: "Marcos 16:16", dataEmissao: emDias(-30) },
      emDias(-30), "certificado", "cantos-dourados"),
    documentoDemo("doc-exemplo-certificado-membro", "certificado-membro",
      { ...baseDoc, nome: "Maria Exemplo", numeroRegistro: maria.numeroRegistro,
        dataAdmissao: emDias(-120), formaAdmissao: "Batismo", congregacao: "Sede",
        dataEmissao: emDias(-120) },
      emDias(-120), "certificado", "cantos-azul-dourado"),
    documentoDemo("doc-exemplo-certificado-crianca", "certificado-apresentacao-crianca",
      { ...baseDoc, nome: "Criança Exemplo", nascimento: emDias(-180),
        pai: "João Exemplo", mae: "Maria Exemplo", dataApresentacao: emDias(-20),
        versiculo: "Lucas 2:22", dataEmissao: emDias(-20) },
      emDias(-20), "classico", "cantos-dourados"),
    documentoDemo("doc-exemplo-ata-reuniao", "ata-reuniao",
      { ...baseDoc, numeroAta: "01/2026 (EXEMPLO)", dataReuniao: emDias(-15),
        horaInicio: "19:30", horaFim: "21:00", local: "sala da secretaria (EXEMPLO)",
        presidente: "Pastor Exemplo", secretario: "Secretaria Exemplo",
        presentes: "Pastor Exemplo\nSecretaria Exemplo\nTesoureira Exemplo\nPastora Moderadora Exemplo",
        pauta: "Calendário do mês\nCampanha de cestas básicas\nManutenção do templo",
        deliberacoes: "Aprovado o calendário do mês.\nAprovada a campanha de cestas básicas.\nTesouraria apresentará orçamento da manutenção.",
        dataEmissao: emDias(-15) },
      emDias(-15), "classico", "cantos-azul-dourado"),
    documentoDemo("doc-exemplo-ata-assembleia", "ata-assembleia",
      { ...baseDoc, numeroAta: "02/2026 (EXEMPLO)", tipoAssembleia: "Ordinária",
        dataAssembleia: emDias(-45), horaInicio: "18:00", horaFim: "20:00",
        local: "templo da Sede (EXEMPLO)", presidente: "Pastor Exemplo",
        secretario: "Secretaria Exemplo", quorum: "42 membros presentes (EXEMPLO)",
        presentes: "Lista de presença arquivada na secretaria (EXEMPLO).",
        pauta: "Relatório da tesouraria\nEleição da diretoria\nCalendário anual",
        deliberacoes: "Relatório aprovado por unanimidade.\nDiretoria eleita para o próximo biênio.\nCalendário anual aprovado.",
        dataEmissao: emDias(-45) },
      emDias(-45), "moderno", "moldura-completa"),
    documentoDemo("doc-exemplo-carta-transferencia", "carta-transferencia",
      { ...baseDoc, nome: "João Exemplo", numeroRegistro: joao.numeroRegistro,
        igrejaDestino: "Igreja Destino Exemplo", cidadeDestino: "Cidade Exemplo",
        dataAdmissao: emDias(-300), situacao: "Em comunhão e em atividade",
        observacoes: "Serve na recepção da Filial. (EXEMPLO)",
        dataEmissao: emDias(-5) },
      emDias(-5), "classico", "cantos-dourados"),
    documentoDemo("doc-exemplo-declaracao-membro", "declaracao-membro",
      { ...baseDoc, nome: "Maria Exemplo", numeroRegistro: maria.numeroRegistro,
        dataAdmissao: emDias(-120), congregacao: "Sede",
        situacao: "Membro ativo", finalidade: "comprovação de membresia (EXEMPLO)",
        dataEmissao: emDias(-3) },
      emDias(-3), "neutro-elegante", "cantos-neutros"),
    documentoDemo("doc-exemplo-nomeacao", "instrumento-nomeacao-posse",
      { ...baseDoc, nome: "Lúcia Exemplo", cargo: "Líder do ministério de jovens",
        area: "Sede", dataInicio: emDias(-60), periodo: "1 ano, renovável",
        atribuicoes: "Coordenar os cultos de jovens.\nAcompanhar novos convertidos.",
        dataEmissao: emDias(-60) },
      emDias(-60), "moderno", "faixas-douradas"),
    documentoDemo("doc-exemplo-recomendacao", "carta-recomendacao",
      { ...baseDoc, nome: "Ana Exemplo", numeroRegistro: ana.numeroRegistro,
        destinatario: "À instituição de destino (EXEMPLO)",
        tempoMembro: "membro ativa da Sede",
        qualidades: "Serve com fidelidade no ministério de crianças e tem bom testemunho. (EXEMPLO)",
        motivo: "Participação em curso de capacitação. (EXEMPLO)",
        dataEmissao: emDias(-7) },
      emDias(-7), "classico", "cantos-dourados"),
    documentoDemo("doc-exemplo-declaracao-pastor", "declaracao-pastor",
      { ...baseDoc, nome: "Pastor Exemplo",
        numeroRegistro: porId("u-pastor").numeroRegistro,
        cargo: "Pastor presidente", dataInicio: emDias(-900),
        finalidade: "comprovação de função pastoral (EXEMPLO)",
        dataEmissao: emDias(-2) },
      emDias(-2), "neutro-elegante", "cantos-neutros"),
    documentoDemo("doc-exemplo-oficio", "oficio",
      { ...baseDoc, numeroOficio: "01/2026 (EXEMPLO)",
        destinatario: "Instituição Exemplo", cargoDestinatario: "Diretoria",
        assunto: "Solicitação de parceria para ação social (EXEMPLO)",
        texto: "Solicitamos parceria para a campanha de cestas básicas destinada às famílias do bairro. (EXEMPLO)",
        dataEmissao: emDias(-4) },
      emDias(-4), "limpo", "nenhum"),
    documentoDemo("doc-exemplo-convite", "convite-oficial",
      { ...baseDoc, convidado: "Família Exemplo",
        evento: "Culto de aniversário da igreja (EXEMPLO)",
        dataEvento: emDias(21), horaEvento: "19:00",
        local: "templo da Sede", endereco: "Rua Exemplo, 100, Centro (EXEMPLO)",
        mensagem: "Será uma alegria celebrar com vocês. (EXEMPLO)",
        dataEmissao: emDias(-1) },
      emDias(-1), "certificado", "moldura-completa")
  ].filter(doc => camposFaltandoDocumento(doc.modeloId, doc.dados).length === 0));
  return estado;
}

function conteudoExemplo(estado) {
  const hoje = new Date();
  const iso = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0")
    + "-" + String(d.getDate()).padStart(2, "0");
  const amanha = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + 1);
  const emDias = n => iso(new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + n));
  const igreja = estado.igrejas.find(i => i.id === "igreja-exemplo");
  if (igreja) {
    padroesIgreja(igreja);
    if (!igreja.cultos.length) igreja.cultos = [
      { nome: "Culto da Família", diaSemana: 0, hora: "19:00", unidade: "Sede", endereco: "Rua Exemplo, 100, Centro (EXEMPLO)" },
      { nome: "Culto da Palavra", diaSemana: 3, hora: "20:00", unidade: "Sede", endereco: "Rua Exemplo, 100, Centro (EXEMPLO)" },
      { nome: "Escola Bíblica e Culto", diaSemana: 0, hora: "09:00", unidade: "Filial", endereco: "Av. Exemplo, 200, Bairro Exemplo (EXEMPLO)" },
      { nome: "Culto de Oração", diaSemana: 2, hora: "20:00", unidade: "Filial", endereco: "Av. Exemplo, 200, Bairro Exemplo (EXEMPLO)" }
    ];
    if (!igreja.unidadesInfo.Sede.endereco) igreja.unidadesInfo.Sede =
      { endereco: "Rua Exemplo, 100, Centro (EXEMPLO)", foto: fotoExemplo("Sede", "#12294d", "#1b3a6b") };
    if (!igreja.unidadesInfo.Filial || !igreja.unidadesInfo.Filial.endereco) igreja.unidadesInfo.Filial =
      { endereco: "Av. Exemplo, 200, Bairro Exemplo (EXEMPLO)", foto: fotoExemplo("Filial", "#5b3a12", "#8a5a1d") };
    if (!igreja.pix.chave) igreja.pix =
      { chave: "igreja@exemplo.com", nome: "Igreja Exemplo (EXEMPLO)", banco: "Banco Exemplo" };
    if (!igreja.devocional.titulo) igreja.devocional = { data: iso(hoje),
      titulo: "Firmes na fé (EXEMPLO)", versiculo: "Salmos 27:4",
      texto: "Graça e Paz! Uma coisa peço ao Senhor: habitar na casa do Senhor todos os dias da minha vida. "
        + "Comece o dia buscando a presença de Deus antes de qualquer outra coisa. FIQUE NA FÉ (EXEMPLO)" };
    if (!igreja.podcast.titulo) igreja.podcast = { data: iso(hoje),
      titulo: PODCAST_EXEMPLO_SEMANA.titulo,
      descricao: PODCAST_EXEMPLO_SEMANA.descricao,
      audioUrl: PODCAST_EXEMPLO_SEMANA.audioUrl };
    padroesIgreja(igreja);
    if (!igreja.podcastExemplosSemeados) {
      igreja.podcastExemplosSemeados = true;
      if (!igreja.podcasts.some(e => e.id === "podcast-exemplo-anterior")) {
        igreja.podcasts.push({ id: PODCAST_EXEMPLO_ANTERIOR.id,
          titulo: PODCAST_EXEMPLO_ANTERIOR.titulo,
          descricao: PODCAST_EXEMPLO_ANTERIOR.descricao,
          data: emDias(-7), tipoMidia: "audio",
          audioUrl: PODCAST_EXEMPLO_ANTERIOR.audioUrl, videoUrl: "",
          audioId: "", videoId: "",
          arquivoNome: PODCAST_EXEMPLO_ANTERIOR.arquivoNome, capa: "",
          publicado: true, semana: false, criadoEm: emDias(-7), exemplo: true });
      }
    }
  }
  const maria = estado.usuarios.find(u => u.id === "u-membro");
  if (maria && !maria.ficha) maria.ficha = {
    nascimento: "1990-" + iso(hoje).slice(5), telefone: "(31) 90000-0000 (EXEMPLO)",
    endereco: "Rua Exemplo, 10, Centro (EXEMPLO)", congregacao: "Sede", batismo: "Sim",
    cargo: "Membro", ministerio: "Louvor", estadoCivil: "Solteira", comoConheceu: "Convite de uma amiga" };
  if (!estado.usuarios.some(u => u.id === "u-membro2")) estado.usuarios.push({
    id: "u-membro2", igrejaId: "igreja-exemplo", nome: "João Exemplo",
    email: "joao@exemplo.com", senha: "igreja", tipo: "membro", papel: null,
    ficha: { nascimento: "1988-" + iso(amanha).slice(5), telefone: "(31) 91111-1111 (EXEMPLO)",
      endereco: "Av. Exemplo, 20, Bairro Exemplo (EXEMPLO)", congregacao: "Filial", batismo: "Sim",
      cargo: "Membro", ministerio: "Recepção", estadoCivil: "Casado", comoConheceu: "Culto de domingo" } });
  if (!estado.usuarios.some(u => u.id === "u-pastor")) estado.usuarios.push({
    id: "u-pastor", igrejaId: "igreja-exemplo", nome: "Pastor Exemplo",
    email: "pastor@exemplo.com", senha: "igreja", tipo: "membro", papel: null,
    ficha: { nascimento: "1980-05-10", telefone: "", endereco: "", congregacao: "Sede",
      batismo: "Sim", cargo: "Pastor", ministerio: "Pastoral", estadoCivil: "Casado",
      comoConheceu: "Fundador" } });
  estado.postagens = estado.postagens || [];
  if (!estado.postagens.length) estado.postagens = [
    { id: "post-exemplo-1", igrejaId: "igreja-exemplo", autorId: "u-pastor", nome: "Pastor Exemplo",
      cargo: "Pastor", texto: "Graça e Paz, igreja! Domingo teremos Santa Ceia. Prepare o coração e traga sua família. (EXEMPLO)",
      data: iso(hoje), curtidas: ["u-membro2"], exemplo: true,
      comentarios: [{ id: "com-exemplo-1", autorId: "u-membro", nome: "Maria Exemplo", cargo: "Membro",
        texto: "Amém! Estaremos lá. (EXEMPLO)", data: iso(hoje) }] },
    { id: "post-exemplo-2", igrejaId: "igreja-exemplo", autorId: "u-membro2", nome: "João Exemplo",
      cargo: "Membro", texto: "Agradeço a Deus pela semana de oração. Foi bênção! (EXEMPLO)",
      data: emDias(-1), curtidas: [], comentarios: [], exemplo: true }
  ];
  estado.avisos = estado.avisos || [];
  if (!estado.avisos.length) estado.avisos = [
    { id: "aviso-exemplo-1", igrejaId: "igreja-exemplo", titulo: "Santa Ceia neste domingo (EXEMPLO)",
      texto: "Neste domingo teremos Santa Ceia nos cultos da Sede e da Filial. Chegue um pouco mais cedo para orarmos juntos.",
      data: iso(hoje), autor: "Secretaria Exemplo", exemplo: true },
    { id: "aviso-exemplo-2", igrejaId: "igreja-exemplo", titulo: "Ensaio do louvor (EXEMPLO)",
      texto: "O ensaio do ministério de louvor será no sábado, às 16h, na Sede.",
      data: emDias(-2), autor: "Secretaria Exemplo", exemplo: true }
  ];
  estado.eventos = estado.eventos || [];
  if (!estado.eventos.length) estado.eventos = [
    { id: "evento-exemplo-1", igrejaId: "igreja-exemplo", titulo: "Vigília de Oração (EXEMPLO)",
      data: emDias(1), hora: "22:00", unidade: "Sede", endereco: "Rua Exemplo, 100, Centro (EXEMPLO)",
      descricao: "Uma noite de oração, louvor e Palavra. Traga sua Bíblia.", exemplo: true },
    { id: "evento-exemplo-2", igrejaId: "igreja-exemplo", titulo: "Batismo nas Águas (EXEMPLO)",
      data: emDias(9), hora: "09:00", unidade: "Filial", endereco: "Av. Exemplo, 200, Bairro Exemplo (EXEMPLO)",
      descricao: "Celebração do batismo dos novos irmãos. Convide sua família.", exemplo: true },
    { id: "evento-exemplo-passado", igrejaId: "igreja-exemplo", titulo: "Evento Passado (EXEMPLO)",
      data: emDias(-3), hora: "19:00", unidade: "Sede", endereco: "Rua Exemplo, 100, Centro (EXEMPLO)",
      descricao: "Este evento já passou e não aparece na lista.", exemplo: true }
  ];
  estado.notificacoes = estado.notificacoes || [];
  estado.documentos = Array.isArray(estado.documentos) ? estado.documentos : [];
  estado.contatosDesenvolvedor = Array.isArray(estado.contatosDesenvolvedor)
    ? estado.contatosDesenvolvedor : [];
  estado.pedidosSenha = Array.isArray(estado.pedidosSenha)
    ? estado.pedidosSenha : [];
  estado.parabens = estado.parabens || [];
  estado.pedidos = estado.pedidos || [];
  if (!estado.pedidos.length) estado.pedidos = [
    { id: "pedido-exemplo-1", igrejaId: "igreja-exemplo", autorId: "u-membro2", nome: "João Exemplo",
      texto: "Peço oração pela saúde da minha mãe. (EXEMPLO)", data: iso(hoje),
      visibilidade: "publica", orando: ["u-membro"], exemplo: true }
  ];
  estado.modulos = Array.isArray(estado.modulos) ? estado.modulos : [];
  if (!estado.modulos.some(i => i.id === "mod-ex-departamento-louvor")) {
    const itemEx = (id, modulo, dados) => ({ id, igrejaId: "igreja-exemplo",
      modulo, dados, criadoPor: "u-admin", criadoEm: iso(hoje), exemplo: true });
    estado.modulos.push(
      itemEx("mod-ex-departamento-louvor", "departamento",
        { nome: "Louvor (EXEMPLO)", descricao: "Ministério de louvor e adoração.",
          liderId: "u-membro", membros: ["u-membro", "u-membro2"] }),
      itemEx("mod-ex-escala-louvor", "escala",
        { departamentoId: "mod-ex-departamento-louvor", titulo: "Culto da Família (EXEMPLO)",
          data: emDias(2), hora: "19:00", local: "Sede",
          participantes: ["u-membro", "u-membro2"], obs: "Chegar às 18h para passagem de som." }),
      itemEx("mod-ex-grupo", "grupo",
        { nome: "Célula Vida Nova (EXEMPLO)", tipo: "Célula", liderId: "u-membro2",
          moderadores: ["u-membro2"], membros: ["u-membro", "u-membro2"],
          dia: "Quarta", hora: "20:00", local: "Casa do João (EXEMPLO)",
          descricao: "Estudo e comunhão." }),
      itemEx("mod-ex-kids-turma", "kids-turma",
        { nome: "Kids 4 a 6 anos (EXEMPLO)", faixa: "4 a 6 anos",
          moderadores: ["u-membro"], dia: "Domingo", hora: "19:00", local: "Sala Kids" }),
      itemEx("mod-ex-kids-crianca", "kids-crianca",
        { nome: "Criança Exemplo", nascimento: "", turmaId: "mod-ex-kids-turma",
          responsavelId: "u-membro", responsavelNome: "Maria Exemplo",
          telefone: "", obs: "" }),
      itemEx("mod-ex-ensino", "ensino",
        { nome: "Escola Bíblica (EXEMPLO)", tipo: "Escola", professorId: "u-pastor",
          alunos: ["u-membro"], dia: "Domingo", hora: "09:00", local: "Sede",
          descricao: "Estudo da Palavra." }),
      itemEx("mod-ex-patrimonio", "patrimonio",
        { nome: "Cadeiras do templo (EXEMPLO)", categoria: "Móveis",
          quantidade: 120, valor: 9600, local: "Sede", estado: "Bom", obs: "" }),
      itemEx("mod-ex-conta", "conta",
        { nome: "Energia elétrica (EXEMPLO)", tipo: "variavel", valor: 286.40,
          vencimento: emDias(2), recorrencia: "mensal", pagoEm: "", obs: "" }),
      itemEx("mod-ex-mural-louvor", "mural-ministerio",
        { departamentoId: "mod-ex-departamento-louvor", titulo: "Ensaio de sábado (EXEMPLO)",
          texto: "Ensaio do louvor sábado às 16h na Sede.", autorId: "u-membro",
          autorNome: "Maria Exemplo", data: iso(hoje) }),
      itemEx("mod-ex-visita", "visita",
        { autorId: "u-membro", autorNome: "Maria Exemplo", telefone: "",
          endereco: "Rua Exemplo, 10 (EXEMPLO)", motivo: "Visita de oração (EXEMPLO)",
          dataPreferida: emDias(3), status: "pendente", obsPastoral: "" }));
  }
  /* Segunda igreja de exemplo, para Desenvolvedor: Angel, K. testar bloquear/liberar
     uma igreja sem afetar a outra. Só entra se ainda não existir;
     plano e bloqueio que Desenvolvedor: Angel, K. mudar nunca são desfeitos aqui. */
  if (!estado.igrejas.some(i => i.id === "igreja-exemplo-dois")) {
    estado.igrejas.push(padroesIgreja({ id: "igreja-exemplo-dois",
      nome: "Igreja Exemplo Dois (EXEMPLO)", unidades: ["Sede"], exemplo: true,
      planoTipo: "completo", plano: "mensal", planoUsuarios: 80,
      planoValor: 64, planoPagamentoEm: null,
      planoAte: emDias(20), planoBloqueado: false,
      aviso: "Graça e Paz! Igreja de exemplo para testar o plano. (EXEMPLO)",
      cultos: [{ nome: "Culto da Família", diaSemana: 0, hora: "19:00",
        unidade: "Sede", endereco: "Rua Exemplo Dois, 300 (EXEMPLO)" }] }));
  }
  [["u2-suporte", "Tesouraria Exemplo Dois", "suporte2@exemplo.com", "dizimo", "financeiro", "lancar"],
   ["u2-pastoral", "Secretaria Exemplo Dois", "pastoral2@exemplo.com", "1234", "administrativo", null],
   ["u2-membro", "Membro Exemplo Dois", "membro2@exemplo.com", "igreja", "membro", null]
  ].forEach(([id, nome, email, senha, tipo, papel]) => {
    if (!estado.usuarios.some(u => u.id === id)) estado.usuarios.push({
      id, igrejaId: "igreja-exemplo-dois", nome, email, senha, tipo, papel, ficha: {} });
  });
  const senhasExemplo = { "admin@exemplo.com": "1234", "financeiro@exemplo.com": "dizimo",
    "lancar@exemplo.com": "dizimo", "ver@exemplo.com": "dizimo",
    "membro@exemplo.com": "igreja", "joao@exemplo.com": "igreja", "pastor@exemplo.com": "igreja",
    "suporte2@exemplo.com": "dizimo", "pastoral2@exemplo.com": "1234", "membro2@exemplo.com": "igreja" };
  estado.usuarios.forEach(u => {
    u.ficha = u.ficha || {};
    if (senhasExemplo[u.email]) u.senha = senhasExemplo[u.email];
  });
  estado.igrejas.forEach(padroesIgreja);
  estado.usuarios.forEach(normalizarPermissoesUsuario);
  /* Número de registro único de cada membro (Junio, 30/12/2026):
     membro antigo sem número recebe na ordem de cadastro. */
  garantirNumerosRegistro(estado.usuarios, iso(hoje));
  semearDemoCompleta(estado, { hoje, iso, amanha, emDias });
  return estado;
}

function estadoInicial() {
  return {
    igrejas: [{ id: "igreja-exemplo", nome: "Igreja Exemplo (demonstração)", unidades: ["Sede", "Filial"],
      exemplo: true, planoTipo: "completo", plano: "mensal", planoUsuarios: 45,
      planoValor: 50, planoPagamentoEm: null,
      planoAte: "2027-01-31", planoBloqueado: false,
      aviso: "Graça e Paz! Neste domingo teremos Santa Ceia. Traga sua família. (EXEMPLO)",
      cultos: [
        { nome: "Culto da Família", diaSemana: 0, hora: "19:00", unidade: "Sede", endereco: "Rua Exemplo, 100, Centro (EXEMPLO)" },
        { nome: "Culto da Palavra", diaSemana: 3, hora: "20:00", unidade: "Sede", endereco: "Rua Exemplo, 100, Centro (EXEMPLO)" },
        { nome: "Escola Bíblica e Culto", diaSemana: 0, hora: "09:00", unidade: "Filial", endereco: "Av. Exemplo, 200, Bairro Exemplo (EXEMPLO)" },
        { nome: "Culto de Oração", diaSemana: 2, hora: "20:00", unidade: "Filial", endereco: "Av. Exemplo, 200, Bairro Exemplo (EXEMPLO)" }
      ] }],
    usuarios: [
      { id: "u-admin", igrejaId: "igreja-exemplo", nome: "Secretaria Exemplo", email: "admin@exemplo.com", senha: "1234", tipo: "administrativo", papel: null },
      { id: "u-financeiro", igrejaId: "igreja-exemplo", nome: "Tesoureira Exemplo", email: "financeiro@exemplo.com", senha: "dizimo", tipo: "financeiro", papel: "lancar" },
      { id: "u-lancar", igrejaId: "igreja-exemplo", nome: "Auxiliar Exemplo", email: "lancar@exemplo.com", senha: "dizimo", tipo: "financeiro", papel: "lancar" },
      { id: "u-ver", igrejaId: "igreja-exemplo", nome: "Conselho Exemplo", email: "ver@exemplo.com", senha: "dizimo", tipo: "financeiro", papel: "ver" },
      { id: "u-membro", igrejaId: "igreja-exemplo", nome: "Maria Exemplo", email: "membro@exemplo.com", senha: "igreja", tipo: "membro", papel: null }
    ],
    lancamentos: exemplos(),
    pedidos: [],
    postagens: [], avisos: [], eventos: [], notificacoes: [], parabens: [],
    documentos: [], contatosDesenvolvedor: [], pedidosSenha: [], modulos: [],
    sessaoUsuarioId: null
  };
}
function carregar() {
  try {
    const bruto = localStorage.getItem(CHAVE);
    if (bruto) { const e = JSON.parse(bruto);
      if (e && e.igrejas && e.usuarios && e.usuarios.every(u => u.tipo)) return conteudoExemplo(e); }
  } catch (_) { /* começa de novo */ }
  return conteudoExemplo(estadoInicial());
}
function salvar() {
  try { localStorage.setItem(CHAVE, JSON.stringify(estado)); }
  catch (_) { recado("Não consegui guardar neste aparelho. Arquivo muito grande?"); return false; }
  if (typeof agendarSincronizacaoReal === "function") agendarSincronizacaoReal();
  return true;
}
const usuarioAtual = () => estado.usuarios.find(u => u.id === estado.sessaoUsuarioId) || null;
const igrejaAtual = () => { const u = usuarioAtual(); return u ? estado.igrejas.find(i => i.id === u.igrejaId) : null; };
const TEMAS_IGREJA = ["padrao", "verde", "vinho", "marrom", "roxo"];
const temaDaIgreja = igreja => {
  const tema = igreja && igreja.unidadesInfo
    && igreja.unidadesInfo._personalizacao
    && igreja.unidadesInfo._personalizacao.tema;
  return TEMAS_IGREJA.includes(tema) ? tema : "padrao";
};
function aplicarTemaIgreja(igreja) {
  document.documentElement.dataset.temaIgreja = temaDaIgreja(igreja);
}
/* Logos separadas (Junio, 31/12/2026): aplicativo e documentos têm
   uploads independentes. Igrejas antigas, que só tinham a logo dos
   documentos, continuam vendo essa imagem no aplicativo até a
   Pastoral enviar ou remover a logo própria do aplicativo. */
function logoAplicativoDaIgreja(igreja) {
  const personalizacao = igreja && igreja.unidadesInfo
    && igreja.unidadesInfo._personalizacao;
  if (personalizacao
      && Object.prototype.hasOwnProperty.call(personalizacao, "logoAplicativo")) {
    return typeof personalizacao.logoAplicativo === "string"
      ? personalizacao.logoAplicativo : "";
  }
  return igreja && typeof igreja.documentoLogo === "string"
    ? igreja.documentoLogo : "";
}
function definirLogoAplicativo(igreja, imagem) {
  igreja.unidadesInfo = igreja.unidadesInfo || {};
  igreja.unidadesInfo._personalizacao = {
    ...(igreja.unidadesInfo._personalizacao || {}),
    logoAplicativo: imagem || "" };
}
function preservarLogoAplicativoAtual(igreja) {
  const personalizacao = igreja && igreja.unidadesInfo
    && igreja.unidadesInfo._personalizacao;
  if (igreja && !(personalizacao && Object.prototype.hasOwnProperty.call(
      personalizacao, "logoAplicativo")) && igreja.documentoLogo) {
    definirLogoAplicativo(igreja, igreja.documentoLogo);
  }
}
const lancamentosDaIgreja = () => { const i = igrejaAtual();
  return i ? estado.lancamentos.filter(l => l.igrejaId === i.id) : []; };
/* Área aberta na sessão: pastor (administrativo) troca entre Suporte,
   Pastoral e Membro sem sair; os demais ficam na área do login deles.
   Se a área guardada não estiver liberada pelo plano ou pelos dias,
   volta para a primeira área liberada da pessoa. */
function areaAtual() {
  const usuario = usuarioAtual(), igreja = igrejaAtual();
  if (!usuario) return null;
  const liberadas = areasLiberadasUsuario(usuario, igreja, hojeISO());
  if (liberadas.includes(estado.sessaoArea)) return estado.sessaoArea;
  return liberadas[0] || areasDoUsuario(usuario)[0] || usuario.tipo;
}
const papelAtual = () => papelEfetivo(usuarioAtual(), areaAtual());

function recado(texto) {
  const el = $("recado"); el.textContent = texto; el.hidden = false;
  clearTimeout(recado._t); recado._t = setTimeout(() => { el.hidden = true; }, 3400);
}

/* ---------- banco real (Junio, 30/12/2026) ----------
   Em redesinodo.com.br, login e dados valem entre aparelhos pelo
   Supabase existente, tabelas sinodo_* separadas e regras por login,
   área, igreja e plano. Igrejas de exemplo marcadas EXEMPLO e o link
   local continuam no aparelho, sem cadastrar cliente real. */
const CFG_SINODO = window.SINODO_CONFIG || {};
const MODO_REAL = !!(CFG_SINODO.supabaseUrl && CFG_SINODO.supabaseAnonKey
  && (location.hostname === (CFG_SINODO.dominioReal || "redesinodo.com.br")
    || location.hostname === "www." + (CFG_SINODO.dominioReal || "redesinodo.com.br")
    || window.__SINODO_BANCO_REAL__ === true));
let authReal = null;
try { authReal = JSON.parse(localStorage.getItem("sinodo-auth-v1") || "null"); }
catch (_) { authReal = null; }
let igrejaRealId = null;
let donoReal = false;
let snapshotRemoto = null;
let snapshotDono = null;
let sincronizandoReal = false;
let sincronizacaoPendente = false;
let tokenRecuperacaoReal = "";
const ehUuid = valor =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(valor || ""));
const cloneReal = valor => JSON.parse(JSON.stringify(valor == null ? null : valor));
function guardarAuthReal(sessao) {
  authReal = sessao && sessao.access_token ? sessao : null;
  try {
    if (authReal) localStorage.setItem("sinodo-auth-v1", JSON.stringify(authReal));
    else localStorage.removeItem("sinodo-auth-v1");
  } catch (_) { /* sessão só nesta abertura */ }
}
async function apiReal(caminho, opcoes, token, semRepetir) {
  const dados = opcoes || {};
  const cabecalhos = { apikey: CFG_SINODO.supabaseAnonKey,
    Authorization: "Bearer " + (token || (authReal && authReal.access_token)
      || CFG_SINODO.supabaseAnonKey), ...(dados.headers || {}) };
  if (dados.body != null && typeof dados.body === "string"
      && !cabecalhos["Content-Type"]) cabecalhos["Content-Type"] = "application/json";
  const buscar = window.__SINODO_FETCH_SIMULADO__ || fetch;
  const resposta = await buscar(CFG_SINODO.supabaseUrl + caminho,
    { ...dados, headers: cabecalhos });
  const texto = await resposta.text();
  let corpo = null;
  try { corpo = texto ? JSON.parse(texto) : null; } catch (_) { corpo = texto; }
  if (resposta.status === 401 && !semRepetir && authReal && authReal.refresh_token
      && !caminho.startsWith("/auth/v1/token")) {
    const renovada = await apiReal("/auth/v1/token?grant_type=refresh_token",
      { method: "POST", body: JSON.stringify({ refresh_token: authReal.refresh_token }) },
      CFG_SINODO.supabaseAnonKey, true).catch(() => null);
    if (renovada && renovada.access_token) {
      guardarAuthReal(renovada);
      return apiReal(caminho, opcoes, token, true);
    }
  }
  if (!resposta.ok) {
    const erro = new Error((corpo && (corpo.message || corpo.msg
      || corpo.error_description || corpo.error)) || ("Erro " + resposta.status));
    erro.status = resposta.status; erro.corpo = corpo;
    throw erro;
  }
  return corpo;
}
const rpcReal = (nome, parametros, token) =>
  apiReal("/rest/v1/rpc/" + nome,
    { method: "POST", body: JSON.stringify(parametros || {}) }, token);
async function authRealEntrar(email, senha) {
  const sessao = await apiReal("/auth/v1/token?grant_type=password",
    { method: "POST", body: JSON.stringify({ email, password: senha }) },
    CFG_SINODO.supabaseAnonKey, true);
  guardarAuthReal(sessao);
  return sessao;
}
async function authRealCadastrar(email, senha, nome) {
  return apiReal("/auth/v1/signup",
    { method: "POST", body: JSON.stringify({ email, password: senha,
        data: { nome: nome || "" } }) },
    CFG_SINODO.supabaseAnonKey, true);
}
async function authRealRecuperar(email) {
  const destino = "https://" + (CFG_SINODO.dominioReal || "redesinodo.com.br") + "/";
  return apiReal("/auth/v1/recover?redirect_to=" + encodeURIComponent(destino),
    { method: "POST", body: JSON.stringify({ email }) },
    CFG_SINODO.supabaseAnonKey, true);
}
const dataDeTimestamp = valor => String(valor || "").slice(0, 10);
function igrejaDoBanco(linha) {
  return padroesIgreja({ id: linha.id, nome: linha.nome,
    unidades: linha.unidades || ["Sede"], unidadesInfo: linha.unidades_info || {},
    aviso: linha.aviso || "", horarios: linha.horarios || "",
    horariosObservacao: linha.horarios_observacao || "",
    cultos: linha.cultos || [],
    pix: { chave: linha.pix_chave || "", nome: linha.pix_nome || "",
      banco: linha.pix_banco || "" },
    devocional: linha.devocional || {}, podcast: linha.podcast || {},
    devocionais: [], podcasts: [],
    documentoLogo: linha.documento_logo || "",
    documentoImagem: linha.documento_imagem || "",
    planoTipo: linha.plano_tipo || null, plano: linha.plano || null,
    planoUsuarios: linha.plano_usuarios == null ? null : Number(linha.plano_usuarios),
    planoValor: linha.plano_valor == null ? null : Number(linha.plano_valor),
    planoPagamentoEm: linha.plano_pagamento_em || null,
    planoAte: linha.plano_ate || null, planoBloqueado: !!linha.plano_bloqueado,
    planoGratis: !!linha.plano_gratis,
    planoGratisLimites: linha.plano_gratis_limites || null,
    planoLimitesExcecao: linha.plano_limites_excecao || {},
    planoTeste: !!linha.plano_teste, planoTesteInicio: linha.plano_teste_inicio || null,
    planoTesteDias: linha.plano_teste_dias || null,
    planoTesteAreas: linha.plano_teste_areas || [],
    solicitacaoTeste: linha.solicitacao_teste || null, exemplo: false });
}
function usuarioDoBanco(acesso, ficha) {
  const usuario = { id: acesso.user_id, igrejaId: acesso.igreja_id,
    nome: acesso.nome, email: acesso.email || "", senha: "",
    tipo: acesso.tipo, papel: acesso.papel || null,
    numeroRegistro: acesso.numero_registro || "",
    cadastroEm: dataDeTimestamp(acesso.criado_em), ficha: ficha || {} };
  if (acesso.membro !== undefined || acesso.suporte_papel !== undefined
      || acesso.pastoral_nivel !== undefined) {
    usuario.acessoMembro = !!acesso.membro;
    usuario.acessoSuporte = acesso.suporte_papel || null;
    usuario.acessoPastoral = acesso.pastoral_nivel || null;
  }
  return normalizarPermissoesUsuario(usuario);
}
function fichaDoBanco(linha) {
  if (!linha) return {};
  return { nascimento: linha.nascimento || "", telefone: linha.telefone || "",
    endereco: linha.endereco || "", congregacao: linha.congregacao || "",
    batismo: linha.batismo || "", cargo: linha.cargo || "",
    ministerio: linha.ministerio || "", estadoCivil: linha.estado_civil || "",
    comoConheceu: linha.como_conheceu || "" };
}
async function buscarTabelaReal(tabela, filtro) {
  try {
    return await apiReal("/rest/v1/" + tabela + "?select=*&" + filtro) || [];
  } catch (_) { return []; }
}
function substituirColecaoReal(nome, igrejaId, itens) {
  estado[nome] = (estado[nome] || []).filter(item => item.igrejaId !== igrejaId)
    .concat(itens);
}
async function carregarDadosReais(areaPedida) {
  if (!authReal || !authReal.user) throw new Error("sem sessão");
  const acessos = await apiReal("/rest/v1/sinodo_acessos?select=*&user_id=eq."
    + authReal.user.id);
  if (!acessos || !acessos.length) {
    const erro = new Error("sem acesso"); erro.semAcesso = true; throw erro;
  }
  const acesso = acessos[0], igrejaId = acesso.igreja_id;
  const igrejas = await apiReal("/rest/v1/sinodo_igrejas?select=*&id=eq." + igrejaId);
  if (!igrejas || !igrejas.length) {
    const erro = new Error("sem acesso"); erro.semAcesso = true; throw erro;
  }
  const igreja = igrejaDoBanco(igrejas[0]);
  const eu = usuarioDoBanco(acesso, {});
  if (areaPedida && !areasDoUsuario(eu).includes(areaPedida)) {
    const erro = new Error("área inválida"); erro.areaInvalida = true; throw erro;
  }
  const liberadas = areasLiberadasUsuario(eu, igreja, hojeISO());
  const pastoral = ehPastoralUsuario(eu)
    && liberadas.includes("administrativo");
  const gerenciador = ehGerenciadorUsuario(eu) && pastoral;
  const comunidade = liberadas.includes("administrativo")
    || liberadas.includes("membro");
  let usuarios = [eu];
  if (gerenciador) {
    const todos = await buscarTabelaReal("sinodo_acessos", "igreja_id=eq." + igrejaId);
    const fichas = await buscarTabelaReal("sinodo_fichas", "igreja_id=eq." + igrejaId);
    usuarios = todos.map(item => usuarioDoBanco(item,
      fichaDoBanco(fichas.find(f => f.user_id === item.user_id))));
    if (!usuarios.some(u => u.id === eu.id)) usuarios.push(eu);
  } else if (comunidade) {
    const membros = await rpcReal("sinodo_membros_comunidade",
      { p_igreja: igrejaId }).catch(() => []);
    const minhaFicha = await buscarTabelaReal("sinodo_fichas",
      "igreja_id=eq." + igrejaId + "&user_id=eq." + eu.id);
    usuarios = (membros || []).map(membro => normalizarPermissoesUsuario({
      id: membro.user_id, igrejaId, nome: membro.nome,
      email: membro.user_id === eu.id ? eu.email : "", senha: "",
      tipo: membro.tipo, papel: membro.suporte_papel || null,
      acessoMembro: membro.membro !== undefined ? !!membro.membro
        : membro.tipo === "membro" || membro.tipo === "administrativo",
      acessoSuporte: membro.suporte_papel || null,
      acessoPastoral: membro.pastoral_nivel || null,
      numeroRegistro: membro.numero_registro || "",
      ficha: membro.user_id === eu.id ? fichaDoBanco(minhaFicha[0])
        : { nascimento: membro.nascimento || "", cargo: membro.cargo || "" } }));
    if (!usuarios.some(u => u.id === eu.id)) {
      eu.ficha = fichaDoBanco(minhaFicha[0]); usuarios.push(eu);
    }
  } else {
    const minhaFicha = await buscarTabelaReal("sinodo_fichas",
      "igreja_id=eq." + igrejaId + "&user_id=eq." + eu.id);
    eu.ficha = fichaDoBanco(minhaFicha[0]);
  }
  const filtroIgreja = "igreja_id=eq." + igrejaId;
  const [lancamentos, postagens, comentarios, curtidas, avisos, eventos,
    notificacoes, lidas, parabens, pedidos, orando, devocionais, podcasts,
    documentos, modulos] = await Promise.all([
    liberadas.includes("financeiro")
      ? buscarTabelaReal("sinodo_lancamentos", filtroIgreja + "&order=data.desc") : [],
    comunidade ? buscarTabelaReal("sinodo_postagens", filtroIgreja + "&order=criado_em.desc") : [],
    comunidade ? buscarTabelaReal("sinodo_comentarios", filtroIgreja + "&order=criado_em.asc") : [],
    comunidade ? buscarTabelaReal("sinodo_curtidas", "limit=10000") : [],
    comunidade ? buscarTabelaReal("sinodo_avisos", filtroIgreja + "&order=criado_em.desc") : [],
    comunidade ? buscarTabelaReal("sinodo_eventos", filtroIgreja + "&order=data.asc") : [],
    comunidade ? buscarTabelaReal("sinodo_notificacoes", filtroIgreja + "&order=criado_em.desc") : [],
    comunidade ? buscarTabelaReal("sinodo_notificacoes_lidas", "user_id=eq." + eu.id) : [],
    comunidade ? buscarTabelaReal("sinodo_parabens", filtroIgreja + "&order=criado_em.desc") : [],
    comunidade ? buscarTabelaReal("sinodo_pedidos_oracao", filtroIgreja + "&order=criado_em.desc") : [],
    comunidade ? buscarTabelaReal("sinodo_orando", "limit=10000") : [],
    comunidade || pastoral
      ? buscarTabelaReal("sinodo_devocionais", filtroIgreja + "&order=data.desc") : [],
    comunidade || pastoral
      ? buscarTabelaReal("sinodo_podcasts", filtroIgreja + "&order=data.desc") : [],
    gerenciador ? buscarTabelaReal("sinodo_documentos", filtroIgreja + "&order=emitido_em.desc") : [],
    buscarTabelaReal("sinodo_modulos_itens", filtroIgreja + "&order=criado_em.desc")
  ]);
  igreja.devocionais = devocionais.map(d => ({ id: d.id, data: d.data,
    titulo: d.titulo, versiculo: d.versiculo || "", texto: d.texto,
    autor: d.autor_nome || "", publicado: d.publicado !== false,
    criadoEm: d.criado_em || "" }));
  igreja.podcasts = podcasts.map(p => ({ id: p.id, titulo: p.titulo,
    descricao: p.descricao || "", data: p.data,
    tipoMidia: p.tipo_midia || "audio",
    audioUrl: p.audio_url || "", videoUrl: p.video_url || "",
    audioCaminho: p.audio_caminho || "", videoCaminho: p.video_caminho || "",
    audioId: "", videoId: "",
    arquivoNome: p.arquivo_nome || "", arquivoTamanho: p.arquivo_tamanho || 0,
    capa: p.capa || "",
    publicado: p.publicado !== false, semana: !!p.semana,
    criadoEm: p.criado_em || "", exemplo: false }));
  padroesIgreja(igreja);
  estado.igrejas = estado.igrejas.filter(i => i.id !== igrejaId).concat([igreja]);
  estado.usuarios = estado.usuarios.filter(u => u.igrejaId !== igrejaId).concat(usuarios);
  substituirColecaoReal("lancamentos", igrejaId, lancamentos.map(l => ({
    id: l.id, igrejaId, tipo: l.tipo, categoria: l.categoria,
    valor: Number(l.valor), data: l.data, unidade: l.unidade, forma: l.forma,
    nome: l.nome || "", obs: l.observacao || "", comprovante: l.comprovante || "",
    exemplo: !!l.exemplo })));
  substituirColecaoReal("postagens", igrejaId, postagens.map(p => ({
    id: p.id, igrejaId, autorId: p.autor_id, nome: p.nome, cargo: p.cargo || "",
    texto: p.texto, data: dataDeTimestamp(p.criado_em), exemplo: false,
    curtidas: curtidas.filter(c => c.postagem_id === p.id).map(c => c.user_id),
    comentarios: comentarios.filter(c => c.postagem_id === p.id).map(c => ({
      id: c.id, autorId: c.autor_id, nome: c.nome, cargo: c.cargo || "",
      texto: c.texto, data: dataDeTimestamp(c.criado_em) })) })));
  substituirColecaoReal("avisos", igrejaId, avisos.map(a => ({ id: a.id, igrejaId,
    titulo: a.titulo, texto: a.texto, autor: a.autor || "",
    data: dataDeTimestamp(a.criado_em), exemplo: false })));
  substituirColecaoReal("eventos", igrejaId, eventos.map(e => ({ id: e.id, igrejaId,
    titulo: e.titulo, data: e.data, hora: String(e.hora || "19:00").slice(0, 5),
    unidade: e.unidade || "", endereco: e.endereco || "",
    descricao: e.descricao || "", exemplo: false })));
  substituirColecaoReal("notificacoes", igrejaId, notificacoes.map(n => ({
    id: n.id, igrejaId, titulo: n.titulo, texto: n.texto,
    data: dataDeTimestamp(n.criado_em),
    lidaPor: lidas.filter(l => l.notificacao_id === n.id).map(l => l.user_id) })));
  substituirColecaoReal("parabens", igrejaId, parabens.map(p => ({ id: p.id, igrejaId,
    deId: p.de_id, deNome: p.de_nome, paraId: p.para_id, texto: p.texto,
    data: dataDeTimestamp(p.criado_em) })));
  substituirColecaoReal("pedidos", igrejaId, pedidos.map(p => ({ id: p.id, igrejaId,
    autorId: p.user_id, nome: p.nome, texto: p.texto,
    data: dataDeTimestamp(p.criado_em), visibilidade: p.visibilidade || "publica",
    orando: orando.filter(o => o.pedido_id === p.id).map(o => o.user_id),
    exemplo: false })));
  substituirColecaoReal("documentos", igrejaId, documentos.map(d => ({
    id: d.id, igrejaId, modeloId: d.modelo, modeloTitulo: d.modelo_titulo,
    referencia: d.referencia || "", dataEmissao: d.data_emissao || "",
    dados: d.dados || {}, texto: d.texto, logo: d.logo || "",
    imagemMarca: d.imagem_marca || "", mostrarLogoTopo: d.mostrar_logo_topo !== false,
    marcaPosicoes: d.marca_posicoes || ["central"],
    intensidadeMarca: d.intensidade_marca || 12, layout: d.layout || "classico",
    arabesco: d.arabesco || "cantos-dourados", emitidoPor: "",
    emitidoEm: d.emitido_em || "" })));
  substituirColecaoReal("modulos", igrejaId, (modulos || []).map(m => ({
    id: m.id, igrejaId, modulo: m.modulo, dados: m.dados || {},
    criadoPor: m.criado_por || "", criadoEm: dataDeTimestamp(m.criado_em),
    exemplo: false })));
  if (gerenciador) {
    const pedidosSenha = await rpcReal("sinodo_pedidos_senha_ler",
      { p_igreja: igrejaId }).catch(() => []);
    estado.pedidosSenha = (estado.pedidosSenha || [])
      .filter(p => p.igrejaId !== igrejaId)
      .concat((pedidosSenha || []).map(p => ({ id: p.id, igrejaId,
        igrejaNome: igreja.nome, usuarioId: p.user_id, email: p.email,
        nome: (usuarios.find(u => u.id === p.user_id) || {}).nome || p.email,
        tipo: p.tipo, codigo: "", data: dataDeTimestamp(p.criado_em),
        status: p.status || "novo" })));
  }
  igrejaRealId = igrejaId;
  snapshotRemoto = gerarLinhasRemotas(igrejaId, eu);
  return estado.usuarios.find(u => u.id === eu.id) || eu;
}
function gerarLinhasRemotas(igrejaId, usuarioRemoto) {
  const igreja = estado.igrejas.find(i => i.id === igrejaId);
  const eu = usuarioRemoto || usuarioAtual();
  const permissoes = permissoesUsuario(eu);
  const gerenciador = ehGerenciadorUsuario(eu);
  const publicador = ehPastoralUsuario(eu);
  const daIgrejaReal = lista => (lista || []).filter(item => item.igrejaId === igrejaId);
  const tabelas = {};
  if (igreja && gerenciador) tabelas.sinodo_igrejas = [{ id: igreja.id,
    nome: igreja.nome, unidades: (igreja.unidades || []).slice(),
    unidades_info: cloneReal(igreja.unidadesInfo || {}),
    aviso: igreja.aviso || "", horarios_observacao: igreja.horariosObservacao || "",
    cultos: cloneReal(igreja.cultos || []), pix_chave: (igreja.pix || {}).chave || "",
    pix_nome: (igreja.pix || {}).nome || "", pix_banco: (igreja.pix || {}).banco || "",
    documento_logo: igreja.documentoLogo || "",
    documento_imagem: igreja.documentoImagem || "" }];
  else if (igreja && publicador) tabelas.sinodo_igrejas = [{ id: igreja.id,
    horarios_observacao: igreja.horariosObservacao || "",
    cultos: cloneReal(igreja.cultos || []) }];
  else tabelas.sinodo_igrejas = [];
  tabelas.sinodo_lancamentos = pode(permissoes.suporte, "lancar")
    ? daIgrejaReal(estado.lancamentos).map(l => ({
    id: l.id, igreja_id: igrejaId, tipo: l.tipo, categoria: l.categoria,
    valor: l.valor, data: l.data, unidade: l.unidade, forma: l.forma,
    nome: l.nome || null, observacao: l.obs || null,
    comprovante: l.comprovante || null, exemplo: !!l.exemplo })) : [];
  const postagens = daIgrejaReal(estado.postagens);
  tabelas.sinodo_postagens = postagens.map(p => ({ id: p.id, igreja_id: igrejaId,
    autor_id: p.autorId, nome: p.nome, cargo: p.cargo || null, texto: p.texto }));
  tabelas.sinodo_comentarios = postagens.flatMap(p => (p.comentarios || [])
    .filter(c => eu && c.autorId === eu.id)
    .map(c => ({ id: c.id, postagem_id: p.id, igreja_id: igrejaId,
      autor_id: c.autorId, nome: c.nome, cargo: c.cargo || null, texto: c.texto })));
  tabelas.sinodo_curtidas = postagens.flatMap(p => (p.curtidas || [])
    .filter(id => eu && id === eu.id)
    .map(id => ({ postagem_id: p.id, user_id: id })));
  tabelas.sinodo_avisos = publicador ? daIgrejaReal(estado.avisos).map(a => ({ id: a.id,
    igreja_id: igrejaId, titulo: a.titulo, texto: a.texto, autor: a.autor || null })) : [];
  tabelas.sinodo_eventos = publicador ? daIgrejaReal(estado.eventos).map(e => ({ id: e.id,
    igreja_id: igrejaId, titulo: e.titulo, data: e.data, hora: e.hora,
    unidade: e.unidade || null, endereco: e.endereco || null,
    descricao: e.descricao || null })) : [];
  const notificacoes = daIgrejaReal(estado.notificacoes);
  tabelas.sinodo_notificacoes = publicador ? notificacoes.map(n => ({ id: n.id,
    igreja_id: igrejaId, titulo: n.titulo, texto: n.texto })) : [];
  tabelas.sinodo_notificacoes_lidas = notificacoes.flatMap(n => (n.lidaPor || [])
    .filter(id => eu && id === eu.id)
    .map(id => ({ notificacao_id: n.id, user_id: id })));
  tabelas.sinodo_parabens = daIgrejaReal(estado.parabens)
    .filter(p => eu && p.deId === eu.id)
    .map(p => ({ id: p.id, igreja_id: igrejaId, de_id: p.deId,
      de_nome: p.deNome, para_id: p.paraId, texto: p.texto }));
  const pedidos = daIgrejaReal(estado.pedidos);
  tabelas.sinodo_pedidos_oracao = pedidos.map(p => ({ id: p.id, igreja_id: igrejaId,
    user_id: p.autorId, nome: p.nome, texto: p.texto,
    visibilidade: p.visibilidade || "publica" }));
  tabelas.sinodo_orando = pedidos.flatMap(p => (p.orando || [])
    .filter(id => eu && id === eu.id)
    .map(id => ({ pedido_id: p.id, user_id: id })));
  tabelas.sinodo_devocionais = publicador
    ? ((igreja && igreja.devocionais) || []).map(d => ({
    id: d.id, igreja_id: igrejaId, data: d.data, titulo: d.titulo,
    versiculo: d.versiculo || null, texto: d.texto,
    autor_nome: d.autor || null, publicado: d.publicado !== false })) : [];
  tabelas.sinodo_podcasts = publicador ? ((igreja && igreja.podcasts) || [])
    .filter(p => !p.exemplo).map(p => ({ id: p.id, igreja_id: igrejaId,
      titulo: p.titulo, descricao: p.descricao || null, data: p.data,
      tipo_midia: tipoMidiaEpisodio(p),
      audio_url: p.audioUrl || null, video_url: p.videoUrl || null,
      audio_caminho: p.audioCaminho || null,
      video_caminho: p.videoCaminho || null,
      arquivo_nome: p.arquivoNome || null,
      arquivo_tamanho: p.arquivoTamanho || null, capa: p.capa || null,
      publicado: p.publicado !== false, semana: !!p.semana })) : [];
  tabelas.sinodo_documentos = gerenciador
    ? daIgrejaReal(estado.documentos).map(d => ({
    id: d.id, igreja_id: igrejaId, modelo: d.modeloId,
    modelo_titulo: d.modeloTitulo, referencia: d.referencia || null,
    data_emissao: d.dataEmissao || null, dados: cloneReal(d.dados || {}), texto: d.texto,
    logo: d.logo || null, imagem_marca: d.imagemMarca || null,
    mostrar_logo_topo: d.mostrarLogoTopo !== false,
    marca_posicoes: (d.marcaPosicoes || ["central"]).slice(),
    intensidade_marca: d.intensidadeMarca || 12, layout: d.layout || "classico",
    arabesco: d.arabesco || "cantos-dourados" })) : [];
  tabelas.sinodo_modulos_itens = daIgrejaReal(estado.modulos)
    .filter(item => podeEditarItemModulo(eu, item) || item.criadoPor === (eu && eu.id))
    .map(item => ({ id: item.id, igreja_id: igrejaId, modulo: item.modulo,
      dados: cloneReal(item.dados || {}), criado_por: item.criadoPor || (eu && eu.id) }));
  tabelas.sinodo_fichas = eu && eu.igrejaId === igrejaId ? [{
    igreja_id: igrejaId, user_id: eu.id,
    nascimento: (eu.ficha || {}).nascimento || null,
    telefone: (eu.ficha || {}).telefone || null,
    endereco: (eu.ficha || {}).endereco || null,
    congregacao: (eu.ficha || {}).congregacao || null,
    batismo: (eu.ficha || {}).batismo || null,
    cargo: (eu.ficha || {}).cargo || null,
    ministerio: (eu.ficha || {}).ministerio || null,
    estado_civil: (eu.ficha || {}).estadoCivil || null,
    como_conheceu: (eu.ficha || {}).comoConheceu || null }] : [];
  return tabelas;
}
const CHAVES_REMOTAS = { sinodo_curtidas: ["postagem_id", "user_id"],
  sinodo_orando: ["pedido_id", "user_id"],
  sinodo_notificacoes_lidas: ["notificacao_id", "user_id"],
  sinodo_fichas: ["igreja_id", "user_id"] };
const chaveLinhaReal = (tabela, linha) =>
  (CHAVES_REMOTAS[tabela] || ["id"]).map(campo => linha[campo]).join("|");
async function sincronizarRemoto() {
  if (!MODO_REAL || !authReal || !igrejaRealId || !snapshotRemoto) return true;
  if (sincronizandoReal) { sincronizacaoPendente = true; return false; }
  sincronizandoReal = true;
  try {
    const atuais = gerarLinhasRemotas(igrejaRealId);
    const ordemGravar = ["sinodo_igrejas", "sinodo_lancamentos", "sinodo_postagens",
      "sinodo_comentarios", "sinodo_curtidas", "sinodo_avisos", "sinodo_eventos",
      "sinodo_notificacoes", "sinodo_notificacoes_lidas", "sinodo_parabens",
      "sinodo_pedidos_oracao", "sinodo_orando", "sinodo_devocionais",
      "sinodo_podcasts", "sinodo_documentos", "sinodo_modulos_itens", "sinodo_fichas"];
    for (const tabela of ordemGravar) {
      const antes = new Map((snapshotRemoto[tabela] || [])
        .map(linha => [chaveLinhaReal(tabela, linha), linha]));
      const mudadas = (atuais[tabela] || []).filter(linha =>
        JSON.stringify(antes.get(chaveLinhaReal(tabela, linha))) !== JSON.stringify(linha));
      if (!mudadas.length) continue;
      if (tabela === "sinodo_igrejas") {
        const { id, ...campos } = mudadas[0];
        await apiReal("/rest/v1/sinodo_igrejas?id=eq." + id,
          { method: "PATCH", headers: { Prefer: "return=minimal" },
            body: JSON.stringify(campos) });
      } else {
        const conflito = (CHAVES_REMOTAS[tabela] || ["id"]).join(",");
        await apiReal("/rest/v1/" + tabela + "?on_conflict=" + conflito,
          { method: "POST",
            headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
            body: JSON.stringify(mudadas) });
      }
    }
    const eu = usuarioAtual();
    const podeApagarRemoto = tabela => {
      if (ehGerenciadorUsuario(eu)) return true;
      if (ehModeradorUsuario(eu)) {
        return ["sinodo_curtidas", "sinodo_orando",
          "sinodo_notificacoes_lidas", "sinodo_modulos_itens"].includes(tabela);
      }
      if (tabela === "sinodo_lancamentos") {
        return permissoesUsuario(eu).suporte === "editar";
      }
      if (["sinodo_avisos", "sinodo_eventos", "sinodo_notificacoes",
           "sinodo_devocionais", "sinodo_podcasts", "sinodo_documentos"]
          .includes(tabela)) return false;
      return true;
    };
    const ordemApagar = ordemGravar.slice().reverse();
    for (const tabela of ordemApagar) {
      if (tabela === "sinodo_igrejas" || tabela === "sinodo_fichas") continue;
      if (!podeApagarRemoto(tabela)) continue;
      const chavesAtuais = new Set((atuais[tabela] || [])
        .map(linha => chaveLinhaReal(tabela, linha)));
      const apagadas = (snapshotRemoto[tabela] || [])
        .filter(linha => !chavesAtuais.has(chaveLinhaReal(tabela, linha)));
      for (const linha of apagadas) {
        const filtro = (CHAVES_REMOTAS[tabela] || ["id"])
          .map(campo => campo + "=eq." + encodeURIComponent(linha[campo])).join("&");
        await apiReal("/rest/v1/" + tabela + "?" + filtro,
          { method: "DELETE", headers: { Prefer: "return=minimal" } });
      }
    }
    /* Pedidos de senha atendidos pela Pastoral. */
    const pedidosAtendidos = (estado.pedidosSenha || [])
      .filter(p => p.igrejaId === igrejaRealId && p.status === "atendido"
        && ehUuid(p.id));
    for (const pedido of pedidosAtendidos) {
      await rpcReal("sinodo_pedido_senha_atender", { p_pedido: pedido.id })
        .catch(() => {});
    }
    snapshotRemoto = atuais;
    return true;
  } catch (_) {
    recado("Não consegui guardar no banco agora. Confira a internet; "
      + "vou tentar de novo ao salvar.");
    return false;
  } finally {
    sincronizandoReal = false;
    if (sincronizacaoPendente) {
      sincronizacaoPendente = false;
      setTimeout(sincronizarRemoto, 300);
    }
  }
}
function agendarSincronizacaoReal() {
  if (!MODO_REAL) return;
  if (donoReal && donoAutenticado) {
    clearTimeout(agendarSincronizacaoReal._dono);
    agendarSincronizacaoReal._dono = setTimeout(sincronizarDonoReal, 400);
    return;
  }
  const usuario = usuarioAtual();
  if (!usuario || usuario.igrejaId !== igrejaRealId) return;
  clearTimeout(agendarSincronizacaoReal._t);
  agendarSincronizacaoReal._t = setTimeout(sincronizarRemoto, 400);
}
async function carregarDonoReal() {
  const [igrejas, contatos, pedidosSenha] = await Promise.all([
    rpcReal("sinodo_dono_igrejas", {}),
    rpcReal("sinodo_dono_contatos", {}).catch(() => []),
    rpcReal("sinodo_dono_pedidos_senha", {}).catch(() => [])
  ]);
  const reais = (igrejas || []).map(item => {
    const igreja = igrejaDoBanco(item.igreja);
    if (item.podcastGuardados !== undefined) {
      igreja.podcastGuardadosRemoto = Number(item.podcastGuardados);
    }
    const usuarios = (item.usuarios || []).map(acesso =>
      usuarioDoBanco({ ...acesso, igreja_id: igreja.id }, {}));
    return { igreja, usuarios };
  });
  const idsReais = new Set(reais.map(item => item.igreja.id));
  estado.igrejas = estado.igrejas.filter(i => i.exemplo || !idsReais.has(i.id)
    && !ehUuid(i.id)).concat(reais.map(item => item.igreja));
  estado.usuarios = estado.usuarios.filter(u => !ehUuid(u.igrejaId)
    || !idsReais.has(u.igrejaId))
    .concat(reais.flatMap(item => item.usuarios));
  estado.contatosDesenvolvedor = (estado.contatosDesenvolvedor || [])
    .filter(c => !ehUuid(c.id))
    .concat((contatos || []).map(c => ({ id: c.id, nome: c.nome,
      telefone: c.telefone, email: c.email, igreja: c.igreja, cargo: c.cargo,
      mensagem: c.mensagem, status: c.status,
      data: dataDeTimestamp(c.criado_em) })));
  estado.pedidosSenha = (estado.pedidosSenha || []).filter(p => !ehUuid(p.id))
    .concat((pedidosSenha || []).map(p => ({ id: p.id, igrejaId: p.igreja_id,
      igrejaNome: p.igreja_nome, usuarioId: p.user_id, nome: p.nome || p.email,
      email: p.email, tipo: p.tipo, pastoralNivel: p.pastoral_nivel || null,
      codigo: "", data: dataDeTimestamp(p.criado_em), status: p.status })));
  snapshotDono = { igrejas: cloneReal(reais.map(item => item.igreja)),
    contatos: cloneReal(estado.contatosDesenvolvedor.filter(c => ehUuid(c.id))),
    pedidosSenha: cloneReal(estado.pedidosSenha.filter(p => ehUuid(p.id))) };
}
async function sincronizarDonoReal() {
  if (!MODO_REAL || !donoReal || !snapshotDono || sincronizandoReal) return;
  sincronizandoReal = true;
  try {
    const antes = new Map(snapshotDono.igrejas.map(i => [i.id, i]));
    for (const igreja of estado.igrejas.filter(i => !i.exemplo)) {
      const anterior = antes.get(igreja.id);
      if (!anterior) {
        const responsavel = estado.usuarios.find(u => u.igrejaId === igreja.id);
        if (responsavel && responsavel.email && responsavel.senha) {
          await authRealCadastrar(responsavel.email, responsavel.senha,
            responsavel.nome).catch(() => {});
        }
        const respPermissoes = responsavel
          ? permissoesUsuario(responsavel) : null;
        const novoId = await rpcReal("sinodo_dono_criar_igreja", {
          p_nome: igreja.nome,
          p_plano_tipo: igreja.planoGratis ? null : igreja.planoTipo,
          p_plano: igreja.planoGratis ? null : igreja.plano,
          p_usuarios: igreja.planoGratis ? null : igreja.planoUsuarios,
          p_valor: igreja.planoGratis ? null : igreja.planoValor,
          p_pagamento_em: igreja.planoGratis ? null : igreja.planoPagamentoEm,
          p_vencimento: igreja.planoGratis ? null : igreja.planoAte,
          p_resp_nome: responsavel ? responsavel.nome : null,
          p_resp_email: responsavel ? responsavel.email : null,
          p_resp_tipo: responsavel ? responsavel.tipo : null,
          p_resp_membro: respPermissoes ? respPermissoes.membro : null,
          p_resp_suporte_papel: respPermissoes ? respPermissoes.suporte : null,
          p_resp_pastoral_nivel: respPermissoes ? respPermissoes.pastoral : null,
          p_limites_excecao: igreja.planoLimitesExcecao || {} });
        const idAntigo = igreja.id;
        igreja.id = novoId;
        estado.usuarios.forEach(u => {
          if (u.igrejaId === idAntigo) { u.igrejaId = novoId; u.senha = ""; }
        });
        if (igreja.planoGratis) {
          await rpcReal("sinodo_dono_liberar_gratis", { p_igreja: novoId,
            p_limites: limitesGratis(igreja) });
        }
        continue;
      }
      if (JSON.stringify(anterior) === JSON.stringify(igreja)) continue;
      if (igreja.planoGratis) {
        if (anterior.nome !== igreja.nome) {
          await rpcReal("sinodo_dono_renomear_igreja",
            { p_igreja: igreja.id, p_nome: igreja.nome });
        }
        await rpcReal("sinodo_dono_liberar_gratis", { p_igreja: igreja.id,
          p_limites: limitesGratis(igreja) });
      } else {
        await rpcReal("sinodo_dono_editar_igreja", { p_igreja: igreja.id,
          p_nome: igreja.nome, p_plano_tipo: igreja.planoTipo,
          p_plano: igreja.plano, p_usuarios: igreja.planoUsuarios,
          p_valor: igreja.planoValor,
          p_pagamento_em: igreja.planoPagamentoEm, p_vencimento: igreja.planoAte,
          p_limites_excecao: igreja.planoLimitesExcecao || {} });
      }
      if (!!anterior.planoBloqueado !== !!igreja.planoBloqueado) {
        await rpcReal("sinodo_dono_bloquear",
          { p_igreja: igreja.id, p_bloquear: !!igreja.planoBloqueado });
      }
    }
    const contatosAntes = new Map(snapshotDono.contatos.map(c => [c.id, c]));
    for (const contato of estado.contatosDesenvolvedor.filter(c => ehUuid(c.id))) {
      const anterior = contatosAntes.get(contato.id);
      if (anterior && anterior.status !== contato.status
          && ["visto", "atendido"].includes(contato.status)) {
        await rpcReal("sinodo_dono_marcar_contato",
          { p_contato: contato.id, p_status: contato.status });
      }
    }
    for (const contato of snapshotDono.contatos) {
      if (!estado.contatosDesenvolvedor.some(c => c.id === contato.id)) {
        await rpcReal("sinodo_dono_excluir_contato", { p_contato: contato.id });
      }
    }
    for (const pedido of estado.pedidosSenha.filter(p => ehUuid(p.id)
        && p.status === "atendido")) {
      await rpcReal("sinodo_pedido_senha_atender", { p_pedido: pedido.id })
        .catch(() => {});
    }
    await carregarDonoReal();
    try { localStorage.setItem(CHAVE, JSON.stringify(estado)); } catch (_) {}
    desenharDono();
  } catch (erro) {
    recado("Não consegui guardar no banco agora: " + erro.message);
  } finally { sincronizandoReal = false; }
}
function ajustarTextosReais() {
  if (!MODO_REAL) return;
  const notaEmail = $("esqueci-nota-email");
  if (notaEmail) notaEmail.textContent =
    "O link para criar a senha nova chega no seu e-mail. "
    + "O pedido também fica registrado para a área Pastoral da sua igreja; "
    + "se você é o pastor, aparece para Desenvolvedor: Angel, K..";
  const notaPodcast = $("podcast-nota-envio");
  if (notaPodcast) notaPodcast.textContent =
    "Área Pastoral: escolha o áudio do aparelho, ouça antes de publicar "
    + "e publique para os membros. O áudio sobe para o banco e os membros "
    + "ouvem nos celulares deles.";
  const notaDono = $("dono-nota-banco");
  if (notaDono) notaDono.textContent =
    "Banco real ligado: igrejas, planos, grátis, contatos e pedidos de "
    + "senha valem entre aparelhos. Nenhum pagamento é cobrado pelo "
    + "aplicativo; marcar pago só registra a informação e libera o acesso.";
  $("botao-tenho-codigo").hidden = true;
  ["redefinir-nova-senha", "dono-redefinir-nova-senha"].forEach(id => {
    const campo = $(id);
    if (!campo) return;
    campo.required = false;
    campo.closest("label").hidden = true;
  });
  const botaoPastoral = document.querySelector(
    "#form-redefinir-senha-pastoral button[type=\"submit\"]");
  if (botaoPastoral) botaoPastoral.textContent = "Enviar link de redefinição";
  const botaoDono = document.querySelector(
    "#form-dono-redefinir-senha button[type=\"submit\"]");
  if (botaoDono) botaoDono.textContent = "Enviar link ao pastor";
}


/* ---------- acesso ---------- */
function mostrarAcesso() {
  /* Recado da área do desenvolvedor nunca atravessa para a entrada:
     a tela de Suporte, Pastoral e Membro fica discreta. */
  $("recado").hidden = true;
  $("app").hidden = true; $("tela-dono").hidden = true; $("tela-acesso").hidden = false;
  $("aba-entrar").classList.add("ativa"); $("aba-criar").classList.remove("ativa");
  $("form-entrar").hidden = false; $("form-criar").hidden = true;
}
function entrarComo(usuario, area) {
  const igreja = estado.igrejas.find(i => i.id === usuario.igrejaId);
  const liberadas = areasLiberadasUsuario(usuario, igreja, hojeISO());
  estado.sessaoUsuarioId = usuario.id;
  estado.sessaoArea = liberadas.includes(area) ? area
    : areaInicialUsuario(usuario, liberadas);
  salvar();
  $("tela-acesso").hidden = true; $("tela-dono").hidden = true; $("app").hidden = false;
  ["painel-mes", "lista-mes"].forEach(id => { if (!$(id).value) $(id).value = mesAtual(); });
  trocarTela(areaDoTipo(areaAtual(), usuario)[0] || "painel"); atualizarTudo();
  recado("Graça e Paz, " + usuario.nome.split(" ")[0] + "!");
}
/* Igreja vencida ou bloqueada: ninguém daquela igreja entra, mas a tela
   de entrada é discreta (Junio, 29/12/2026): sem falar em pagamento,
   bloqueio, inadimplência nem plano vencido para Suporte, Pastoral ou
   Membro, para não expor o pastor. A situação real fica só em
   Desenvolvedor: Angel, K.. Grátis e completo liberam as três áreas
   para quem a igreja autorizou. O aviso prévio discreto aparece ao
   tocar em Falar com o desenvolvedor. */
function mostrarBloqueioPlano(usuario, area) {
  const igreja = estado.igrejas.find(i => i.id === usuario.igrejaId);
  motivoBloqueio(usuario, igreja, hojeISO(), area);
  estado.sessaoUsuarioId = null; estado.sessaoArea = null; salvar();
  mostrarAcesso();
  $("bloqueio-plano-titulo").textContent = "Acesso temporariamente indisponível";
  $("bloqueio-plano-texto").textContent = "Fale com a liderança da sua igreja.";
  $("bloqueio-plano").hidden = false;
  $("aviso-desenvolvedor").hidden = true;
  $("bloqueio-plano").scrollIntoView({ behavior: "smooth", block: "center" });
}
$("fechar-bloqueio-plano").addEventListener("click", () => {
  $("bloqueio-plano").hidden = true;
  $("aviso-desenvolvedor").hidden = true;
});
function tentarEntrar(usuario, area, entradaNova) {
  const igreja = estado.igrejas.find(i => i.id === usuario.igrejaId);
  const liberadas = areasLiberadasUsuario(usuario, igreja, hojeISO());
  /* Entrada nova é só e-mail e senha: a área inicial sai dos acessos
     da pessoa. Sessão guardada reabre na área em que ela estava. */
  const alvo = entradaNova
    ? areaInicialUsuario(usuario, liberadas)
    : area && liberadas.includes(area) ? area
    : liberadas.includes(estado.sessaoArea) ? estado.sessaoArea
    : areaInicialUsuario(usuario, liberadas);
  if (!alvo) {
    mostrarBloqueioPlano(usuario, areaInicialUsuario(usuario));
    return false;
  }
  $("bloqueio-plano").hidden = true;
  entrarComo(usuario, alvo);
  return true;
}
function trocarArea(area) {
  const usuario = usuarioAtual(), igreja = igrejaAtual();
  if (!usuario || !acessoLiberado(usuario, igreja, hojeISO(), area)) {
    recado("Acesso temporariamente indisponível. Fale com a liderança da sua igreja.");
    return;
  }
  estado.sessaoArea = area; salvar();
  trocarTela(areaDoTipo(area, usuario)[0] || "inicio"); atualizarTudo();
  recado("Área " + TIPOS[area] + " aberta.");
}
document.querySelectorAll("[data-trocar-area]").forEach(botao =>
  botao.addEventListener("click", () => trocarArea(botao.dataset.trocarArea)));
$("aba-entrar").addEventListener("click", () => {
  $("aba-entrar").classList.add("ativa"); $("aba-criar").classList.remove("ativa");
  $("form-entrar").hidden = false; $("form-criar").hidden = true;
});
$("aba-criar").addEventListener("click", () => {
  $("aba-criar").classList.add("ativa"); $("aba-entrar").classList.remove("ativa");
  $("form-criar").hidden = false; $("form-entrar").hidden = true;
});
$("form-entrar").addEventListener("submit", ev => {
  ev.preventDefault();
  if (MODO_REAL) {
    const emailReal = $("entrar-email").value.trim().toLowerCase();
    (async () => {
      try {
        await authRealEntrar(emailReal, $("entrar-senha").value);
        /* Igreja criada com confirmação de e-mail pendente nasce agora. */
        let pendente = null;
        try { pendente = JSON.parse(localStorage.getItem("sinodo-criar-pendente") || "null"); } catch (_) {}
        let usuarioReal;
        try { usuarioReal = await carregarDadosReais(); }
        catch (erro) {
          if (erro.semAcesso && pendente && pendente.email === emailReal) {
            await rpcReal("sinodo_criar_igreja", { p_nome: pendente.igreja,
              p_nome_pessoa: pendente.nome, p_email: emailReal });
            localStorage.removeItem("sinodo-criar-pendente");
            usuarioReal = await carregarDadosReais();
          } else throw erro;
        }
        $("entrar-erro").hidden = true;
        tentarEntrar(usuarioReal, null, true);
      } catch (erro) {
        guardarAuthReal(null);
        $("entrar-erro").textContent = erro.semAcesso
          ? "Acesso temporariamente indisponível. Fale com a liderança da sua igreja."
          : "E-mail ou senha inválidos. Entre em contato com o desenvolvedor.";
        $("entrar-erro").hidden = false;
      }
    })();
    return;
  }
  const email = $("entrar-email").value.trim().toLowerCase(), senha = $("entrar-senha").value;
  const usuario = estado.usuarios.find(u =>
    u.email.toLowerCase() === email && u.senha === senha);
  if (!usuario) { $("entrar-erro").textContent = "E-mail ou senha inválidos. "
    + "Entre em contato com o desenvolvedor.";
    $("entrar-erro").hidden = false; return; }
  $("entrar-erro").hidden = true; tentarEntrar(usuario, null, true);
});
/* Esqueci minha senha (Junio, 29/12/2026): registra o pedido com
   código, sem mostrar senha de ninguém e sem fingir envio de e-mail.
   A Pastoral redefine a senha de todos da igreja dela; Desenvolvedor:
   Angel, K. redefine a senha do pastor. Com o código, a pessoa cria
   a senha nova aqui mesmo. */
function gerarCodigoSenha() {
  return String(Math.floor(100000 + Math.random() * 900000));
}
$("botao-esqueci-senha").addEventListener("click", () => {
  $("form-codigo-senha").hidden = true;
  $("esqueci-erro").hidden = true; $("esqueci-sucesso").hidden = true;
  $("form-esqueci-senha").hidden = false;
  $("form-esqueci-senha").scrollIntoView({ behavior: "smooth", block: "center" });
  $("esqueci-email").focus();
});
$("voltar-esqueci-senha").addEventListener("click", () => {
  $("form-esqueci-senha").hidden = true;
});
$("botao-tenho-codigo").addEventListener("click", () => {
  $("form-esqueci-senha").hidden = true;
  $("codigo-erro").hidden = true; $("codigo-sucesso").hidden = true;
  $("codigo-email").value = $("esqueci-email").value;
  $("form-codigo-senha").hidden = false;
  $("form-codigo-senha").scrollIntoView({ behavior: "smooth", block: "center" });
  $("codigo-redefinicao").focus();
});
$("voltar-codigo-senha").addEventListener("click", () => {
  $("form-codigo-senha").hidden = true;
});
$("form-esqueci-senha").addEventListener("submit", ev => {
  ev.preventDefault();
  if (MODO_REAL) {
    const emailReal = $("esqueci-email").value.trim().toLowerCase();
    $("esqueci-erro").hidden = true;
    (async () => {
      try {
        await rpcReal("sinodo_pedir_redefinicao", { p_email: emailReal },
          CFG_SINODO.supabaseAnonKey).catch(() => {});
        await authRealRecuperar(emailReal);
        $("esqueci-sucesso").textContent =
          "Pedido registrado. Se este e-mail tiver acesso ao SINODO, "
          + "o link para criar a senha nova foi enviado para ele. "
          + "A área Pastoral da sua igreja também vê o pedido; "
          + "se você é o pastor, Desenvolvedor: Angel, K. vê.";
        $("esqueci-sucesso").hidden = false;
      } catch (_) {
        $("esqueci-sucesso").hidden = true;
        $("esqueci-erro").textContent =
          "Não consegui enviar o link agora. Confira a internet e tente de novo; "
          + "nenhum e-mail foi enviado nesta tentativa.";
        $("esqueci-erro").hidden = false;
      }
    })();
    return;
  }
  const email = $("esqueci-email").value.trim().toLowerCase();
  const usuario = estado.usuarios.find(u => u.email.toLowerCase() === email);
  $("esqueci-erro").hidden = true;
  if (usuario) {
    const igreja = estado.igrejas.find(i => i.id === usuario.igrejaId);
    estado.pedidosSenha = Array.isArray(estado.pedidosSenha)
      ? estado.pedidosSenha : [];
    estado.pedidosSenha.forEach(pedido => {
      if (pedido.usuarioId === usuario.id && pedido.status !== "atendido") {
        pedido.status = "atendido";
      }
    });
    const pedido = normalizarPedidoSenha(usuario, igreja,
      gerarCodigoSenha(), hojeISO());
    if (pedido) estado.pedidosSenha.push({ id: uid(), ...pedido });
    salvar();
  }
  /* Resposta igual exista ou não o e-mail: ninguém descobre acesso
     dos outros nem vê senha ou código na entrada. */
  $("esqueci-sucesso").textContent =
    "Pedido registrado. A área Pastoral da sua igreja pode redefinir a "
    + "sua senha; se você é o pastor, Desenvolvedor: Angel, K. redefine. "
    + "Nenhum e-mail foi enviado agora.";
  $("esqueci-sucesso").hidden = false;
});
$("form-codigo-senha").addEventListener("submit", ev => {
  ev.preventDefault();
  if (MODO_REAL && tokenRecuperacaoReal) {
    const novaSenha = $("codigo-nova-senha").value;
    (async () => {
      try {
        if (novaSenha.length < 6) throw new Error("curta");
        await apiReal("/auth/v1/user", { method: "PUT",
          body: JSON.stringify({ password: novaSenha }) },
          tokenRecuperacaoReal, true);
        tokenRecuperacaoReal = "";
        history.replaceState(null, "", location.pathname);
        $("codigo-erro").hidden = true;
        $("codigo-nova-senha").value = "";
        $("codigo-sucesso").textContent =
          "Senha nova criada. Agora entre com o seu e-mail e a senha nova.";
        $("codigo-sucesso").hidden = false;
      } catch (_) {
        $("codigo-sucesso").hidden = true;
        $("codigo-erro").textContent =
          "Não consegui criar a senha nova. O link pode ter vencido; "
          + "solicite uma nova redefinição.";
        $("codigo-erro").hidden = false;
      }
    })();
    return;
  }
  const email = $("codigo-email").value.trim().toLowerCase();
  const usuario = estado.usuarios.find(u => u.email.toLowerCase() === email);
  const pedido = usuario && (estado.pedidosSenha || []).slice().reverse()
    .find(item => item.usuarioId === usuario.id
      && pedidoSenhaValido(item, $("codigo-redefinicao").value, hojeISO()));
  if (!usuario || !pedido) {
    $("codigo-erro").textContent =
      "Código inválido ou vencido. Solicite uma nova redefinição.";
    $("codigo-erro").hidden = false; $("codigo-sucesso").hidden = true;
    return;
  }
  if (!redefinirSenhaUsuario(usuario, $("codigo-nova-senha").value)) {
    $("codigo-erro").textContent =
      "A senha nova precisa de pelo menos 6 caracteres.";
    $("codigo-erro").hidden = false; $("codigo-sucesso").hidden = true;
    return;
  }
  pedido.status = "atendido";
  salvar();
  $("codigo-erro").hidden = true;
  $("codigo-nova-senha").value = ""; $("codigo-redefinicao").value = "";
  $("codigo-sucesso").textContent =
    "Senha nova criada. Agora entre com o seu e-mail e a senha nova.";
  $("codigo-sucesso").hidden = false;
  $("entrar-email").value = email;
});
$("form-criar").addEventListener("submit", ev => {
  ev.preventDefault();
  if (MODO_REAL) {
    const emailReal = $("criar-email").value.trim().toLowerCase();
    $("criar-erro").hidden = true;
    (async () => {
      try {
        const cadastro = await authRealCadastrar(emailReal,
          $("criar-senha").value, $("criar-nome").value.trim());
        const pendente = { igreja: $("criar-igreja").value.trim(),
          nome: $("criar-nome").value.trim(), email: emailReal };
        if (!cadastro || !cadastro.access_token) {
          localStorage.setItem("sinodo-criar-pendente", JSON.stringify(pendente));
          mostrarAcesso();
          $("bloqueio-plano-titulo").textContent = "Confirme o seu e-mail";
          $("bloqueio-plano-texto").textContent =
            "Enviamos a confirmação para o seu e-mail. Depois de confirmar, "
            + "entre com e-mail e senha e o espaço da sua igreja é criado.";
          $("bloqueio-plano").hidden = false;
          return;
        }
        guardarAuthReal(cadastro);
        await rpcReal("sinodo_criar_igreja", { p_nome: pendente.igreja,
          p_nome_pessoa: pendente.nome, p_email: emailReal });
        const usuarioReal = await carregarDadosReais("administrativo");
        ev.target.reset();
        /* Igreja nova entra direto no Plano Grátis completo. */
        tentarEntrar(usuarioReal, null, true);
      } catch (erro) {
        $("criar-erro").textContent =
          "Não consegui criar o espaço agora. Se o e-mail já tiver conta, "
          + "use a aba Entrar. Confira a internet e tente de novo.";
        $("criar-erro").hidden = false;
      }
    })();
    return;
  }
  const email = $("criar-email").value.trim().toLowerCase();
  if (estado.usuarios.some(u => u.email.toLowerCase() === email)) {
    $("criar-erro").textContent = "Já existe acesso com este e-mail. Use a aba Entrar."; $("criar-erro").hidden = false; return;
  }
  $("criar-erro").hidden = true;
  const igreja = padroesIgreja({ id: uid(), nome: $("criar-igreja").value.trim(), unidades: ["Sede"],
    planoTipo: null, plano: null, planoValor: null, planoPagamentoEm: null, planoAte: null, planoBloqueado: false,
    aviso: "Graça e Paz! Seja bem-vindo à nossa igreja.",
    cultos: [{ nome: "Culto da Família", diaSemana: 0, hora: "19:00", unidade: "Sede", endereco: "" }] });
  const usuario = { id: uid(), igrejaId: igreja.id, nome: $("criar-nome").value.trim(),
    email, senha: $("criar-senha").value, ficha: {}, cadastroEm: hojeISO() };
  aplicarPermissoes(usuario,
    { membro: true, suporte: "editar", pastoral: "principal" });
  atribuirNumeroRegistro(usuario, estado.usuarios, hojeISO());
  iniciarGratis(igreja);
  estado.igrejas.push(igreja); estado.usuarios.push(usuario); salvar();
  ev.target.reset();
  tentarEntrar(usuario, null, true); // entra direto no Plano Grátis
});
/* Igreja de exemplo completa (Junio, 30/12/2026): um clique entra
   direto, sem cadastro e sem senha visível, como Pastor Exemplo
   principal. A demonstração é local e fictícia; sair volta para a
   entrada e nenhuma igreja real é tocada. */
$("botao-demo").addEventListener("click", () => {
  conteudoExemplo(estado);
  const usuario = estado.usuarios.find(u => u.id === "u-pastor");
  if (!usuario) return;
  salvar();
  tentarEntrar(usuario, null, true);
});
/* Falar com o desenvolvedor (Junio, 29/12/2026, versão final): em vez
   de mandar por e-mail, o pedido fica guardado e aparece com
   notificação de novo pedido na área Desenvolvedor: Angel, K., para
   marcar como visto ou atendido. Formulário: nome, telefone, e-mail,
   igreja, cargo na igreja e motivo ou mensagem. O e-mail do
   desenvolvedor não aparece para ninguém. Antes do formulário, a
   pessoa lê o aviso prévio discreto, sem acusação sobre pagamento. */
document.querySelectorAll("[data-falar-desenvolvedor]").forEach(botao =>
  botao.addEventListener("click", () => {
    $("form-contato-desenvolvedor").hidden = true;
    $("aviso-desenvolvedor").hidden = false;
    $("aviso-desenvolvedor").scrollIntoView({ behavior: "smooth", block: "center" });
    $("confirmar-desenvolvedor").focus();
  }));
$("cancelar-desenvolvedor").addEventListener("click", () => {
  $("aviso-desenvolvedor").hidden = true;
});
$("confirmar-desenvolvedor").addEventListener("click", () => {
  $("aviso-desenvolvedor").hidden = true;
  $("contato-desenvolvedor-erro").hidden = true;
  $("contato-desenvolvedor-sucesso").hidden = true;
  $("form-contato-desenvolvedor").hidden = false;
  $("form-contato-desenvolvedor").scrollIntoView({ behavior: "smooth", block: "center" });
  $("contato-nome").focus();
});
$("voltar-contato-desenvolvedor").addEventListener("click", () => {
  $("form-contato-desenvolvedor").hidden = true;
});
$("form-contato-desenvolvedor").addEventListener("submit", ev => {
  ev.preventDefault();
  const contato = normalizarContatoDesenvolvedor({
    nome: $("contato-nome").value, telefone: $("contato-telefone").value,
    email: $("contato-email").value, igreja: $("contato-igreja").value,
    cargo: $("contato-cargo").value, mensagem: $("contato-mensagem").value
  }, hojeISO());
  const erro = $("contato-desenvolvedor-erro");
  const sucesso = $("contato-desenvolvedor-sucesso");
  if (!contato) {
    erro.textContent = "Preencha nome, telefone, e-mail válido, igreja, cargo na igreja e motivo ou mensagem.";
    erro.hidden = false; sucesso.hidden = true; return;
  }
  erro.hidden = true;
  if (MODO_REAL) {
    rpcReal("sinodo_pedir_contato", { p_nome: contato.nome,
      p_telefone: contato.telefone, p_email: contato.email,
      p_igreja: contato.igreja, p_cargo: contato.cargo,
      p_mensagem: contato.mensagem }, CFG_SINODO.supabaseAnonKey)
      .then(() => {
        sucesso.textContent = "Pedido de contato registrado. "
          + "Desenvolvedor: Angel, K. recebe a notificação do seu pedido.";
        sucesso.hidden = false;
        $("contato-mensagem").value = "";
      })
      .catch(() => {
        erro.textContent = "Não consegui registrar o pedido agora. "
          + "Confira a internet e tente de novo.";
        erro.hidden = false; sucesso.hidden = true;
      });
    return;
  }
  estado.contatosDesenvolvedor = Array.isArray(estado.contatosDesenvolvedor)
    ? estado.contatosDesenvolvedor : [];
  estado.contatosDesenvolvedor.push({ id: uid(), ...contato });
  salvar();
  sucesso.textContent = "Pedido de contato registrado. "
    + "Desenvolvedor: Angel, K. recebe a notificação do seu pedido.";
  sucesso.hidden = false;
  $("contato-mensagem").value = "";
});
$("botao-sair").addEventListener("click", () => {
  estado.sessaoUsuarioId = null; estado.sessaoArea = null; salvar(); mostrarAcesso();
  if (MODO_REAL && authReal) {
    apiReal("/auth/v1/logout", { method: "POST" }).catch(() => {});
    guardarAuthReal(null); igrejaRealId = null; snapshotRemoto = null;
  }
});

/* ---------- navegação ---------- */
let telaAtual = "inicio";
function marcarNavegacaoAtiva(nome) {
  telaAtual = nome;
  document.querySelectorAll(".menu button[data-tela]").forEach(b => {
    const ativo = b.dataset.tela === nome;
    b.classList.toggle("ativo", ativo);
    if (ativo) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });
  document.querySelectorAll(".atalhos-suporte button[data-ir]").forEach(b => {
    const ativo = b.dataset.ir === nome;
    b.classList.toggle("ativo", ativo);
    if (ativo) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });
  const barraPorTela = areaAtual() === "financeiro"
    ? { painel: "barra-inicio", lancamentos: "barra-notificacoes",
        relatorio: "barra-perfil" }
    : { inicio: "barra-inicio", avisos: "barra-notificacoes",
        ficha: "barra-perfil" };
  document.querySelectorAll(".barra-inferior button").forEach(b => {
    const ativo = b.id === barraPorTela[nome];
    b.classList.toggle("ativo", ativo);
    if (ativo) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });
}
function trocarTela(nome) {
  const usuario = usuarioAtual();
  const telas = areaDoTipo(areaAtual(), usuario);
  if (!telas.includes(nome)) nome = telas[0] || "inicio";
  marcarNavegacaoAtiva(nome);
  document.querySelectorAll("#conteudo-app > .tela").forEach(tela => { tela.hidden = true; });
  /* Botão Membros lá em cima na Pastoral (Junio, 29/12/2026): vai
     direto para a parte de membros e fichas, dentro de Usuários e
     acessos. */
  const alvo = $(nome === "acesso" || nome === "membros"
    ? "tela-acesso-usuarios" : "tela-" + nome);
  if (alvo) alvo.hidden = false;
  if (nome === "membros") {
    const bloco = $("bloco-membros");
    if (bloco) requestAnimationFrame(() =>
      bloco.scrollIntoView({ behavior: "smooth", block: "start" }));
  }
}
function navegarPara(nome) {
  fecharMenuLateral();
  trocarTela(nome);
  atualizarTudo();
  window.scrollTo({ top: 0, behavior: "smooth" });
}
document.querySelectorAll(".menu button[data-tela]").forEach(b =>
  b.addEventListener("click", () => navegarPara(b.dataset.tela)));
/* Cartões de atalho (Suporte e Início): delegação no documento para o
   toque funcionar também nos cartões repetidos em cada tela. */
document.addEventListener("click", ev => {
  const botao = ev.target.closest("[data-ir]");
  if (!botao) return;
  ev.preventDefault();
  navegarPara(botao.dataset.ir);
});
function abrirMenuLateral() {
  const menu = $("menu-lateral"); if (!menu) return;
  menu.classList.add("aberto"); menu.setAttribute("aria-hidden", "false"); menu.removeAttribute("inert");
  $("menu-fundo").hidden = false;
  $("barra-menu").setAttribute("aria-expanded", "true");
  const fechar = $("menu-fechar"); if (fechar) fechar.focus();
}
function fecharMenuLateral() {
  const menu = $("menu-lateral"); if (!menu) return;
  menu.classList.remove("aberto"); menu.setAttribute("aria-hidden", "true"); menu.setAttribute("inert", "");
  $("menu-fundo").hidden = true;
  const barra = $("barra-menu");
  if (barra) barra.setAttribute("aria-expanded", "false");
}
$("barra-menu").addEventListener("click", abrirMenuLateral);
$("menu-fechar").addEventListener("click", fecharMenuLateral);
$("menu-fundo").addEventListener("click", fecharMenuLateral);
document.addEventListener("keydown", ev => { if (ev.key === "Escape") fecharMenuLateral(); });
$("barra-inicio").addEventListener("click", () =>
  navegarPara(areaAtual() === "financeiro" ? "painel" : "inicio"));
$("barra-notificacoes").addEventListener("click", () =>
  navegarPara(areaAtual() === "financeiro" ? "lancamentos" : "avisos"));
$("barra-perfil").addEventListener("click", () =>
  navegarPara(areaAtual() === "financeiro" ? "relatorio" : "ficha"));
$("entrar-email").addEventListener("input", () => {
  const passo = $("passo-senha");
  if (passo) passo.classList.toggle("ativo", /.+@.+\..+/.test($("entrar-email").value));
});

function atualizarTudo() {
  const usuario = usuarioAtual(), igreja = igrejaAtual();
  if (!usuario || !igreja) return;
  const area = areaAtual();
  const liberadas = areasLiberadasUsuario(usuario, igreja, hojeISO());
  aplicarTemaIgreja(igreja);
  const logoTopo = $("topo-igreja-logo");
  const logoAplicativo = logoAplicativoDaIgreja(igreja);
  if (logoTopo) {
    logoTopo.hidden = !logoAplicativo;
    if (logoAplicativo) logoTopo.src = logoAplicativo;
    else logoTopo.removeAttribute("src");
    const simbolo = $("topo-sinodo-simbolo");
    if (simbolo) simbolo.hidden = !!logoAplicativo;
  }
  $("topo-igreja").textContent = igreja.nome;
  const faixaDemo = $("faixa-demo");
  if (faixaDemo) faixaDemo.hidden = !igreja.exemplo;
  const blocoExemplos = $("bloco-exemplos");
  if (blocoExemplos) blocoExemplos.hidden =
    !String(igreja.id || "").startsWith("igreja-exemplo");
  $("topo-nome").textContent = usuario.nome + " · " + TIPOS[area]
    + (area === "financeiro" && papelAtual() ? " (" + PAPEIS[papelAtual()] + ")" : "")
    + (area === "administrativo"
      ? " (" + NIVEIS_PASTORAL[permissoesUsuario(usuario).pastoral] + ")" : "");
  /* Seletor de áreas: só aparece para quem tem mais de uma liberada,
     que é o pastor cadastrado na Pastoral. */
  const seletor = $("seletor-areas");
  if (seletor) {
    seletor.hidden = liberadas.length < 2;
    seletor.querySelectorAll("[data-trocar-area]").forEach(botao => {
      botao.hidden = !liberadas.includes(botao.dataset.trocarArea);
      botao.classList.toggle("ativa", botao.dataset.trocarArea === area);
      botao.setAttribute("aria-pressed",
        botao.dataset.trocarArea === area ? "true" : "false");
    });
  }
  document.querySelectorAll(".menu button[data-tela]").forEach(b => {
    b.hidden = !(b.dataset.area || "").split(" ").includes(area)
      || (b.dataset.gerenciador && !ehGerenciadorUsuario(usuario));
  });
  document.querySelectorAll("[data-menu-grupo]").forEach(g => {
    g.hidden = g.dataset.menuGrupo === "comunidade"
      ? area === "financeiro" : g.dataset.menuGrupo !== area;
  });
  document.querySelectorAll("[data-atalho-gerenciador]").forEach(b => {
    b.hidden = !(area === "administrativo" && ehGerenciadorUsuario(usuario));
  });
  $("menu-igreja-nome").textContent = igreja.nome;
  $("menu-usuario-nome").textContent = usuario.nome + " · " + TIPOS[area];
  $("barra-inicio-rotulo").textContent = area === "financeiro" ? "Painel" : "Início";
  $("barra-notificacoes-rotulo").textContent = area === "financeiro" ? "Lançamentos" : "Notificações";
  $("barra-perfil-rotulo").textContent = area === "financeiro" ? "Relatório" : "Perfil";
  $("busca-global").hidden = area === "financeiro";
  $("acoes-lancar").hidden = !pode(papelAtual(), "lancar");
  $("aviso-so-ver").hidden = area !== "financeiro" || pode(papelAtual(), "lancar");
  $("aviso-lancar-sem-editar").hidden = area !== "financeiro"
    || papelAtual() !== "lancar";
  if (area === "financeiro") { desenharPainel(); desenharLista(); desenharRelatorio(); }
  if (area === "administrativo" && ehGerenciadorUsuario(usuario)) {
    desenharAcesso(); desenharDocumentos();
  }
  if (area !== "financeiro") desenharComunidade();
  desenharModulos();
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
  $("tabela-unidades").innerHTML = porUnidade(lista, mes, unidadesDaIgreja(igreja)).map(u =>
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
  $("lista-mes").value = $("painel-mes").value;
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
        ${pode(papelAtual(), "editar") ? `<button type="button" data-acao="editar" data-id="${l.id}">Editar</button>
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
    const novoComprovante = tela.toDataURL("image/jpeg", 0.8);
    const igrejaComp = igrejaAtual();
    const deltaMB = Math.max(0, (bytesImagemGuardada(novoComprovante)
      - bytesImagemGuardada(comprovanteAtual)) / (1024 * 1024));
    const limiteComp = verificarLimiteGratis(igrejaComp,
      "armazenamentoMB", estado, hojeISO(), deltaMB || 0.000001);
    if (!limiteComp.ok) {
      $("lanc-erro").textContent = limiteComp.mensagem;
      $("lanc-erro").hidden = false;
      URL.revokeObjectURL(img.src);
      return;
    }
    comprovanteAtual = novoComprovante;
    $("lanc-previa").src = comprovanteAtual; $("lanc-previa").hidden = false;
    URL.revokeObjectURL(img.src);
  };
  img.src = URL.createObjectURL(arquivo);
});
$("form-lancamento").addEventListener("submit", ev => {
  ev.preventDefault();
  const usuario = usuarioAtual(), igreja = igrejaAtual();
  const id = $("lanc-id").value;
  if (id && !pode(papelAtual(), "editar")) return;
  if (!id && !pode(papelAtual(), "lancar")) return;
  const valor = Number(String($("lanc-valor").value).replace(",", "."));
  if (!(valor > 0)) { $("lanc-erro").textContent = "Informe um valor maior que zero."; $("lanc-erro").hidden = false; return; }
  if (!id) {
    const limite = verificarLimiteGratis(igreja, "lancamentosMes",
      estado, $("lanc-data").value || hojeISO());
    if (!limite.ok) {
      $("lanc-erro").textContent = limite.mensagem;
      $("lanc-erro").hidden = false; return;
    }
  }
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
  ["painel-mes", "lista-mes"].forEach(campo => { $(campo).value = mes; });
  salvar(); fecharFormulario(); atualizarTudo();
});

/* ---------- relatório ---------- */
function tabelaCategorias(titulo, itens, total) {
  if (!itens.length) return `<div class="bloco"><h3>${titulo}</h3><p class="nota">Nada lançado neste período com esses filtros.</p></div>`;
  return `<div class="bloco"><h3>${titulo}</h3><div class="tabela-rolavel">
    <table class="relatorio-tabela"><tbody>
    ${itens.map(i => `<tr><td>${esc(i.categoria)}</td><td>${fmt(i.valor)}</td>
      <td>${total ? Math.round(i.valor / total * 100) : 0}%</td></tr>`).join("")}
    <tr class="total-linha"><td>Total</td><td>${fmt(total)}</td><td>100%</td></tr>
    </tbody></table></div></div>`;
}
function unidadesDaIgreja(igreja) {
  if (!igreja) return ["Sede"];
  const nomes = [];
  const acrescentar = nome => {
    const limpo = String(nome || "").trim();
    if (limpo && !nomes.some(n => n.toLowerCase() === limpo.toLowerCase())) {
      nomes.push(limpo);
    }
  };
  (Array.isArray(igreja.unidades) ? igreja.unidades : []).forEach(acrescentar);
  Object.keys(igreja.unidadesInfo || {})
    .filter(nome => !nome.startsWith("_")).forEach(acrescentar);
  (igreja.cultos || []).forEach(culto => acrescentar(culto && culto.unidade));
  lancamentosDaIgreja().forEach(l => acrescentar(l.unidade));
  const ordem = { sede: 0, filial: 1 };
  return (nomes.length ? nomes : ["Sede"]).sort((a, b) =>
    (ordem[a.toLowerCase()] ?? 2) - (ordem[b.toLowerCase()] ?? 2)
    || a.localeCompare(b, "pt-BR"));
}
function preencherFiltrosRelatorio() {
  const igreja = igrejaAtual(); if (!igreja) return;
  const unidadeAtual = $("relatorio-unidade").value;
  const categoriaAtual = $("relatorio-categoria").value;
  $("relatorio-unidade").innerHTML = '<option value="">Todas as unidades</option>'
    + unidadesDaIgreja(igreja).map(u =>
      `<option value="${esc(u)}">${esc(u)}</option>`).join("");
  $("relatorio-categoria").innerHTML = '<option value="">Todas as categorias</option>'
    + [...CATEGORIAS_ENTRADA, ...CATEGORIAS_SAIDA]
      .filter((c, i, a) => a.indexOf(c) === i)
      .map(c => `<option>${esc(c)}</option>`).join("");
  $("relatorio-unidade").value = unidadeAtual;
  $("relatorio-categoria").value = categoriaAtual;
  if (!$("relatorio-inicio").value) $("relatorio-inicio").value = hojeISO().slice(0, 8) + "01";
  if (!$("relatorio-fim").value) $("relatorio-fim").value = hojeISO();
}
function filtrosRelatorioAtual() {
  const opcao = $("relatorio-periodo").value || "este-mes";
  const periodo = periodoRelatorio(opcao, hojeISO(),
    $("relatorio-inicio").value, $("relatorio-fim").value);
  return { opcao, periodo, tipo: $("relatorio-tipo").value,
    unidade: $("relatorio-unidade").value,
    categoria: $("relatorio-categoria").value };
}
function rotuloRelatorio(filtros) {
  if (!filtros.periodo) return "período inválido";
  const nomes = { hoje: "Hoje", "esta-semana": "Esta semana",
    "este-mes": "Este mês", "mes-passado": "Mês passado",
    "ultimos-30-dias": "Últimos 30 dias", "este-ano": "Este ano",
    personalizado: "Período personalizado" };
  let rotulo = (nomes[filtros.opcao] || "Período") + " · "
    + dataBR(filtros.periodo.inicio) + " a " + dataBR(filtros.periodo.fim);
  if (filtros.unidade) rotulo += " · " + filtros.unidade;
  if (filtros.tipo) rotulo += " · " + (filtros.tipo === "entrada" ? "só entradas" : "só saídas");
  if (filtros.categoria) rotulo += " · " + filtros.categoria;
  return rotulo;
}
function listaRelatorioAtual() {
  const filtros = filtrosRelatorioAtual();
  if (!filtros.periodo) return { filtros, lista: [] };
  return { filtros, lista: filtrarLancamentosRelatorio(
    lancamentosDaIgreja(), { ...filtros.periodo, tipo: filtros.tipo,
      unidade: filtros.unidade, categoria: filtros.categoria }) };
}
function desenharRelatorio() {
  preencherFiltrosRelatorio();
  const igreja = igrejaAtual(); if (!igreja) return;
  const personalizado = $("relatorio-periodo").value === "personalizado";
  $("relatorio-inicio-campo").hidden = !personalizado;
  $("relatorio-fim-campo").hidden = !personalizado;
  const { filtros, lista } = listaRelatorioAtual();
  if (!filtros.periodo) {
    $("relatorio-resumo-filtro").textContent =
      "Confira o período: a data inicial precisa ser igual ou anterior à data final.";
    $("relatorio-conteudo").innerHTML =
      '<div class="bloco"><p class="nota">Nenhum lançamento mostrado com período inválido.</p></div>';
    return;
  }
  const entradas = somar(lista, "entrada"), saidas = somar(lista, "saida");
  const acumulado = filtrarLancamentosRelatorio(lancamentosDaIgreja(),
    { inicio: "0000-01-01", fim: filtros.periodo.fim, tipo: filtros.tipo,
      unidade: filtros.unidade, categoria: filtros.categoria });
  const saldoAcumulado = somar(acumulado, "entrada") - somar(acumulado, "saida");
  const unidades = filtros.unidade ? [filtros.unidade] : unidadesDaIgreja(igreja);
  const ordenada = lista.slice().sort((a, b) =>
    b.data.localeCompare(a.data) || b.valor - a.valor);
  $("relatorio-resumo-filtro").textContent = rotuloRelatorio(filtros)
    + " · " + lista.length + " lançamento(s).";
  $("relatorio-conteudo").innerHTML =
    `<div class="bloco"><h3>${esc(igreja.nome)} — ${esc(rotuloRelatorio(filtros))}</h3>
     <p>Entradas <strong>${fmt(entradas)}</strong> · Saídas <strong>${fmt(saidas)}</strong> ·
     Saldo do período <strong>${fmt(entradas - saidas)}</strong><br>
     <span class="nota">Saldo acumulado até ${dataBR(filtros.periodo.fim)} com esses filtros: ${fmt(saldoAcumulado)}</span></p></div>`
    + tabelaCategorias("Entradas por categoria", porCategoriaPeriodo(lista, "entrada"), entradas)
    + tabelaCategorias("Saídas por categoria", porCategoriaPeriodo(lista, "saida"), saidas)
    + `<div class="bloco"><h3>Saldo por congregação ou unidade</h3><div class="tabela-rolavel"><table>
       <thead><tr><th>Unidade</th><th>Entradas</th><th>Saídas</th><th>Saldo</th></tr></thead><tbody>
       ${porUnidadePeriodo(lista, unidades).map(u =>
         `<tr><td>${esc(u.unidade)}</td><td>${fmt(u.entradas)}</td><td>${fmt(u.saidas)}</td><td><strong>${fmt(u.saldo)}</strong></td></tr>`).join("")}
       </tbody></table></div></div>`
    + `<div class="bloco"><h3>Lançamentos do período</h3>`
    + (ordenada.length ? `<div class="tabela-rolavel"><table class="relatorio-tabela">
       <thead><tr><th>Data</th><th>Categoria</th><th>Unidade</th><th>Forma</th><th>Valor</th></tr></thead><tbody>
       ${ordenada.map(l => `<tr><td>${dataBR(l.data)}</td>
         <td>${esc(l.categoria)}${l.nome ? "<br>" + esc(l.nome) : ""}${l.obs ? "<br>" + esc(l.obs) : ""}</td>
         <td>${esc(l.unidade)}</td><td>${esc(l.forma)}</td>
         <td>${l.tipo === "entrada" ? "+" : "−"} ${fmt(l.valor)}</td></tr>`).join("")}
       </tbody></table></div>`
      : '<p class="nota">Nenhum lançamento neste período com esses filtros.</p>')
    + `</div>`;
}
["relatorio-periodo", "relatorio-inicio", "relatorio-fim", "relatorio-tipo",
  "relatorio-unidade", "relatorio-categoria"].forEach(id =>
  $(id).addEventListener("input", desenharRelatorio));
$("botao-csv").addEventListener("click", () => {
  const { filtros, lista } = listaRelatorioAtual();
  if (!filtros.periodo) { recado("Confira o período antes de exportar."); return; }
  const blob = new Blob([gerarCSVLista(lista)], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "sinodo-caixa-" + filtros.periodo.inicio + "-a-" + filtros.periodo.fim + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  recado("Planilha do período gerada.");
});
async function baixarPdfRelatorio() {
  desenharRelatorio();
  const { filtros, lista } = listaRelatorioAtual(), igreja = igrejaAtual();
  if (!filtros.periodo || !igreja) {
    recado("Confira o período antes de exportar."); return;
  }
  const rotulo = rotuloRelatorio(filtros);
  const entradas = somar(lista, "entrada"), saidas = somar(lista, "saida");
  const acumulado = filtrarLancamentosRelatorio(lancamentosDaIgreja(),
    { inicio: "0000-01-01", fim: filtros.periodo.fim, tipo: filtros.tipo,
      unidade: filtros.unidade, categoria: filtros.categoria });
  const saldoAcumulado = somar(acumulado, "entrada") - somar(acumulado, "saida");
  const unidades = filtros.unidade ? [filtros.unidade] : unidadesDaIgreja(igreja);
  const linhas = [
    { texto: "SINODO", tipo: "marca" },
    { texto: igreja.nome, tipo: "titulo" },
    { texto: "Relatório do caixa — " + rotulo, tipo: "subtitulo" },
    { texto: "Entradas: " + fmt(entradas) + "   Saídas: " + fmt(saidas)
      + "   Saldo do período: " + fmt(entradas - saidas), tipo: "destaque" },
    { texto: "Saldo acumulado até " + dataBR(filtros.periodo.fim)
      + " com esses filtros: " + fmt(saldoAcumulado), tipo: "texto" },
    { texto: "Entradas por categoria", tipo: "secao" },
    ...(porCategoriaPeriodo(lista, "entrada").length
      ? porCategoriaPeriodo(lista, "entrada").map(i =>
          ({ texto: i.categoria + " — " + fmt(i.valor), tipo: "texto" }))
      : [{ texto: "Nada lançado neste período com esses filtros.", tipo: "texto" }]),
    { texto: "Saídas por categoria", tipo: "secao" },
    ...(porCategoriaPeriodo(lista, "saida").length
      ? porCategoriaPeriodo(lista, "saida").map(i =>
          ({ texto: i.categoria + " — " + fmt(i.valor), tipo: "texto" }))
      : [{ texto: "Nada lançado neste período com esses filtros.", tipo: "texto" }]),
    { texto: "Saldo por congregação ou unidade", tipo: "secao" },
    ...porUnidadePeriodo(lista, unidades).map(u => ({
      texto: u.unidade + " — Entradas " + fmt(u.entradas)
        + " · Saídas " + fmt(u.saidas) + " · Saldo " + fmt(u.saldo),
      tipo: "texto" })),
    { texto: "Lançamentos do período", tipo: "secao" },
    ...(lista.length
      ? lista.slice().sort((a, b) => a.data.localeCompare(b.data)
          || b.valor - a.valor).map(l => ({
          texto: dataBR(l.data) + " · " + l.categoria
            + (l.nome ? " · " + l.nome : "") + " · " + l.unidade
            + " · " + l.forma + " · "
            + (l.tipo === "entrada" ? "+" : "−") + " " + fmt(l.valor)
            + (l.obs ? " · " + l.obs : ""),
          tipo: "texto" }))
      : [{ texto: "Nenhum lançamento neste período com esses filtros.", tipo: "texto" }]),
    { texto: "Gerado em " + dataBR(hojeISO()) + ".", tipo: "rodape" }
  ];
  const estilos = {
    marca: { fonte: "bold 44px Georgia, serif", altura: 58, cor: "#12294d" },
    titulo: { fonte: "bold 38px Georgia, serif", altura: 50, cor: "#12294d" },
    subtitulo: { fonte: "30px Georgia, serif", altura: 44, cor: "#5c6575" },
    destaque: { fonte: "bold 29px Arial, sans-serif", altura: 44, cor: "#1d2430" },
    secao: { fonte: "bold 32px Georgia, serif", altura: 52, cor: "#12294d" },
    texto: { fonte: "27px Arial, sans-serif", altura: 39, cor: "#1d2430" },
    rodape: { fonte: "24px Arial, sans-serif", altura: 38, cor: "#5c6575" }
  };
  const margem = 90, largura = FOLHA_LARGURA - margem * 2;
  const medidor = document.createElement("canvas").getContext("2d");
  const paginas = [];
  let tela = null, ctx = null, y = 0;
  const novaPagina = () => {
    tela = document.createElement("canvas");
    tela.width = FOLHA_LARGURA; tela.height = FOLHA_ALTURA;
    ctx = tela.getContext("2d");
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, FOLHA_LARGURA, FOLHA_ALTURA);
    ctx.fillStyle = "#12294d"; ctx.fillRect(0, 0, FOLHA_LARGURA, 34);
    ctx.fillStyle = "#c9a227"; ctx.fillRect(0, 34, FOLHA_LARGURA, 8);
    paginas.push(tela); y = 92;
  };
  novaPagina();
  for (const linha of linhas) {
    const estilo = estilos[linha.tipo] || estilos.texto;
    medidor.font = estilo.fonte;
    const partes = quebrarLinhasCanvas(medidor, linha.texto, largura);
    for (const parte of partes) {
      if (y + estilo.altura > FOLHA_ALTURA - 80) novaPagina();
      if (linha.tipo === "secao") {
        ctx.fillStyle = "#c9a227";
        ctx.fillRect(margem, y + estilo.altura - 7, largura, 3);
      }
      ctx.font = estilo.fonte; ctx.fillStyle = estilo.cor;
      ctx.textBaseline = "top"; ctx.textAlign = "left";
      ctx.fillText(parte, margem, y);
      y += estilo.altura;
    }
    if (linha.tipo === "subtitulo" || linha.tipo === "destaque") y += 14;
  }
  const jpegs = [];
  for (const pagina of paginas) jpegs.push(await canvasParaJpeg(pagina));
  const blob = montarPdfImagens(jpegs);
  const nome = "sinodo-relatorio-" + filtros.periodo.inicio
    + "-a-" + filtros.periodo.fim + ".pdf";
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  recado("PDF do relatório gerado.");
}
$("botao-pdf").addEventListener("click", () => {
  recado("Gerando o PDF do relatório...");
  baixarPdfRelatorio().catch(() =>
    recado("Não consegui gerar o PDF neste aparelho. Tente de novo."));
});
/* ---------- acesso e unidades ---------- */
/* Lista de membros e fichas com busca por nome, e-mail ou número de
   registro (Junio, 30/12/2026), com ou sem pontos e traço. */
function desenharListaMembros() {
  const igreja = igrejaAtual();
  if (!igreja) return;
  const campoBusca = $("busca-membros");
  const busca = semAcento(campoBusca ? campoBusca.value.trim() : "");
  const buscaDigitos = busca.replace(/\D/g, "");
  let membros = estado.usuarios
    .filter(u => u.igrejaId === igreja.id && ehMembroRegistravel(u));
  if (busca) membros = membros.filter(membro => {
    const texto = semAcento([membro.nome, membro.email,
      membro.numeroRegistro || "", (membro.ficha || {}).congregacao || ""]
      .join(" "));
    const digitos = String(membro.numeroRegistro || "").replace(/\D/g, "");
    return texto.includes(busca)
      || (buscaDigitos.length >= 3 && digitos.includes(buscaDigitos));
  });
  $("lista-membros").innerHTML = membros.map(membro => {
    const ficha = membro.ficha || {};
    const telefoneDigitos = String(ficha.telefone || "").replace(/\D/g, "");
    return `<li><div class="info">
      <div class="titulo">${esc(membro.nome)}${etiquetaCargo(ficha.cargo)}
        <span class="etiqueta papel">${esc(rotuloPermissoes(membro))}</span></div>
      <div class="detalhe">${membro.numeroRegistro
          ? "Registro: <strong>" + esc(membro.numeroRegistro) + "</strong><br>" : ""}${esc(membro.email)}
        ${ficha.congregacao ? " · " + esc(ficha.congregacao) : ""}
        ${ficha.nascimento ? "<br>Nascimento: " + dataBR(ficha.nascimento) : ""}
        ${ficha.telefone ? "<br>Telefone: " + esc(ficha.telefone) : ""}
        ${ficha.endereco ? "<br>Endereço: " + esc(ficha.endereco) : ""}
        ${ficha.ministerio ? "<br>Ministério: " + esc(ficha.ministerio) : ""}</div></div>
      <div class="item-acoes">
        <button type="button" data-ficha-pdf="${membro.id}">Baixar ficha (PDF)</button>
        ${telefoneDigitos.length >= 10
          ? `<a class="botao claro pequeno" target="_blank" rel="noopener"
               href="https://wa.me/55${telefoneDigitos}">Abrir WhatsApp</a>` : ""}
        ${ficha.endereco
          ? `<a class="botao claro pequeno" target="_blank" rel="noopener"
               href="https://waze.com/ul?q=${encodeURIComponent(ficha.endereco)}&navigate=yes">Abrir no Waze</a>` : ""}
      </div></li>`;
  }).join("")
    || `<li><span class="detalhe">Nenhum membro encontrado com essa busca.</span></li>`;
}
function desenharAcesso() {
  const usuario = usuarioAtual(), igreja = igrejaAtual();
  const administrativo = areaAtual() === "administrativo"
    && ehGerenciadorUsuario(usuario);
  if (!administrativo) {
    ["form-usuario", "bloco-unidades", "form-igreja", "bloco-pedidos",
     "bloco-membros", "bloco-pedidos-senha"].forEach(id => {
      if ($(id)) $(id).hidden = true;
    });
    if ($("form-redefinir-senha-pastoral")) {
      $("form-redefinir-senha-pastoral").hidden = true;
    }
    return;
  }
  $("form-usuario").hidden = !administrativo;
  $("bloco-unidades").hidden = !administrativo;
  $("form-igreja").hidden = !administrativo;
  $("bloco-pedidos").hidden = !administrativo;
  $("bloco-membros").hidden = !administrativo;
  $("bloco-pedidos-senha").hidden = !administrativo;
  if (!administrativo) $("form-redefinir-senha-pastoral").hidden = true;
  const situacao = situacaoPlano(igreja, hojeISO());
  $("plano-status").textContent = ((igreja.plano || igreja.planoGratis)
      ? rotuloPlano(igreja)
        + (igreja.planoAte ? ", vencimento em " + dataBR(igreja.planoAte) : "")
      : "Sem plano cadastrado")
    + " — situação: " + situacao + ". "
    + (!planoAtivo(igreja, hojeISO())
      ? "Acesso temporariamente indisponível. Fale com a liderança da sua igreja."
      : igreja.planoGratis
        ? "Suporte, Pastoral e Membro liberados. Uso do grátis: "
          + resumoUsoGratis(igreja, estado, hojeISO())
          + ". Mural, avisos, cultos, orações, devocional e podcast por "
          + "link/YouTube ilimitado. Ao crescer além dos limites, fale com o "
          + "desenvolvedor sobre o Plano completo mensal ou anual (pague 10 meses, ganhe 2), por faixa de "
          + "usuários com acesso."
        : "Suporte, Pastoral e Membro liberados, sem limites de "
          + "congregações, lançamentos, documentos e armazenamento "
          + "geral. " + textoUsoPodcast(igreja, estado, hojeISO()));
  if ($("uso-usuarios")) {
    $("uso-usuarios").textContent = textoUsoUsuarios(igreja, estado);
  }
  $("igreja-nome").value = igreja.nome;
  $("igreja-aviso").value = igreja.aviso || "";
  $("igreja-pix-chave").value = igreja.pix.chave || "";
  $("igreja-pix-nome").value = igreja.pix.nome || "";
  $("igreja-pix-banco").value = igreja.pix.banco || "";
  const logoPrevia = $("igreja-logo-previa");
  const logoAplicativo = logoAplicativoDaIgreja(igreja);
  if (logoPrevia) {
    logoPrevia.hidden = !logoAplicativo;
    if (logoAplicativo) logoPrevia.src = logoAplicativo;
    else logoPrevia.removeAttribute("src");
  }
  if ($("igreja-logo-status")) {
    $("igreja-logo-status").textContent = logoAplicativo
      ? "Logo do aplicativo guardada. Enviar outra imagem troca só a logo do aplicativo."
      : "Nenhuma logo do aplicativo enviada ainda.";
  }
  if ($("botao-remover-logo-aplicativo")) {
    $("botao-remover-logo-aplicativo").hidden = !logoAplicativo;
  }
  document.querySelectorAll('input[name="igreja-tema"]').forEach(campo => {
    campo.checked = campo.value === temaDaIgreja(igreja);
  });
  const pessoas = estado.usuarios.filter(u => u.igrejaId === igreja.id);
  $("lista-usuarios").innerHTML = pessoas.map(u => {
    const p = permissoesUsuario(u);
    const principal = p.pastoral === "principal";
    const podeGerenciarPessoa = administrativo && u.id !== usuario.id && !principal;
    return `<li>
    <div class="info"><div class="titulo">${esc(u.nome)}
      <span class="etiqueta papel">${esc(rotuloPermissoes(u))}</span></div>
    <div class="detalhe">${u.numeroRegistro ? "Registro: <strong>" + esc(u.numeroRegistro) + "</strong> · " : ""}${esc(u.email)}${u.id === usuario.id ? " · você" : ""}${principal ? " · protegido" : ""}</div>
    ${podeGerenciarPessoa ? `<div class="permissoes-pessoa">
      <label class="opcao-check"><input type="checkbox" data-acesso-membro="${u.id}"${p.membro ? " checked" : ""}> Membro</label>
      <label>Suporte <select data-acesso-suporte="${u.id}" aria-label="Suporte de ${esc(u.nome)}">
        <option value=""${!p.suporte ? " selected" : ""}>Sem acesso</option>
        <option value="ver"${p.suporte === "ver" ? " selected" : ""}>Só ver</option>
        <option value="lancar"${p.suporte === "lancar" ? " selected" : ""}>Lançar e ver</option>
        <option value="editar"${p.suporte === "editar" ? " selected" : ""}${p.pastoral === "gerenciador" ? "" : " disabled"}>Editar e excluir (só gerenciador)</option>
      </select></label>
      <label>Pastoral <select data-acesso-pastoral="${u.id}" aria-label="Pastoral de ${esc(u.nome)}">
        <option value=""${!p.pastoral ? " selected" : ""}>Sem acesso</option>
        <option value="moderador"${p.pastoral === "moderador" ? " selected" : ""}>Moderador/publicador</option>
        <option value="gerenciador"${p.pastoral === "gerenciador" ? " selected" : ""}>Gerenciador</option>
      </select></label>
      <button type="button" data-salvar-acessos="${u.id}">Salvar acessos</button>
    </div>` : ""}</div>
    ${administrativo && (!principal || u.id === usuario.id) ? `<div class="item-acoes">
      <button type="button" data-redefinir-senha="${u.id}">Redefinir senha</button>
      ${podeGerenciarPessoa
        ? `<button type="button" class="perigo" data-remover="${u.id}">Retirar acesso</button>` : ""}
    </div>` : ""}
    </li>`;
  }).join("");
  $("lista-unidades").innerHTML = igreja.unidades.map(u => {
    const info = (igreja.unidadesInfo || {})[u] || {};
    return `<li><div class="info" style="flex:1">
      <span class="titulo">${esc(u)}</span>
      <div class="detalhe">${esc(info.endereco || "Endereço não cadastrado")}</div>
      ${administrativo ? `<div class="dois">
        <label>Endereço <input data-unidade-endereco="${esc(u)}" value="${esc(info.endereco || "")}"></label>
        <label>Foto da congregação (link) <input data-unidade-foto="${esc(u)}"
          value="${esc(String(info.foto || "").startsWith("data:") ? "" : info.foto || "")}"
          placeholder="https://.../foto.jpg"></label></div>
        ${info.foto ? `<img class="unidade-foto-previa" src="${esc(info.foto)}" alt="Foto de ${esc(u)}">` : ""}
        <label>Enviar foto de ${esc(u)} do celular
          <input type="file" accept="image/*" data-unidade-foto-arquivo="${esc(u)}">
        </label>` : ""}
      </div>
      ${administrativo && igreja.unidades.length > 1 ? `<button type="button" class="perigo" data-unidade="${esc(u)}" style="border:1px solid var(--borda);background:#fff;border-radius:9px;padding:.4rem .65rem;font-weight:700">Remover</button>` : ""}
      </li>`;
  }).join("");
  const pedidos = (estado.pedidos || []).filter(pedido => pedido.igrejaId === igreja.id)
    .slice().sort((a, b) => b.data.localeCompare(a.data));
  $("pedidos-vazio").hidden = pedidos.length > 0;
  $("lista-pedidos").innerHTML = pedidos.map(pedido => `<li><div class="info">
    <div class="titulo">${esc(pedido.nome)}
      ${pedido.visibilidade === "particular" ? '<span class="etiqueta papel">Particular</span>' : '<span class="etiqueta papel">Público</span>'}</div>
    <div class="detalhe">${dataBR(pedido.data)} · ${(pedido.orando || []).length} orando<br>${esc(pedido.texto)}</div></div></li>`).join("");
  desenharListaMembros();
  const pedidosSenha = (estado.pedidosSenha || [])
    .filter(pedido => pedido.igrejaId === igreja.id && pedido.status !== "atendido"
      && (permissoesUsuario(usuario).pastoral === "principal"
        || (pedido.pastoralNivel
          || permissoesUsuario(estado.usuarios.find(u =>
            u.id === pedido.usuarioId) || {}).pastoral) !== "principal"))
    .slice().reverse();
  $("lista-pedidos-senha").innerHTML = pedidosSenha.map(pedido => `<li>
    <div class="info"><div class="titulo">${esc(pedido.nome)}
      <span class="etiqueta">PEDIDO DE SENHA</span></div>
    <div class="detalhe">${esc(pedido.email)} · ${esc(TIPOS[pedido.tipo] || "")}
      ${pedido.data ? " · em " + dataBR(pedido.data) : ""}</div></div>
    <div class="item-acoes">
      <button type="button" data-pedido-senha-redefinir="${pedido.usuarioId}">Redefinir senha</button>
      <button type="button" data-pedido-senha-atendido="${pedido.id}">Marcar atendido</button>
    </div></li>`).join("");
  $("pedidos-senha-vazio").hidden = pedidosSenha.length > 0;
}
/* ---------- comunidade (membro e Pastoral; sem jogos) ---------- */
const DIAS_SEMANA = DIAS_SEMANA_CULTOS;
const daIgreja = lista => { const i = igrejaAtual();
  return i ? (lista || []).filter(item => item.igrejaId === i.id) : []; };
const ehPastoral = () => !!usuarioAtual() && areaAtual() === "administrativo"
  && ehPastoralUsuario(usuarioAtual());
const ehModerador = () => ehPastoral() && ehModeradorUsuario(usuarioAtual());
const ehGerenciador = () => ehPastoral() && ehGerenciadorUsuario(usuarioAtual());
function etiquetaCargo(cargo) {
  return /pastor/i.test(cargo || "") ? ` <span class="etiqueta cargo">${esc(cargo)}</span>` : "";
}
function fotoDaUnidade(unidade) {
  const igreja = igrejaAtual();
  const info = (igreja.unidadesInfo || {})[unidade] || {};
  return info.foto || fotoExemplo(unidade || "Igreja", "#12294d", "#1b3a6b");
}
function botoesRota(endereco) {
  if (!endereco) return "";
  const q = encodeURIComponent(endereco);
  return `<div class="acoes rota">
    <a class="botao principal" target="_blank" rel="noopener" href="https://waze.com/ul?q=${q}&navigate=yes">Abrir no Waze</a>
    <a class="botao claro" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${q}">Abrir no Maps</a>
  </div>`;
}
function notificarTodos(titulo, texto) {
  const igreja = igrejaAtual();
  estado.notificacoes = estado.notificacoes || [];
  estado.notificacoes.push({ id: uid(), igrejaId: igreja.id, titulo, texto,
    data: hojeISO(), lidaPor: [] });
}
function desenharComunidade() {
  desenharInicio(); desenharMural(); desenharAvisos(); desenharCultosEventos();
  desenharOracoes(); desenharDevocionalPodcastPix(); desenharFicha(); atualizarBadgeAvisos();
}
function atualizarBadgeAvisos() {
  const usuario = usuarioAtual();
  const naoLidas = daIgreja(estado.notificacoes)
    .filter(n => !(n.lidaPor || []).includes(usuario.id)).length;
  const badge = $("avisos-badge");
  badge.hidden = naoLidas === 0;
  badge.textContent = naoLidas > 9 ? "9+" : String(naoLidas);
  const badgeBarra = $("barra-badge");
  if (badgeBarra) { badgeBarra.hidden = badge.hidden; badgeBarra.textContent = badge.textContent; }
}
function desenharInicio() {
  const usuario = usuarioAtual(), igreja = igrejaAtual(), hoje = hojeISO();
  const aniversariantes = aniversariantesDoDia(
    estado.usuarios.filter(u => u.igrejaId === igreja.id), hoje);
  const euAniversario = aniversariantes.some(u => u.id === usuario.id);
  $("inicio-saudacao").textContent = euAniversario
    ? "🎉 Feliz aniversário, " + usuario.nome.split(" ")[0] + "!"
    : "Graça e Paz, " + usuario.nome.split(" ")[0] + "!";
  $("inicio-saudacao").classList.toggle("aniversario-destaque", euAniversario);
  $("inicio-igreja-nome").textContent = igreja.nome;
  const logoInicio = $("inicio-igreja-logo"), inicialInicio = $("inicio-igreja-inicial");
  const logoAplicativo = logoAplicativoDaIgreja(igreja);
  if (logoAplicativo) {
    logoInicio.src = logoAplicativo; logoInicio.hidden = false;
    inicialInicio.hidden = true;
  } else {
    logoInicio.hidden = true; inicialInicio.hidden = false;
    inicialInicio.textContent = (igreja.nome || "S").trim().charAt(0).toUpperCase();
  }
  /* Agenda visual: hoje e próximos 7 dias, da mesma lista de cultos/eventos. */
  const agendaItens = [];
  const baseAgenda = new Date(); baseAgenda.setHours(0, 0, 0, 0);
  (igreja.cultos || []).forEach(culto => {
    const [hc, mc] = String(culto.hora || "19:00").split(":").map(Number);
    for (let somar = 0; somar < 8; somar++) {
      const d = new Date(baseAgenda.getFullYear(), baseAgenda.getMonth(),
        baseAgenda.getDate() + somar, hc, mc || 0);
      if (d.getDay() === Number(culto.diaSemana)) {
        agendaItens.push({ titulo: culto.nome, quando: d, unidade: culto.unidade || "" });
        break;
      }
    }
  });
  daIgreja(estado.eventos).forEach(evento => {
    const [ano, mes, dia] = String(evento.data || "").split("-").map(Number);
    const [he, me] = String(evento.hora || "19:00").split(":").map(Number);
    if (!ano) return;
    const d = new Date(ano, mes - 1, dia, he, me || 0);
    if (d >= baseAgenda && d < new Date(baseAgenda.getTime() + 8 * 86400000))
      agendaItens.push({ titulo: evento.titulo, quando: d, unidade: evento.unidade || "" });
  });
  agendaItens.sort((x, y) => x.quando - y.quando);
  const linhaAgenda = item => {
    const hora = String(item.quando.getHours()).padStart(2, "0") + ":"
      + String(item.quando.getMinutes()).padStart(2, "0");
    const diaTxt = DIAS_SEMANA[item.quando.getDay()].slice(0, 3) + ", "
      + String(item.quando.getDate()).padStart(2, "0") + "/"
      + String(item.quando.getMonth() + 1).padStart(2, "0");
    return `<li><span class="agenda-hora">${hora}</span><div class="info">
      <div class="titulo">${esc(item.titulo)}</div>
      <div class="detalhe">${diaTxt}${item.unidade ? " · " + esc(item.unidade) : ""}</div></div></li>`;
  };
  const hojeItens = agendaItens.filter(i =>
    i.quando.toDateString() === baseAgenda.toDateString());
  const proximosItens = agendaItens.filter(i =>
    i.quando.toDateString() !== baseAgenda.toDateString());
  $("inicio-agenda").innerHTML =
    `<p class="agenda-grupo">Hoje</p>`
    + (hojeItens.length ? `<ul class="lista simples agenda-lista">${hojeItens.map(linhaAgenda).join("")}</ul>`
      : `<p class="nota">Nenhum culto ou evento hoje.</p>`)
    + `<p class="agenda-grupo">Próximos 7 dias</p>`
    + (proximosItens.length ? `<ul class="lista simples agenda-lista">${proximosItens.map(linhaAgenda).join("")}</ul>`
      : `<p class="nota">Nada nos próximos 7 dias.</p>`);
  const recebidos = daIgreja(estado.parabens).filter(p => p.paraId === usuario.id);
  $("inicio-aniversario").innerHTML = aniversariantes.map(pessoa => {
    if (pessoa.id === usuario.id) {
      return `<div class="bloco aniversario"><h3>🎂 Hoje é o seu aniversário!</h3>
        <p>Que Deus abençoe o seu novo ano.</p>
        ${recebidos.length ? `<ul class="lista simples">${recebidos.map(p =>
          `<li><div class="info"><div class="titulo">${esc(p.deNome)}</div>
           <div class="detalhe">${esc(p.texto)}</div></div></li>`).join("")}</ul>`
          : `<p class="nota">Os parabéns dos irmãos aparecem aqui.</p>`}</div>`;
    }
    return `<div class="bloco aniversario"><h3>🎁 Hoje é o aniversário de ${esc(pessoa.nome)}. Envie os seus parabéns!</h3>
      <form class="form-parabens" data-para="${pessoa.id}">
        <label>Mensagem para ${esc(pessoa.nome.split(" ")[0])}
          <textarea rows="2" required>Feliz aniversário, ${esc(pessoa.nome.split(" ")[0])}! Que Deus abençoe o seu novo ano. </textarea></label>
        <button class="botao dourado" type="submit">🎁 Enviar parabéns</button>
      </form></div>`;
  }).join("");
  const encontro = proximoEncontro(igreja.cultos, daIgreja(estado.eventos), new Date());
  if (encontro) encontro.endereco = enderecoEncontro(igreja,
    encontro.unidade, encontro.endereco);
  $("inicio-destaque").innerHTML = encontro ? `<article class="bloco destaque-encontro">
      <img class="foto-congregacao" src="${esc(fotoDaUnidade(encontro.unidade))}"
        alt="Foto da congregação ${esc(encontro.unidade)}">
      <p class="nota">${encontro.tipo === "evento" ? "📅 Evento" : "⛪ Próximo culto"}
        ${encontro.dias === 0 ? "· <strong>HOJE</strong>" : encontro.dias === 1 ? "· <strong>AMANHÃ</strong>" : ""}</p>
      <h3>${esc(encontro.titulo)}</h3>
      <p>${DIAS_SEMANA[encontro.quando.getDay()]}, ${dataBR(encontro.quandoISO)} às ${encontro.hora}
        ${encontro.unidade ? "· " + esc(encontro.unidade) : ""}
        ${encontro.endereco ? "<br>" + esc(encontro.endereco) : ""}
        ${encontro.descricao ? "<br>" + esc(encontro.descricao) : ""}</p>
      ${botoesRota(encontro.endereco)}
    </article>` : "";
  const avisoRecente = daIgreja(estado.avisos).slice()
    .sort((a, b) => b.data.localeCompare(a.data))[0];
  $("inicio-aviso").textContent = avisoRecente
    ? avisoRecente.titulo + " — " + avisoRecente.texto
    : (igreja.aviso || "Graça e Paz! Seja bem-vindo.");
  /* Horários do início saem da mesma lista da tela Cultos e eventos. */
  $("inicio-horarios").textContent = textoHorariosCultos(igreja);
  $("inicio-devocional-titulo").textContent = igreja.devocional.titulo || "Devocional do dia";
  $("inicio-devocional-versiculo").textContent = igreja.devocional.versiculo || "";
  $("inicio-podcast-titulo").textContent = igreja.podcast.titulo || "Episódio da semana";
  const doMesAtual = aniversariantesDoMes(
    estado.usuarios.filter(u => u.igrejaId === igreja.id), Number(hoje.slice(5, 7)));
  $("inicio-aniversariantes-mes").innerHTML = doMesAtual.length
    ? doMesAtual.map(u => `<li><span class="titulo">🎂 ${esc(u.nome)}</span>
        <span class="detalhe">dia ${u.ficha.nascimento.slice(8, 10)}</span></li>`).join("")
    : `<li><span class="detalhe">Nenhum aniversariante neste mês.</span></li>`;
}
document.addEventListener("submit", ev => {
  const form = ev.target.closest(".form-parabens"); if (!form) return;
  ev.preventDefault();
  const usuario = usuarioAtual(), igreja = igrejaAtual();
  const para = estado.usuarios.find(u => u.id === form.dataset.para); if (!para) return;
  estado.parabens = estado.parabens || [];
  estado.parabens.push({ id: uid(), igrejaId: igreja.id, deId: usuario.id, deNome: usuario.nome,
    paraId: para.id, paraNome: para.nome, texto: form.querySelector("textarea").value.trim(),
    data: hojeISO() });
  salvar(); desenharInicio();
  recado("Parabéns enviados para " + para.nome.split(" ")[0] + "! 🎉");
});
/* mural */
function desenharMural() {
  const usuario = usuarioAtual();
  const posts = daIgreja(estado.postagens).slice()
    .sort((a, b) => b.data.localeCompare(a.data));
  $("mural-vazio").hidden = posts.length > 0;
  $("lista-postagens").innerHTML = posts.map(post => {
    const curtiu = (post.curtidas || []).includes(usuario.id);
    return `<article class="bloco postagem">
      <div class="titulo">${esc(post.nome)}${etiquetaCargo(post.cargo)}
        ${post.exemplo ? '<span class="etiqueta">EXEMPLO</span>' : ""}</div>
      <div class="detalhe">${dataBR(post.data)}</div>
      <p>${esc(post.texto)}</p>
      <div class="item-acoes" style="justify-content:flex-start">
        <button type="button" data-curtir="${post.id}">${curtiu ? "❤️" : "🤍"} ${(post.curtidas || []).length}</button>
        ${(post.autorId === usuario.id && !ehModeradorUsuario(usuario)) || ehGerenciador()
          ? `<button type="button" class="perigo" data-excluir-post="${post.id}">Excluir</button>` : ""}
      </div>
      <ul class="lista simples comentarios">${(post.comentarios || []).map(c =>
        `<li><div class="info"><div class="titulo">${esc(c.nome)}${etiquetaCargo(c.cargo)}</div>
         <div class="detalhe">${esc(c.texto)}</div></div></li>`).join("")}</ul>
      <form class="form-comentario linha-form" data-post="${post.id}">
        <input required placeholder="Escreva um comentário..." aria-label="Comentário">
        <button class="botao claro" type="submit">Comentar</button>
      </form>
    </article>`;
  }).join("");
}
$("form-postagem").addEventListener("submit", ev => {
  ev.preventDefault();
  const usuario = usuarioAtual(), igreja = igrejaAtual();
  estado.postagens = estado.postagens || [];
  estado.postagens.push({ id: uid(), igrejaId: igreja.id, autorId: usuario.id,
    nome: usuario.nome, cargo: (usuario.ficha || {}).cargo || "",
    texto: $("postagem-texto").value.trim(), data: hojeISO(),
    curtidas: [], comentarios: [], exemplo: false });
  ev.target.reset(); salvar(); desenharMural(); recado("Publicado no mural!");
});
$("lista-postagens").addEventListener("click", ev => {
  const usuario = usuarioAtual();
  const curtir = ev.target.closest("button[data-curtir]");
  const excluir = ev.target.closest("button[data-excluir-post]");
  if (curtir) {
    const post = estado.postagens.find(p => p.id === curtir.dataset.curtir); if (!post) return;
    post.curtidas = post.curtidas || [];
    post.curtidas = post.curtidas.includes(usuario.id)
      ? post.curtidas.filter(id => id !== usuario.id) : [...post.curtidas, usuario.id];
    salvar(); desenharMural();
  } else if (excluir) {
    const post = estado.postagens.find(p => p.id === excluir.dataset.excluirPost);
    if (!post || !((post.autorId === usuario.id
        && !ehModeradorUsuario(usuario)) || ehGerenciador())) return;
    if (!confirm("Excluir esta postagem do mural?")) return;
    estado.postagens = estado.postagens.filter(p => p.id !== excluir.dataset.excluirPost);
    salvar(); desenharMural(); recado("Postagem excluída.");
  }
});
$("lista-postagens").addEventListener("submit", ev => {
  const form = ev.target.closest(".form-comentario"); if (!form) return;
  ev.preventDefault();
  const usuario = usuarioAtual();
  const post = estado.postagens.find(p => p.id === form.dataset.post); if (!post) return;
  post.comentarios = post.comentarios || [];
  post.comentarios.push({ id: uid(), autorId: usuario.id, nome: usuario.nome,
    cargo: (usuario.ficha || {}).cargo || "",
    texto: form.querySelector("input").value.trim(), data: hojeISO() });
  salvar(); desenharMural();
});

/* avisos e notificações */
function desenharAvisos() {
  const usuario = usuarioAtual();
  $("form-aviso").hidden = !ehPastoral();
  const avisos = daIgreja(estado.avisos).slice().sort((a, b) => b.data.localeCompare(a.data));
  $("avisos-vazio").hidden = avisos.length > 0;
  $("lista-avisos").innerHTML = avisos.map(aviso => `<li><div class="info">
    <div class="titulo">📣 ${esc(aviso.titulo)} ${aviso.exemplo ? '<span class="etiqueta">EXEMPLO</span>' : ""}</div>
    <div class="detalhe">${dataBR(aviso.data)}${aviso.autor ? " · " + esc(aviso.autor) : ""}<br>${esc(aviso.texto)}</div></div>
    ${ehGerenciador() ? `<div class="item-acoes"><button type="button" class="perigo" data-excluir-aviso="${aviso.id}">Excluir</button></div>` : ""}
    </li>`).join("");
  const notificacoes = daIgreja(estado.notificacoes).slice()
    .sort((a, b) => b.data.localeCompare(a.data));
  $("notificacoes-vazio").hidden = notificacoes.length > 0;
  const gruposNotif = [];
  notificacoes.forEach(n => {
    const grupo = gruposNotif.find(g => g.titulo === n.titulo && g.texto === n.texto);
    if (grupo) { grupo.vezes++; grupo.nova = grupo.nova || !(n.lidaPor || []).includes(usuario.id); }
    else gruposNotif.push({ titulo: n.titulo, texto: n.texto, data: n.data,
      vezes: 1, nova: !(n.lidaPor || []).includes(usuario.id) });
  });
  $("lista-notificacoes").innerHTML = gruposNotif.map(n => `<li><div class="info">
    <div class="titulo">🔔 ${esc(n.titulo)}${n.vezes > 1 ? ` <span class="etiqueta">${n.vezes} vezes</span>` : ""}${n.nova ? ' <span class="etiqueta">NOVO</span>' : ""}</div>
    <div class="detalhe">${dataBR(n.data)} · ${esc(n.texto)}</div></div></li>`).join("");
}
$("form-aviso").addEventListener("submit", ev => {
  ev.preventDefault();
  if (!ehPastoral()) return;
  const usuario = usuarioAtual(), igreja = igrejaAtual();
  estado.avisos = estado.avisos || [];
  const aviso = { id: uid(), igrejaId: igreja.id, titulo: $("aviso-titulo").value.trim(),
    texto: $("aviso-texto").value.trim(), data: hojeISO(), autor: usuario.nome, exemplo: false };
  estado.avisos.push(aviso);
  if ($("aviso-notificar").checked) notificarTodos(aviso.titulo, aviso.texto);
  ev.target.reset(); $("aviso-notificar").checked = true;
  salvar(); desenharComunidade(); recado("Aviso publicado!");
});
$("lista-avisos").addEventListener("click", ev => {
  const botao = ev.target.closest("button[data-excluir-aviso]");
  if (!botao || !ehGerenciador()) return;
  if (!confirm("Excluir este aviso?")) return;
  estado.avisos = estado.avisos.filter(a => a.id !== botao.dataset.excluirAviso);
  salvar(); desenharComunidade(); recado("Aviso excluído.");
});
$("botao-ativar-notificacoes").addEventListener("click", async () => {
  const usuario = usuarioAtual();
  daIgreja(estado.notificacoes).forEach(n => {
    n.lidaPor = n.lidaPor || [];
    if (!n.lidaPor.includes(usuario.id)) n.lidaPor.push(usuario.id);
  });
  salvar(); desenharComunidade();
  if (!("Notification" in window)) {
    recado("Neste aparelho, as notificações ficam na caixa de recados do aplicativo.");
    return;
  }
  try {
    const permissao = await Notification.requestPermission();
    recado(permissao === "granted"
      ? "Notificações ativadas neste aparelho! 🔔"
      : "Permissão não concedida. As notificações continuam na caixa de recados.");
  } catch (_) { recado("As notificações ficam na caixa de recados do aplicativo."); }
});

/* cultos e eventos: um lugar só (Junio, 30/12/2026). A Pastoral
   cadastra culto semanal e evento com data no mesmo formulário, edita
   e exclui na mesma lista, e o membro vê igual. O próximo culto ou
   evento do início, com destaque na véspera e no dia, foto, Waze e
   Maps, sai desta mesma lista. */
let editandoCultoEvento = null; /* { tipo: "culto"|"evento", id } */
let observacaoCultosIgrejaId = null;
function ajustarFormCultoEvento() {
  const tipo = $("culto-evento-tipo").value;
  $("culto-evento-dia-bloco").hidden = tipo !== "culto";
  $("culto-evento-data-bloco").hidden = tipo !== "evento";
  $("culto-evento-data").required = tipo === "evento";
  $("culto-evento-form-titulo").textContent = editandoCultoEvento
    ? (tipo === "culto" ? "Editar culto semanal" : "Editar evento")
    : "Cadastrar culto ou evento";
  $("culto-evento-salvar").textContent = editandoCultoEvento
    ? "Salvar alterações"
    : (tipo === "culto" ? "Cadastrar culto" : "Publicar evento");
  $("culto-evento-cancelar").hidden = !editandoCultoEvento;
}
function limparFormCultoEvento(manterTipo) {
  const tipo = $("culto-evento-tipo").value;
  editandoCultoEvento = null;
  $("form-culto-evento").reset();
  if (manterTipo) $("culto-evento-tipo").value = tipo;
  $("culto-evento-hora").value = "19:00";
  $("culto-evento-erro").hidden = true;
  const igreja = igrejaAtual();
  if (igreja) $("cultos-observacao-campo").value = igreja.horariosObservacao || "";
  ajustarFormCultoEvento();
}
function desenharCultosEventos() {
  const igreja = igrejaAtual();
  $("form-culto-evento").hidden = !ehPastoral();
  const unidadeAtual = $("culto-evento-unidade").value;
  $("culto-evento-unidade").innerHTML = igreja.unidades
    .map(u => `<option>${esc(u)}</option>`).join("");
  if (unidadeAtual && igreja.unidades.includes(unidadeAtual)) {
    $("culto-evento-unidade").value = unidadeAtual;
  }
  if (observacaoCultosIgrejaId !== igreja.id) {
    observacaoCultosIgrejaId = igreja.id;
    $("cultos-observacao-campo").value = igreja.horariosObservacao || "";
  }
  ajustarFormCultoEvento();
  const cultos = ordenarCultos(igreja.cultos);
  $("cultos-vazio").hidden = cultos.length > 0;
  $("lista-cultos").innerHTML = cultos.map(culto => {
    const endereco = enderecoEncontro(igreja, culto.unidade, culto.endereco);
    return `<li>
    <img class="foto-evento" src="${esc(fotoDaUnidade(culto.unidade))}" alt="">
    <div class="info"><div class="titulo">⛪ ${esc(culto.nome)}</div>
    <div class="detalhe">${DIAS_SEMANA[Number(culto.diaSemana)]} às ${esc(culto.hora)}
      ${culto.unidade ? " · " + esc(culto.unidade) : ""}
      ${endereco ? "<br>" + esc(endereco) : ""}
      ${culto.descricao ? "<br>" + esc(culto.descricao) : ""}</div></div>
    <div class="item-acoes">
      <button type="button" data-culto-detalhe="${culto.id}">Detalhes</button>
      ${ehPastoral() ? `<button type="button" data-editar-culto="${culto.id}">Editar</button>` : ""}
      ${ehGerenciador() ? `<button type="button" class="perigo" data-excluir-culto="${culto.id}">Excluir</button>` : ""}
    </div></li>`;
  }).join("");
  const observacao = $("cultos-observacao");
  observacao.hidden = !igreja.horariosObservacao;
  observacao.textContent = igreja.horariosObservacao || "";
  const hoje = hojeISO();
  const eventos = daIgreja(estado.eventos).filter(e => e.data >= hoje)
    .sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora));
  $("eventos-vazio").hidden = eventos.length > 0;
  $("lista-eventos").innerHTML = eventos.map(evento => {
    const endereco = enderecoEncontro(igreja, evento.unidade, evento.endereco);
    return `<li>
    <img class="foto-evento" src="${esc(fotoDaUnidade(evento.unidade))}" alt="">
    <div class="info"><div class="titulo">📅 ${esc(evento.titulo)}
      ${evento.exemplo ? '<span class="etiqueta">EXEMPLO</span>' : ""}</div>
    <div class="detalhe">${dataBR(evento.data)} às ${esc(evento.hora)} · ${esc(evento.unidade)}
      ${endereco ? "<br>" + esc(endereco) : ""}
      ${evento.descricao ? "<br>" + esc(evento.descricao) : ""}</div></div>
    <div class="item-acoes">
      <button type="button" data-evento="${evento.id}">Detalhes</button>
      ${ehPastoral() ? `<button type="button" data-editar-evento="${evento.id}">Editar</button>` : ""}
      ${ehGerenciador() ? `<button type="button" class="perigo" data-excluir-evento="${evento.id}">Excluir</button>` : ""}
    </div></li>`;
  }).join("");
}
function mostrarDetalheEncontro(detalhe) {
  $("evento-detalhe").innerHTML = `<article class="bloco destaque-encontro">
      <img class="foto-congregacao" src="${esc(fotoDaUnidade(detalhe.unidade))}"
        alt="Foto da congregação ${esc(detalhe.unidade)}">
      <h3>${esc(detalhe.titulo)}</h3>
      <p>${esc(detalhe.quando)}${detalhe.unidade ? " · " + esc(detalhe.unidade) : ""}
        ${detalhe.endereco ? "<br>" + esc(detalhe.endereco) : ""}
        ${detalhe.descricao ? "<br>" + esc(detalhe.descricao) : ""}</p>
      ${botoesRota(detalhe.endereco)}
      <div class="acoes"><button type="button" class="botao claro" id="fechar-evento-detalhe">Fechar</button></div>
    </article>`;
  $("fechar-evento-detalhe").addEventListener("click",
    () => { $("evento-detalhe").innerHTML = ""; });
  $("evento-detalhe").scrollIntoView({ behavior: "smooth", block: "start" });
}
function preencherFormCultoEvento(tipo, item) {
  const igreja = igrejaAtual();
  editandoCultoEvento = { tipo, id: item.id };
  $("culto-evento-tipo").value = tipo;
  $("culto-evento-titulo").value = tipo === "culto" ? item.nome : item.titulo;
  if (tipo === "culto") $("culto-evento-dia").value = String(item.diaSemana);
  else $("culto-evento-data").value = item.data || "";
  $("culto-evento-hora").value = item.hora || "19:00";
  if (item.unidade && igreja.unidades.includes(item.unidade)) {
    $("culto-evento-unidade").value = item.unidade;
  }
  $("culto-evento-endereco").value = item.endereco || "";
  $("culto-evento-descricao").value = item.descricao || "";
  $("cultos-observacao-campo").value = igreja.horariosObservacao || "";
  $("culto-evento-erro").hidden = true;
  ajustarFormCultoEvento();
  $("form-culto-evento").scrollIntoView({ behavior: "smooth", block: "start" });
}
$("culto-evento-tipo").addEventListener("change", ajustarFormCultoEvento);
$("culto-evento-cancelar").addEventListener("click",
  () => limparFormCultoEvento(true));
$("form-culto-evento").addEventListener("submit", ev => {
  ev.preventDefault();
  if (!ehPastoral()) return;
  const igreja = igrejaAtual();
  const tipo = $("culto-evento-tipo").value;
  const titulo = $("culto-evento-titulo").value.trim();
  const hora = normalizarHoraCulto($("culto-evento-hora").value) || "19:00";
  const unidade = $("culto-evento-unidade").value || igreja.unidades[0];
  const endereco = $("culto-evento-endereco").value.trim()
    || enderecoEncontro(igreja, unidade, "");
  const descricao = $("culto-evento-descricao").value.trim();
  const erro = $("culto-evento-erro");
  if (!titulo) {
    erro.textContent = "Escreva o nome do culto ou do evento.";
    erro.hidden = false; return;
  }
  if (tipo === "evento" && !$("culto-evento-data").value) {
    erro.textContent = "Escolha a data do evento.";
    erro.hidden = false; return;
  }
  erro.hidden = true;
  igreja.horariosObservacao = $("cultos-observacao-campo").value.trim();
  let recadoTexto;
  if (tipo === "culto") {
    const dados = { nome: titulo, diaSemana: Number($("culto-evento-dia").value),
      hora, unidade, endereco, descricao };
    const existente = editandoCultoEvento && editandoCultoEvento.tipo === "culto"
      ? igreja.cultos.find(c => c.id === editandoCultoEvento.id) : null;
    if (existente) Object.assign(existente, dados);
    else igreja.cultos.push({ id: uid(), ...dados });
    recadoTexto = existente
      ? "Culto atualizado. O membro já vê o horário novo."
      : "Culto salvo. Já aparece para os membros.";
  } else {
    estado.eventos = estado.eventos || [];
    const dados = { titulo, data: $("culto-evento-data").value, hora,
      unidade, endereco, descricao };
    const existente = editandoCultoEvento && editandoCultoEvento.tipo === "evento"
      ? estado.eventos.find(e => e.id === editandoCultoEvento.id) : null;
    if (existente) {
      Object.assign(existente, dados);
      recadoTexto = "Evento atualizado. O membro já vê a data nova.";
    } else {
      const evento = { id: uid(), igrejaId: igreja.id, ...dados, exemplo: false };
      estado.eventos.push(evento);
      notificarTodos("Novo evento: " + evento.titulo,
        dataBR(evento.data) + " às " + evento.hora + " · " + evento.unidade);
      recadoTexto = "Evento publicado!";
    }
  }
  salvar();
  limparFormCultoEvento(true);
  $("evento-detalhe").innerHTML = "";
  desenharComunidade();
  recado(recadoTexto);
});
$("lista-cultos").addEventListener("click", ev => {
  const igreja = igrejaAtual();
  const detalhes = ev.target.closest("button[data-culto-detalhe]");
  const editar = ev.target.closest("button[data-editar-culto]");
  const excluir = ev.target.closest("button[data-excluir-culto]");
  if (detalhes) {
    const culto = igreja.cultos.find(c => c.id === detalhes.dataset.cultoDetalhe);
    if (!culto) return;
    mostrarDetalheEncontro({ titulo: culto.nome,
      quando: "Toda semana, " + DIAS_SEMANA[Number(culto.diaSemana)]
        + " às " + culto.hora,
      unidade: culto.unidade,
      endereco: enderecoEncontro(igreja, culto.unidade, culto.endereco),
      descricao: culto.descricao || "" });
  } else if (editar && ehPastoral()) {
    const culto = igreja.cultos.find(c => c.id === editar.dataset.editarCulto);
    if (culto) preencherFormCultoEvento("culto", culto);
  } else if (excluir && ehGerenciador() && confirm("Excluir este culto semanal?")) {
    igreja.cultos = igreja.cultos.filter(c => c.id !== excluir.dataset.excluirCulto);
    if (editandoCultoEvento && editandoCultoEvento.id === excluir.dataset.excluirCulto) {
      limparFormCultoEvento(true);
    }
    $("evento-detalhe").innerHTML = "";
    salvar(); desenharComunidade(); recado("Culto excluído.");
  }
});
$("lista-eventos").addEventListener("click", ev => {
  const igreja = igrejaAtual();
  const detalhes = ev.target.closest("button[data-evento]");
  const editar = ev.target.closest("button[data-editar-evento]");
  const excluir = ev.target.closest("button[data-excluir-evento]");
  if (detalhes) {
    const evento = estado.eventos.find(e => e.id === detalhes.dataset.evento);
    if (!evento) return;
    mostrarDetalheEncontro({ titulo: evento.titulo,
      quando: dataBR(evento.data) + " às " + evento.hora,
      unidade: evento.unidade,
      endereco: enderecoEncontro(igreja, evento.unidade, evento.endereco),
      descricao: evento.descricao || "" });
  } else if (editar && ehPastoral()) {
    const evento = estado.eventos.find(e => e.id === editar.dataset.editarEvento);
    if (evento) preencherFormCultoEvento("evento", evento);
  } else if (excluir && ehGerenciador() && confirm("Excluir este evento?")) {
    estado.eventos = estado.eventos.filter(e => e.id !== excluir.dataset.excluirEvento);
    if (editandoCultoEvento && editandoCultoEvento.id === excluir.dataset.excluirEvento) {
      limparFormCultoEvento(true);
    }
    $("evento-detalhe").innerHTML = "";
    salvar(); desenharComunidade(); recado("Evento excluído.");
  }
});

/* oração */
document.querySelectorAll("[data-visibilidade]").forEach(botao =>
  botao.addEventListener("click", () => {
    document.querySelectorAll("[data-visibilidade]").forEach(b =>
      b.classList.toggle("ativa", b === botao));
    $("oracao-visibilidade").value = botao.dataset.visibilidade;
  }));
function desenharOracoes() {
  const usuario = usuarioAtual();
  const pedidos = daIgreja(estado.pedidos)
    .filter(p => p.visibilidade !== "particular" || p.autorId === usuario.id || ehPastoral())
    .slice().sort((a, b) => b.data.localeCompare(a.data));
  $("oracoes-vazio").hidden = pedidos.length > 0;
  $("lista-oracoes").innerHTML = pedidos.map(pedido => {
    const orando = (pedido.orando || []).includes(usuario.id);
    return `<article class="bloco postagem">
      <div class="titulo">${esc(pedido.nome)}
        ${pedido.visibilidade === "particular" ? '<span class="etiqueta papel">Particular</span>' : ""}
        ${pedido.exemplo ? '<span class="etiqueta">EXEMPLO</span>' : ""}</div>
      <div class="detalhe">${dataBR(pedido.data)}</div>
      <p>${esc(pedido.texto)}</p>
      <div class="item-acoes" style="justify-content:flex-start">
        <button type="button" data-orando="${pedido.id}">${orando ? "🙏 Estou orando" : "🙏 Orar por este pedido"}
          · ${(pedido.orando || []).length}</button>
        ${(pedido.autorId === usuario.id && !ehModeradorUsuario(usuario)) || ehGerenciador()
          ? `<button type="button" class="perigo" data-excluir-pedido="${pedido.id}">Excluir</button>` : ""}
      </div></article>`;
  }).join("");
}
$("form-oracao").addEventListener("submit", ev => {
  ev.preventDefault();
  const usuario = usuarioAtual(), igreja = igrejaAtual();
  estado.pedidos = estado.pedidos || [];
  estado.pedidos.push({ id: uid(), igrejaId: igreja.id, autorId: usuario.id,
    nome: usuario.nome, texto: $("oracao-texto").value.trim(), data: hojeISO(),
    visibilidade: $("oracao-visibilidade").value, orando: [], exemplo: false });
  ev.target.reset();
  document.querySelectorAll("[data-visibilidade]").forEach(b =>
    b.classList.toggle("ativa", b.dataset.visibilidade === "publica"));
  $("oracao-visibilidade").value = "publica";
  salvar(); desenharOracoes();
  recado("Pedido enviado. Estamos orando por você! 🙏");
});
$("lista-oracoes").addEventListener("click", ev => {
  const usuario = usuarioAtual();
  const orando = ev.target.closest("button[data-orando]");
  const excluir = ev.target.closest("button[data-excluir-pedido]");
  if (orando) {
    const pedido = estado.pedidos.find(p => p.id === orando.dataset.orando); if (!pedido) return;
    pedido.orando = pedido.orando || [];
    pedido.orando = pedido.orando.includes(usuario.id)
      ? pedido.orando.filter(id => id !== usuario.id) : [...pedido.orando, usuario.id];
    salvar(); desenharOracoes();
  } else if (excluir) {
    const pedido = estado.pedidos.find(p => p.id === excluir.dataset.excluirPedido);
    if (!pedido || !((pedido.autorId === usuario.id
        && !ehModeradorUsuario(usuario)) || ehGerenciador())) return;
    if (!confirm("Excluir este pedido de oração?")) return;
    estado.pedidos = estado.pedidos.filter(p => p.id !== excluir.dataset.excluirPedido);
    salvar(); desenharOracoes(); recado("Pedido excluído.");
  }
});

/* devocional, podcast e Pix */
/* Devocional publicado pela Pastoral (Junio, 29/12/2026): na tela
   Devocional a Pastoral escreve título, versículo, texto e data,
   publica para os membros, edita e exclui. O membro vê o do dia em
   destaque e os anteriores em lista. Pastor na área Membro vê como
   membro, sem o formulário. */
function itemDevocional(devocional, pastoral) {
  const hoje = hojeISO();
  const agendado = devocional.data && devocional.data > hoje;
  return `<li><div class="info">
    <div class="titulo">${esc(devocional.titulo)}
      ${devocional.data === hoje ? '<span class="etiqueta">⭐ DO DIA</span>' : ""}
      ${agendado ? '<span class="etiqueta papel">Agendado</span>' : ""}</div>
    <div class="detalhe">${devocional.data ? dataBR(devocional.data) : ""}
      ${devocional.versiculo ? " · " + esc(devocional.versiculo) : ""}
      ${devocional.autor ? "<br>Por " + esc(devocional.autor) : ""}
      <br>${esc(devocional.texto)}</div></div>
    ${pastoral ? `<div class="item-acoes">
      <button type="button" data-devocional-editar="${devocional.id}">Editar</button>
      ${ehGerenciador() ? `<button type="button" class="perigo" data-devocional-excluir="${devocional.id}">Excluir</button>` : ""}
    </div>` : ""}</li>`;
}
function desenharDevocional() {
  const igreja = igrejaAtual(); if (!igreja) return;
  sincronizarDevocionalLegado(igreja);
  const doDia = devocionalDoDia(igreja, hojeISO());
  $("devocional-data").textContent = doDia && doDia.data ? dataBR(doDia.data) : "";
  $("devocional-titulo").textContent = doDia ? doDia.titulo : "Devocional do dia";
  $("devocional-versiculo").textContent = doDia ? (doDia.versiculo || "") : "";
  $("devocional-texto").textContent = doDia ? doDia.texto
    : "A área Pastoral ainda não colocou o devocional de hoje.";
  $("devocional-autor").textContent = doDia && doDia.autor ? "Por " + doDia.autor : "";
  const pastoral = ehPastoral();
  $("form-devocional").hidden = !pastoral;
  $("bloco-devocionais-pastoral").hidden = !pastoral;
  if (pastoral && !$("devocional-nova-data").value
      && !$("devocional-editando-id").value) {
    $("devocional-nova-data").value = hojeISO();
  }
  const todos = ordenarDevocionais(igreja.devocionais || []);
  $("lista-devocionais-pastoral").innerHTML =
    todos.map(d => itemDevocional(d, true)).join("");
  $("devocionais-pastoral-vazio").hidden = todos.length > 0;
  const anteriores = devocionaisPublicados(igreja, hojeISO())
    .filter(d => !doDia || d.id !== doDia.id);
  $("lista-devocionais-anteriores").innerHTML =
    anteriores.map(d => itemDevocional(d, false)).join("");
  $("devocionais-anteriores-vazio").hidden = anteriores.length > 0;
}
function limparFormDevocional() {
  $("devocional-editando-id").value = "";
  $("devocional-novo-titulo").value = "";
  $("devocional-novo-versiculo").value = "";
  $("devocional-nova-data").value = hojeISO();
  $("devocional-novo-texto").value = "";
  $("devocional-erro").hidden = true;
  $("devocional-form-titulo").textContent = "Publicar devocional";
  $("botao-publicar-devocional").textContent = "Publicar para os membros";
  $("botao-cancelar-devocional").hidden = true;
}
$("form-devocional").addEventListener("submit", ev => {
  ev.preventDefault();
  if (!ehPastoral()) return;
  const usuario = usuarioAtual(), igreja = igrejaAtual();
  const dados = normalizarDevocional({
    titulo: $("devocional-novo-titulo").value,
    versiculo: $("devocional-novo-versiculo").value,
    data: $("devocional-nova-data").value,
    texto: $("devocional-novo-texto").value
  }, hojeISO());
  if (!dados) {
    $("devocional-erro").textContent =
      "Preencha título, data e texto do devocional.";
    $("devocional-erro").hidden = false;
    return;
  }
  igreja.devocionais = Array.isArray(igreja.devocionais) ? igreja.devocionais : [];
  const editandoId = $("devocional-editando-id").value;
  const existente = editandoId
    ? igreja.devocionais.find(d => d.id === editandoId) : null;
  if (existente) {
    Object.assign(existente, dados, { autor: existente.autor || usuario.nome });
  } else {
    igreja.devocionais.push({ id: uid(), ...dados, autor: usuario.nome,
      criadoEm: new Date().toISOString() });
  }
  sincronizarDevocionalLegado(igreja);
  if (!salvar()) return;
  limparFormDevocional();
  atualizarTudo();
  recado(existente ? "Devocional atualizado para os membros."
    : dados.data > hojeISO()
      ? "Devocional agendado para " + dataBR(dados.data) + "."
      : "Devocional publicado para os membros.");
});
$("botao-cancelar-devocional").addEventListener("click", () => {
  if (!ehPastoral()) return;
  limparFormDevocional();
});
$("lista-devocionais-pastoral").addEventListener("click", ev => {
  if (!ehPastoral()) return;
  const igreja = igrejaAtual();
  const editar = ev.target.closest("button[data-devocional-editar]");
  const excluir = ev.target.closest("button[data-devocional-excluir]");
  const botao = editar || excluir; if (!botao) return;
  const id = botao.dataset.devocionalEditar || botao.dataset.devocionalExcluir;
  const devocional = (igreja.devocionais || []).find(d => d.id === id);
  if (!devocional) return;
  if (editar) {
    $("devocional-editando-id").value = devocional.id;
    $("devocional-novo-titulo").value = devocional.titulo || "";
    $("devocional-novo-versiculo").value = devocional.versiculo || "";
    $("devocional-nova-data").value = devocional.data || hojeISO();
    $("devocional-novo-texto").value = devocional.texto || "";
    $("devocional-erro").hidden = true;
    $("devocional-form-titulo").textContent = "Editar devocional";
    $("botao-publicar-devocional").textContent = "Salvar devocional";
    $("botao-cancelar-devocional").hidden = false;
    $("form-devocional").scrollIntoView({ behavior: "smooth", block: "start" });
    $("devocional-novo-titulo").focus();
  } else if (ehGerenciador()
      && confirm("Excluir o devocional \"" + devocional.titulo + "\"?")) {
    igreja.devocionais = igreja.devocionais.filter(d => d.id !== devocional.id);
    sincronizarDevocionalLegado(igreja);
    salvar(); limparFormDevocional(); atualizarTudo();
    recado("Devocional excluído.");
  }
});
function desenharDevocionalPodcastPix() {
  const igreja = igrejaAtual();
  desenharDevocional();
  desenharPodcast();
  $("pix-chave").textContent = igreja.pix.chave || "—";
  $("pix-nome").textContent = igreja.pix.nome || "";
  $("pix-banco").textContent = igreja.pix.banco || "";
  $("pix-vazio").hidden = !!igreja.pix.chave;
  $("botao-copiar-pix").disabled = !igreja.pix.chave;
}
$("botao-copiar-pix").addEventListener("click", async () => {
  const chave = igrejaAtual().pix.chave; if (!chave) return;
  try { await navigator.clipboard.writeText(chave); recado("Chave Pix copiada! Deus abençoe."); }
  catch (_) { recado("Copie a chave Pix: " + chave); }
});

/* podcast: Pastoral envia o áudio; membro ouve a semana e os anteriores.
   Neste teste o arquivo fica guardado só neste aparelho (IndexedDB),
   com aviso honesto na tela. Porta para a nuvem: config.js
   podcastArmazenamentoNuvem + README; nada finge que já subiu. */
const urlsAudioPodcast = new Map();
let desenhoPodcastSeq = 0;
function abrirBancoAudio() {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) { reject(new Error("sem IndexedDB")); return; }
    const pedido = indexedDB.open("sinodo-podcast-v1", 1);
    pedido.onupgradeneeded = () => {
      if (!pedido.result.objectStoreNames.contains("audios")) {
        pedido.result.createObjectStore("audios");
      }
    };
    pedido.onsuccess = () => resolve(pedido.result);
    pedido.onerror = () => reject(pedido.error || new Error("banco de áudio"));
  });
}
async function transacaoAudio(modo, acao) {
  const banco = await abrirBancoAudio();
  try {
    return await new Promise((resolve, reject) => {
      const transacao = banco.transaction("audios", modo);
      const pedido = acao(transacao.objectStore("audios"));
      pedido.onsuccess = () => resolve(pedido.result);
      pedido.onerror = () => reject(pedido.error || new Error("áudio"));
      transacao.onerror = () => reject(transacao.error || new Error("áudio"));
    });
  } finally { banco.close(); }
}
const guardarAudioPodcast = (id, arquivo) =>
  transacaoAudio("readwrite", loja => loja.put(arquivo, id));
const lerAudioPodcast = id =>
  transacaoAudio("readonly", loja => loja.get(id));
const apagarAudioPodcast = id =>
  transacaoAudio("readwrite", loja => loja.delete(id)).catch(() => {});
async function fonteMidiaEpisodio(episodio) {
  if (!episodio) return "";
  const url = episodio.videoUrl || episodio.audioUrl || "";
  if (url && !youtubeIdPodcast(url)) return url;
  const caminho = episodio.videoCaminho || episodio.audioCaminho || "";
  if (MODO_REAL && caminho) {
    if (urlsAudioPodcast.has(caminho)) return urlsAudioPodcast.get(caminho);
    try {
      const assinado = await apiReal(
        "/storage/v1/object/sign/sinodo-podcast/" + caminho,
        { method: "POST", body: JSON.stringify({ expiresIn: 3600 }) });
      const assinada = CFG_SINODO.supabaseUrl + "/storage/v1"
        + (assinado.signedURL || assinado.signedUrl || "");
      urlsAudioPodcast.set(caminho, assinada);
      return assinada;
    } catch (_) { return ""; }
  }
  const idLocal = episodio.videoId || episodio.audioId || "";
  if (!idLocal) return "";
  if (urlsAudioPodcast.has(idLocal)) return urlsAudioPodcast.get(idLocal);
  const arquivo = await lerAudioPodcast(idLocal).catch(() => null);
  if (!arquivo) return "";
  const blob = URL.createObjectURL(arquivo);
  urlsAudioPodcast.set(idLocal, blob);
  return blob;
}
const fonteAudioEpisodio = fonteMidiaEpisodio;
function htmlPlayerEpisodio(episodio) {
  const tipo = tipoMidiaEpisodio(episodio);
  const incorporado = urlIncorporadaYouTube(
    episodio.videoUrl || episodio.audioUrl || "");
  if (incorporado) {
    return `<div class="youtube-podcast"><iframe src="${esc(incorporado)}"
      title="${esc(episodio.titulo)}" loading="lazy"
      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
      allowfullscreen></iframe></div>`;
  }
  if (tipo === "video") {
    return `<video controls playsinline preload="metadata"
      data-midia-episodio="${episodio.id}" hidden></video>
      <p class="nota" data-sem-audio>O vídeo deste episódio ainda não foi colocado pela área Pastoral.</p>`;
  }
  return `<audio controls preload="metadata"
    data-midia-episodio="${episodio.id}" data-audio-episodio="${episodio.id}" hidden></audio>
    <p class="nota" data-sem-audio>O áudio deste episódio ainda não foi colocado pela área Pastoral.</p>`;
}
async function ligarMidiasPodcast(seq) {
  const elementos = document.querySelectorAll("[data-midia-episodio]");
  for (const elemento of elementos) {
    const igreja = igrejaAtual(); if (!igreja) return;
    const episodio = (igreja.podcasts || [])
      .find(e => e.id === elemento.dataset.midiaEpisodio);
    const fonte = await fonteMidiaEpisodio(episodio);
    if (seq !== desenhoPodcastSeq) return;
    if (fonte) {
      if (elemento.getAttribute("src") !== fonte) elemento.src = fonte;
      elemento.hidden = false;
      const aviso = elemento.parentElement
        && elemento.parentElement.querySelector("[data-sem-audio]");
      if (aviso) aviso.hidden = true;
    }
  }
}
const ligarAudiosPodcast = ligarMidiasPodcast;
function itemEpisodio(episodio, pastoral) {
  const semana = episodioDaSemana(igrejaAtual());
  const ehSemana = semana && semana.id === episodio.id;
  return `<li>
    ${episodio.capa ? `<img class="capa-miniatura" src="${esc(episodio.capa)}" alt="">` : ""}
    <div class="info">
      <div class="titulo">${esc(episodio.titulo)}
        ${ehSemana ? '<span class="etiqueta">⭐ DA SEMANA</span>' : ""}
        ${episodio.exemplo ? '<span class="etiqueta">EXEMPLO</span>' : ""}</div>
      <div class="detalhe">${episodio.data ? dataBR(episodio.data) : ""}
        ${episodio.descricao ? "<br>" + esc(episodio.descricao) : ""}
        ${pastoral && episodio.arquivoNome ? "<br>Arquivo: " + esc(episodio.arquivoNome) : ""}</div>
      ${htmlPlayerEpisodio(episodio)}
    </div>
    ${pastoral ? `<div class="item-acoes">
      ${ehSemana ? "" : `<button type="button" data-podcast-semana="${episodio.id}">Tornar episódio da semana</button>`}
      ${ehGerenciador() ? `<button type="button" class="perigo" data-podcast-apagar="${episodio.id}">Apagar</button>` : ""}
    </div>` : ""}
  </li>`;
}
function desenharPodcast() {
  const igreja = igrejaAtual(); if (!igreja) return;
  const seq = ++desenhoPodcastSeq;
  const pastoral = ehPastoral();
  $("form-podcast").hidden = !pastoral;
  $("bloco-podcast-pastoral").hidden = !pastoral;
  if ($("podcast-uso")) {
    $("podcast-uso").textContent = pastoral
      ? textoUsoPodcast(igreja, estado, hojeISO()) : "";
  }
  /* Aviso e conversão antes/no limite: completo a partir de 5
     guardados, grátis ao chegar a 2 de 3 (ou um antes do limite
     com exceção). Botão converte o guardado mais antigo. */
  const blocoConverter = $("podcast-converter-bloco");
  if (blocoConverter) {
    const limite = limitePodcastGuardado(igreja);
    const uso = usoPlanoGratis(igreja, estado, hojeISO()).podcastEpisodios;
    const limiar = ehPlanoGratis(igreja)
      ? Math.max(1, (limite || 3) - 1) : 5;
    const antigo = episodioGuardadoMaisAntigo(igreja);
    const mostrar = pastoral && antigo && limite != null && uso >= limiar;
    blocoConverter.hidden = !mostrar;
    if (mostrar) {
      $("podcast-converter-texto").textContent =
        (uso >= limite
          ? "Limite de episódios guardados atingido (" + uso + " de "
            + limite + "). "
          : "Aviso: " + uso + " de " + limite
            + " episódios guardados. ")
        + "Cole o link do YouTube do episódio guardado mais antigo, \""
        + (antigo.titulo || "") + "\""
        + (antigo.data ? " (" + dataBR(antigo.data) + ")" : "")
        + ", para liberar 1 espaço. O episódio continua tocando pelo link.";
    }
  }
  if (pastoral && !$("podcast-novo-data").value) $("podcast-novo-data").value = hojeISO();
  const semana = episodioDaSemana(igreja);
  $("podcast-titulo").textContent = semana ? semana.titulo : "Episódio da semana";
  $("podcast-descricao").textContent = semana ? (semana.descricao || "") : "";
  $("podcast-data").textContent = semana && semana.data ? dataBR(semana.data) : "";
  const capa = $("podcast-capa");
  capa.hidden = !(semana && semana.capa);
  if (semana && semana.capa) capa.src = semana.capa; else capa.removeAttribute("src");
  const audio = $("podcast-audio"), video = $("podcast-video"),
    youtube = $("podcast-youtube");
  [audio, video].forEach(el => {
    delete el.dataset.midiaEpisodio; delete el.dataset.audioEpisodio;
    el.removeAttribute("src"); el.hidden = true;
  });
  youtube.innerHTML = ""; youtube.hidden = true;
  if (semana) {
    const incorporado = urlIncorporadaYouTube(
      semana.videoUrl || semana.audioUrl || "");
    if (incorporado) {
      youtube.innerHTML = `<iframe src="${esc(incorporado)}"
        title="${esc(semana.titulo)}" loading="lazy"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        allowfullscreen></iframe>`;
      youtube.hidden = false;
      $("podcast-sem-audio").hidden = true;
    } else {
      const player = tipoMidiaEpisodio(semana) === "video" ? video : audio;
      player.dataset.midiaEpisodio = semana.id;
      player.dataset.audioEpisodio = semana.id;
      player.hidden = true;
      $("podcast-sem-audio").textContent = tipoMidiaEpisodio(semana) === "video"
        ? "O vídeo deste episódio ainda não foi colocado pela área Pastoral."
        : "O áudio deste episódio ainda não foi colocado pela área Pastoral.";
      $("podcast-sem-audio").hidden = false;
    }
  } else {
    $("podcast-sem-audio").hidden = false;
    $("podcast-sem-audio").textContent =
      "Nenhum episódio publicado ainda. A área Pastoral envia o áudio ou o vídeo nesta tela.";
  }
  const anteriores = episodiosAnteriores(igreja);
  $("lista-podcast-anteriores").innerHTML =
    anteriores.map(e => itemEpisodio(e, false)).join("");
  $("podcast-anteriores-vazio").hidden = anteriores.length > 0;
  const enviados = ordenarEpisodios(igreja.podcasts || []);
  $("lista-podcast-pastoral").innerHTML =
    enviados.map(e => itemEpisodio(e, true)).join("");
  $("podcast-pastoral-vazio").hidden = enviados.length > 0;
  ligarMidiasPodcast(seq);
}
let previaAudioUrl = "", previaCapaUrl = "";
function tipoArquivoPodcast(arquivo) {
  if (!arquivo) return "";
  if (/^video\//.test(arquivo.type || "")
      || /\.(mp4|webm|mov)$/i.test(arquivo.name || "")) return "video";
  if (/^audio\//.test(arquivo.type || "")
      || /\.(mp3|m4a|wav|ogg|opus)$/i.test(arquivo.name || "")) return "audio";
  return "";
}
function mostrarPreviaPodcast(fonte, nome, tipoMidia) {
  const audio = $("podcast-previa-audio"), video = $("podcast-previa-video"),
    youtube = $("podcast-previa-youtube");
  audio.hidden = true; video.hidden = true;
  youtube.innerHTML = ""; youtube.hidden = true;
  audio.removeAttribute("src"); video.removeAttribute("src");
  const incorporado = urlIncorporadaYouTube(fonte);
  if (incorporado) {
    youtube.innerHTML = `<iframe src="${esc(incorporado)}" title="Prévia do vídeo"
      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
      allowfullscreen></iframe>`;
    youtube.hidden = false;
  } else if (tipoMidia === "video") {
    video.src = fonte; video.hidden = false;
  } else {
    audio.src = fonte; audio.hidden = false;
  }
  $("podcast-previa-nome").textContent = nome;
  $("podcast-previa-bloco").hidden = false;
}
function limparPreviaPodcast() {
  if (previaAudioUrl) URL.revokeObjectURL(previaAudioUrl);
  if (previaCapaUrl) URL.revokeObjectURL(previaCapaUrl);
  previaAudioUrl = ""; previaCapaUrl = "";
  $("podcast-previa-bloco").hidden = true;
  $("podcast-previa-audio").removeAttribute("src");
  $("podcast-previa-video").removeAttribute("src");
  $("podcast-previa-youtube").innerHTML = "";
  $("podcast-capa-previa").hidden = true;
  $("podcast-capa-previa").removeAttribute("src");
}
$("podcast-novo-audio").addEventListener("change", () => {
  const arquivo = $("podcast-novo-audio").files[0];
  if (previaAudioUrl) URL.revokeObjectURL(previaAudioUrl);
  previaAudioUrl = "";
  if (!arquivo) { $("podcast-previa-bloco").hidden = true; return; }
  previaAudioUrl = URL.createObjectURL(arquivo);
  mostrarPreviaPodcast(previaAudioUrl, arquivo.name,
    tipoArquivoPodcast(arquivo) || "audio");
});
$("podcast-novo-link").addEventListener("input", () => {
  const link = $("podcast-novo-link").value.trim();
  if (!link || $("podcast-novo-audio").files[0]) return;
  const classe = classificarLinkPodcast(link);
  if (!classe.tipoMidia) { $("podcast-previa-bloco").hidden = true; return; }
  mostrarPreviaPodcast(link, link, classe.tipoMidia);
});
$("podcast-novo-capa").addEventListener("change", () => {
  const arquivo = $("podcast-novo-capa").files[0];
  if (previaCapaUrl) URL.revokeObjectURL(previaCapaUrl);
  previaCapaUrl = "";
  if (!arquivo) { $("podcast-capa-previa").hidden = true; return; }
  previaCapaUrl = URL.createObjectURL(arquivo);
  $("podcast-capa-previa").src = previaCapaUrl;
  $("podcast-capa-previa").hidden = false;
});
function lerCapaPodcast(arquivo) {
  return new Promise(resolve => {
    if (!arquivo) { resolve(""); return; }
    const img = new Image();
    img.onload = () => {
      try {
        const escala = Math.min(1, 700 / Math.max(img.width, img.height));
        const tela = document.createElement("canvas");
        tela.width = Math.max(1, Math.round(img.width * escala));
        tela.height = Math.max(1, Math.round(img.height * escala));
        tela.getContext("2d").drawImage(img, 0, 0, tela.width, tela.height);
        resolve(tela.toDataURL("image/jpeg", 0.82));
      } catch (_) { resolve(""); }
      URL.revokeObjectURL(img.src);
    };
    img.onerror = () => { URL.revokeObjectURL(img.src); resolve(""); };
    img.src = URL.createObjectURL(arquivo);
  });
}
$("form-podcast").addEventListener("submit", async ev => {
  ev.preventDefault();
  if (!ehPastoral()) return;
  const igreja = igrejaAtual();
  const erro = mensagem => {
    $("podcast-erro").textContent = mensagem;
    $("podcast-erro").hidden = false;
  };
  $("podcast-erro").hidden = true;
  const titulo = $("podcast-novo-titulo").value.trim();
  const arquivo = $("podcast-novo-audio").files[0] || null;
  const link = $("podcast-novo-link").value.trim();
  if (!titulo) { erro("Informe o título do episódio."); return; }
  if (!arquivo && !link) {
    erro("Escolha o áudio ou o vídeo do aparelho, ou informe o link do episódio."); return;
  }
  const tipoMidia = arquivo ? tipoArquivoPodcast(arquivo)
    : classificarLinkPodcast(link).tipoMidia;
  if (!tipoMidia) {
    erro(arquivo
      ? "Esse arquivo não parece áudio nem vídeo. Escolha MP3, M4A, WAV, OGG, MP4 ou WebM."
      : "Esse link não foi reconhecido. Use link direto MP3, MP4, WebM ou link do YouTube.");
    return;
  }
  if (arquivo) {
    const limitePod = verificarLimiteGratis(igreja, "podcastEpisodios",
      estado, hojeISO());
    if (!limitePod.ok) { erro(limitePod.mensagem); return; }
  }
  const botao = $("botao-publicar-podcast");
  botao.disabled = true; botao.textContent = "Publicando...";
  const episodio = { id: uid(), titulo,
    descricao: $("podcast-novo-descricao").value.trim(),
    data: $("podcast-novo-data").value || hojeISO(),
    tipoMidia,
    audioUrl: !arquivo && tipoMidia === "audio" ? link : "",
    videoUrl: !arquivo && tipoMidia === "video" ? link : "",
    audioId: arquivo && tipoMidia === "audio" ? uid() : "",
    videoId: arquivo && tipoMidia === "video" ? uid() : "",
    arquivoNome: arquivo ? arquivo.name : "",
    arquivoTamanho: arquivo ? arquivo.size : 0,
    capa: await lerCapaPodcast($("podcast-novo-capa").files[0] || null),
    publicado: true, semana: $("podcast-novo-semana").checked,
    criadoEm: new Date().toISOString(), exemplo: false };
  const mbNovo = ((arquivo ? arquivo.size : 0)
    + bytesImagemGuardada(episodio.capa)) / (1024 * 1024);
  if (mbNovo > 0) {
    const limiteCapa = verificarLimiteGratis(igreja, "armazenamentoMB",
      estado, hojeISO(), mbNovo || 0.000001);
    if (!limiteCapa.ok) {
      botao.disabled = false; botao.textContent = "Publicar para os membros";
      erro(limiteCapa.mensagem);
      return;
    }
  }
  try {
    if (arquivo && MODO_REAL && igreja.id === igrejaRealId) {
      const extensao = (arquivo.name.split(".").pop()
        || (tipoMidia === "video" ? "mp4" : "mp3")).toLowerCase();
      const caminho = igreja.id + "/" + episodio.id + "." + extensao;
      if (tipoMidia === "video") episodio.videoCaminho = caminho;
      else episodio.audioCaminho = caminho;
      episodio.audioId = ""; episodio.videoId = "";
      await apiReal("/storage/v1/object/sinodo-podcast/" + caminho,
        { method: "POST",
          headers: { "Content-Type": arquivo.type
              || (tipoMidia === "video" ? "video/mp4" : "audio/mpeg"),
            "x-upsert": "true" },
          body: arquivo });
    } else if (arquivo) {
      await guardarAudioPodcast(episodio.videoId || episodio.audioId, arquivo);
    }
  } catch (_) {
    botao.disabled = false; botao.textContent = "Publicar para os membros";
    erro(MODO_REAL && igreja.id === igrejaRealId
      ? "Não consegui enviar o episódio para o banco agora. Confira a internet e tente de novo."
      : "Não consegui guardar o episódio neste aparelho. "
        + "Pode ser falta de espaço. Tente um arquivo menor.");
    return;
  }
  const semanaAnterior = episodioDaSemana(igreja);
  if (episodio.semana) (igreja.podcasts || []).forEach(e => { e.semana = false; });
  if (!episodio.semana && !semanaAnterior) episodio.semana = true;
  igreja.podcasts = igreja.podcasts || [];
  igreja.podcasts.push(episodio);
  sincronizarPodcastLegado(igreja);
  notificarTodos("Novo episódio do podcast", titulo);
  if (!salvar()) {
    igreja.podcasts = igreja.podcasts.filter(e => e.id !== episodio.id);
    sincronizarPodcastLegado(igreja);
    if (episodio.audioId || episodio.videoId) {
      apagarAudioPodcast(episodio.videoId || episodio.audioId);
    }
    botao.disabled = false; botao.textContent = "Publicar para os membros";
    erro("Não consegui guardar o episódio neste aparelho. Tente de novo.");
    return;
  }
  ev.target.reset();
  $("podcast-novo-semana").checked = true;
  $("podcast-novo-data").value = hojeISO();
  limparPreviaPodcast();
  botao.disabled = false; botao.textContent = "Publicar para os membros";
  desenharComunidade();
  recado("Episódio publicado para os membros. 🎙️");
});
$("lista-podcast-pastoral").addEventListener("click", async ev => {
  if (!ehPastoral()) return;
  const igreja = igrejaAtual();
  const trocar = ev.target.closest("button[data-podcast-semana]");
  const apagar = ev.target.closest("button[data-podcast-apagar]");
  if (trocar) {
    const episodio = (igreja.podcasts || []).find(e => e.id === trocar.dataset.podcastSemana);
    if (!episodio) return;
    marcarEpisodioDaSemana(igreja, episodio.id);
    sincronizarPodcastLegado(igreja);
    notificarTodos("Novo episódio do podcast", episodio.titulo);
    salvar(); desenharComunidade();
    recado("Episódio da semana trocado: " + episodio.titulo);
  } else if (apagar && ehGerenciador()) {
    const episodio = (igreja.podcasts || []).find(e => e.id === apagar.dataset.podcastApagar);
    if (!episodio) return;
    if (!confirm("Apagar o episódio \"" + episodio.titulo + "\"? "
      + "Ele sai da lista dos membros.")) return;
    const eraSemana = episodioDaSemana(igreja)
      && episodioDaSemana(igreja).id === episodio.id;
    igreja.podcasts = igreja.podcasts.filter(e => e.id !== episodio.id);
    if (eraSemana) {
      const proximo = episodiosPublicados(igreja)[0];
      if (proximo) marcarEpisodioDaSemana(igreja, proximo.id);
    }
    sincronizarPodcastLegado(igreja);
    salvar();
    const idLocal = episodio.videoId || episodio.audioId;
    if (idLocal) {
      const url = urlsAudioPodcast.get(idLocal);
      if (url) { URL.revokeObjectURL(url); urlsAudioPodcast.delete(idLocal); }
      await apagarAudioPodcast(idLocal);
    }
    const caminho = episodio.videoCaminho || episodio.audioCaminho;
    if (MODO_REAL && caminho) {
      urlsAudioPodcast.delete(caminho);
      await apiReal("/storage/v1/object/sinodo-podcast/"
        + caminho, { method: "DELETE" }).catch(() => {});
    }
    desenharComunidade();
    recado("Episódio apagado.");
  }
});

$("botao-converter-podcast").addEventListener("click", async () => {
  if (!ehPastoral()) return;
  const igreja = igrejaAtual();
  const antigo = episodioGuardadoMaisAntigo(igreja);
  const erro = mensagem => {
    $("podcast-converter-erro").textContent = mensagem;
    $("podcast-converter-erro").hidden = false;
  };
  $("podcast-converter-erro").hidden = true;
  if (!antigo) { erro("Nenhum episódio guardado para converter."); return; }
  const antes = { ...antigo };
  const resultado = converterEpisodioParaLink(igreja, antigo.id,
    $("podcast-converter-link").value);
  if (!resultado.ok) { erro(resultado.mensagem); return; }
  sincronizarPodcastLegado(igreja);
  if (!salvar()) {
    Object.assign(antigo, antes);
    sincronizarPodcastLegado(igreja);
    erro("Não consegui salvar o link agora. O arquivo guardado "
      + "continua como está e nada foi apagado.");
    return;
  }
  /* Link salvo: só agora apaga o arquivo local e o do storage.
     No banco real, confirma que a linha já guarda o link antes de
     apagar o arquivo do storage. */
  if (resultado.arquivoLocalId) {
    const url = urlsAudioPodcast.get(resultado.arquivoLocalId);
    if (url) { URL.revokeObjectURL(url); urlsAudioPodcast.delete(resultado.arquivoLocalId); }
    await apagarAudioPodcast(resultado.arquivoLocalId);
  }
  if (MODO_REAL && igreja.id === igrejaRealId && resultado.caminhoStorage) {
    await sincronizarRemoto();
    const linha = ((snapshotRemoto || {}).sinodo_podcasts || [])
      .find(item => item.id === antigo.id);
    if (linha && linha.video_url === antigo.videoUrl
        && !linha.audio_caminho && !linha.video_caminho) {
      urlsAudioPodcast.delete(resultado.caminhoStorage);
      await apiReal("/storage/v1/object/sinodo-podcast/"
        + resultado.caminhoStorage, { method: "DELETE" }).catch(() => {});
    }
  }
  $("podcast-converter-link").value = "";
  desenharComunidade();
  recado("Episódio \"" + antigo.titulo + "\" convertido para link "
    + "do YouTube. Liberou 1 espaço de episódio guardado e ele "
    + "continua tocando pelo link. 🎙️");
});

/* documentos da igreja: só Pastoral vê, emite e guarda no histórico.
   Neste teste o histórico fica só neste aparelho, sem fingir envio. */
let documentoModeloAtual = "";
let documentoIgrejaAtual = "";
let documentoValores = {};
let documentoTextoEditado = false;
let documentoPersonalizacao = personalizacaoDocumento({});
/* Logo e imagem do documento aberto do histórico: null usa as imagens
   atuais da igreja; texto (pode ser vazio) é a cópia guardada naquele
   documento emitido, para o histórico não mudar se a logo for trocada. */
let documentoLogoAberto = null;
let documentoImagemAberta = null;
let documentoMembrosAtualizadosEm = 0;
let documentoMembrosAtualizando = null;
/* Fonte principal dos nomes nos Documentos: RPC segura
   sinodo_buscar_membros(p_igreja, p_termo), que devolve só
   user_id/nome/tipo de quem é da mesma igreja. Fica em cache
   separado para não mexer nas permissões de estado.usuarios;
   fichas/acessos/comunidade continuam completando o autofill. */
let documentoMembrosRpc = new Map();
let documentoBuscaRpcSeq = 0;
let documentoBuscaRpcTimer = null;
function logoDocumentoAtual() {
  if (documentoLogoAberto !== null) return documentoLogoAberto;
  const igreja = igrejaAtual();
  return igreja && typeof igreja.documentoLogo === "string" ? igreja.documentoLogo : "";
}
function imagemMarcaDocumentoAtual() {
  if (documentoImagemAberta !== null) return documentoImagemAberta;
  const igreja = igrejaAtual();
  const personalizada = igreja && typeof igreja.documentoImagem === "string"
    ? igreja.documentoImagem : "";
  return personalizada || logoDocumentoAtual();
}
function desenharControlesLogoDocumento() {
  const igreja = igrejaAtual();
  const logoIgreja = igreja && typeof igreja.documentoLogo === "string"
    ? igreja.documentoLogo : "";
  const imagemIgreja = igreja && typeof igreja.documentoImagem === "string"
    ? igreja.documentoImagem : "";
  const logo = logoDocumentoAtual();
  const previa = $("documento-logo-previa");
  previa.hidden = !logo;
  if (logo) previa.src = logo; else previa.removeAttribute("src");
  $("documento-logo-status").textContent = logoIgreja
    ? "Logo dos documentos guardada. Enviar outra imagem troca só a logo dos documentos."
    : "Nenhuma logo dos documentos enviada ainda. Sem logo, o documento continua limpo.";
  $("botao-trocar-logo-documento").hidden = !logoIgreja;
  $("botao-remover-logo-documento").hidden = !logoIgreja;
  const previaImagem = $("documento-imagem-previa");
  previaImagem.hidden = !imagemIgreja;
  if (imagemIgreja) previaImagem.src = imagemIgreja;
  else previaImagem.removeAttribute("src");
  $("documento-imagem-status").textContent = imagemIgreja
    ? "Imagem personalizada guardada para a marca d'água, o cabeçalho e o rodapé."
    : "Sem imagem personalizada: a marca d'água usa a logo dos documentos.";
  $("botao-remover-imagem-documento").hidden = !imagemIgreja;
  const p = documentoPersonalizacao;
  $("documento-layout").value = p.layout;
  $("documento-arabesco").value = p.arabesco;
  $("documento-logo-topo").checked = p.mostrarLogoTopo;
  $("documento-marca-central").checked = p.marcaPosicoes.includes("central");
  $("documento-marca-cabecalho").checked = p.marcaPosicoes.includes("cabecalho");
  $("documento-marca-rodape").checked = p.marcaPosicoes.includes("rodape");
  $("documento-marca-intensidade").value = p.intensidadeMarca;
  $("documento-marca-intensidade-valor").textContent = p.intensidadeMarca + "%";
  $("documento-marca-intensidade").disabled = !p.marcaPosicoes.length;
}
function svgCantoArabesco(classe) {
  return `<svg class="${classe}" viewBox="0 0 120 120" aria-hidden="true"
    fill="none" stroke="currentColor" stroke-width="3">
    <path d="M6 114 V34 Q6 6 34 6 H114"/>
    <path d="M18 114 V44 Q18 18 44 18 H114" stroke-width="1.6"/>
    <path d="M6 62 Q30 62 30 38 Q30 18 52 14" stroke-width="2"/>
    <circle cx="34" cy="34" r="5" fill="currentColor" stroke="none"/>
    <path d="M62 6 l7 9 l-7 9 l-7 -9 Z" fill="currentColor" stroke="none"/>
    <path d="M6 62 l9 7 l-9 7 l-9 -7 Z" fill="currentColor" stroke="none"
      transform="translate(9 -7)"/></svg>`;
}
function htmlPersonalizacaoDocumento(doc, prefixo) {
  const p = personalizacaoDocumento(doc);
  const logo = (doc && doc.logo) || "";
  const imagem = (doc && doc.imagemMarca) || logo;
  const opacidade = p.intensidadeMarca / 100;
  const marca = posicao => imagem && p.marcaPosicoes.includes(posicao)
    ? `<img class="${prefixo}-marca ${prefixo}-marca-${posicao}" src="${esc(imagem)}"
        alt="" aria-hidden="true" style="opacity:${opacidade}">` : "";
  const cantos = ["cantos-dourados", "cantos-azul-dourado", "cantos-neutros",
    "moldura-completa"].includes(p.arabesco)
    ? ["superior-esquerdo", "superior-direito", "inferior-esquerdo",
       "inferior-direito"].map(canto =>
        svgCantoArabesco(prefixo + "-arabesco-canto " + prefixo + "-canto-" + canto)).join("")
    : "";
  const faixas = p.arabesco === "faixas-douradas"
    ? `<div class="${prefixo}-arabesco-faixa ${prefixo}-faixa-superior" aria-hidden="true"></div>`
      + `<div class="${prefixo}-arabesco-faixa ${prefixo}-faixa-inferior" aria-hidden="true"></div>`
    : "";
  const moldura = p.arabesco === "moldura-completa"
    ? `<div class="${prefixo}-arabesco-moldura" aria-hidden="true"></div>` : "";
  const fundo = marca("central") + marca("cabecalho") + marca("rodape")
    + moldura + faixas + cantos;
  const topo = logo && p.mostrarLogoTopo
    ? `<div class="${prefixo}-logo-topo"><img src="${esc(logo)}"
        alt="Logo dos documentos"></div>` : "";
  return { fundo, topo,
    classes: prefixo + "-layout-" + p.layout + " " + prefixo + "-arabesco-" + p.arabesco };
}
function documentoVisualAtual() {
  return { logo: logoDocumentoAtual(),
    imagemMarca: imagemMarcaDocumentoAtual(), ...documentoPersonalizacao };
}
function documentosDaIgreja() {
  return daIgreja(estado.documentos).slice()
    .sort((a, b) => String(b.emitidoEm || "").localeCompare(String(a.emitidoEm || "")));
}
function valoresPadraoDocumento() {
  const igreja = igrejaAtual();
  return { igreja: igreja ? igreja.nome : "", dataEmissao: hojeISO() };
}
function coletarValoresDocumento() {
  document.querySelectorAll("[data-doc-campo]").forEach(campo => {
    documentoValores[campo.dataset.docCampo] = campo.value;
  });
  return { ...documentoValores };
}
function desenharCamposDocumento(modelo) {
  $("documento-descricao").textContent = modelo.descricao
    + " Campos com * são obrigatórios para emitir.";
  $("documento-campos").innerHTML = modelo.campos.map(campo => {
    const valor = documentoValores[campo.chave] == null ? "" : documentoValores[campo.chave];
    const rotulo = esc(campo.rotulo) + (campo.obrigatorio ? " *" : "");
    if (campo.tipo === "textarea") {
      return `<label class="documento-campo-largo">${rotulo}
        <textarea data-doc-campo="${campo.chave}" rows="4"
          ${campo.obrigatorio ? "required" : ""}
          placeholder="${esc(campo.placeholder)}">${esc(valor)}</textarea></label>`;
    }
    if (campo.tipo === "select") {
      return `<label>${rotulo}
        <select data-doc-campo="${campo.chave}" ${campo.obrigatorio ? "required" : ""}>
          <option value="">Escolha</option>
          ${(campo.opcoes || []).map(opcao =>
            `<option${opcao === valor ? " selected" : ""}>${esc(opcao)}</option>`).join("")}
        </select></label>`;
    }
    if (campo.chave === "nome") {
      return `<label class="documento-nome-campo">${rotulo}
        <input data-doc-campo="nome" type="text" autocomplete="off"
          autocapitalize="words" spellcheck="false"
          role="combobox" aria-autocomplete="list" aria-expanded="false"
          aria-controls="documento-nome-sugestoes"
          value="${esc(valor)}" ${campo.obrigatorio ? "required" : ""}
          placeholder="Digite para buscar ou escreva o nome completo">
        <span class="nota">Comece a digitar para escolher um membro cadastrado. Se não estiver cadastrado, escreva o nome completo normalmente.</span>
        <span id="documento-nome-status" class="nota documento-nome-status" role="status" aria-live="polite"></span>
        <span id="documento-nome-sugestoes" class="documento-nome-sugestoes"
          role="listbox" hidden></span></label>`;
    }
    return `<label>${rotulo}
      <input data-doc-campo="${campo.chave}" type="${campo.tipo}"
        value="${esc(valor)}" ${campo.obrigatorio ? "required" : ""}
        ${campo.travado ? 'readonly disabled aria-readonly="true" title="Automático pelo cadastro. Ninguém pode alterar."' : ""}
        placeholder="${esc(campo.placeholder)}">${campo.travado
          ? '<span class="nota">Puxado do cadastro pelo nome e travado.</span>' : ""}</label>`;
  }).join("");
}
/* Busca de nome nos documentos (Junio, 31/12/2026): quem já está
   cadastrado na igreja aparece ao digitar e, ao escolher, o nome
   completo e os dados da ficha entram no documento. Quem não está
   cadastrado continua sendo digitado livremente, sem travar a
   emissão. */
function membrosParaDocumento() {
  const igreja = igrejaAtual();
  if (!igreja) return [];
  const porId = new Map();
  (estado.usuarios || []).forEach(u => {
    if (!u || String(u.igrejaId) !== String(igreja.id)
        || !String(u.nome || "").trim()) return;
    const chave = String(u.id || semAcento(u.nome) + "|" + String(u.numeroRegistro || ""));
    if (!porId.has(chave)) porId.set(chave, u);
  });
  /* RPC é a fonte principal do nome: entra quem ela achou mesmo se
     acessos/fichas/comunidade não trouxeram a pessoa, e o nome dela
     prevalece sem apagar ficha/registro já carregados. */
  documentoMembrosRpc.forEach(membro => {
    if (!membro || String(membro.igrejaId) !== String(igreja.id)
        || !String(membro.nome || "").trim()) return;
    const chave = String(membro.id);
    const atual = porId.get(chave);
    porId.set(chave, atual
      ? { ...atual, nome: membro.nome, tipo: membro.tipo || atual.tipo }
      : { ...membro, email: "", numeroRegistro: "", ficha: {} });
  });
  return [...porId.values()]
    .sort((a, b) => String(a.nome).localeCompare(String(b.nome), "pt-BR"));
}
async function buscarMembrosDocumentoRpc(termoBruto, opcoes) {
  const igreja = igrejaAtual();
  const termo = String(termoBruto == null ? "" : termoBruto).trim();
  if (!igreja || !ehUuid(igreja.id) || !authReal || !authReal.access_token) {
    return false;
  }
  const seq = ++documentoBuscaRpcSeq;
  if (termo) statusMembrosDocumento("Buscando membros cadastrados...");
  try {
    const linhas = await rpcReal("sinodo_buscar_membros",
      { p_igreja: igreja.id, p_termo: termo });
    if (seq !== documentoBuscaRpcSeq) return false; /* resposta velha */
    if (!Array.isArray(linhas)) throw new Error("resposta inválida");
    linhas.forEach(linha => {
      if (!linha) return;
      const id = linha.user_id || linha.id;
      if (!id || !String(linha.nome || "").trim()) return;
      documentoMembrosRpc.set(String(id), { id: String(id),
        igrejaId: igreja.id, nome: String(linha.nome).trim(),
        tipo: linha.tipo || "membro" });
    });
    const campo = document.querySelector('[data-doc-campo="nome"]');
    if (campo && document.activeElement === campo
        && campo.value.trim() === termo) {
      mostrarSugestoesNomeDocumento();
    }
    if (linhas.length) {
      statusMembrosDocumento(membrosParaDocumento().length
        + " membro(s) cadastrado(s) para buscar pelo nome.");
    } else if (termo) {
      statusMembrosDocumento("Nenhum membro cadastrado com esse nome. "
        + "Você pode escrever o nome completo normalmente.");
    } else if (!(opcoes && opcoes.silenciosoSeVazio)) {
      statusMembrosDocumento("Nenhum membro cadastrado encontrado. "
        + "Escreva o nome completo.");
    }
    return true;
  } catch (_) {
    if (seq !== documentoBuscaRpcSeq) return false;
    /* RPC fora do ar não trava o documento: cai para
       acessos/fichas/comunidade e o nome livre continua valendo. */
    atualizarMembrosDocumento(false);
    if (termo && membrosParaDocumento().length <= 1) {
      statusMembrosDocumento("Não consegui buscar os membros agora. "
        + "Você pode escrever o nome completo normalmente.");
    }
    return false;
  }
}
function agendarBuscaMembrosDocumentoRpc(termo) {
  clearTimeout(documentoBuscaRpcTimer);
  documentoBuscaRpcTimer = setTimeout(
    () => buscarMembrosDocumentoRpc(termo), 120);
}
/* A busca dos documentos não pode depender só de quem já estava na
   memória do aparelho: ao abrir Documentos e ao focar/digitar o nome,
   recarrega acessos e fichas de toda a igreja conectada e junta com a
   lista da comunidade. Assim K encontra Kauan e NAT encontra Natan,
   não só o pastor logado (Junio, 31/12/2026). */
function statusMembrosDocumento(texto) {
  const el = $("documento-nome-status");
  if (el) el.textContent = texto || "";
}
async function atualizarMembrosDocumento(forcar) {
  const igreja = igrejaAtual();
  if (!igreja || !ehUuid(igreja.id)) return;
  if (!authReal || !authReal.access_token) {
    if (membrosParaDocumento().length <= 1) {
      statusMembrosDocumento("Não consegui carregar os membros agora. "
        + "Você pode escrever o nome completo normalmente.");
    }
    return;
  }
  if (documentoMembrosAtualizando) return documentoMembrosAtualizando;
  /* Se só o pastor logado está na memória, nunca espera o intervalo:
     tenta de novo a cada foco/digitação até a lista da igreja chegar.
     Era isso que prendia a busca no nome dele no celular. */
  if (!forcar && membrosParaDocumento().length > 1
      && Date.now() - documentoMembrosAtualizadosEm < 30000) return;
  documentoMembrosAtualizando = (async () => {
    statusMembrosDocumento("Buscando membros cadastrados...");
    const filtro = "igreja_id=eq." + encodeURIComponent(igreja.id);
    const fontes = [
      ["acessos", () => apiReal("/rest/v1/sinodo_acessos?select="
        + "igreja_id,user_id,nome,email,tipo,papel,membro,suporte_papel,"
        + "pastoral_nivel,numero_registro,criado_em&" + filtro)],
      ["fichas", () => apiReal("/rest/v1/sinodo_fichas?select="
        + "igreja_id,user_id,nascimento,telefone,endereco,congregacao,"
        + "batismo,cargo,ministerio,estado_civil,como_conheceu&" + filtro)],
      ["comunidade", () => rpcReal("sinodo_membros_comunidade",
        { p_igreja: igreja.id })],
      ["aniversariantes", () => rpcReal("sinodo_aniversariantes",
        { p_igreja: igreja.id })]
    ];
    /* Cada fonte é independente: se acessos falhar/vier vazio, a
       comunidade ainda traz Kauan/Natan; se a comunidade falhar,
       acessos traz todos; fichas só completam dados. Nenhuma fonte
       derruba as outras. */
    const resultados = await Promise.allSettled(
      fontes.map(([, buscar]) => buscar()));
    const dados = {};
    const falhas = [];
    resultados.forEach((resultado, indice) => {
      const nomeFonte = fontes[indice][0];
      if (resultado.status === "fulfilled"
          && Array.isArray(resultado.value)) {
        dados[nomeFonte] = resultado.value;
      } else {
        dados[nomeFonte] = [];
        falhas.push(nomeFonte);
      }
    });
    const porId = new Map();
    (estado.usuarios || []).filter(u => String(u.igrejaId) === String(igreja.id))
      .forEach(u => { if (u && u.id) porId.set(String(u.id), u); });
    const juntar = (id, parcial) => {
      if (!id || !parcial || !String(parcial.nome || "").trim()) return;
      try {
        const atual = porId.get(String(id)) || {};
        const ficha = { ...(atual.ficha || {}) };
        Object.entries(parcial.ficha || {}).forEach(([chave, valor]) => {
          if (valor != null && String(valor).trim() !== "") ficha[chave] = valor;
        });
        porId.set(String(id), normalizarPermissoesUsuario({
          ...atual, ...parcial, id, igrejaId: igreja.id,
          email: parcial.email || atual.email || "", senha: "",
          numeroRegistro: parcial.numeroRegistro || atual.numeroRegistro || "",
          ficha }));
      } catch (_) { /* uma linha ruim não derruba a lista */ }
    };
    (dados.comunidade || []).forEach(membro => {
      if (!membro) return;
      juntar(membro.user_id, { nome: membro.nome, tipo: membro.tipo,
        papel: membro.suporte_papel || null,
        acessoMembro: membro.membro !== undefined ? !!membro.membro : undefined,
        acessoSuporte: membro.suporte_papel || null,
        acessoPastoral: membro.pastoral_nivel || null,
        numeroRegistro: membro.numero_registro || "",
        ficha: { nascimento: membro.nascimento || "",
          cargo: membro.cargo || "" } });
    });
    (dados.aniversariantes || []).forEach(membro => {
      if (!membro) return;
      juntar(membro.user_id, { nome: membro.nome, tipo: "membro",
        acessoMembro: true, ficha: {} });
    });
    const fichasPorId = new Map((dados.fichas || [])
      .filter(f => f && f.user_id).map(f => [String(f.user_id), f]));
    (dados.acessos || []).forEach(acesso => {
      if (!acesso) return;
      try {
        const usuario = usuarioDoBanco(acesso,
          fichaDoBanco(fichasPorId.get(String(acesso.user_id))));
        juntar(acesso.user_id, usuario);
      } catch (_) { /* idem */ }
    });
    /* Ficha sem acesso correspondente nesta rodada ainda completa
       quem veio da comunidade/aniversariantes. */
    fichasPorId.forEach((linha, id) => {
      const atual = porId.get(id);
      if (!atual) return;
      const ficha = { ...(atual.ficha || {}) };
      Object.entries(fichaDoBanco(linha)).forEach(([chave, valor]) => {
        if (valor) ficha[chave] = valor;
      });
      porId.set(id, { ...atual, ficha });
    });
    if (porId.size) {
      estado.usuarios = (estado.usuarios || [])
        .filter(u => String(u.igrejaId) !== String(igreja.id))
        .concat([...porId.values()]);
    }
    const total = membrosParaDocumento().length;
    if (falhas.length && total <= 1) {
      statusMembrosDocumento("Não consegui carregar os membros agora. "
        + "Toque no campo de novo para tentar, ou escreva o nome completo.");
      documentoMembrosAtualizadosEm = 0;
    } else if (falhas.length) {
      statusMembrosDocumento(total + " membro(s) carregado(s). "
        + "Uma parte da lista não respondeu agora; se faltar alguém, "
        + "toque no campo de novo ou escreva o nome completo.");
      documentoMembrosAtualizadosEm = 0;
    } else {
      statusMembrosDocumento(total
        ? total + " membro(s) cadastrado(s) para buscar pelo nome."
        : "Nenhum membro cadastrado encontrado. Escreva o nome completo.");
      documentoMembrosAtualizadosEm = Date.now();
    }
  })().catch(() => {
    documentoMembrosAtualizadosEm = 0;
    statusMembrosDocumento("Não consegui carregar os membros agora. "
      + "Toque no campo de novo para tentar, ou escreva o nome completo.");
  }).finally(() => {
    documentoMembrosAtualizando = null;
    const campo = document.querySelector('[data-doc-campo="nome"]');
    if (campo && document.activeElement === campo) {
      mostrarSugestoesNomeDocumento();
    }
  });
  return documentoMembrosAtualizando;
}
function fecharSugestoesNomeDocumento() {
  const lista = $("documento-nome-sugestoes");
  const campo = document.querySelector('[data-doc-campo="nome"]');
  if (lista) { lista.hidden = true; lista.innerHTML = ""; }
  if (campo) campo.setAttribute("aria-expanded", "false");
}
function mostrarSugestoesNomeDocumento() {
  const campo = document.querySelector('[data-doc-campo="nome"]');
  const lista = $("documento-nome-sugestoes");
  if (!campo || !lista) return;
  const busca = semAcento(campo.value.trim()).replace(/\s+/g, " ");
  const membros = membrosParaDocumento().map(u => {
    const nome = semAcento(u.nome).replace(/\s+/g, " ");
    const registro = semAcento(u.numeroRegistro || "");
    if (!busca) return { u, ordem: 3 };
    /* Letra a letra, na ordem digitada: K acha Kauan, N acha Natan e
       NAT continua filtrando Natan. Sem acento dos dois lados. */
    if (!nome.includes(busca) && !registro.includes(busca)) return null;
    const palavras = nome.split(" ");
    const ordem = nome.startsWith(busca) ? 0
      : palavras.some(palavra => palavra.startsWith(busca)) ? 1 : 2;
    return { u, ordem };
  }).filter(Boolean)
    .sort((a, b) => a.ordem - b.ordem
      || String(a.u.nome).localeCompare(String(b.u.nome), "pt-BR"))
    .slice(0, 12).map(item => item.u);
  if (!membros.length) { fecharSugestoesNomeDocumento(); return; }
  lista.innerHTML = membros.map(u => {
    const ficha = u.ficha || {};
    const detalhe = [u.numeroRegistro ? "Registro " + u.numeroRegistro : "",
      ficha.congregacao || "", ficha.cargo || ""].filter(Boolean).join(" · ");
    return `<button type="button" role="option" data-documento-membro="${esc(u.id)}">
      <strong>${esc(u.nome)}</strong>${detalhe
        ? `<span>${esc(detalhe)}</span>` : ""}</button>`;
  }).join("");
  lista.hidden = false;
  campo.setAttribute("aria-expanded", "true");
}
function preencherCampoDocumento(chave, valor) {
  if (valor == null || String(valor).trim() === "") return;
  documentoValores[chave] = String(valor).trim();
  const campo = document.querySelector('[data-doc-campo="' + chave + '"]');
  if (campo) campo.value = documentoValores[chave];
}
function valoresDoMembroDocumento(membro) {
  const ficha = membro.ficha || {};
  const igreja = igrejaAtual();
  return {
    nome: membro.nome,
    numeroRegistro: membro.numeroRegistro || "",
    nascimento: ficha.nascimento || "",
    congregacao: ficha.congregacao || "",
    cargo: ficha.cargo || "",
    endereco: ficha.endereco || "",
    telefone: ficha.telefone || "",
    email: membro.email || "",
    dataBatismo: ficha.batismo || "",
    batismo: ficha.batismo || "",
    area: ficha.ministerio || "",
    ministerio: ficha.ministerio || "",
    estadoCivil: ficha.estadoCivil || "",
    comoConheceu: ficha.comoConheceu || "",
    dataAdmissao: membro.cadastroEm || membro.criadoEm || "",
    igreja: igreja ? igreja.nome : ""
  };
}
function escolherMembroDocumento(id) {
  const membro = membrosParaDocumento().find(u => String(u.id) === String(id));
  if (!membro) return;
  /* Ao selecionar, tudo que o formulário daquele documento pede e já
     existe na ficha/acesso entra automaticamente. O que não estiver
     cadastrado fica em branco e editável para preencher à mão; só o
     número de registro continua travado (Junio, 31/12/2026). */
  const valoresMembro = valoresDoMembroDocumento(membro);
  Object.keys(valoresMembro).forEach(chave => {
    if (chave === "igreja" && !valoresMembro[chave]) return;
    documentoValores[chave] = "";
    const campo = document.querySelector('[data-doc-campo="' + chave + '"]');
    if (campo) campo.value = "";
    preencherCampoDocumento(chave, valoresMembro[chave]);
  });
  fecharSugestoesNomeDocumento();
  atualizarPreviaDocumento(false);
  const campo = document.querySelector('[data-doc-campo="nome"]');
  if (campo) campo.focus({ preventScroll: true });
  /* Nome veio só da RPC (sem ficha/registro ainda): busca
     acessos/fichas/comunidade e completa só os campos em branco,
     sem apagar nada que a pessoa já digitou à mão. */
  const semDetalhe = !membro.numeroRegistro && !membro.email
    && !Object.values(membro.ficha || {}).some(v => String(v || "").trim());
  if (semDetalhe) {
    atualizarMembrosDocumento(true).then(() => {
      const campoNome = document.querySelector('[data-doc-campo="nome"]');
      if (!campoNome || campoNome.value !== membro.nome) return;
      const completo = membrosParaDocumento()
        .find(u => String(u.id) === String(id));
      if (!completo) return;
      Object.entries(valoresDoMembroDocumento(completo))
        .forEach(([chave, valor]) => {
          if (chave === "nome" || !valor) return;
          const campoAtual = document.querySelector(
            '[data-doc-campo="' + chave + '"]');
          if (campoAtual && !campoAtual.value.trim()) {
            preencherCampoDocumento(chave, valor);
          } else if (!campoAtual && !String(documentoValores[chave] || "").trim()) {
            documentoValores[chave] = String(valor).trim();
          }
        });
      atualizarPreviaDocumento(false);
    }).catch(() => {});
  }
}
/* Documento de membro: ao digitar o nome de um membro cadastrado,
   o número de registro dele entra sozinho no campo travado, para
   sair igual no certificado, na carta de transferência, na
   declaração de membro e nos demais documentos (Junio, 30/12/2026).
   Nome sem cadastro único limpa o campo: número nunca fica de
   outra pessoa nem é digitado à mão. */
function sincronizarNumeroRegistroDocumento(modelo, valores) {
  if (!modelo || !modelo.campos.some(campo => campo.chave === "numeroRegistro")) {
    return valores;
  }
  const igreja = igrejaAtual();
  const nome = semAcento(String(valores.nome || "").trim());
  const encontrados = igreja && nome ? estado.usuarios.filter(u =>
    String(u.igrejaId) === String(igreja.id) && ehMembroRegistravel(u)
    && semAcento(u.nome) === nome) : [];
  valores.numeroRegistro = encontrados.length === 1
    ? (encontrados[0].numeroRegistro || "") : "";
  documentoValores.numeroRegistro = valores.numeroRegistro;
  const campo = document.querySelector('[data-doc-campo="numeroRegistro"]');
  if (campo && campo.value !== valores.numeroRegistro) {
    campo.value = valores.numeroRegistro;
  }
  return valores;
}
function atualizarPreviaDocumento(refazer) {
  if (!ehGerenciador()) return;
  const modelo = modeloDocumento($("documento-modelo").value);
  const valores = sincronizarNumeroRegistroDocumento(modelo,
    coletarValoresDocumento());
  if (refazer || !documentoTextoEditado) {
    $("documento-texto").value = montarDocumento(modelo.id, valores).texto;
    if (refazer) documentoTextoEditado = false;
  }
  const linhas = $("documento-texto").value.split("\n");
  const imagens = htmlPersonalizacaoDocumento(documentoVisualAtual(), "documento");
  $("documento-previa").className = "documento-previa " + imagens.classes;
  $("documento-previa").innerHTML = imagens.fundo
    + `<div class="documento-conteudo">${imagens.topo}`
    + linhas.map((linha, indice) => {
      if (!linha.trim()) return `<div class="documento-linha-vazia"></div>`;
      const classe = indice === 0 ? "documento-igreja"
        : indice === 1 ? "documento-titulo" : "";
      return `<p class="${classe}">${esc(linha)}</p>`;
    }).join("") + "</div>";
  desenharControlesLogoDocumento();
  $("documento-texto-nota").textContent = documentoTextoEditado
    ? "Texto editado por você. Ele fica como está até tocar em Refazer prévia pelos campos."
    : "Ao preencher os campos, a prévia é refeita. Se você editar o texto, ele fica como está até tocar em Refazer prévia pelos campos.";
}
function desenharHistoricoDocumentos() {
  if (!ehGerenciador()) return;
  const busca = semAcento($("documento-busca").value.trim());
  let lista = documentosDaIgreja();
  if (busca) lista = lista.filter(doc => semAcento(
    [doc.modeloTitulo, doc.referencia, doc.texto, doc.emitidoPor].join(" ")).includes(busca));
  $("documentos-vazio").hidden = lista.length > 0;
  $("documentos-vazio").textContent = busca
    ? "Nenhum documento encontrado no histórico com essa busca."
    : "Nenhum documento emitido ainda.";
  $("lista-documentos").innerHTML = lista.map(doc => `<li>
    ${doc.logo || doc.imagemMarca
      ? `<img class="documento-historico-logo" src="${esc(doc.logo || doc.imagemMarca)}"
          alt="Logo dos documentos neste documento">` : ""}
    <div class="info">
      <div class="titulo">📄 ${esc(doc.modeloTitulo)}
        ${doc.referencia ? "· " + esc(doc.referencia) : ""}</div>
      <div class="detalhe">Emitido em ${dataBR(String(doc.emitidoEm || "").slice(0, 10))}
        ${doc.dataEmissao ? " · data do documento: " + dataBR(doc.dataEmissao) : ""}
        <br>${esc(rotuloPersonalizacaoDocumento(doc))}
        ${doc.emitidoPor ? "<br>Por " + esc(doc.emitidoPor) : ""}</div>
    </div>
    <div class="item-acoes">
      <button type="button" data-documento-abrir="${doc.id}">Abrir</button>
      <button type="button" data-documento-imprimir="${doc.id}">Baixar PDF</button>
      <button type="button" data-documento-imprimir-folha="${doc.id}">Imprimir</button>
      <button type="button" data-documento-baixar="${doc.id}">Baixar texto</button>
      <button type="button" class="perigo" data-documento-excluir="${doc.id}">Excluir</button>
    </div></li>`).join("");
}
function desenharDocumentos() {
  if (!ehGerenciador()) return;
  atualizarMembrosDocumento(false);
  buscarMembrosDocumentoRpc(documentoValores.nome || "",
    { silenciosoSeVazio: true });
  const igreja = igrejaAtual();
  const select = $("documento-modelo");
  if (!select.options.length) {
    select.innerHTML = MODELOS_DOCUMENTO.map(modelo =>
      `<option value="${modelo.id}">${esc(modelo.titulo)}</option>`).join("");
  }
  if (documentoIgrejaAtual !== igreja.id) {
    documentoIgrejaAtual = igreja.id;
    documentoModeloAtual = "";
    documentoValores = valoresPadraoDocumento();
    documentoTextoEditado = false;
    documentoPersonalizacao = personalizacaoDocumento({});
    documentoLogoAberto = null;
    documentoImagemAberta = null;
    $("documento-busca").value = "";
    $("documento-logo-arquivo").value = "";
    $("documento-imagem-arquivo").value = "";
  }
  if (!documentoValores.igreja) documentoValores.igreja = igreja.nome;
  if (!documentoValores.dataEmissao) documentoValores.dataEmissao = hojeISO();
  const modelo = modeloDocumento(select.value || MODELOS_DOCUMENTO[0].id);
  select.value = modelo.id;
  if (documentoModeloAtual !== modelo.id
      || !$("documento-campos").querySelector("[data-doc-campo]")) {
    documentoModeloAtual = modelo.id;
    desenharCamposDocumento(modelo);
  }
  atualizarPreviaDocumento(false);
  desenharHistoricoDocumentos();
}
function nomeArquivoDocumento(doc) {
  const base = semAcento([doc.modeloTitulo, doc.referencia, doc.dataEmissao]
    .filter(Boolean).join(" "))
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return "sinodo-" + (base || "documento") + ".txt";
}
function baixarTextoDocumento(doc) {
  const blob = new Blob([doc.texto + "\n"], { type: "text/plain;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = nomeArquivoDocumento(doc);
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  recado("Texto do documento baixado.");
}
/* PDF fiel à prévia (Junio, 29/12/2026): o navegador do celular descarta
   fundos, molduras e imagens na janela de imprimir e o PDF saía folha
   branca com texto. Por isso o PDF é gerado no próprio app: cada página
   A4 é desenhada inteira (fundo, layout, arabesco, logo, marcas de
   cabeçalho, central e rodapé e texto) e entra no PDF como imagem,
   sem depender da impressão do navegador. */
const FOLHA_LARGURA = 1240; /* A4 a 150 dpi */
const FOLHA_ALTURA = 1754;
function carregarImagemDocumento(src) {
  return new Promise(resolve => {
    if (!src) { resolve(null); return; }
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}
function desenharImagemContida(ctx, img, centroX, centroY, maxLargura, maxAltura, opacidade) {
  if (!img) return { largura: 0, altura: 0 };
  const escala = Math.min(maxLargura / (img.naturalWidth || img.width),
    maxAltura / (img.naturalHeight || img.height));
  const largura = (img.naturalWidth || img.width) * escala;
  const altura = (img.naturalHeight || img.height) * escala;
  ctx.save();
  ctx.globalAlpha = opacidade == null ? 1 : opacidade;
  ctx.drawImage(img, centroX - largura / 2, centroY - altura / 2, largura, altura);
  ctx.restore();
  return { largura, altura };
}
function cantoArabescoCanvas(ctx, x, y, tamanho, cor, espelharX, espelharY) {
  const s = tamanho / 120;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale((espelharX ? -1 : 1) * s, (espelharY ? -1 : 1) * s);
  ctx.strokeStyle = cor; ctx.fillStyle = cor; ctx.lineCap = "round";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(6, 114); ctx.lineTo(6, 34); ctx.quadraticCurveTo(6, 6, 34, 6);
  ctx.lineTo(114, 6); ctx.stroke();
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(18, 114); ctx.lineTo(18, 44); ctx.quadraticCurveTo(18, 18, 44, 18);
  ctx.lineTo(114, 18); ctx.stroke();
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(6, 62); ctx.quadraticCurveTo(30, 62, 30, 38);
  ctx.quadraticCurveTo(30, 18, 52, 14); ctx.stroke();
  ctx.beginPath(); ctx.arc(34, 34, 5, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(62, 6); ctx.lineTo(69, 15); ctx.lineTo(62, 24); ctx.lineTo(55, 15);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(15, 55); ctx.lineTo(24, 62); ctx.lineTo(15, 69); ctx.lineTo(6, 62);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}
function faixaArabescoCanvas(ctx, y) {
  const cores = ["#c9a227", "#12294d", "#e8c766"];
  ctx.save();
  ctx.beginPath(); ctx.rect(0, y, FOLHA_LARGURA, 30); ctx.clip();
  for (let x = -60, i = 0; x < FOLHA_LARGURA + 60; x += 30, i++) {
    ctx.fillStyle = cores[i % cores.length];
    ctx.beginPath();
    ctx.moveTo(x, y + 30); ctx.lineTo(x + 30, y); ctx.lineTo(x + 60, y);
    ctx.lineTo(x + 30, y + 30); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}
function retanguloFolha(ctx, margem, cor, espessura) {
  ctx.save();
  ctx.strokeStyle = cor; ctx.lineWidth = espessura;
  ctx.strokeRect(margem, margem, FOLHA_LARGURA - margem * 2,
    FOLHA_ALTURA - margem * 2);
  ctx.restore();
}
function fundoFolhaCanvas(ctx, p, imagemMarca) {
  const fundos = { classico: "#fffdf7", certificado: "#fffaf0", moderno: "#ffffff",
    "neutro-elegante": "#ffffff", "neutro-minimalista": "#ffffff", limpo: "#ffffff" };
  ctx.fillStyle = fundos[p.layout] || "#ffffff";
  ctx.fillRect(0, 0, FOLHA_LARGURA, FOLHA_ALTURA);
  if (p.layout === "classico") {
    retanguloFolha(ctx, 20, "#c9a227", 5);
    retanguloFolha(ctx, 34, "#c9a227", 2);
  } else if (p.layout === "certificado") {
    retanguloFolha(ctx, 16, "#c9a227", 8);
    retanguloFolha(ctx, 32, "#c9a227", 3);
    retanguloFolha(ctx, 52, "#12294d", 4);
  } else if (p.layout === "moderno") {
    retanguloFolha(ctx, 16, "#12294d", 3);
    ctx.fillStyle = "#12294d"; ctx.fillRect(0, 0, FOLHA_LARGURA, 46);
    ctx.fillStyle = "#c9a227"; ctx.fillRect(0, 46, FOLHA_LARGURA, 10);
  } else if (p.layout === "neutro-elegante") {
    retanguloFolha(ctx, 20, "#8a8f98", 5);
    retanguloFolha(ctx, 34, "#8a8f98", 2);
  } else if (p.layout === "neutro-minimalista") {
    retanguloFolha(ctx, 20, "#c8ccd2", 2);
  }
  /* marcas d'água atrás do texto, nas posições escolhidas */
  const opacidade = p.intensidadeMarca / 100;
  if (imagemMarca && p.marcaPosicoes.includes("central")) {
    desenharImagemContida(ctx, imagemMarca, FOLHA_LARGURA / 2, FOLHA_ALTURA / 2,
      840, 1180, opacidade);
  }
  if (imagemMarca && p.marcaPosicoes.includes("cabecalho")) {
    desenharImagemContida(ctx, imagemMarca, FOLHA_LARGURA / 2, 118, 420, 150, opacidade);
  }
  if (imagemMarca && p.marcaPosicoes.includes("rodape")) {
    desenharImagemContida(ctx, imagemMarca, FOLHA_LARGURA / 2,
      FOLHA_ALTURA - 118, 420, 150, opacidade);
  }
  if (p.arabesco === "moldura-completa") {
    retanguloFolha(ctx, 72, "#c9a227", 4);
    retanguloFolha(ctx, 86, "#12294d", 2);
  }
  if (p.arabesco === "faixas-douradas") {
    faixaArabescoCanvas(ctx, 0);
    faixaArabescoCanvas(ctx, FOLHA_ALTURA - 30);
  }
  const coresCanto = { "cantos-dourados": "#c9a227",
    "cantos-azul-dourado": "#12294d", "cantos-neutros": "#9aa0a8",
    "moldura-completa": "#c9a227" };
  if (coresCanto[p.arabesco]) {
    const cor = coresCanto[p.arabesco], tam = 180, m = 14;
    cantoArabescoCanvas(ctx, m, m, tam, cor, false, false);
    cantoArabescoCanvas(ctx, FOLHA_LARGURA - m, m, tam, cor, true, false);
    cantoArabescoCanvas(ctx, m, FOLHA_ALTURA - m, tam, cor, false, true);
    cantoArabescoCanvas(ctx, FOLHA_LARGURA - m, FOLHA_ALTURA - m, tam, cor, true, true);
  }
}
function quebrarLinhasCanvas(ctx, texto, larguraMaxima) {
  const linhas = [];
  let atual = "";
  const medir = t => ctx.measureText(t).width;
  for (const palavra of String(texto).split(/\s+/).filter(Boolean)) {
    const tentativa = atual ? atual + " " + palavra : palavra;
    if (medir(tentativa) <= larguraMaxima) { atual = tentativa; continue; }
    if (atual) linhas.push(atual);
    if (medir(palavra) <= larguraMaxima) { atual = palavra; continue; }
    let resto = palavra;
    while (medir(resto) > larguraMaxima && resto.length > 1) {
      let corte = resto.length - 1;
      while (corte > 1 && medir(resto.slice(0, corte)) > larguraMaxima) corte--;
      linhas.push(resto.slice(0, corte));
      resto = resto.slice(corte);
    }
    atual = resto;
  }
  if (atual) linhas.push(atual);
  return linhas.length ? linhas : [""];
}
async function montarPaginasDocumentoCanvas(doc) {
  const p = personalizacaoDocumento(doc);
  const logo = await carregarImagemDocumento(doc.logo || "");
  const imagemMarca = await carregarImagemDocumento(doc.imagemMarca || doc.logo || "");
  const margemX = 150;
  const larguraTexto = FOLHA_LARGURA - margemX * 2;
  const topo = p.layout === "moderno" ? 130 : 110;
  const limiteInferior = FOLHA_ALTURA - 120;
  const corTitulo = ["neutro-elegante", "neutro-minimalista", "limpo"].includes(p.layout)
    ? "#3c434c" : "#12294d";
  const medidor = document.createElement("canvas").getContext("2d");
  const itens = [];
  if (logo && p.mostrarLogoTopo) {
    const escala = Math.min(470 / (logo.naturalWidth || logo.width),
      255 / (logo.naturalHeight || logo.height));
    itens.push({ tipo: "logo",
      altura: (logo.naturalHeight || logo.height) * escala + 42 });
  }
  String(doc.texto || "").split("\n").forEach((linha, indice) => {
    if (!linha.trim()) { itens.push({ tipo: "vazia", altura: 28 }); return; }
    const estilo = indice === 0
      ? { fonte: "bold 37px Georgia, serif", alturaLinha: 50, cor: corTitulo,
          centro: true, espacamento: "3px", antes: 0, depois: 8 }
      : indice === 1
        ? { fonte: "bold 47px Georgia, serif", alturaLinha: 60, cor: corTitulo,
            centro: true, espacamento: "4px", antes: 16, depois: 36 }
        : { fonte: "31px Georgia, serif", alturaLinha: 51, cor: "#1d2430",
            centro: false, espacamento: "0px", antes: 0, depois: 14 };
    medidor.font = estilo.fonte;
    try { medidor.letterSpacing = estilo.espacamento; } catch (_) { /* sem suporte */ }
    quebrarLinhasCanvas(medidor, linha.trim(), larguraTexto).forEach((parte, i) => {
      itens.push({ tipo: "texto", texto: parte, ...estilo,
        antes: i === 0 ? estilo.antes : 0,
        depois: 0, altura: estilo.alturaLinha });
    });
    itens[itens.length - 1].depois = estilo.depois;
  });
  const paginas = [];
  let tela = null, ctx = null, y = topo;
  const novaPagina = () => {
    tela = document.createElement("canvas");
    tela.width = FOLHA_LARGURA; tela.height = FOLHA_ALTURA;
    ctx = tela.getContext("2d");
    fundoFolhaCanvas(ctx, p, imagemMarca);
    paginas.push(tela);
    y = topo;
  };
  novaPagina();
  for (const item of itens) {
    const necessario = (item.antes || 0) + item.altura + (item.depois || 0);
    if (y + necessario > limiteInferior && y > topo) novaPagina();
    y += item.antes || 0;
    if (item.tipo === "logo") {
      desenharImagemContida(ctx, logo, FOLHA_LARGURA / 2,
        y + (item.altura - 42) / 2, 470, 255, 1);
    } else if (item.tipo === "texto") {
      ctx.save();
      ctx.font = item.fonte; ctx.fillStyle = item.cor;
      ctx.textBaseline = "top";
      try { ctx.letterSpacing = item.espacamento; } catch (_) { /* sem suporte */ }
      ctx.textAlign = item.centro ? "center" : "left";
      ctx.fillText(item.texto, item.centro ? FOLHA_LARGURA / 2 : margemX,
        y + (item.altura - parseInt(item.fonte.match(/(\d+)px/)[1], 10)) / 2);
      ctx.restore();
    }
    y += item.altura + (item.depois || 0);
  }
  return paginas;
}
function canvasParaJpeg(tela) {
  return new Promise((resolve, reject) => {
    tela.toBlob(blob => {
      if (!blob) { reject(new Error("canvas vazio")); return; }
      blob.arrayBuffer().then(resolve, reject);
    }, "image/jpeg", 0.92);
  });
}
/* PDF mínimo com uma imagem JPEG por página A4, sem biblioteca externa. */
function montarPdfImagens(jpegs) {
  const codificador = new TextEncoder();
  const partes = [];
  let tamanho = 0;
  const empurrar = dados => {
    const bytes = typeof dados === "string" ? codificador.encode(dados) : dados;
    partes.push(bytes); tamanho += bytes.length;
  };
  const objetos = [];
  const objeto = (numero, conteudo) => {
    objetos[numero] = tamanho;
    empurrar(numero + " 0 obj\n");
    if (typeof conteudo === "function") conteudo(); else empurrar(conteudo);
    empurrar("\nendobj\n");
  };
  empurrar("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  const totalObjetos = 2 + jpegs.length * 3;
  objeto(1, "<< /Type /Catalog /Pages 2 0 R >>");
  objeto(2, "<< /Type /Pages /Count " + jpegs.length + " /Kids ["
    + jpegs.map((_, i) => (3 + i * 3) + " 0 R").join(" ") + "] >>");
  jpegs.forEach((jpeg, i) => {
    const pagina = 3 + i * 3, conteudo = pagina + 1, imagem = pagina + 2;
    objeto(pagina, "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] "
      + "/Resources << /XObject << /Folha " + imagem + " 0 R >> >> "
      + "/Contents " + conteudo + " 0 R >>");
    const desenho = "q 595.28 0 0 841.89 0 0 cm /Folha Do Q";
    objeto(conteudo, "<< /Length " + desenho.length + " >>\nstream\n"
      + desenho + "\nendstream");
    objeto(imagem, () => {
      empurrar("<< /Type /XObject /Subtype /Image /Width " + FOLHA_LARGURA
        + " /Height " + FOLHA_ALTURA + " /ColorSpace /DeviceRGB "
        + "/BitsPerComponent 8 /Filter /DCTDecode /Length " + jpeg.byteLength
        + " >>\nstream\n");
      empurrar(new Uint8Array(jpeg));
      empurrar("\nendstream");
    });
  });
  const inicioXref = tamanho;
  empurrar("xref\n0 " + (totalObjetos + 1) + "\n");
  empurrar("0000000000 65535 f \n");
  for (let numero = 1; numero <= totalObjetos; numero++) {
    empurrar(String(objetos[numero]).padStart(10, "0") + " 00000 n \n");
  }
  empurrar("trailer\n<< /Size " + (totalObjetos + 1)
    + " /Root 1 0 R >>\nstartxref\n" + inicioXref + "\n%%EOF\n");
  return new Blob(partes, { type: "application/pdf" });
}
async function baixarPdfDocumento(doc) {
  try {
    recado("Gerando o PDF fiel à prévia...");
    const paginas = await montarPaginasDocumentoCanvas(doc);
    const jpegs = [];
    for (const pagina of paginas) jpegs.push(await canvasParaJpeg(pagina));
    const blob = montarPdfImagens(jpegs);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = nomeArquivoDocumento(doc).replace(/\.txt$/, ".pdf");
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    recado("PDF baixado com logo, layout, arabesco e marca d'água.");
  } catch (_) {
    recado("Não consegui gerar o PDF neste aparelho. Tente o botão Imprimir.");
  }
}
function imprimirDocumento(doc) {
  const janela = window.open("", "_blank");
  if (!janela) {
    recado("O navegador bloqueou a janela de imprimir. Libere e tente de novo.");
    return;
  }
  const linhas = doc.texto.split("\n").map((linha, indice) => {
    if (!linha.trim()) return `<div class="vazia"></div>`;
    const classe = indice === 0 ? "igreja" : indice === 1 ? "titulo" : "";
    return `<p class="${classe}">${esc(linha)}</p>`;
  }).join("");
  const imagens = htmlPersonalizacaoDocumento(doc, "folha");
  janela.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8">
    <title>${esc(doc.modeloTitulo)}${doc.referencia ? " - " + esc(doc.referencia) : ""}</title>
    <style>
      @page{size:A4;margin:0}
      *{-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}
      body{font-family:Georgia,serif;color:#1d2430;margin:0;background:#fff}
      .folha{position:relative;overflow:hidden;width:210mm;min-height:296mm;margin:0 auto;
        padding:18mm 17mm;border:3px double #c9a227;background:#fffdf7;
        box-sizing:border-box}
      .folha-layout-certificado{border:6px double #c9a227;outline:2px solid #12294d;
        outline-offset:-16px;background:#fffaf0}
      .folha-layout-moderno{border:1px solid #12294d;border-top:22px solid #12294d;
        box-shadow:inset 0 26px 0 -22px #c9a227;background:#fff}
      .folha-layout-neutro-elegante{border:3px double #8a8f98;background:#fff}
      .folha-layout-neutro-minimalista{border:1px solid #c8ccd2;background:#fff}
      .folha-layout-limpo{border:none;background:#fff}
      .folha-marca{position:absolute;object-fit:contain;pointer-events:none}
      .folha-marca-central{left:50%;top:50%;transform:translate(-50%,-50%);
        width:min(68%,480px);max-height:68%}
      .folha-marca-cabecalho{left:50%;top:18px;transform:translateX(-50%);
        width:min(34%,220px);max-height:80px}
      .folha-marca-rodape{left:50%;bottom:18px;transform:translateX(-50%);
        width:min(34%,220px);max-height:80px}
      .folha-conteudo{position:relative;z-index:1}
      .folha-logo-topo{text-align:center;margin:0 0 22px}
      .folha-logo-topo img{max-width:240px;max-height:130px;object-fit:contain}
      .folha-arabesco-canto{position:absolute;width:104px;height:104px;z-index:1;
        pointer-events:none;color:#c9a227}
      .folha-arabesco-cantos-azul-dourado .folha-arabesco-canto{color:#12294d}
      .folha-arabesco-cantos-neutros .folha-arabesco-canto{color:#9aa0a8}
      .folha-canto-superior-esquerdo{left:8px;top:8px}
      .folha-canto-superior-direito{right:8px;top:8px;transform:scaleX(-1)}
      .folha-canto-inferior-esquerdo{left:8px;bottom:8px;transform:scaleY(-1)}
      .folha-canto-inferior-direito{right:8px;bottom:8px;transform:scale(-1,-1)}
      .folha-arabesco-moldura{position:absolute;inset:14px;border:2px solid #c9a227;
        outline:1px solid #12294d;outline-offset:5px;pointer-events:none}
      .folha-arabesco-faixa{position:absolute;left:0;right:0;height:16px;
        pointer-events:none;background:repeating-linear-gradient(45deg,
        #c9a227 0 10px,#12294d 10px 20px,#e8c766 20px 30px)}
      .folha-faixa-superior{top:0}.folha-faixa-inferior{bottom:0}
      p{font-size:17px;line-height:1.65;margin:0 0 12px;white-space:pre-wrap;overflow-wrap:anywhere}
      .igreja{text-align:center;color:#12294d;font-weight:bold;letter-spacing:.08em;font-size:19px}
      .titulo{text-align:center;color:#12294d;font-weight:bold;letter-spacing:.12em;
        font-size:24px;margin:14px 0 30px}
      .folha-layout-neutro-elegante .igreja,.folha-layout-neutro-elegante .titulo,
      .folha-layout-neutro-minimalista .igreja,.folha-layout-neutro-minimalista .titulo,
      .folha-layout-limpo .igreja,.folha-layout-limpo .titulo{color:#3c434c}
      .vazia{height:14px}
      @media print{body{margin:0}.folha{margin:0;width:210mm;min-height:296mm}}
    </style></head><body><main class="folha ${imagens.classes}">${imagens.fundo}
    <div class="folha-conteudo">${imagens.topo}${linhas}</div></main></body></html>`);
  janela.document.close(); janela.focus();
  setTimeout(() => janela.print(), 350);
}
function documentoAtualParaSaida() {
  const modelo = modeloDocumento($("documento-modelo").value);
  const valores = sincronizarNumeroRegistroDocumento(modelo,
    coletarValoresDocumento());
  const montado = montarDocumento(modelo.id, valores);
  return { modeloId: modelo.id, modeloTitulo: modelo.titulo,
    referencia: montado.referencia, dataEmissao: valores.dataEmissao || hojeISO(),
    dados: valores,
    texto: protegerNumeroRegistroTexto(modelo.id, valores,
      $("documento-texto").value.trim()),
    ...documentoVisualAtual() };
}
$("documento-modelo").addEventListener("change", () => {
  if (!ehGerenciador()) return;
  coletarValoresDocumento();
  const comuns = {};
  ["igreja", "cidade", "dataEmissao", "pastor", "cargoPastor", "secretaria", "nome", "numeroRegistro"]
    .forEach(chave => { if (documentoValores[chave]) comuns[chave] = documentoValores[chave]; });
  documentoValores = { ...valoresPadraoDocumento(), ...comuns };
  documentoTextoEditado = false;
  documentoModeloAtual = "";
  $("documento-erro").hidden = true;
  desenharDocumentos();
});
$("documento-campos").addEventListener("input", () => atualizarPreviaDocumento(false));
$("documento-campos").addEventListener("change", () => atualizarPreviaDocumento(false));
$("documento-campos").addEventListener("input", ev => {
  if (ev.target.matches('[data-doc-campo="nome"]')) {
    /* Letra a letra na RPC segura (K acha Kauan, NAT filtra Natan);
       acessos/fichas/comunidade só completam o autofill. */
    agendarBuscaMembrosDocumentoRpc(ev.target.value);
    atualizarMembrosDocumento(false);
    mostrarSugestoesNomeDocumento();
  }
});
$("documento-campos").addEventListener("focusin", ev => {
  if (ev.target.matches('[data-doc-campo="nome"]')) {
    buscarMembrosDocumentoRpc(ev.target.value,
      { silenciosoSeVazio: true });
    atualizarMembrosDocumento(false);
    mostrarSugestoesNomeDocumento();
  }
});
$("documento-campos").addEventListener("pointerdown", ev => {
  const opcao = ev.target.closest("[data-documento-membro]");
  if (!opcao) return;
  ev.preventDefault();
  escolherMembroDocumento(opcao.dataset.documentoMembro);
});
$("documento-campos").addEventListener("keydown", ev => {
  if (!ev.target.matches('[data-doc-campo="nome"]')) return;
  const opcoes = [...document.querySelectorAll("[data-documento-membro]")];
  if (ev.key === "Escape") fecharSugestoesNomeDocumento();
  if (ev.key === "ArrowDown" && opcoes.length) {
    ev.preventDefault();
    opcoes[0].focus();
  }
});
$("documento-campos").addEventListener("focusout", ev => {
  if (!ev.target.matches('[data-doc-campo="nome"], [data-documento-membro]')) return;
  setTimeout(() => {
    if (!$("documento-campos").contains(document.activeElement)
        || !document.activeElement.matches(
          '[data-doc-campo="nome"], [data-documento-membro]')) {
      fecharSugestoesNomeDocumento();
    }
  }, 120);
});
$("documento-texto").addEventListener("input", () => {
  documentoTextoEditado = true;
  atualizarPreviaDocumento(false);
});
$("botao-refazer-documento").addEventListener("click", () => {
  if (!ehGerenciador()) return;
  atualizarPreviaDocumento(true);
  recado("Prévia refeita pelos campos.");
});
$("form-documento").addEventListener("submit", ev => {
  ev.preventDefault();
  if (!ehGerenciador()) return;
  const usuario = usuarioAtual(), igreja = igrejaAtual();
  const doc = documentoAtualParaSaida();
  const faltando = camposFaltandoDocumento(doc.modeloId, doc.dados);
  if (faltando.length || !doc.texto) {
    $("documento-erro").textContent = faltando.length
      ? "Preencha os campos obrigatórios: " + faltando.join(", ") + "."
      : "O texto do documento está vazio.";
    $("documento-erro").hidden = false;
    return;
  }
  const limiteDoc = verificarLimiteGratis(igreja, "documentosMes",
    estado, doc.dataEmissao || hojeISO());
  if (!limiteDoc.ok) {
    $("documento-erro").textContent = limiteDoc.mensagem;
    $("documento-erro").hidden = false;
    return;
  }
  $("documento-erro").hidden = true;
  estado.documentos = Array.isArray(estado.documentos) ? estado.documentos : [];
  estado.documentos.push({ id: uid(), igrejaId: igreja.id,
    modeloId: doc.modeloId, modeloTitulo: doc.modeloTitulo,
    referencia: doc.referencia, dataEmissao: doc.dataEmissao,
    dados: doc.dados, texto: doc.texto,
    logo: doc.logo, imagemMarca: doc.imagemMarca,
    mostrarLogoTopo: doc.mostrarLogoTopo, marcaPosicoes: doc.marcaPosicoes,
    intensidadeMarca: doc.intensidadeMarca,
    layout: doc.layout, arabesco: doc.arabesco,
    emitidoPor: usuario.nome, emitidoEm: new Date().toISOString() });
  if (!salvar()) return;
  desenharHistoricoDocumentos();
  recado(doc.modeloTitulo + " emitido e guardado no histórico.");
});
$("botao-imprimir-documento").addEventListener("click", () => {
  if (!ehGerenciador()) return;
  const doc = documentoAtualParaSaida();
  if (!doc.texto) { recado("Preencha o documento antes de gerar o PDF."); return; }
  baixarPdfDocumento(doc);
});
$("botao-imprimir-folha-documento").addEventListener("click", () => {
  if (!ehGerenciador()) return;
  const doc = documentoAtualParaSaida();
  if (!doc.texto) { recado("Preencha o documento antes de imprimir."); return; }
  imprimirDocumento(doc);
});
$("botao-baixar-documento").addEventListener("click", () => {
  if (!ehGerenciador()) return;
  const doc = documentoAtualParaSaida();
  if (!doc.texto) { recado("Preencha o documento antes de baixar."); return; }
  baixarTextoDocumento(doc);
});
/* Upload leve no celular (31/12/2026): decodifica já reduzindo,
   comprime até caber e nunca devolve o arquivo original gigante.
   Isso evita o Android fechar/recarregar o aplicativo instalado ao
   escolher brasão/logo ou foto da congregação. */
async function lerLogoDocumento(arquivo, opcoes) {
  if (!arquivo) return "";
  const maximo = (opcoes && opcoes.maximo) || 640;
  const alvoBytes = (opcoes && opcoes.alvoBytes) || 180000;
  let fonte = null, url = "";
  try {
    if (window.createImageBitmap) {
      try { fonte = await createImageBitmap(arquivo,
        { resizeWidth: maximo, resizeQuality: "high" }); }
      catch (_) { fonte = await createImageBitmap(arquivo); }
    } else {
      fonte = await new Promise((resolve, reject) => {
        const img = new Image();
        url = URL.createObjectURL(arquivo);
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = url;
      });
    }
    const largura0 = fonte.naturalWidth || fonte.width;
    const altura0 = fonte.naturalHeight || fonte.height;
    if (!largura0 || !altura0) return "";
    let escala = Math.min(1, maximo / Math.max(largura0, altura0));
    const transparente = /png|webp|svg/i.test(arquivo.type || "");
    for (let tentativa = 0; tentativa < 7; tentativa++) {
      const tela = document.createElement("canvas");
      tela.width = Math.max(1, Math.round(largura0 * escala));
      tela.height = Math.max(1, Math.round(altura0 * escala));
      const ctx = tela.getContext("2d", { alpha: transparente });
      if (!transparente) { ctx.fillStyle = "#fff"; ctx.fillRect(0,0,tela.width,tela.height); }
      ctx.drawImage(fonte, 0, 0, tela.width, tela.height);
      const qualidade = Math.max(.52, .86 - tentativa * .07);
      const imagem = transparente
        ? tela.toDataURL("image/png")
        : tela.toDataURL("image/jpeg", qualidade);
      if (bytesImagemGuardada(imagem) <= alvoBytes || tentativa === 6)
        return imagem;
      escala *= .78;
    }
    return "";
  } catch (_) {
    return "";
  } finally {
    if (fonte && fonte.close) fonte.close();
    if (url) URL.revokeObjectURL(url);
  }
}
async function guardarImagemDocumento(campo, arquivo, rotulo) {
  const imagem = await lerLogoDocumento(arquivo);
  if (!imagem) { recado("Não consegui ler essa imagem. Tente outra."); return; }
  const igreja = igrejaAtual();
  const anterior = igreja[campo] || "";
  const deltaMB = Math.max(0, (bytesImagemGuardada(imagem)
    - bytesImagemGuardada(anterior)) / (1024 * 1024));
  const limiteImg = verificarLimiteGratis(igreja, "armazenamentoMB",
    estado, hojeISO(), deltaMB || 0.000001);
  if (!limiteImg.ok) { recado(limiteImg.mensagem); return; }
  if (campo === "documentoLogo") preservarLogoAplicativoAtual(igreja);
  igreja[campo] = imagem;
  if (campo === "documentoLogo") documentoLogoAberto = null;
  else documentoImagemAberta = null;
  const guardouAparelho = salvar();
  const guardouBanco = await sincronizarRemoto();
  if (!guardouAparelho && !guardouBanco) {
    igreja[campo] = anterior;
    atualizarPreviaDocumento(false);
    recado("Não consegui guardar essa imagem. Tente uma foto menor.");
    return;
  }
  atualizarPreviaDocumento(false);
  recado((anterior ? rotulo + " trocada." : rotulo + " guardada.")
    + (guardouBanco ? "" : " Vou tentar guardar no banco de novo."));
}
async function guardarLogoAplicativo(arquivo) {
  const imagem = await lerLogoDocumento(arquivo);
  if (!imagem) { recado("Não consegui ler essa imagem. Tente outra."); return; }
  const igreja = igrejaAtual();
  const personalizacaoAnterior = igreja.unidadesInfo
    && igreja.unidadesInfo._personalizacao
    ? { ...igreja.unidadesInfo._personalizacao } : null;
  const anteriorExplicita = personalizacaoAnterior
    && Object.prototype.hasOwnProperty.call(personalizacaoAnterior, "logoAplicativo")
    ? personalizacaoAnterior.logoAplicativo || "" : "";
  const deltaMB = Math.max(0, (bytesImagemGuardada(imagem)
    - bytesImagemGuardada(anteriorExplicita)) / (1024 * 1024));
  const limiteImg = verificarLimiteGratis(igreja, "armazenamentoMB",
    estado, hojeISO(), deltaMB || 0.000001);
  if (!limiteImg.ok) { recado(limiteImg.mensagem); return; }
  definirLogoAplicativo(igreja, imagem);
  const guardouAparelho = salvar();
  const guardouBanco = await sincronizarRemoto();
  if (!guardouAparelho && !guardouBanco) {
    if (personalizacaoAnterior) {
      igreja.unidadesInfo._personalizacao = personalizacaoAnterior;
    } else {
      delete igreja.unidadesInfo._personalizacao;
    }
    atualizarTudo();
    recado("Não consegui guardar essa imagem. Tente uma foto menor.");
    return;
  }
  atualizarTudo();
  recado("Logo do aplicativo guardada. A logo dos documentos não mudou."
    + (guardouBanco ? "" : " Vou tentar guardar no banco de novo."));
}
$("documento-logo-arquivo").addEventListener("change", async () => {
  if (!ehGerenciador()) return;
  const arquivo = $("documento-logo-arquivo").files[0];
  $("documento-logo-arquivo").value = "";
  if (arquivo) await guardarImagemDocumento("documentoLogo", arquivo,
    "Logo dos documentos");
});
$("documento-imagem-arquivo").addEventListener("change", async () => {
  if (!ehGerenciador()) return;
  const arquivo = $("documento-imagem-arquivo").files[0];
  $("documento-imagem-arquivo").value = "";
  if (arquivo) await guardarImagemDocumento("documentoImagem", arquivo,
    "Imagem personalizada");
});
$("botao-trocar-logo-documento").addEventListener("click", () => {
  if (!ehGerenciador()) return;
  $("documento-logo-arquivo").click();
});
$("botao-remover-logo-documento").addEventListener("click", () => {
  if (!ehGerenciador()) return;
  if (!confirm("Remover a logo dos documentos? A logo do aplicativo continua como está. Documentos já emitidos no histórico continuam como foram emitidos.")) return;
  const igreja = igrejaAtual();
  preservarLogoAplicativoAtual(igreja);
  igreja.documentoLogo = "";
  documentoLogoAberto = null;
  salvar();
  atualizarTudo();
  atualizarPreviaDocumento(false);
  recado("Logo dos documentos removida. A logo do aplicativo não mudou.");
});
$("botao-remover-imagem-documento").addEventListener("click", () => {
  if (!ehGerenciador()) return;
  if (!confirm("Remover a imagem personalizada deste aparelho? A marca d'água volta a usar a logo dos documentos. Documentos já emitidos continuam como foram emitidos.")) return;
  const igreja = igrejaAtual();
  igreja.documentoImagem = "";
  documentoImagemAberta = null;
  salvar();
  atualizarPreviaDocumento(false);
  recado("Imagem personalizada removida.");
});
function lerPersonalizacaoDocumento() {
  documentoPersonalizacao = personalizacaoDocumento({
    mostrarLogoTopo: $("documento-logo-topo").checked,
    marcaPosicoes: [
      $("documento-marca-central").checked ? "central" : "",
      $("documento-marca-cabecalho").checked ? "cabecalho" : "",
      $("documento-marca-rodape").checked ? "rodape" : ""
    ],
    intensidadeMarca: $("documento-marca-intensidade").value,
    layout: $("documento-layout").value,
    arabesco: $("documento-arabesco").value
  });
  atualizarPreviaDocumento(false);
}
["documento-layout", "documento-arabesco", "documento-logo-topo",
 "documento-marca-central", "documento-marca-cabecalho",
 "documento-marca-rodape"].forEach(id =>
  $(id).addEventListener("change", () => {
    if (ehGerenciador()) lerPersonalizacaoDocumento();
  }));
$("documento-marca-intensidade").addEventListener("input", () => {
  if (ehGerenciador()) lerPersonalizacaoDocumento();
});
$("documento-busca").addEventListener("input", desenharHistoricoDocumentos);
$("lista-documentos").addEventListener("click", ev => {
  if (!ehGerenciador()) return;
  const abrir = ev.target.closest("button[data-documento-abrir]");
  const imprimir = ev.target.closest("button[data-documento-imprimir]");
  const imprimirFolha = ev.target.closest("button[data-documento-imprimir-folha]");
  const baixar = ev.target.closest("button[data-documento-baixar]");
  const excluir = ev.target.closest("button[data-documento-excluir]");
  const botao = abrir || imprimir || imprimirFolha || baixar || excluir;
  if (!botao) return;
  const id = botao.dataset.documentoAbrir || botao.dataset.documentoImprimir
    || botao.dataset.documentoImprimirFolha
    || botao.dataset.documentoBaixar || botao.dataset.documentoExcluir;
  const doc = documentosDaIgreja().find(item => item.id === id);
  if (!doc) return;
  if (abrir) {
    documentoValores = { ...(doc.dados || {}) };
    $("documento-modelo").value = doc.modeloId;
    documentoModeloAtual = "";
    documentoTextoEditado = true;
    documentoPersonalizacao = personalizacaoDocumento(doc);
    documentoLogoAberto = typeof doc.logo === "string" ? doc.logo : "";
    documentoImagemAberta = typeof doc.imagemMarca === "string"
      ? doc.imagemMarca : documentoLogoAberto;
    desenharDocumentos();
    $("documento-texto").value = doc.texto;
    atualizarPreviaDocumento(false);
    $("form-documento").scrollIntoView({ behavior: "smooth", block: "start" });
    recado("Documento aberto na prévia: " + doc.modeloTitulo + ".");
  } else if (imprimir) {
    baixarPdfDocumento(doc);
  } else if (imprimirFolha) {
    imprimirDocumento(doc);
  } else if (baixar) {
    baixarTextoDocumento(doc);
  } else if (excluir) {
    if (!confirm("Excluir do histórico o documento \"" + doc.modeloTitulo
      + (doc.referencia ? " · " + doc.referencia : "") + "\"?")) return;
    estado.documentos = estado.documentos.filter(item => item.id !== doc.id);
    salvar(); desenharHistoricoDocumentos();
    recado("Documento excluído do histórico.");
  }
});

/* ficha de membro */
function desenharFicha() {
  const usuario = usuarioAtual(), igreja = igrejaAtual(), ficha = usuario.ficha || {};
  $("perfil-inicial").textContent = (usuario.nome || "?").trim().charAt(0).toUpperCase();
  $("perfil-nome").textContent = usuario.nome || "";
  $("perfil-detalhe").textContent = [ficha.cargo, usuario.numeroRegistro
    ? "Registro " + usuario.numeroRegistro : "", igreja.nome].filter(Boolean).join(" · ");
  $("ficha-nome").value = usuario.nome || "";
  const campoRegistro = $("ficha-numero-registro");
  if (campoRegistro) {
    campoRegistro.value = usuario.numeroRegistro || "";
    campoRegistro.readOnly = true;
    campoRegistro.disabled = true;
  }
  $("ficha-nascimento").value = ficha.nascimento || "";
  $("ficha-telefone").value = ficha.telefone || "";
  $("ficha-email").value = usuario.email || "";
  $("ficha-endereco").value = ficha.endereco || "";
  $("ficha-congregacao").innerHTML = igreja.unidades.map(u => `<option>${esc(u)}</option>`).join("");
  $("ficha-congregacao").value = ficha.congregacao || igreja.unidades[0];
  $("ficha-batismo").value = ficha.batismo || "";
  $("ficha-cargo").value = ficha.cargo || "";
  $("ficha-ministerio").value = ficha.ministerio || "";
  $("ficha-estado-civil").value = ficha.estadoCivil || "";
  $("ficha-como-conheceu").value = ficha.comoConheceu || "";
}
$("form-ficha").addEventListener("submit", ev => {
  ev.preventDefault();
  const usuario = usuarioAtual();
  /* Salvar a ficha nunca lê, envia nem sobrescreve o número de
     registro: ele é automático do cadastro e travado para todos. */
  usuario.nome = $("ficha-nome").value.trim() || usuario.nome;
  usuario.ficha = {
    nascimento: $("ficha-nascimento").value, telefone: $("ficha-telefone").value.trim(),
    endereco: $("ficha-endereco").value.trim(), congregacao: $("ficha-congregacao").value,
    batismo: $("ficha-batismo").value, cargo: $("ficha-cargo").value.trim(),
    ministerio: $("ficha-ministerio").value.trim(), estadoCivil: $("ficha-estado-civil").value,
    comoConheceu: $("ficha-como-conheceu").value.trim()
  };
  salvar(); atualizarTudo(); recado("Ficha salva. Obrigado!");
  if (MODO_REAL && igrejaAtual() && igrejaAtual().id === igrejaRealId) {
    rpcReal("sinodo_atualizar_meu_nome", { p_nome: usuario.nome }).catch(() => {});
  }
});

/* busca interna */
function itensDeBusca() {
  const igreja = igrejaAtual();
  const itens = [
    { titulo: "Início", texto: "próximo culto aniversário aviso", tela: "inicio" },
    { titulo: "Mural da comunidade", texto: "postagens curtidas comentários", tela: "mural" },
    { titulo: "Avisos e notificações", texto: "avisos recados notificações", tela: "avisos" },
    { titulo: "Cultos e eventos", texto: "cultos eventos agenda horários domingo", tela: "eventos" },
    { titulo: "Pedidos de oração", texto: "oração orar pedido", tela: "oracao" },
    { titulo: "Devocional diário", texto: igreja.devocional.titulo + " " + igreja.devocional.versiculo, tela: "devocional" },
    { titulo: "Podcast da igreja",
      texto: episodiosPublicados(igreja).map(e => e.titulo + " " + (e.descricao || "")).join(" "),
      tela: "podcast" },
    { titulo: "Dízimo e oferta", texto: "pix ofertar dizimar", tela: "dizimo" },
    { titulo: "Minha ficha" + (usuarioAtual() && usuarioAtual().numeroRegistro
        ? " · " + usuarioAtual().numeroRegistro : ""),
      texto: "ficha cadastro aniversário telefone endereço número registro "
        + ((usuarioAtual() && usuarioAtual().numeroRegistro) || ""),
      tela: "ficha" }
  ];
  if (ehGerenciador()) {
    itens.push({ titulo: "Documentos da igreja",
      texto: "certificado batismo membro apresentação criança ata reunião assembleia instrumento nomeação posse carta recomendação transferência declaração ofício convite oficial",
      tela: "documentos" });
    estado.usuarios
      .filter(u => u.igrejaId === igreja.id && ehMembroRegistravel(u))
      .forEach(u => itens.push({
        titulo: "Membro: " + u.nome
          + (u.numeroRegistro ? " · " + u.numeroRegistro : ""),
        texto: [u.nome, u.email, u.numeroRegistro || "",
          "número registro ficha membro"].join(" "),
        tela: "membros" }));
    documentosDaIgreja().forEach(doc =>
      itens.push({ titulo: "Documento: " + doc.modeloTitulo
        + (doc.referencia ? " · " + doc.referencia : ""),
        texto: doc.texto, tela: "documentos" }));
  }
  daIgreja(estado.avisos).forEach(a =>
    itens.push({ titulo: "Aviso: " + a.titulo, texto: a.texto, tela: "avisos" }));
  ordenarCultos(igreja.cultos).forEach(c =>
    itens.push({ titulo: "Culto: " + c.nome,
      texto: [c.nome, DIAS_SEMANA[Number(c.diaSemana)], c.hora, c.unidade,
        c.descricao || ""].join(" "), tela: "eventos" }));
  daIgreja(estado.eventos).filter(e => e.data >= hojeISO()).forEach(e =>
    itens.push({ titulo: "Evento: " + e.titulo, texto: e.descricao + " " + e.unidade, tela: "eventos" }));
  daIgreja(estado.postagens).forEach(p =>
    itens.push({ titulo: "Mural: " + p.nome, texto: p.texto, tela: "mural" }));
  daIgreja(estado.pedidos)
    .filter(p => p.visibilidade !== "particular"
      || p.autorId === usuarioAtual().id || ehPastoral())
    .forEach(p => itens.push({ titulo: "Oração: " + p.nome,
      texto: p.texto, tela: "oracao" }));
  return itens;
}
$("busca-interna").addEventListener("input", () => {
  const termo = $("busca-interna").value.trim();
  const resultados = termo ? buscar(termo, itensDeBusca()).slice(0, 8) : [];
  $("busca-resultados").innerHTML = resultados.map(item =>
    `<li><button type="button" class="busca-item" data-busca-tela="${item.tela}">
      <span class="titulo">${esc(item.titulo)}</span></button></li>`).join("")
    || (termo ? `<li><span class="detalhe">Nada encontrado para “${esc(termo)}”.</span></li>` : "");
});
$("busca-resultados").addEventListener("click", ev => {
  const botao = ev.target.closest("button[data-busca-tela]"); if (!botao) return;
  $("busca-interna").value = ""; $("busca-resultados").innerHTML = "";
  trocarTela(botao.dataset.buscaTela); atualizarTudo();
});

$("form-igreja").addEventListener("submit", ev => {
  ev.preventDefault();
  if (!ehGerenciador()) return;
  const igreja = igrejaAtual();
  igreja.nome = $("igreja-nome").value.trim();
  igreja.aviso = $("igreja-aviso").value.trim();
  /* Cultos e eventos ficam em um lugar só, na tela Cultos e eventos;
     salvar os dados da igreja não mexe nos horários (Junio, 30/12/2026).
     Devocional é publicado na tela Devocional, não aqui. */
  igreja.pix = { chave: $("igreja-pix-chave").value.trim(),
    nome: $("igreja-pix-nome").value.trim(), banco: $("igreja-pix-banco").value.trim() };
  salvar(); atualizarTudo(); recado("Dados da igreja salvos.");
});
$("lista-unidades").addEventListener("change", ev => {
  if (!ehGerenciador()) return;
  const igreja = igrejaAtual();
  const campoEndereco = ev.target.closest("input[data-unidade-endereco]");
  const campoFoto = ev.target.closest("input[data-unidade-foto]");
  if (campoEndereco) {
    const unidade = campoEndereco.dataset.unidadeEndereco;
    igreja.unidadesInfo[unidade] = igreja.unidadesInfo[unidade] || {};
    igreja.unidadesInfo[unidade].endereco = campoEndereco.value.trim();
    salvar(); recado("Endereço de " + unidade + " salvo.");
  }
  if (campoFoto && campoFoto.value.trim()) {
    const unidade = campoFoto.dataset.unidadeFoto;
    igreja.unidadesInfo[unidade] = igreja.unidadesInfo[unidade] || {};
    const deltaMB = Math.max(0, (bytesImagemGuardada(campoFoto.value.trim())
      - bytesImagemGuardada(igreja.unidadesInfo[unidade].foto))
      / (1024 * 1024));
    const limiteFoto = verificarLimiteGratis(igreja, "armazenamentoMB",
      estado, hojeISO(), deltaMB || 0.000001);
    if (!limiteFoto.ok) { recado(limiteFoto.mensagem); return; }
    igreja.unidadesInfo[unidade].foto = campoFoto.value.trim();
    salvar(); recado("Foto de " + unidade + " salva.");
  }
});
$("lista-unidades").addEventListener("change", async ev => {
  const campoArquivo = ev.target.closest("input[data-unidade-foto-arquivo]");
  if (!campoArquivo || !ehGerenciador()) return;
  const arquivo = campoArquivo.files[0];
  const unidade = campoArquivo.dataset.unidadeFotoArquivo;
  campoArquivo.value = "";
  if (!arquivo) return;
  recado("Preparando a foto…");
  const imagem = await lerLogoDocumento(arquivo, { maximo: 900, alvoBytes: 240000 });
  if (!imagem) { recado("Não consegui ler essa foto. Tente outra."); return; }
  const igreja = igrejaAtual();
  igreja.unidadesInfo[unidade] = igreja.unidadesInfo[unidade] || {};
  const anterior = igreja.unidadesInfo[unidade].foto || "";
  const deltaMB = Math.max(0, (bytesImagemGuardada(imagem)
    - bytesImagemGuardada(anterior)) / (1024 * 1024));
  const limiteFoto = verificarLimiteGratis(igreja, "armazenamentoMB",
    estado, hojeISO(), deltaMB || 0.000001);
  if (!limiteFoto.ok) { recado(limiteFoto.mensagem); return; }
  igreja.unidadesInfo[unidade].foto = imagem;
  const guardouAparelho = salvar();
  const guardouBanco = await sincronizarRemoto();
  if (!guardouAparelho && !guardouBanco) {
    igreja.unidadesInfo[unidade].foto = anterior;
    recado("Não consegui guardar essa foto. Tente uma foto menor.");
    return;
  }
  atualizarTudo();
  recado("Foto de " + unidade + " salva."
    + (guardouBanco ? "" : " Vou tentar guardar no banco de novo."));
});
$("igreja-logo-arquivo").addEventListener("change", async () => {
  if (!ehGerenciador()) return;
  const arquivo = $("igreja-logo-arquivo").files[0];
  $("igreja-logo-arquivo").value = "";
  if (arquivo) {
    recado("Preparando a logo do aplicativo…");
    try {
      await guardarLogoAplicativo(arquivo);
    } catch (_) {
      recado("Não consegui carregar essa logo. Tente outra imagem.");
    }
  }
});
$("botao-remover-logo-aplicativo").addEventListener("click", async () => {
  if (!ehGerenciador()) return;
  if (!confirm("Remover a logo do aplicativo? A logo dos documentos continua como está.")) return;
  const igreja = igrejaAtual();
  definirLogoAplicativo(igreja, "");
  salvar();
  atualizarTudo();
  await sincronizarRemoto();
  recado("Logo do aplicativo removida. A logo dos documentos não mudou.");
});
document.querySelectorAll('input[name="igreja-tema"]').forEach(campo => {
  campo.addEventListener("change", () => {
    if (!ehGerenciador() || !campo.checked) return;
    const igreja = igrejaAtual();
    igreja.unidadesInfo = igreja.unidadesInfo || {};
    igreja.unidadesInfo._personalizacao = {
      ...(igreja.unidadesInfo._personalizacao || {}), tema: campo.value };
    aplicarTemaIgreja(igreja);
    salvar();
    recado("Cor do layout salva para toda a igreja.");
  });
});
/* Fichas em PDF (Junio, 29/12/2026), além do CSV: ficha de um membro
   e lista de fichas, geradas no próprio app como os documentos, sem
   depender da janela de imprimir do celular. Só a área Pastoral
   exporta: telefone e endereço nunca saem para quem não é Pastoral. */
function membrosComFicha() {
  const igreja = igrejaAtual();
  return estado.usuarios
    .filter(u => u.igrejaId === igreja.id && ehMembroRegistravel(u))
    .slice().sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}
function montarPaginasFichasCanvas(membros, titulo) {
  const igreja = igrejaAtual();
  const margemX = 110, larguraTexto = FOLHA_LARGURA - margemX * 2;
  const topo = 250, limiteInferior = FOLHA_ALTURA - 130;
  const medidor = document.createElement("canvas").getContext("2d");
  const blocos = membros.map(membro => {
    const linhas = [];
    medidor.font = "bold 40px Georgia, serif";
    quebrarLinhasCanvas(medidor, membro.nome || "Sem nome", larguraTexto)
      .forEach(texto => linhas.push({ texto, fonte: medidor.font,
        cor: "#12294d", altura: 54 }));
    camposFicha(membro, dataBR).slice(1).forEach(([rotulo, valor]) => {
      medidor.font = "30px Georgia, serif";
      quebrarLinhasCanvas(medidor, rotulo + ": " + (valor || "—"), larguraTexto)
        .forEach(texto => linhas.push({ texto, fonte: medidor.font,
          cor: "#1d2430", altura: 44 }));
    });
    return { linhas, altura: linhas.reduce((soma, l) => soma + l.altura, 0) + 46 };
  });
  const paginas = [];
  let tela = null, ctx = null, y = topo;
  const novaPagina = () => {
    tela = document.createElement("canvas");
    tela.width = FOLHA_LARGURA; tela.height = FOLHA_ALTURA;
    ctx = tela.getContext("2d");
    ctx.fillStyle = "#fffdf7"; ctx.fillRect(0, 0, FOLHA_LARGURA, FOLHA_ALTURA);
    retanguloFolha(ctx, 20, "#c9a227", 5);
    retanguloFolha(ctx, 34, "#c9a227", 2);
    ctx.fillStyle = "#12294d"; ctx.textAlign = "center"; ctx.textBaseline = "top";
    ctx.font = "bold 44px Georgia, serif";
    ctx.fillText("SINODO", FOLHA_LARGURA / 2, 70);
    ctx.font = "bold 34px Georgia, serif";
    quebrarLinhasCanvas(ctx, igreja.nome, larguraTexto).slice(0, 1)
      .forEach(texto => ctx.fillText(texto, FOLHA_LARGURA / 2, 132));
    ctx.font = "30px Georgia, serif"; ctx.fillStyle = "#5c6575";
    ctx.fillText(titulo + " · " + dataBR(hojeISO()), FOLHA_LARGURA / 2, 182);
    paginas.push(tela);
    y = topo;
  };
  novaPagina();
  blocos.forEach(bloco => {
    if (y + bloco.altura > limiteInferior && y > topo) novaPagina();
    bloco.linhas.forEach(linha => {
      if (y + linha.altura > limiteInferior && y > topo) novaPagina();
      ctx.save();
      ctx.font = linha.fonte; ctx.fillStyle = linha.cor;
      ctx.textAlign = "left"; ctx.textBaseline = "top";
      ctx.fillText(linha.texto, margemX, y);
      ctx.restore();
      y += linha.altura;
    });
    ctx.save();
    ctx.strokeStyle = "#c9a227"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(margemX, y + 14);
    ctx.lineTo(FOLHA_LARGURA - margemX, y + 14); ctx.stroke();
    ctx.restore();
    y += 46;
  });
  paginas.forEach((pagina, indice) => {
    const contexto = pagina.getContext("2d");
    contexto.fillStyle = "#5c6575"; contexto.textAlign = "center";
    contexto.textBaseline = "top"; contexto.font = "26px Georgia, serif";
    contexto.fillText("Página " + (indice + 1) + " de " + paginas.length,
      FOLHA_LARGURA / 2, FOLHA_ALTURA - 86);
  });
  return paginas;
}
async function baixarPdfFichas(membros, titulo, nomeArquivo) {
  if (!ehGerenciador()) return;
  if (!membros.length) { recado("Nenhuma ficha para exportar."); return; }
  try {
    recado("Gerando o PDF das fichas...");
    const paginas = montarPaginasFichasCanvas(membros, titulo);
    const jpegs = [];
    for (const pagina of paginas) jpegs.push(await canvasParaJpeg(pagina));
    const blob = montarPdfImagens(jpegs);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = nomeArquivo;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    recado(membros.length === 1 ? "Ficha em PDF baixada."
      : "Fichas em PDF baixadas.");
  } catch (_) {
    recado("Não consegui gerar o PDF neste aparelho. Tente o CSV.");
  }
}
const campoBuscaMembros = $("busca-membros");
if (campoBuscaMembros) campoBuscaMembros.addEventListener("input",
  () => { if (ehGerenciador()) desenharListaMembros(); });
$("lista-membros").addEventListener("click", ev => {
  if (!ehGerenciador()) return;
  const botao = ev.target.closest("button[data-ficha-pdf]"); if (!botao) return;
  const membro = membrosComFicha().find(u => u.id === botao.dataset.fichaPdf);
  if (!membro) return;
  const arquivo = "sinodo-ficha-" + semAcento(membro.nome)
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + ".pdf";
  baixarPdfFichas([membro], "Ficha de membro", arquivo);
});
$("botao-exportar-fichas-pdf").addEventListener("click", () => {
  if (!ehGerenciador()) return;
  baixarPdfFichas(membrosComFicha(), "Fichas de membros",
    "sinodo-fichas-membros.pdf");
});
$("botao-exportar-fichas").addEventListener("click", () => {
  if (!ehGerenciador()) return;
  const igreja = igrejaAtual();
  const linhas = [["Nome", "Número de registro", "E-mail", "Acessos", "Nascimento", "Telefone", "Endereço",
    "Congregação", "Batismo", "Cargo", "Ministério", "Estado civil", "Como conheceu"]];
  estado.usuarios.filter(u => u.igrejaId === igreja.id && ehMembroRegistravel(u))
    .forEach(u => { const f = u.ficha || {};
      linhas.push([u.nome, u.numeroRegistro || "", u.email, rotuloPermissoes(u), f.nascimento ? dataBR(f.nascimento) : "",
        f.telefone || "", f.endereco || "", f.congregacao || "", f.batismo || "",
        f.cargo || "", f.ministerio || "", f.estadoCivil || "", f.comoConheceu || ""]); });
  const blob = new Blob(["\ufeff" + linhas.map(l => l.map(escaparCSV).join(";")).join("\r\n")],
    { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = "sinodo-fichas-membros.csv"; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  recado("Fichas exportadas.");
});
function ajustarEditarSuporte(selectSuporte, selectPastoral) {
  if (!selectSuporte || !selectPastoral) return;
  const opcao = selectSuporte.querySelector('option[value="editar"]');
  if (opcao) opcao.disabled = selectPastoral.value !== "gerenciador";
  if (selectSuporte.value === "editar"
      && selectPastoral.value !== "gerenciador") {
    selectSuporte.value = "lancar";
  }
}
function lerPermissoesFormulario() {
  return { membro: $("usuario-membro").checked,
    suporte: $("usuario-suporte").value || null,
    pastoral: $("usuario-pastoral").value || null };
}
$("lista-usuarios").addEventListener("change", ev => {
  if (!ehGerenciador()) return;
  const selectPastoral = ev.target.closest("select[data-acesso-pastoral]");
  if (!selectPastoral) return;
  const id = selectPastoral.dataset.acessoPastoral;
  ajustarEditarSuporte(
    document.querySelector(`select[data-acesso-suporte="${id}"]`),
    selectPastoral);
});
function abrirRedefinirSenhaPastoral(usuarioId) {
  if (!ehGerenciador()) return;
  const igreja = igrejaAtual();
  const pessoa = estado.usuarios.find(u => u.id === usuarioId
    && u.igrejaId === igreja.id);
  if (!pessoa) return;
  if (permissoesUsuario(pessoa).pastoral === "principal"
      && pessoa.id !== usuarioAtual().id) return;
  $("redefinir-usuario-id").value = pessoa.id;
  $("redefinir-quem").textContent = "Redefinir a senha de " + pessoa.nome
    + " (" + pessoa.email + " · " + rotuloPermissoes(pessoa) + "). "
    + "A senha atual não é mostrada.";
  $("redefinir-nova-senha").value = "";
  $("redefinir-erro").hidden = true;
  $("form-redefinir-senha-pastoral").hidden = false;
  $("form-redefinir-senha-pastoral").scrollIntoView(
    { behavior: "smooth", block: "center" });
  $("redefinir-nova-senha").focus();
}
$("lista-usuarios").addEventListener("click", ev => {
  if (!ehGerenciador()) return;
  const redefinir = ev.target.closest("button[data-redefinir-senha]");
  if (redefinir) { abrirRedefinirSenhaPastoral(redefinir.dataset.redefinirSenha); return; }
  const salvarAcessos = ev.target.closest("button[data-salvar-acessos]");
  if (salvarAcessos) {
    const id = salvarAcessos.dataset.salvarAcessos;
    const pessoa = estado.usuarios.find(u => u.id === id);
    if (!pessoa || pessoa.id === usuarioAtual().id
        || permissoesUsuario(pessoa).pastoral === "principal") return;
    const permissoes = {
      membro: document.querySelector(`input[data-acesso-membro="${id}"]`).checked,
      suporte: document.querySelector(`select[data-acesso-suporte="${id}"]`).value || null,
      pastoral: document.querySelector(`select[data-acesso-pastoral="${id}"]`).value || null
    };
    if (!permissoes.membro && !permissoes.suporte && !permissoes.pastoral) {
      recado("Escolha pelo menos um acesso para " + pessoa.nome + ".");
      return;
    }
    if (permissoes.suporte === "editar"
        && permissoes.pastoral !== "gerenciador") {
      recado("Editar e excluir o caixa é só para gerenciador. "
        + "Membro com Suporte só vê ou lança e vê.");
      return;
    }
    aplicarPermissoes(pessoa, permissoes);
    atribuirNumeroRegistro(pessoa, estado.usuarios, hojeISO());
    salvar(); atualizarTudo();
    recado("Acessos de " + pessoa.nome + " atualizados: "
      + rotuloPermissoes(pessoa) + "."
      + (pessoa.numeroRegistro
        ? " Número de registro: " + pessoa.numeroRegistro + "." : ""));
    if (MODO_REAL && igrejaAtual() && igrejaAtual().id === igrejaRealId) {
      rpcReal("sinodo_conceder_permissoes", { p_igreja: igrejaRealId,
        p_email: pessoa.email, p_nome: pessoa.nome,
        p_membro: permissoes.membro, p_suporte_papel: permissoes.suporte,
        p_pastoral_nivel: permissoes.pastoral })
        .then(() => carregarDadosReais("administrativo"))
        .then(usuarioReal => { estado.sessaoUsuarioId = usuarioReal.id;
          salvar(); atualizarTudo(); })
        .catch(() => recado("Não consegui guardar os acessos no banco agora."));
    }
    return;
  }
  const botao = ev.target.closest("button[data-remover]"); if (!botao) return;
  const pessoa = estado.usuarios.find(u => u.id === botao.dataset.remover);
  if (pessoa && pessoa.id !== usuarioAtual().id
      && permissoesUsuario(pessoa).pastoral !== "principal"
      && confirm("Retirar todos os acessos de " + pessoa.nome + " ao SINODO?")) {
    estado.usuarios = estado.usuarios.filter(u => u.id !== pessoa.id);
    salvar(); atualizarTudo(); recado("Acesso retirado.");
    if (MODO_REAL && igrejaAtual() && igrejaAtual().id === igrejaRealId) {
      rpcReal("sinodo_conceder_permissoes", { p_igreja: igrejaRealId,
        p_email: pessoa.email, p_nome: pessoa.nome, p_membro: false,
        p_suporte_papel: null, p_pastoral_nivel: null }).catch(() =>
          recado("Não consegui retirar o acesso no banco agora."));
    }
  }
});
$("lista-pedidos-senha").addEventListener("click", ev => {
  if (!ehGerenciador()) return;
  const redefinir = ev.target.closest("button[data-pedido-senha-redefinir]");
  const atendido = ev.target.closest("button[data-pedido-senha-atendido]");
  if (redefinir) {
    abrirRedefinirSenhaPastoral(redefinir.dataset.pedidoSenhaRedefinir);
  } else if (atendido) {
    const pedido = (estado.pedidosSenha || [])
      .find(item => item.id === atendido.dataset.pedidoSenhaAtendido);
    if (pedido) { pedido.status = "atendido"; salvar(); atualizarTudo(); }
  }
});
$("cancelar-redefinir-senha").addEventListener("click", () => {
  $("form-redefinir-senha-pastoral").hidden = true;
  $("redefinir-nova-senha").value = "";
});
$("form-redefinir-senha-pastoral").addEventListener("submit", ev => {
  ev.preventDefault();
  if (!ehGerenciador()) return;
  const pessoaAlvo = estado.usuarios.find(u =>
    u.id === $("redefinir-usuario-id").value);
  if (pessoaAlvo
      && permissoesUsuario(pessoaAlvo).pastoral === "principal"
      && pessoaAlvo.id !== usuarioAtual().id) return;
  if (MODO_REAL && igrejaAtual() && igrejaAtual().id === igrejaRealId) {
    const pessoaReal = estado.usuarios.find(u =>
      u.id === $("redefinir-usuario-id").value);
    if (!pessoaReal) return;
    (async () => {
      try {
        await authRealRecuperar(pessoaReal.email);
        (estado.pedidosSenha || []).forEach(pedido => {
          if (pedido.usuarioId === pessoaReal.id) pedido.status = "atendido";
        });
        salvar();
        $("form-redefinir-senha-pastoral").hidden = true;
        atualizarTudo();
        recado("Link de redefinição enviado para o e-mail de " + pessoaReal.nome + ".");
      } catch (_) {
        $("redefinir-erro").textContent =
          "Não consegui enviar o link agora. Confira a internet e tente de novo.";
        $("redefinir-erro").hidden = false;
      }
    })();
    return;
  }
  const igreja = igrejaAtual();
  const pessoa = estado.usuarios.find(u =>
    u.id === $("redefinir-usuario-id").value && u.igrejaId === igreja.id);
  if (!pessoa || !redefinirSenhaUsuario(pessoa, $("redefinir-nova-senha").value)) {
    $("redefinir-erro").textContent =
      "Escolha a pessoa e informe uma senha nova com pelo menos 6 caracteres.";
    $("redefinir-erro").hidden = false;
    return;
  }
  (estado.pedidosSenha || []).forEach(pedido => {
    if (pedido.usuarioId === pessoa.id) pedido.status = "atendido";
  });
  salvar();
  $("form-redefinir-senha-pastoral").hidden = true;
  $("redefinir-nova-senha").value = "";
  atualizarTudo();
  recado("Senha de " + pessoa.nome + " redefinida. Entregue a senha nova só para a pessoa.");
});
$("form-usuario").addEventListener("submit", ev => {
  ev.preventDefault();
  if (!ehGerenciador()) return;
  const igreja = igrejaAtual();
  const permissoes = lerPermissoesFormulario();
  if (!permissoes.membro && !permissoes.suporte && !permissoes.pastoral) {
    $("usuario-erro").textContent =
      "Escolha pelo menos um acesso: Membro, Suporte ou Pastoral.";
    $("usuario-erro").hidden = false; return;
  }
  if (permissoes.suporte === "editar"
      && permissoes.pastoral !== "gerenciador") {
    $("usuario-erro").textContent =
      "Editar e excluir o caixa é só para gerenciador. "
      + "Membro com Suporte só vê ou lança e vê.";
    $("usuario-erro").hidden = false; return;
  }
  const limiteUsuarios = verificarLimiteGratis(igreja, "usuarios",
    estado, hojeISO());
  if (!limiteUsuarios.ok) {
    $("usuario-erro").textContent = limiteUsuarios.mensagem;
    $("usuario-erro").hidden = false; return;
  }
  if (MODO_REAL && igreja && igreja.id === igrejaRealId) {
    const emailReal = $("usuario-email").value.trim().toLowerCase();
    const nomeReal = $("usuario-nome").value.trim();
    const senhaReal = $("usuario-senha").value;
    if (estado.usuarios.some(u => u.igrejaId === igreja.id
        && u.email.toLowerCase() === emailReal)) {
      $("usuario-erro").textContent = "Já existe acesso com este e-mail.";
      $("usuario-erro").hidden = false; return;
    }
    (async () => {
      try {
        await authRealCadastrar(emailReal, senhaReal, nomeReal).catch(() => {});
        const numero = await rpcReal("sinodo_conceder_permissoes", {
          p_igreja: igrejaRealId, p_email: emailReal, p_nome: nomeReal,
          p_membro: permissoes.membro,
          p_suporte_papel: permissoes.suporte,
          p_pastoral_nivel: permissoes.pastoral });
        const usuarioReal = await carregarDadosReais("administrativo");
        estado.sessaoUsuarioId = usuarioReal.id;
        $("usuario-erro").hidden = true; ev.target.reset();
        $("usuario-membro").checked = true;
        ajustarEditarSuporte($("usuario-suporte"), $("usuario-pastoral"));
        salvar(); atualizarTudo();
        const aviso20 = avisoAoCadastrarUsuario(igreja, estado);
        recado("Pessoa autorizada."
          + (numero ? " Número de registro: " + numero + "." : "")
          + " Entregue o e-mail e a senha inicial a ela."
          + (aviso20 ? " " + aviso20 : ""));
      } catch (_) {
        $("usuario-erro").textContent =
          "Não consegui autorizar no banco agora. Confira e-mail, senha inicial "
          + "e internet, e tente de novo.";
        $("usuario-erro").hidden = false;
      }
    })();
    return;
  }
  const email = $("usuario-email").value.trim().toLowerCase();
  if (estado.usuarios.some(u => u.email.toLowerCase() === email)) {
    $("usuario-erro").textContent = "Já existe acesso com este e-mail.";
    $("usuario-erro").hidden = false; return;
  }
  const novaPessoa = { id: uid(), igrejaId: igreja.id,
    nome: $("usuario-nome").value.trim(), email,
    senha: $("usuario-senha").value, ficha: {}, cadastroEm: hojeISO() };
  aplicarPermissoes(novaPessoa, permissoes);
  atribuirNumeroRegistro(novaPessoa, estado.usuarios, hojeISO());
  estado.usuarios.push(novaPessoa);
  $("usuario-erro").hidden = true; ev.target.reset();
  $("usuario-membro").checked = true;
  ajustarEditarSuporte($("usuario-suporte"), $("usuario-pastoral"));
  salvar(); atualizarTudo();
  const aviso20Local = avisoAoCadastrarUsuario(igreja, estado);
  recado("Pessoa autorizada."
    + (novaPessoa.numeroRegistro
      ? " Número de registro: " + novaPessoa.numeroRegistro + "." : "")
    + " Entregue o e-mail e a senha inicial a ela."
    + (aviso20Local ? " " + aviso20Local : ""));
});
$("usuario-pastoral").addEventListener("change", () =>
  ajustarEditarSuporte($("usuario-suporte"), $("usuario-pastoral")));
ajustarEditarSuporte($("usuario-suporte"), $("usuario-pastoral"));
$("form-unidade").addEventListener("submit", ev => {
  ev.preventDefault();
  if (!ehGerenciador()) return;
  const igreja = igrejaAtual(), nome = $("unidade-nome").value.trim();
  if (!nome || igreja.unidades.includes(nome)) return;
  const limiteUnidades = verificarLimiteGratis(igreja, "unidades",
    estado, hojeISO());
  if (!limiteUnidades.ok) { recado(limiteUnidades.mensagem); return; }
  igreja.unidades.push(nome); ev.target.reset(); salvar(); atualizarTudo();
  recado("Unidade adicionada.");
});
$("lista-unidades").addEventListener("click", ev => {
  if (!ehGerenciador()) return;
  const botao = ev.target.closest("button[data-unidade]"); if (!botao) return;
  const igreja = igrejaAtual();
  if (confirm("Remover a unidade " + botao.dataset.unidade + "? Lançamentos antigos continuam no histórico.")) {
    igreja.unidades = igreja.unidades.filter(u => u !== botao.dataset.unidade);
    salvar(); atualizarTudo();
  }
});
$("botao-carregar-exemplos").addEventListener("click", () => {
  if (!ehGerenciador()) return;
  const igreja = igrejaAtual();
  if (!String(igreja.id || "").startsWith("igreja-exemplo")) return;
  const novos = exemplos().map(l => ({ ...l, id: uid() + Math.random().toString(36).slice(2, 6), igrejaId: igreja.id }));
  estado.lancamentos.push(...novos); salvar(); atualizarTudo();
  recado("Exemplos carregados, marcados como EXEMPLO.");
});
$("botao-remover-exemplos").addEventListener("click", () => {
  if (!ehGerenciador()) return;
  const igreja = igrejaAtual();
  if (!String(igreja.id || "").startsWith("igreja-exemplo")) return;
  if (!confirm("Remover todos os lançamentos de exemplo desta igreja?")) return;
  estado.lancamentos = estado.lancamentos.filter(l => !(l.igrejaId === igreja.id && l.exemplo));
  salvar(); atualizarTudo(); recado("Exemplos removidos.");
});

/* ---------- Desenvolvedor: Angel, K. (separada das áreas da igreja) ----------
   Junio informa que determinada igreja pagou o plano e pode bloquear ou
   liberar o acesso dos usuários daquela igreja (29/12/2026). Neste teste
   a entrada pede a senha de teste de Desenvolvedor: Angel, K., que não aparece na tela, e os
   dados ficam só neste aparelho: a ligação real entre aparelhos e a
   cobrança entram depois (porta em areaDono no config.js). Nenhum
   pagamento real é cobrado aqui. */
const SENHA_DONO_TESTE = "epistolas53";
/* Junio, 30/12/2026: na tela do desenvolvedor só aparece a senha;
   o e-mail da conta real fica interno, sem campo nem texto visível. */
const EMAIL_DONO_REAL = "batistabaluarte@gmail.com";
let donoAutenticado = false;
let donoMarcandoPagoId = null;
let donoGratisAtivo = false;
let donoGratisOriginal = null;
let donoPodcastExcecaoOriginal = null;
let donoPodcastEditada = false;

$("botao-area-dono").addEventListener("click", () => {
  const form = $("form-dono-senha");
  form.hidden = !form.hidden;
  if (!form.hidden) { $("dono-senha").value = ""; $("dono-senha-erro").hidden = true; $("dono-senha").focus(); }
});
$("form-dono-senha").addEventListener("submit", ev => {
  ev.preventDefault();
  if (MODO_REAL) {
    (async () => {
      try {
        await authRealEntrar(EMAIL_DONO_REAL,
          $("dono-senha").value);
        const ehDono = await rpcReal("sinodo_eh_dono", {});
        if (!ehDono) throw new Error("sem acesso");
        donoReal = true; donoAutenticado = true;
        await carregarDonoReal();
        $("form-dono-senha").hidden = true;
        mostrarDono();
      } catch (_) {
        guardarAuthReal(null); donoReal = false;
        $("dono-senha-erro").textContent =
          "Senha de Desenvolvedor: Angel, K. inválida. Tente novamente.";
        $("dono-senha-erro").hidden = false;
      }
    })();
    return;
  }
  if ($("dono-senha").value !== SENHA_DONO_TESTE) {
    $("dono-senha-erro").textContent = "Senha de Desenvolvedor: Angel, K. inválida. Tente novamente.";
    $("dono-senha-erro").hidden = false;
    return;
  }
  donoAutenticado = true;
  $("form-dono-senha").hidden = true;
  mostrarDono();
});
$("botao-sair-dono").addEventListener("click", () => {
  donoAutenticado = false;
  mostrarAcesso();
  if (MODO_REAL && donoReal) {
    apiReal("/auth/v1/logout", { method: "POST" }).catch(() => {});
    guardarAuthReal(null); donoReal = false; snapshotDono = null;
  }
});
function mostrarDono() {
  if (!donoAutenticado) { mostrarAcesso(); return; }
  $("tela-acesso").hidden = true; $("app").hidden = true; $("tela-dono").hidden = false;
  desenharDono();
}
function rotuloSituacao(situacao) {
  return { "grátis": "Grátis", "em dia": "Em dia", "vencendo": "Vencendo",
           "atrasado": "Atrasado", "bloqueado": "Bloqueado" }[situacao] || situacao;
}
function detalheGratisDono(igreja, hoje) {
  return rotuloPlano(igreja)
    + " (Suporte, Pastoral e Membro) · uso: "
    + resumoUsoGratis(igreja, estado, hoje)
    + " · converter em Marcar pago para o Plano completo mensal ou anual";
}
function desenharContatosDono() {
  const contatos = (Array.isArray(estado.contatosDesenvolvedor)
    ? estado.contatosDesenvolvedor : []).slice().reverse();
  $("dono-contatos-bloco").hidden = !contatos.length;
  const novos = contatos.filter(c => !c.status || c.status === "novo").length;
  $("dono-contatos-titulo").textContent = "Pedidos de contato (" + contatos.length + ")"
    + (novos ? " · 🔔 " + novos + " novo" + (novos === 1 ? "" : "s") : "");
  $("dono-contatos-notificacao").textContent = novos
    ? "🔔 " + novos + (novos === 1 ? " novo pedido de contato aguardando você."
      : " novos pedidos de contato aguardando você.")
    : "Nenhum pedido novo aguardando.";
  const rotuloStatus = { novo: "NOVO PEDIDO", visto: "VISTO", atendido: "ATENDIDO" };
  $("lista-dono-contatos").innerHTML = contatos.map(contato => {
    const status = contato.status || "novo";
    return `<li><div class="info">
      <div class="titulo">${esc(contato.nome)} — ${esc(contato.igreja)}
        <span class="etiqueta">${rotuloStatus[status] || esc(status)}</span></div>
      <div class="detalhe">Telefone: ${esc(contato.telefone || "")} · E-mail: ${esc(contato.email || contato.emailResposta || "")}
        · Cargo na igreja: ${esc(contato.cargo || "")}
        ${contato.data ? " · em " + dataBR(contato.data) : ""}<br>
        Motivo ou mensagem: ${esc(contato.mensagem)}</div>
      </div>
      <div class="item-acoes">
        ${status === "novo" ? `<button type="button" data-contato-visto="${contato.id}">Marcar como visto</button>` : ""}
        ${status !== "atendido" ? `<button type="button" data-contato-atendido="${contato.id}">Marcar como atendido</button>` : ""}
        <button type="button" class="perigo" data-contato-excluir="${contato.id}">Excluir</button>
      </div></li>`;
  }).join("");
}
function desenharSenhaDono() {
  const pedidos = (estado.pedidosSenha || [])
    .filter(pedido => pedido.status !== "atendido").slice().reverse();
  $("lista-dono-pedidos-senha").innerHTML = pedidos.map(pedido => {
    const pessoaPedido = estado.usuarios.find(u => u.id === pedido.usuarioId);
    const nivelPedido = pedido.pastoralNivel
      || (pessoaPedido ? permissoesUsuario(pessoaPedido).pastoral : null);
    return `<li>
    <div class="info"><div class="titulo">${esc(pedido.nome)}
      <span class="etiqueta">PEDIDO DE SENHA</span></div>
    <div class="detalhe">${esc(pedido.email)} · ${esc(TIPOS[pedido.tipo] || "")}
      ${pedido.igrejaNome ? " · " + esc(pedido.igrejaNome) : ""}
      ${pedido.data ? " · em " + dataBR(pedido.data) : ""}
      ${nivelPedido !== "principal"
        ? "<br>O gerenciador da Pastoral redefine esta senha." : ""}</div></div>
    <div class="item-acoes">
      ${nivelPedido === "principal"
        ? `<button type="button" data-dono-pedido-senha="${pedido.usuarioId}">Redefinir senha do pastor</button>` : ""}
      <button type="button" data-dono-pedido-senha-atendido="${pedido.id}">Marcar atendido</button>
    </div></li>`;
  }).join("");
  $("dono-pedidos-senha-vazio").hidden = pedidos.length > 0;
  const pastores = estado.usuarios
    .filter(u => permissoesUsuario(u).pastoral === "principal")
    .slice().sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const selecionado = $("dono-redefinir-pastor").value;
  $("dono-redefinir-pastor").innerHTML = pastores.map(pastor => {
    const igreja = estado.igrejas.find(i => i.id === pastor.igrejaId);
    return `<option value="${pastor.id}">${esc(pastor.nome)} · ${esc(pastor.email)}`
      + `${igreja ? " · " + esc(igreja.nome) : ""}</option>`;
  }).join("");
  if (pastores.some(pastor => pastor.id === selecionado)) {
    $("dono-redefinir-pastor").value = selecionado;
  }
}
function desenharDono() {
  if (!donoAutenticado) return;
  atualizarBlocoPodcastDono();
  const hoje = hojeISO();
  const situacoes = estado.igrejas.map(i => situacaoPlano(i, hoje));
  $("dono-total-igrejas").textContent = estado.igrejas.length;
  $("dono-total-em-dia").textContent =
    situacoes.filter(s => s === "em dia" || s === "vencendo"
      || s === "grátis").length;
  desenharContatosDono();
  desenharSenhaDono();
  $("dono-total-bloqueadas").textContent =
    situacoes.filter(s => s === "atrasado" || s === "bloqueado").length;
  const busca = semAcento($("dono-busca").value.trim());
  const filtro = $("dono-filtro-situacao").value;
  const lista = estado.igrejas.filter(igreja => {
    if (busca && !semAcento(igreja.nome).includes(busca)) return false;
    const situacaoFiltro = situacaoPlano(igreja, hoje);
    if (filtro && situacaoFiltro !== filtro) return false;
    return true;
  });
  $("dono-lista-vazia").hidden = lista.length > 0;
  $("lista-dono-igrejas").innerHTML = lista.map(igreja => {
    const situacao = situacaoPlano(igreja, hoje);
    const pessoas = estado.usuarios.filter(u => u.igrejaId === igreja.id);
    const conta = area => pessoas
      .filter(u => areasDoUsuario(u).includes(area)).length;
    const detalhePlano = igreja.planoGratis
      ? detalheGratisDono(igreja, hoje)
      : igreja.plano
        ? rotuloPlano(igreja)
          + " (Suporte, Pastoral e Membro)"
          + (igreja.planoValor != null ? " · " + fmt(igreja.planoValor) : " · valor não informado")
          + (igreja.planoPagamentoEm ? " · pago em " + dataBR(igreja.planoPagamentoEm) : " · pagamento não informado")
          + (igreja.planoAte ? " · vencimento em " + dataBR(igreja.planoAte) : " · sem vencimento")
          + " · " + textoUsoPodcast(igreja, estado, hoje)
        : "Sem plano cadastrado";
    return `<li><div class="info">
      <div class="titulo">${esc(igreja.nome)}
        <span class="etiqueta situacao-${situacao.replace(/ /g, "-")}">${rotuloSituacao(situacao)}</span>
        ${igreja.exemplo ? '<span class="etiqueta">EXEMPLO</span>' : ""}</div>
      <div class="detalhe">${esc(detalhePlano)}<br>
        Usuários: ${conta("financeiro")} Suporte · ${conta("administrativo")} Pastoral · ${conta("membro")} Membro</div>
      </div>
      <div class="item-acoes">
        <button type="button" data-dono-pago="${igreja.id}">Marcar pago</button>
        <button type="button" data-dono-editar="${igreja.id}">Editar</button>
        ${situacao === "bloqueado"
          ? `<button type="button" data-dono-liberar="${igreja.id}">Liberar acesso</button>`
          : `<button type="button" class="perigo" data-dono-bloquear="${igreja.id}">Bloquear acesso</button>`}
      </div></li>`;
  }).join("");
}
$("dono-busca").addEventListener("input", desenharDono);
$("dono-filtro-situacao").addEventListener("change", desenharDono);

const CAMPOS_LIMITE_GRATIS = { usuarios: "dono-gratis-usuarios",
  lancamentosMes: "dono-gratis-lancamentos",
  documentosMes: "dono-gratis-documentos",
  unidades: "dono-gratis-unidades",
  podcastEpisodios: "dono-gratis-podcast",
  armazenamentoMB: "dono-gratis-armazenamento" };
function limitesGratisFormDono() {
  const limites = {};
  Object.entries(CAMPOS_LIMITE_GRATIS).forEach(([chave, id]) => {
    limites[chave] = Number($(id).value);
  });
  return limites;
}
function preencherLimitesGratisFormDono(limites) {
  const normalizados = normalizarLimitesGratis(limites);
  Object.entries(CAMPOS_LIMITE_GRATIS).forEach(([chave, id]) => {
    $(id).value = normalizados[chave];
  });
}
function atualizarNotaGratisDono() {
  if (!donoGratisAtivo) return;
  const limites = normalizarLimitesGratis(limitesGratisFormDono());
  $("dono-gratis-nota").textContent =
    "Plano Grátis completo selecionado: Suporte, Pastoral e Membro até "
    + limites.usuarios + " usuários, " + limites.unidades + " unidades, "
    + limites.lancamentosMes + " lançamentos/mês, "
    + limites.documentosMes + " documentos/mês, "
    + limites.podcastEpisodios + " episódios guardados e "
    + limites.armazenamentoMB + " MB de fotos e comprovantes. "
    + "Mudar os números é exceção manual só desta igreja. "
    + "No Plano completo, congregações, lançamentos, documentos e "
    + "armazenamento geral são sem limite; episódios guardados vão "
    + "25 em todas as faixas, com link/YouTube ilimitado. A partir "
    + "de 5 guardados, a Pastoral é avisada para converter os "
    + "antigos para link do YouTube.";
}
function basePodcastFormDono() {
  const usuarios = usuariosFormDono();
  const faixa = faixaPlanoCompleto(usuarios);
  if (faixa && faixa.podcastEpisodios) return faixa.podcastEpisodios;
  return usuarios > 5010
    ? FAIXAS_PLANO_COMPLETO[FAIXAS_PLANO_COMPLETO.length - 1].podcastEpisodios
    : FAIXAS_PLANO_COMPLETO[0].podcastEpisodios;
}
function atualizarBlocoPodcastDono() {
  const bloco = $("dono-podcast-bloco");
  if (!bloco) return;
  const completo = !donoGratisAtivo
    && $("dono-igreja-plano-tipo").value === "completo";
  bloco.hidden = !completo;
  if (!completo) return;
  const base = basePodcastFormDono();
  if (!donoPodcastEditada) {
    $("dono-podcast-excecao").value =
      Math.max(base, donoPodcastExcecaoOriginal || 0);
  }
  const valor = Number($("dono-podcast-excecao").value);
  $("dono-podcast-nota").textContent =
    "Faixa atual: " + formatarNumeroLimite(base)
    + " episódios guardados. "
    + (Number.isInteger(valor) && valor > base
      ? "Exceção manual desta igreja: " + formatarNumeroLimite(valor)
        + " episódios guardados, preservada ao marcar pago e ao editar. "
      : "Sem exceção: vale o limite de 25 do completo. "
        + "Para conceder exceção, aumente o número. ")
    + "Por link/YouTube, ilimitado.";
}
function aplicarModoGratisDono(ativo, opcoes) {
  const dados = opcoes || {};
  donoGratisAtivo = !!ativo && !donoMarcandoPagoId;
  const botao = $("dono-form-gratis");
  botao.hidden = !!donoMarcandoPagoId;
  botao.setAttribute("aria-pressed", donoGratisAtivo ? "true" : "false");
  botao.classList.toggle("selecionado", donoGratisAtivo);
  botao.textContent = donoGratisAtivo ? "Grátis selecionado" : "Plano Grátis";
  $("dono-gratis-bloco").hidden = !donoGratisAtivo;
  ["dono-igreja-plano", "dono-igreja-usuarios", "dono-igreja-valor",
   "dono-igreja-pagamento", "dono-igreja-vencimento"].forEach(id => {
    $(id).disabled = donoGratisAtivo;
  });
  if (donoGratisAtivo) {
    $("dono-igreja-plano-tipo").value = "gratis";
    $("dono-igreja-valor").value = "";
    $("dono-igreja-pagamento").value = "";
    $("dono-igreja-vencimento").value = "";
    preencherLimitesGratisFormDono(dados.limites || LIMITES_GRATIS);
    atualizarNotaGratisDono();
  } else if ($("dono-igreja-plano-tipo").value === "gratis") {
    $("dono-igreja-plano-tipo").value = "completo";
  }
  atualizarNotaFaixaDono();
  atualizarBlocoPodcastDono();
  const id = $("dono-igreja-id").value;
  if (!donoMarcandoPagoId) {
    $("dono-form-salvar").textContent = donoGratisAtivo
      ? (id ? "Salvar Plano Grátis" : "Cadastrar igreja no grátis")
      : (id ? "Salvar alterações" : "Cadastrar igreja");
  }
}
function usuariosFormDono() {
  const total = Number($("dono-igreja-usuarios").value);
  return Number.isInteger(total) && total > 0 ? total : null;
}
function atualizarNotaFaixaDono() {
  const nota = $("dono-faixa-nota");
  if (!nota) return;
  atualizarBlocoPodcastDono();
  if (donoGratisAtivo) {
    nota.textContent = "Plano Grátis selecionado: completo até 30 usuários, "
      + "com os limites abaixo.";
    return;
  }
  if ($("dono-igreja-plano-tipo").value !== "completo") {
    nota.textContent = "";
    return;
  }
  const usuarios = usuariosFormDono();
  const faixa = faixaPlanoCompleto(usuarios);
  if (!usuarios) {
    nota.textContent = "Informe quantos usuários com acesso a igreja tem "
      + "para ver a faixa do Plano completo.";
  } else if (!faixa) {
    nota.textContent = "Até 30 usuários cabe no Plano Grátis. No Plano "
      + "completo, a primeira faixa é 31 a 70 usuários: R$ 50,00/mês.";
  } else if (faixa.orcamento) {
    nota.textContent = "Informe o valor manual no campo Valor. "
      + "Episódios guardados: 25, salvo exceção manual abaixo.";
  } else {
    const periodo = $("dono-igreja-plano").value === "anual" ? "anual" : "mensal";
    nota.textContent = "Faixa de " + faixa.rotulo + " usuários com acesso: "
      + "valor sugerido " + fmt(valorSugeridoCompleto(usuarios, periodo))
      + (periodo === "anual" ? "/ano (pague 10 meses, ganhe 2). " : "/mês. ")
      + "Episódios guardados no completo: "
      + formatarNumeroLimite(faixa.podcastEpisodios)
      + " (link/YouTube ilimitado). Pode ajustar o valor antes de salvar.";
  }
}
/* Valor sugerido pela faixa e período; editável. Fora da tabela
   pública, o campo limpa para o valor manual do desenvolvedor. */
function atualizarValorPlanoDono() {
  if (!donoGratisAtivo
      && $("dono-igreja-plano-tipo").value === "completo") {
    const usuarios = usuariosFormDono();
    const faixa = faixaPlanoCompleto(usuarios);
    const periodo = $("dono-igreja-plano").value === "anual" ? "anual" : "mensal";
    if (faixa && faixa.valor != null) {
      $("dono-igreja-valor").value = valorSugeridoCompleto(usuarios, periodo);
    } else if (faixa && faixa.orcamento) {
      $("dono-igreja-valor").value = "";
    } else if (usuarios && usuarios <= 30) {
      $("dono-igreja-valor").value = periodo === "anual" ? 500 : 50;
    }
  }
  atualizarNotaFaixaDono();
}
function limparFormDono() {
  donoMarcandoPagoId = null;
  donoGratisOriginal = null;
  donoPodcastExcecaoOriginal = null;
  donoPodcastEditada = false;
  $("form-dono-igreja").reset();
  preencherLimitesGratisFormDono(LIMITES_GRATIS);
  $("dono-igreja-id").value = "";
  $("dono-igreja-plano-tipo").value = "completo";
  document.querySelector(
    '#dono-igreja-plano-tipo option[value="gratis"]').disabled = false;
  $("dono-igreja-plano").value = "mensal";
  $("dono-igreja-usuarios").value = 31;
  atualizarValorPlanoDono();
  $("dono-form-titulo").textContent = "Cadastrar igreja";
  $("dono-form-salvar").textContent = "Cadastrar igreja";
  $("dono-form-cancelar").hidden = true;
  $("dono-responsavel-bloco").hidden = false;
  $("dono-form-erro").hidden = true;
  aplicarModoGratisDono(false);
}
function preencherFormDono(igreja, marcandoPago) {
  donoMarcandoPagoId = marcandoPago ? igreja.id : null;
  donoGratisOriginal = !marcandoPago && igreja.planoGratis
    ? { limites: limitesGratis(igreja) } : null;
  donoPodcastExcecaoOriginal = excecaoPodcastGuardado(igreja)
    || (igreja.planoGratis
      && limitesGratis(igreja).podcastEpisodios > LIMITES_GRATIS.podcastEpisodios
      ? limitesGratis(igreja).podcastEpisodios : null);
  donoPodcastEditada = false;
  $("dono-igreja-id").value = igreja.id;
  $("dono-igreja-nome").value = igreja.nome;
  $("dono-igreja-plano-tipo").value = igreja.planoGratis && !marcandoPago
    ? "gratis" : tipoPlano(igreja) === "gratis"
      ? "completo" : tipoPlano(igreja) || "completo";
  if (!marcandoPago && !igreja.plano && !igreja.planoGratis) {
    $("dono-igreja-plano-tipo").value = "";
  }
  document.querySelector(
    '#dono-igreja-plano-tipo option[value="gratis"]').disabled = !!marcandoPago;
  $("dono-igreja-plano").value = igreja.plano === "anual" ? "anual" : "mensal";
  $("dono-igreja-usuarios").value = igreja.planoUsuarios
    || contarUsuariosComAcesso(estado.usuarios, igreja.id) || 31;
  if (marcandoPago) atualizarValorPlanoDono();
  else {
    $("dono-igreja-valor").value = igreja.planoValor == null ? "" : igreja.planoValor;
    atualizarNotaFaixaDono();
  }
  $("dono-igreja-pagamento").value = marcandoPago ? hojeISO() : (igreja.planoPagamentoEm || "");
  $("dono-igreja-vencimento").value = marcandoPago
    ? vencimentoDoPlano($("dono-igreja-plano").value, $("dono-igreja-pagamento").value)
    : (igreja.planoAte || "");
  $("dono-form-titulo").textContent = marcandoPago
    ? "Marcar pago — " + igreja.nome : "Editar igreja e plano";
  $("dono-form-salvar").textContent = marcandoPago
    ? "Marcar pago e liberar acesso" : "Salvar alterações";
  $("dono-form-cancelar").hidden = false;
  $("dono-responsavel-bloco").hidden = true;
  $("dono-form-erro").hidden = true;
  if (donoGratisOriginal) {
    aplicarModoGratisDono(true, donoGratisOriginal);
  } else {
    aplicarModoGratisDono(false);
    if (marcandoPago) {
      /* Converter grátis: Plano completo, valor sugerido pela faixa. */
      atualizarValorPlanoDono();
      $("dono-form-titulo").textContent = igreja.planoGratis
        ? "Converter grátis — marcar pago — " + igreja.nome
        : "Marcar pago — " + igreja.nome;
    }
  }
  $("form-dono-igreja").scrollIntoView({ behavior: "smooth", block: "start" });
  $(marcandoPago ? "dono-igreja-valor" : "dono-igreja-nome").focus();
}
$("dono-form-cancelar").addEventListener("click", limparFormDono);
$("dono-form-gratis").addEventListener("click", () => {
  if (donoGratisAtivo) {
    donoGratisOriginal = null;
    aplicarModoGratisDono(false);
    $("dono-igreja-plano-tipo").value = "completo";
    $("dono-igreja-plano").value = "mensal";
    if (!usuariosFormDono()) $("dono-igreja-usuarios").value = 31;
    $("dono-igreja-vencimento").value = "";
    atualizarValorPlanoDono();
    return;
  }
  aplicarModoGratisDono(true, { limites: LIMITES_GRATIS });
});
Object.values(CAMPOS_LIMITE_GRATIS).forEach(id =>
  $(id).addEventListener("input", atualizarNotaGratisDono));
$("lista-dono-contatos").addEventListener("click", ev => {
  const botao = ev.target.closest(
    "button[data-contato-visto], button[data-contato-atendido], button[data-contato-excluir]");
  if (!botao || !donoAutenticado) return;
  const id = botao.dataset.contatoVisto || botao.dataset.contatoAtendido
    || botao.dataset.contatoExcluir;
  const contato = (estado.contatosDesenvolvedor || []).find(c => c.id === id);
  if (!contato) return;
  if (botao.dataset.contatoExcluir) {
    if (!confirm("Excluir o pedido de contato de " + contato.nome
        + " (" + contato.igreja + ")?")) return;
    estado.contatosDesenvolvedor = estado.contatosDesenvolvedor.filter(c => c.id !== id);
    salvar(); desenharDono(); recado("Pedido de contato excluído.");
    return;
  }
  contato.status = botao.dataset.contatoAtendido ? "atendido" : "visto";
  salvar(); desenharDono();
  recado("Pedido de contato marcado como " + contato.status + ".");
});
$("lista-dono-pedidos-senha").addEventListener("click", ev => {
  if (!donoAutenticado) return;
  const redefinir = ev.target.closest("button[data-dono-pedido-senha]");
  const atendido = ev.target.closest("button[data-dono-pedido-senha-atendido]");
  if (redefinir) {
    $("dono-redefinir-pastor").value = redefinir.dataset.donoPedidoSenha;
    $("dono-redefinir-erro").hidden = true;
    $("dono-redefinir-sucesso").hidden = true;
    $("form-dono-redefinir-senha").scrollIntoView(
      { behavior: "smooth", block: "center" });
    $("dono-redefinir-nova-senha").focus();
  } else if (atendido) {
    const pedido = (estado.pedidosSenha || [])
      .find(item => item.id === atendido.dataset.donoPedidoSenhaAtendido);
    if (pedido) { pedido.status = "atendido"; salvar(); desenharDono(); }
  }
});
$("form-dono-redefinir-senha").addEventListener("submit", ev => {
  ev.preventDefault();
  if (!donoAutenticado) return;
  if (MODO_REAL && donoReal) {
    const pastorReal = estado.usuarios.find(u =>
      u.id === $("dono-redefinir-pastor").value
        && permissoesUsuario(u).pastoral === "principal");
    if (!pastorReal) return;
    (async () => {
      try {
        await authRealRecuperar(pastorReal.email);
        (estado.pedidosSenha || []).forEach(pedido => {
          if (pedido.usuarioId === pastorReal.id) pedido.status = "atendido";
        });
        salvar(); desenharDono();
        $("dono-redefinir-erro").hidden = true;
        $("dono-redefinir-sucesso").textContent =
          "Link de redefinição enviado para o e-mail de " + pastorReal.nome + ".";
        $("dono-redefinir-sucesso").hidden = false;
      } catch (_) {
        $("dono-redefinir-sucesso").hidden = true;
        $("dono-redefinir-erro").textContent =
          "Não consegui enviar o link agora. Confira a internet e tente de novo.";
        $("dono-redefinir-erro").hidden = false;
      }
    })();
    return;
  }
  const pastor = estado.usuarios.find(u =>
    u.id === $("dono-redefinir-pastor").value && u.tipo === "administrativo");
  if (!pastor
      || !redefinirSenhaUsuario(pastor, $("dono-redefinir-nova-senha").value)) {
    $("dono-redefinir-erro").textContent =
      "Escolha o pastor e informe uma senha nova com pelo menos 6 caracteres.";
    $("dono-redefinir-erro").hidden = false;
    $("dono-redefinir-sucesso").hidden = true;
    return;
  }
  (estado.pedidosSenha || []).forEach(pedido => {
    if (pedido.usuarioId === pastor.id) pedido.status = "atendido";
  });
  salvar();
  $("dono-redefinir-nova-senha").value = "";
  $("dono-redefinir-erro").hidden = true;
  desenharDono();
  $("dono-redefinir-sucesso").textContent =
    "Senha de " + pastor.nome + " redefinida. Entregue a senha nova só para o pastor.";
  $("dono-redefinir-sucesso").hidden = false;
  recado("Senha do pastor redefinida.");
});
$("dono-igreja-plano-tipo").addEventListener("change", () => {
  const escolha = $("dono-igreja-plano-tipo").value;
  if (escolha === "gratis" && !donoMarcandoPagoId) {
    donoGratisOriginal = null;
    aplicarModoGratisDono(true, { limites: LIMITES_GRATIS });
    return;
  }
  if (donoGratisAtivo) {
    donoGratisOriginal = null;
    aplicarModoGratisDono(false);
    $("dono-igreja-plano-tipo").value = escolha || "completo";
  }
  atualizarValorPlanoDono();
});
$("dono-igreja-usuarios").addEventListener("input", atualizarValorPlanoDono);
$("dono-podcast-excecao").addEventListener("input", () => {
  donoPodcastEditada = true;
  atualizarBlocoPodcastDono();
});
$("dono-igreja-plano").addEventListener("change", atualizarValorPlanoDono);
["dono-igreja-plano", "dono-igreja-pagamento"].forEach(id =>
  $(id).addEventListener("change", () => {
    const vencimento = vencimentoDoPlano($("dono-igreja-plano").value,
      $("dono-igreja-pagamento").value);
    if (vencimento) $("dono-igreja-vencimento").value = vencimento;
  }));

$("lista-dono-igrejas").addEventListener("click", ev => {
  const botao = ev.target.closest("button[data-dono-pago], button[data-dono-editar],"
    + " button[data-dono-bloquear], button[data-dono-liberar]");
  if (!botao || !donoAutenticado) return;
  const id = botao.dataset.donoPago || botao.dataset.donoEditar
    || botao.dataset.donoBloquear || botao.dataset.donoLiberar;
  const igreja = estado.igrejas.find(i => i.id === id);
  if (!igreja) return;
  if (botao.dataset.donoPago) { preencherFormDono(igreja, true); return; }
  if (botao.dataset.donoEditar) { preencherFormDono(igreja, false); return; }
  if (botao.dataset.donoBloquear) {
    if (!confirm("Bloquear o acesso de " + igreja.nome + "? Nenhuma área"
      + " dessa igreja entra até você liberar. As outras igrejas não são afetadas.")) return;
    bloquearIgreja(igreja);
    const sessao = usuarioAtual();
    if (sessao && sessao.igrejaId === igreja.id) { estado.sessaoUsuarioId = null; estado.sessaoArea = null; }
    salvar(); desenharDono();
    recado("Acesso de " + igreja.nome + " bloqueado.");
    return;
  }
  if (botao.dataset.donoLiberar) {
    if (!confirm("Liberar o acesso de " + igreja.nome + "?"
      + (planoAtivo({ ...igreja, planoBloqueado: false }, hojeISO())
        ? (igreja.planoGratis
          ? " Suporte, Pastoral e Membro voltam a entrar no Plano Grátis."
          : " Suporte, Pastoral e Membro voltam a entrar.")
        : " Atenção: o plano não está em dia, então a igreja continua sem acesso"
          + " até você marcar o pagamento."))) return;
    const situacao = liberarIgreja(igreja, hojeISO());
    salvar(); desenharDono();
    recado(situacao === "em dia" || situacao === "vencendo" || situacao === "grátis"
      ? "Acesso de " + igreja.nome + " liberado."
      : "Bloqueio retirado de " + igreja.nome + ", mas o plano segue " + situacao + ".");
  }
});

$("form-dono-igreja").addEventListener("submit", ev => {
  ev.preventDefault();
  if (!donoAutenticado) return;
  const erro = texto => {
    $("dono-form-erro").textContent = texto;
    $("dono-form-erro").hidden = false;
  };
  const id = $("dono-igreja-id").value;
  const nome = $("dono-igreja-nome").value.trim();
  const emGratis = (donoGratisAtivo
    || $("dono-igreja-plano-tipo").value === "gratis") && !donoMarcandoPagoId;
  const limitesForm = limitesGratisFormDono();
  const excecaoPodcastForm = Number($("dono-podcast-excecao").value);
  const planoTipo = emGratis ? "completo"
    : ($("dono-igreja-plano-tipo").value === "completo" ? "completo" : null);
  const plano = emGratis ? null
    : (planoTipo ? ($("dono-igreja-plano").value === "anual" ? "anual" : "mensal") : null);
  const usuarios = emGratis || !planoTipo ? null : usuariosFormDono();
  const valorTexto = $("dono-igreja-valor").value;
  const valor = emGratis ? null
    : (valorTexto === "" ? null : Number(String(valorTexto).replace(",", ".")));
  const pagamentoEm = emGratis ? null : ($("dono-igreja-pagamento").value || null);
  const vencimento = emGratis ? null
    : ($("dono-igreja-vencimento").value || null);
  if (!nome) return erro("Informe o nome da igreja.");
  if (emGratis && Object.values(limitesForm).some(v =>
      !Number.isInteger(v) || v < 1 || v > 100000)) {
    return erro("Confira os limites do Plano Grátis: todos precisam ser números inteiros a partir de 1.");
  }
  if (!emGratis && planoTipo
      && (!Number.isInteger(excecaoPodcastForm)
        || excecaoPodcastForm < 1 || excecaoPodcastForm > 1000000)) {
    return erro("Confira os episódios guardados: número inteiro a partir de 1.");
  }
  if (valor != null && (isNaN(valor) || valor < 0)) return erro("Informe um valor válido do plano.");
  if (!emGratis && planoTipo && !usuarios) {
    return erro("Informe quantos usuários com acesso a igreja tem, para a faixa do Plano completo.");
  }
  if (usuarios && usuarios > 5010 && !(valor > 0)) {
    return erro("Informe o valor manual do plano.");
  }
  if (donoMarcandoPagoId) {
    if (!planoTipo) return erro("Escolha o Plano completo para marcar o pagamento.");
    if (!pagamentoEm) return erro("Informe a data do pagamento.");
    if (!vencimento) return erro("Informe o vencimento do plano.");
  } else if (!emGratis && planoTipo && !vencimento) {
    return erro("Informe o vencimento do plano, ou escolha Sem plano para manter o acesso bloqueado.");
  }
  let igreja = id ? estado.igrejas.find(i => i.id === id) : null;
  if (igreja) {
    igreja.nome = nome;
    if (donoMarcandoPagoId) {
      marcarPago(igreja, { planoTipo, plano, usuarios, valor, pagamentoEm,
        vencimento, excecaoPodcast: excecaoPodcastForm }, hojeISO());
    } else if (emGratis) {
      iniciarGratis(igreja, limitesForm);
    } else {
      igreja.planoTipo = planoTipo; igreja.plano = plano;
      igreja.planoUsuarios = usuarios; igreja.planoValor = valor;
      igreja.planoPagamentoEm = pagamentoEm; igreja.planoAte = vencimento;
      igreja.planoGratis = false; igreja.planoGratisLimites = null;
      if (planoTipo) {
        igreja.planoLimitesExcecao = normalizarExcecaoPodcast(
          excecaoPodcastForm, basePodcastFormDono());
      }
      igreja.planoTeste = false; igreja.planoTesteInicio = null;
      igreja.planoTesteDias = null; igreja.planoTesteAreas = [];
    }
    const marcandoPago = !!donoMarcandoPagoId;
    const situacao = situacaoPlano(igreja, hojeISO());
    salvar(); limparFormDono(); desenharDono();
    recado(marcandoPago
      ? "Pagamento registrado. Acesso de " + nome + " liberado."
      : emGratis
        ? nome + " no Plano Grátis completo até "
          + normalizarLimitesGratis(limitesForm).usuarios + " usuários."
        : "Igreja " + nome + " atualizada — situação: " + rotuloSituacao(situacao) + ".");
    return;
  }
  const respNome = $("dono-responsavel-nome").value.trim();
  const respEmail = $("dono-responsavel-email").value.trim().toLowerCase();
  const respSenha = $("dono-responsavel-senha").value;
  const respTipo = $("dono-responsavel-tipo").value;
  const respPermissoes = {
    principal: { membro: true, suporte: "editar", pastoral: "principal" },
    gerenciador: { membro: true, suporte: null, pastoral: "gerenciador" },
    moderador: { membro: true, suporte: null, pastoral: "moderador" },
    membro: { membro: true, suporte: null, pastoral: null },
    "suporte-lancar": { membro: false, suporte: "lancar", pastoral: null },
    "suporte-ver": { membro: false, suporte: "ver", pastoral: null }
  }[respTipo] || { membro: true, suporte: "editar", pastoral: "principal" };
  const respAreas = areasDoUsuario({ acessoMembro: respPermissoes.membro,
    acessoSuporte: respPermissoes.suporte,
    acessoPastoral: respPermissoes.pastoral });
  if (respEmail || respNome || respSenha) {
    if (!respNome || !respEmail) return erro("Para o primeiro acesso, informe nome e e-mail do responsável.");
    if (respSenha.length < 6) return erro("A senha inicial do responsável precisa de pelo menos 6 caracteres.");
    if (estado.usuarios.some(u => u.email.toLowerCase() === respEmail)) {
      return erro("Já existe acesso com este e-mail.");
    }
  }
  igreja = padroesIgreja({ id: uid(), nome, unidades: ["Sede"],
    planoTipo, plano, planoUsuarios: usuarios, planoValor: valor,
    planoPagamentoEm: pagamentoEm, planoAte: vencimento,
    planoBloqueado: false, aviso: "Graça e Paz! Seja bem-vindo à nossa igreja.",
    cultos: [{ nome: "Culto da Família", diaSemana: 0, hora: "19:00", unidade: "Sede", endereco: "" }] });
  if (emGratis) iniciarGratis(igreja, limitesForm);
  else if (planoTipo) {
    igreja.planoLimitesExcecao = normalizarExcecaoPodcast(
      excecaoPodcastForm, basePodcastFormDono());
  }
  estado.igrejas.push(igreja);
  if (respEmail) {
    const responsavel = { id: uid(), igrejaId: igreja.id, nome: respNome,
      email: respEmail, senha: respSenha, ficha: {}, cadastroEm: hojeISO() };
    aplicarPermissoes(responsavel, respPermissoes);
    atribuirNumeroRegistro(responsavel, estado.usuarios, hojeISO());
    estado.usuarios.push(responsavel);
  }
  const situacao = situacaoPlano(igreja, hojeISO());
  salvar(); limparFormDono(); desenharDono();
  recado(emGratis
    ? "Igreja " + nome + " cadastrada no Plano Grátis completo até "
      + normalizarLimitesGratis(limitesForm).usuarios + " usuários."
    : "Igreja " + nome + " cadastrada — situação: " + rotuloSituacao(situacao) + ".");
});


/* ---------- instalar o aplicativo ----------
   Android/Chrome: o navegador oferece o convite (beforeinstallprompt,
   guardado no index.html); o botão abre a instalação de verdade.
   Sem o convite (iPhone, navegador sem suporte ou instalação já
   recusada), fica a instrução clara do caminho pelo menu. Já aberto
   como aplicativo instalado, botão e instrução somem. */
(function instalarAplicativo() {
  const botao = $("botao-instalar"), instrucao = $("instalar-instrucao"),
    ok = $("instalar-ok");
  if (!botao || !instrucao || !ok) return;
  const jaInstalado = () =>
    (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) ||
    window.navigator.standalone === true;
  function mostrarInstalado() {
    botao.hidden = true; instrucao.hidden = true; ok.hidden = false;
  }
  function mostrarBotao() {
    if (jaInstalado()) return mostrarInstalado();
    botao.hidden = false;
    instrucao.innerHTML = "Toque em <strong>Instalar aplicativo</strong> para " +
      "baixar o SINODO neste celular. O ícone fica na tela inicial e abre " +
      "como aplicativo, igual ao da Baluarte.";
  }
  if (jaInstalado()) mostrarInstalado();
  else if (window.__sinodoEventoInstalar) mostrarBotao();
  window.addEventListener("sinodo-pode-instalar", mostrarBotao);
  window.addEventListener("appinstalled", () => {
    window.__sinodoEventoInstalar = null;
    mostrarInstalado();
  });
  botao.addEventListener("click", async () => {
    const evento = window.__sinodoEventoInstalar;
    if (!evento) { instrucao.hidden = false; return; }
    botao.disabled = true;
    try {
      evento.prompt();
      const escolha = await evento.userChoice;
      window.__sinodoEventoInstalar = null;
      if (escolha && escolha.outcome === "accepted") mostrarInstalado();
      else {
        botao.hidden = true;
        instrucao.innerHTML = "Instalação não concluída. Para baixar o SINODO: " +
          "no <strong>Android</strong>, toque nos três pontinhos ⋮ do Chrome e " +
          "em <strong>Instalar aplicativo</strong> (ou <strong>Adicionar à tela " +
          "inicial</strong>). No <strong>iPhone</strong>, no Safari, toque em " +
          "Compartilhar e em <strong>Adicionar à Tela de Início</strong>.";
        instrucao.hidden = false;
      }
    } catch (_) {
      instrucao.hidden = false;
    } finally {
      botao.disabled = false;
    }
  });
})();

/* ---------- atualizar versão (Junio, 30 e 31/12/2026) ----------
   Sem botão fixo: só o balão "Nova versão disponível", sempre que
   uma versão nova do
   service worker terminar de instalar e ficar aguardando.
   O balão informa o que foi atualizado (Junio, 01/01/2027):
   pergunta as novidades ao service worker novo que está
   aguardando (NOVIDADES no sw.js), para o texto acompanhar a
   versão certa mesmo com publicações seguidas. Toda publicação
   futura deve atualizar esse texto junto com a versão do cache.
   Se a pergunta falhar, o balão aparece com texto genérico.
   Atualizar agora ativa a versão nova, o service worker limpa os
   caches antigos e a página recarrega. Nada aqui apaga dados
   locais (localStorage), sessão ou banco: só Cache Storage de
   arquivos do aplicativo é limpo, pelo próprio service worker. */
const atualizacaoVersao = (() => {
  let registro = null;
  let aguardando = null;
  let recarregando = false;
  let dispensadoWorker = null;
  let aplicando = false;
  let pedidoNovidades = 0;
  const statusEls = () => [...document.querySelectorAll("[data-atualizar-status]")];
  function status(texto) {
    statusEls().forEach(el => { el.textContent = texto || ""; el.hidden = !texto; });
    if (texto && typeof recado === "function") recado(texto);
  }
  function mostrarBalao() {
    const balao = $("balao-nova-versao");
    if (balao) balao.hidden = false;
  }
  /* Pergunta ao worker aguardando o que mudou na versão dele.
     Sem resposta em 800ms, fica o texto genérico do balão e o
     Atualizar agora continua funcionando normalmente. */
  function preencherNovidades(worker) {
    const texto = $("balao-nova-versao-texto");
    const lista = $("balao-nova-versao-novidades");
    if (!texto || !lista) return;
    const pedido = ++pedidoNovidades;
    texto.textContent = "Tem uma versão nova do SINODO pronta neste aparelho.";
    lista.replaceChildren();
    lista.hidden = true;
    if (!worker || typeof MessageChannel === "undefined") return;
    try {
      const canal = new MessageChannel();
      const prazo = setTimeout(() => { canal.port1.close(); }, 800);
      canal.port1.onmessage = e => {
        clearTimeout(prazo);
        canal.port1.close();
        if (pedido !== pedidoNovidades) return;
        const novidades = e.data && Array.isArray(e.data.novidades)
          ? e.data.novidades.filter(n => typeof n === "string" && n.trim())
          : [];
        if (!novidades.length) return;
        texto.textContent = "O que mudou nesta versão:";
        lista.replaceChildren(...novidades.map(n => {
          const item = document.createElement("li");
          item.textContent = n;
          return item;
        }));
        lista.hidden = false;
      };
      worker.postMessage({ type: "NOVIDADES_VERSAO" }, [canal.port2]);
    } catch (_) { /* fica o texto genérico */ }
  }
  function esconderBalao() {
    const balao = $("balao-nova-versao");
    if (balao) balao.hidden = true;
  }
  function novaVersaoPronta(worker, forcar) {
    if (!worker) return;
    aguardando = worker;
    /* Dispensado por enquanto não volta sozinho a cada verificação;
       reaparece ao reabrir o aplicativo ou quando sair outra versão. */
    if (forcar || worker !== dispensadoWorker) {
      preencherNovidades(worker);
      mostrarBalao();
    }
  }
  function acompanharInstalacao(worker) {
    if (!worker) return;
    worker.addEventListener("statechange", () => {
      /* installed + já existe controlador = versão nova aguardando.
         Na primeira instalação não há controlador: não é atualização. */
      if (worker.state === "installed" && navigator.serviceWorker.controller) {
        novaVersaoPronta(registro && registro.waiting ? registro.waiting : worker);
      }
    });
  }
  function vigiarRegistro(reg) {
    registro = reg;
    if (reg.waiting && navigator.serviceWorker.controller) novaVersaoPronta(reg.waiting);
    if (reg.installing) acompanharInstalacao(reg.installing);
    reg.addEventListener("updatefound", () => acompanharInstalacao(reg.installing));
  }
  async function verificar(manual) {
    if (!("serviceWorker" in navigator) || !location.protocol.startsWith("http")) {
      if (manual) status("Atualização automática não disponível neste navegador. Feche e abra o aplicativo para tentar de novo.");
      return false;
    }
    try {
      if (!registro) vigiarRegistro(await navigator.serviceWorker.register("sw.js",
        { updateViaCache: "none" }));
      if (manual) status("Procurando versão nova…");
      /* Sempre procura no servidor, mesmo já havendo versão
         aguardando: com duas publicações seguidas, a aguardando
         pode ser a anterior e a mais nova ainda nem foi vista.
         updateViaCache "none" impede o navegador de responder
         com o sw.js guardado no cache HTTP. */
      await registro.update();
      /* Dá tempo de uma instalação recém-descoberta terminar. */
      for (let i = 0; i < 20 && registro.installing; i++) {
        await new Promise(r => setTimeout(r, 250));
      }
      if (registro.waiting && navigator.serviceWorker.controller) {
        novaVersaoPronta(registro.waiting, manual);
        if (manual) status("Nova versão disponível. Toque em Atualizar agora.");
        return true;
      }
      if (manual) status("Você já está na versão mais recente do SINODO.");
      return false;
    } catch (_) {
      if (manual) status("Não consegui verificar agora. Confira a internet e tente de novo.");
      return false;
    }
  }
  function recarregarUmaVez() {
    if (recarregando) return;
    recarregando = true;
    location.reload();
  }
  async function aplicar() {
    esconderBalao();
    status("Atualizando para a versão nova…");
    /* Antes de ativar, confirma no servidor qual é a versão mais
       nova: se saíram duas publicações seguidas, a aguardando
       pode ser a anterior. Espera uma instalação em curso acabar
       para ativar sempre a última. */
    try {
      if (!registro) vigiarRegistro(await navigator.serviceWorker.register("sw.js",
        { updateViaCache: "none" }));
      await registro.update();
      for (let i = 0; i < 40 && registro.installing; i++) {
        await new Promise(r => setTimeout(r, 250));
      }
    } catch (_) { /* sem rede, ativa a aguardando que já está no aparelho */ }
    const worker = (registro && registro.waiting) || aguardando;
    if (worker) {
      aguardando = worker;
      aplicando = true;
      status("Atualizando para a versão nova…");
      /* controllerchange dispara quando a versão nova assume;
         o estado "activated" é a segunda garantia e o prazo é
         só a última, para nunca ficar preso na versão velha. */
      worker.addEventListener("statechange", () => {
        if (worker.state === "activated") recarregarUmaVez();
      });
      setTimeout(recarregarUmaVez, 4000);
      worker.postMessage({ type: "SKIP_WAITING" });
      return true;
    }
    /* Sem versão aguardando: procura de novo; se achar, o balão
       aparece. Se não achar, recarrega buscando os arquivos novos
       na rede, sem apagar dados locais nem sessão. */
    const achou = await verificar(false);
    if (!achou) {
      status("Recarregando o SINODO…");
      setTimeout(recarregarUmaVez, 350);
    }
    return achou;
  }
  const agora = $("botao-atualizar-agora");
  if (agora) agora.addEventListener("click", aplicar);
  const depois = $("botao-atualizar-depois");
  if (depois) depois.addEventListener("click", () => {
    dispensadoWorker = aguardando;
    esconderBalao();
    status("Tudo bem. O aviso volta quando você reabrir o aplicativo.");
  });
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      /* Só recarrega se foi a pessoa que pediu a atualização. */
      if (aplicando) recarregarUmaVez();
    });
    navigator.serviceWorker.register("sw.js", { updateViaCache: "none" })
      .then(reg => { vigiarRegistro(reg); return reg.update().catch(() => {}); })
      .then(() => { if (registro && registro.waiting
          && navigator.serviceWorker.controller) novaVersaoPronta(registro.waiting); })
      .catch(() => {});
    /* App instalado no PC/celular pode ficar aberto por dias:
       procura versão nova ao voltar para ele e de tempos em tempos. */
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") verificar(false);
    });
    window.addEventListener("focus", () => verificar(false));
    window.addEventListener("online", () => verificar(false));
    setInterval(() => verificar(false), 30 * 60 * 1000);
  }
  return { verificar, aplicar, mostrarBalao, preencherNovidades,
    get aguardando() { return !!aguardando; } };
})();
window.__sinodoAtualizacao = atualizacaoVersao;


/* ---------- módulos: departamentos, grupos, Kids, ensino,
   patrimônio, contas, mural por ministério e visitas
   (Junio, 01/01/2027) ----------
   Um item por registro em estado.modulos, sempre com igrejaId.
   No banco real, a tabela sinodo_modulos_itens guarda o mesmo item
   (modulo + dados) e as regras do banco repetem estas permissões.
   Organização por área: Suporte vê patrimônio e contas; Pastoral
   gerencia a vida da igreja e consulta patrimônio; Membro vê o que
   é dele, do ministério dele e o catálogo básico de grupos/ensino.
   Pagamento, bloqueio e inadimplência do plano nunca aparecem aqui. */
let editandoModulo = null;
/* Foto do item do patrimônio escolhida no formulário e ainda não
   salva: null = não mexeu, "" = remover, texto = foto nova já
   reduzida pelo mesmo mecanismo das outras fotos do aplicativo. */
let fotoPatrimonioForm = null;
const itensModulo = tipo => (estado.modulos || [])
  .filter(i => i.igrejaId === (igrejaAtual() || {}).id && (!tipo || i.modulo === tipo));
const itemModulo = id => (estado.modulos || []).find(i => i.id === id) || null;
const usuariosIgrejaModulo = () => estado.usuarios
  .filter(u => u.igrejaId === (igrejaAtual() || {}).id);
const nomeUsuarioModulo = (id, reserva) => {
  const u = estado.usuarios.find(x => x.id === id);
  return u ? u.nome : (reserva || "");
};
const nomesUsuariosModulo = ids => (ids || [])
  .map(id => nomeUsuarioModulo(id)).filter(Boolean).join(", ");
const departamentoModulo = id => itemModulo(id);
const liderDepartamentoModulo = (usuario, departamentoId) => {
  const dep = departamentoModulo(departamentoId);
  return !!(usuario && dep && dep.dados.liderId === usuario.id);
};
const cadastradoDepartamentoModulo = (usuario, departamentoId) => {
  const dep = departamentoModulo(departamentoId);
  return !!(usuario && dep && (dep.dados.liderId === usuario.id
    || (dep.dados.membros || []).includes(usuario.id)));
};
const moderadorKidsModulo = (usuario, turmaId) => {
  const turma = itemModulo(turmaId);
  return !!(usuario && turma && (turma.dados.moderadores || []).includes(usuario.id));
};
function podeVerItemModulo(usuario, item) {
  if (!usuario || !item) return false;
  const p = permissoesUsuario(usuario), d = item.dados || {};
  const gerenciador = ehGerenciadorUsuario(usuario);
  switch (item.modulo) {
    case "departamento": return !!(p.membro || p.pastoral);
    case "escala": return gerenciador || liderDepartamentoModulo(usuario, d.departamentoId)
      || (d.participantes || []).includes(usuario.id);
    case "grupo": case "ensino": case "kids-turma":
      return !!(p.membro || p.pastoral);
    case "kids-crianca": return gerenciador || moderadorKidsModulo(usuario, d.turmaId)
      || d.responsavelId === usuario.id;
    case "patrimonio": return !!(p.suporte || p.pastoral);
    case "conta": return !!p.suporte;
    case "mural-ministerio": return gerenciador
      || cadastradoDepartamentoModulo(usuario, d.departamentoId);
    case "visita": return !!p.pastoral || d.autorId === usuario.id;
    default: return false;
  }
}
function podeEditarItemModulo(usuario, item) {
  if (!usuario || !item) return false;
  const p = permissoesUsuario(usuario), d = item.dados || {};
  const gerenciador = ehGerenciadorUsuario(usuario);
  switch (item.modulo) {
    case "departamento": return gerenciador;
    case "escala": return gerenciador || liderDepartamentoModulo(usuario, d.departamentoId);
    case "grupo": return gerenciador || (d.moderadores || []).includes(usuario.id);
    case "kids-turma": return gerenciador || (d.moderadores || []).includes(usuario.id);
    case "kids-crianca": return gerenciador || moderadorKidsModulo(usuario, d.turmaId);
    case "ensino": return gerenciador || d.professorId === usuario.id;
    case "patrimonio": case "conta": return p.suporte === "editar";
    case "mural-ministerio": return gerenciador || d.autorId === usuario.id
      || liderDepartamentoModulo(usuario, d.departamentoId);
    case "visita": return !!p.pastoral
      || (d.autorId === usuario.id && (d.status || "pendente") === "pendente");
    default: return false;
  }
}
function podeCriarTipoModulo(usuario, tipo, dados) {
  if (!usuario) return false;
  const p = permissoesUsuario(usuario), d = dados || {};
  const gerenciador = ehGerenciadorUsuario(usuario);
  switch (tipo) {
    case "departamento": case "grupo": case "kids-turma": case "ensino":
      return gerenciador;
    case "escala": return gerenciador || liderDepartamentoModulo(usuario, d.departamentoId)
      || itensModulo("departamento").some(dep => dep.dados.liderId === usuario.id);
    case "kids-crianca": return gerenciador || moderadorKidsModulo(usuario, d.turmaId)
      || itensModulo("kids-turma").some(t => (t.dados.moderadores || []).includes(usuario.id));
    case "patrimonio": case "conta": return pode(p.suporte, "lancar");
    case "mural-ministerio": return gerenciador
      || cadastradoDepartamentoModulo(usuario, d.departamentoId)
      || itensModulo("departamento").some(dep =>
        cadastradoDepartamentoModulo(usuario, dep.id));
    case "visita": return !!(p.membro || p.pastoral);
    default: return false;
  }
}
const campoModulo = (rotulo, nome, valor, tipo, obrigatorio) =>
  `<label>${esc(rotulo)} <input name="${nome}" type="${tipo || "text"}"
    value="${esc(valor == null ? "" : valor)}"${obrigatorio ? " required" : ""}></label>`;
const areaTextoModulo = (rotulo, nome, valor) =>
  `<label>${esc(rotulo)} <textarea name="${nome}" rows="3">${esc(valor || "")}</textarea></label>`;
function selectModulo(rotulo, nome, opcoes, valor) {
  return `<label>${esc(rotulo)} <select name="${nome}">`
    + opcoes.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(valor || "") ? " selected" : ""}>${esc(t)}</option>`).join("")
    + `</select></label>`;
}
function selectUsuarioModulo(rotulo, nome, valor, vazio) {
  const opcoes = (vazio ? [["", vazio]] : [])
    .concat(usuariosIgrejaModulo().map(u => [u.id, u.nome]));
  return selectModulo(rotulo, nome, opcoes, valor);
}
function multiUsuariosModulo(rotulo, nome, valores) {
  const marcados = valores || [];
  return `<label>${esc(rotulo)} <select name="${nome}" multiple size="5">`
    + usuariosIgrejaModulo().map(u =>
      `<option value="${esc(u.id)}"${marcados.includes(u.id) ? " selected" : ""}>${esc(u.nome)}</option>`).join("")
    + `</select><small>Toque em cada nome para marcar ou desmarcar.</small></label>`;
}
function botoesItemModulo(item) {
  if (!podeEditarItemModulo(usuarioAtual(), item)) return "";
  return `<div class="acoes">
    <button type="button" class="botao claro" data-mod-acao="editar" data-id="${esc(item.id)}">Editar</button>
    <button type="button" class="botao claro" data-mod-acao="excluir" data-id="${esc(item.id)}">Excluir</button>
  </div>`;
}
function cartaoModulo(item, titulo, detalhe, extra) {
  return `<article class="bloco"><h3>${esc(titulo)}</h3>
    <p style="white-space:pre-line">${esc(detalhe)}</p>${extra || ""}
    ${botoesItemModulo(item)}</article>`;
}
function formularioModulo(tipo, titulo, campos, editando) {
  return `<form class="bloco form-modulo" data-tipo="${tipo}">
    <h3>${esc(editando ? "Editar: " + titulo : titulo)}</h3>${campos}
    <div class="acoes"><button class="botao principal" type="submit">Salvar</button>
    ${editando ? `<button class="botao claro" type="button" data-mod-acao="cancelar">Cancelar edição</button>` : ""}
    </div></form>`;
}
const dadosEditandoModulo = tipo =>
  editandoModulo && editandoModulo.tipo === tipo
    ? (itemModulo(editandoModulo.id) || {}).dados || {} : {};
const estaEditandoModulo = tipo =>
  !!(editandoModulo && editandoModulo.tipo === tipo && itemModulo(editandoModulo.id));
function proximoVencimentoConta(d) {
  let vencimento = String(d.vencimento || "");
  if (!vencimento) return "";
  const hoje = hojeISO();
  const pago = d.pagoEm && d.pagoEm >= vencimento;
  if (pago && d.recorrencia === "unica") return "";
  let guard = 0;
  while (vencimento < hoje && d.recorrencia !== "unica" && guard++ < 240) {
    const [ano, mes, dia] = vencimento.split("-").map(Number);
    const somar = d.recorrencia === "anual" ? 12 : 1;
    const nova = new Date(ano, mes - 1 + somar, dia);
    vencimento = nova.getFullYear() + "-" + String(nova.getMonth() + 1).padStart(2, "0")
      + "-" + String(nova.getDate()).padStart(2, "0");
    if (d.pagoEm && d.pagoEm >= vencimento) continue;
    break;
  }
  if (d.pagoEm && d.pagoEm >= vencimento && d.recorrencia !== "unica") {
    const [ano, mes, dia] = vencimento.split("-").map(Number);
    const somar = d.recorrencia === "anual" ? 12 : 1;
    const nova = new Date(ano, mes - 1 + somar, dia);
    vencimento = nova.getFullYear() + "-" + String(nova.getMonth() + 1).padStart(2, "0")
      + "-" + String(nova.getDate()).padStart(2, "0");
  }
  return vencimento;
}
function diasAteDataModulo(data) {
  if (!data) return null;
  const a = new Date(hojeISO() + "T12:00:00"), b = new Date(data + "T12:00:00");
  return Math.round((b - a) / 86400000);
}
/* Número de identificação do patrimônio (Junio, 01/01/2027):
   três escolhas no cadastro. Já tem número: a pessoa digita e o
   campo fica editável. Gerar automaticamente: o sistema coloca o
   próximo número da igreja e ele fica travado. Deixar sem
   numeração: o item fica sem número e não ganha número depois
   sozinho. Item antigo, de antes desta regra e sem escolha
   registrada, recebe número automático ao ser exibido.
   Item excluído fica guardado como excluído (fora da lista) para
   o número automático dele nunca ser reaproveitado. */
const chaveNumeroPatrimonio = valor => {
  const texto = String(valor == null ? "" : valor).trim();
  return /^\d+$/.test(texto) ? String(parseInt(texto, 10)) : texto.toLowerCase();
};
function proximoNumeroPatrimonio() {
  let maior = 0;
  itensModulo("patrimonio").forEach(item => {
    const d = item.dados || {};
    const sequencia = Number(d.numeroSequencia) || 0;
    const numero = /^\d+$/.test(String(d.numeroIdentificacao || "").trim())
      ? parseInt(d.numeroIdentificacao, 10) : 0;
    maior = Math.max(maior, sequencia, numero);
  });
  const proximo = maior + 1;
  return { numero: String(proximo).padStart(4, "0"), sequencia: proximo };
}
function numeroPatrimonioDuplicado(numero, excluirId) {
  const chave = chaveNumeroPatrimonio(numero);
  if (!chave) return false;
  return itensModulo("patrimonio").some(item => item.id !== excluirId
    && !(item.dados || {}).excluido
    && chaveNumeroPatrimonio((item.dados || {}).numeroIdentificacao) === chave);
}
function garantirNumerosPatrimonio() {
  let mudou = false;
  itensModulo("patrimonio").forEach(item => {
    const d = item.dados || (item.dados = {});
    if (d.excluido || d.numeroIdentificacao || d.numeroOrigem === "sem-numero") return;
    const gerado = proximoNumeroPatrimonio();
    d.numeroIdentificacao = gerado.numero;
    d.numeroOrigem = "automatico";
    d.numeroSequencia = gerado.sequencia;
    mudou = true;
  });
  if (mudou) salvar();
}
function campoNumeroPatrimonio(d, editando) {
  if (editando && d.numeroOrigem === "automatico" && d.numeroIdentificacao) {
    return `<label>Número de identificação
      <input name="numeroIdentificacao" type="text" value="${esc(d.numeroIdentificacao)}"
        readonly disabled aria-readonly="true"
        title="Número gerado pelo sistema. Não fica editável.">
      <small>Número gerado pelo sistema. Não fica editável.</small></label>`;
  }
  const escolha = d.numeroOrigem === "proprio" ? "proprio"
    : d.numeroOrigem === "sem-numero" ? "sem" : "automatico";
  const proximo = proximoNumeroPatrimonio().numero;
  const valor = escolha === "proprio" ? (d.numeroIdentificacao || "")
    : escolha === "automatico" ? proximo : "";
  return `<label>Número de identificação
    <select name="numeroEscolha" data-numero-patrimonio-escolha>
      <option value="proprio"${escolha === "proprio" ? " selected" : ""}>Já tem número de identificação</option>
      <option value="automatico"${escolha === "automatico" ? " selected" : ""}>Gerar número automaticamente</option>
      <option value="sem"${escolha === "sem" ? " selected" : ""}>Deixar sem numeração</option>
    </select></label>
    <label>Número
      <input name="numeroIdentificacao" type="text" value="${esc(valor)}"
        data-numero-patrimonio-campo data-proximo="${esc(proximo)}"
        data-automatico="${escolha === "automatico" ? "1" : ""}"
        data-proprio="${esc(escolha === "proprio" ? valor : "")}"
        placeholder="${escolha === "sem" ? "Sem numeração" : "Digite o número que o item já tem"}"
        ${escolha === "proprio" ? "required" : "disabled"}></label>
    <small>Se já tem, digite o número. Se gerar, o sistema coloca e trava.
      Sem numeração, o item aparece na lista sem número.</small>`;
}
/* Aplica a escolha do número ao salvar. Devolve erro em texto ou "". */
function aplicarNumeroPatrimonio(dados, editando) {
  const escolha = dados.numeroEscolha || "automatico";
  delete dados.numeroEscolha;
  if (editando && editando.dados.numeroOrigem === "automatico"
      && editando.dados.numeroIdentificacao) {
    dados.numeroIdentificacao = editando.dados.numeroIdentificacao;
    dados.numeroOrigem = "automatico";
    dados.numeroSequencia = editando.dados.numeroSequencia || null;
    return "";
  }
  if (escolha === "proprio") {
    const numero = String(dados.numeroIdentificacao || "").trim();
    if (!numero) return "Digite o número de identificação que o item já tem.";
    if (numeroPatrimonioDuplicado(numero, editando && editando.id))
      return "Esse número de identificação já está em outro item do patrimônio desta igreja.";
    dados.numeroIdentificacao = numero;
    dados.numeroOrigem = "proprio";
    dados.numeroSequencia = null;
    return "";
  }
  if (escolha === "sem") {
    dados.numeroIdentificacao = "";
    dados.numeroOrigem = "sem-numero";
    dados.numeroSequencia = null;
    return "";
  }
  const gerado = proximoNumeroPatrimonio();
  dados.numeroIdentificacao = gerado.numero;
  dados.numeroOrigem = "automatico";
  dados.numeroSequencia = gerado.sequencia;
  return "";
}
/* Foto do item (Junio, 01/01/2027): mesmo envio leve das outras
   fotos, guardada junto do item. Só Suporte e Pastoral veem o
   patrimônio, então a foto não aparece para Membro. */
function campoFotoPatrimonio(d) {
  const foto = fotoPatrimonioForm === null ? (d.foto || "") : fotoPatrimonioForm;
  return `<label>Foto do item (opcional)
      <input type="file" accept="image/*" data-foto-patrimonio-arquivo></label>
    <img class="patrimonio-foto" data-foto-patrimonio-previa
      src="${esc(foto)}" alt="Foto do item do patrimônio"${foto ? "" : " hidden"}>
    <div class="acoes"><button type="button" class="botao claro"
      data-remover-foto-patrimonio${foto ? "" : " hidden"}>Remover foto</button></div>
    <small>A foto é reduzida ao guardar e conta no armazenamento do plano.
      Para trocar, escolha outra foto.</small>`;
}
function desenharModulos() {
  const usuario = usuarioAtual(), igreja = igrejaAtual();
  if (!usuario || !igreja) return;
  estado.modulos = Array.isArray(estado.modulos) ? estado.modulos : [];
  const p = permissoesUsuario(usuario);
  const gerenciador = ehGerenciadorUsuario(usuario);
  const departamentos = itensModulo("departamento")
    .filter(i => podeVerItemModulo(usuario, i));
  const opcoesDepartamento = departamentos.map(dep => [dep.id, dep.dados.nome]);
  const opcoesTurma = itensModulo("kids-turma").map(t => [t.id, t.dados.nome]);

  /* Departamentos e escalas */
  let html = `<h2>🎵 Departamentos e escalas</h2>
    <p class="nota">Você vê a sua escala. Líder de ministério edita as escalas do ministério dele.</p>`;
  if (gerenciador) {
    const d = dadosEditandoModulo("departamento");
    html += formularioModulo("departamento", "Departamento / ministério",
      campoModulo("Nome", "nome", d.nome, "text", true)
      + areaTextoModulo("Descrição", "descricao", d.descricao)
      + selectUsuarioModulo("Líder", "liderId", d.liderId, "Sem líder definido")
      + multiUsuariosModulo("Membros cadastrados neste ministério", "membros", d.membros),
      estaEditandoModulo("departamento"));
  }
  html += departamentos.map(dep => {
    const d = dep.dados;
    const veMembros = gerenciador || cadastradoDepartamentoModulo(usuario, dep.id);
    return cartaoModulo(dep, d.nome,
      [d.descricao, d.liderId ? "Líder: " + nomeUsuarioModulo(d.liderId) : "",
       veMembros && (d.membros || []).length
         ? "Membros: " + nomesUsuariosModulo(d.membros) : ""]
        .filter(Boolean).join("\n"));
  }).join("") || `<p class="vazio">Nenhum departamento cadastrado ainda.</p>`;
  const departamentosEscala = departamentos.filter(dep =>
    gerenciador || dep.dados.liderId === usuario.id);
  if (departamentosEscala.length) {
    const d = dadosEditandoModulo("escala");
    html += formularioModulo("escala", "Escala do ministério",
      selectModulo("Departamento", "departamentoId",
        departamentosEscala.map(dep => [dep.id, dep.dados.nome]), d.departamentoId)
      + campoModulo("Título", "titulo", d.titulo, "text", true)
      + `<div class="dois">${campoModulo("Data", "data", d.data, "date", true)}
         ${campoModulo("Hora", "hora", d.hora || "19:00", "time")}</div>`
      + campoModulo("Local", "local", d.local)
      + multiUsuariosModulo("Escalados", "participantes", d.participantes)
      + areaTextoModulo("Observação", "obs", d.obs),
      estaEditandoModulo("escala"));
  }
  html += `<h3>Escalas</h3>` + (itensModulo("escala")
    .filter(i => podeVerItemModulo(usuario, i))
    .sort((a, b) => String(a.dados.data).localeCompare(String(b.dados.data)))
    .map(item => { const d = item.dados;
      const dep = departamentoModulo(d.departamentoId);
      return cartaoModulo(item, d.titulo,
        [(dep ? dep.dados.nome : ""), dataBR(d.data) + (d.hora ? " às " + d.hora : ""),
         d.local, "Escalados: " + nomesUsuariosModulo(d.participantes), d.obs]
          .filter(Boolean).join("\n")); }).join("")
    || `<p class="vazio">Nenhuma escala para você ainda.</p>`);
  if ($("mod-departamentos")) $("mod-departamentos").innerHTML = html;

  /* Grupos e células */
  html = `<h2>🏠 Grupos e células</h2>
    <p class="nota">O pastor gerencia e pode liberar moderação para membros escolhidos.</p>`;
  if (gerenciador || itensModulo("grupo").some(i => podeEditarItemModulo(usuario, i))) {
    const d = dadosEditandoModulo("grupo");
    html += formularioModulo("grupo", "Grupo / célula",
      campoModulo("Nome", "nome", d.nome, "text", true)
      + selectModulo("Tipo", "tipo", [["Célula", "Célula"], ["Grupo", "Grupo"],
          ["Ministério", "Ministério"], ["Outro", "Outro"]], d.tipo || "Célula")
      + selectUsuarioModulo("Líder", "liderId", d.liderId, "Sem líder definido")
      + (gerenciador ? multiUsuariosModulo("Moderadores liberados pelo pastor", "moderadores", d.moderadores) : "")
      + multiUsuariosModulo("Membros do grupo", "membros", d.membros)
      + `<div class="dois">${campoModulo("Dia", "dia", d.dia)}
         ${campoModulo("Hora", "hora", d.hora, "time")}</div>`
      + campoModulo("Local", "local", d.local)
      + areaTextoModulo("Descrição", "descricao", d.descricao),
      estaEditandoModulo("grupo"));
  }
  html += itensModulo("grupo").filter(i => podeVerItemModulo(usuario, i))
    .map(item => { const d = item.dados;
      const dentro = gerenciador || d.liderId === usuario.id
        || (d.moderadores || []).includes(usuario.id)
        || (d.membros || []).includes(usuario.id);
      return cartaoModulo(item, d.nome,
        [d.tipo, [d.dia, d.hora].filter(Boolean).join(" às "), d.local, d.descricao,
         d.liderId ? "Líder: " + nomeUsuarioModulo(d.liderId) : "",
         dentro && (d.membros || []).length ? "Membros: " + nomesUsuariosModulo(d.membros) : ""]
          .filter(Boolean).join("\n")); }).join("")
    || `<p class="vazio">Nenhum grupo cadastrado ainda.</p>`;
  if ($("mod-grupos")) $("mod-grupos").innerHTML = html;

  /* Kids */
  html = `<h2>🧒 Kids</h2>
    <p class="nota">O pastor gerencia e pode liberar moderação. Responsável vê só a criança dele.</p>`;
  if (gerenciador || itensModulo("kids-turma").some(i => podeEditarItemModulo(usuario, i))) {
    const d = dadosEditandoModulo("kids-turma");
    html += formularioModulo("kids-turma", "Turma Kids",
      campoModulo("Nome da turma", "nome", d.nome, "text", true)
      + campoModulo("Faixa etária", "faixa", d.faixa)
      + (gerenciador ? multiUsuariosModulo("Moderadores liberados pelo pastor", "moderadores", d.moderadores) : "")
      + `<div class="dois">${campoModulo("Dia", "dia", d.dia)}
         ${campoModulo("Hora", "hora", d.hora, "time")}</div>`
      + campoModulo("Local", "local", d.local),
      estaEditandoModulo("kids-turma"));
    const c = dadosEditandoModulo("kids-crianca");
    html += formularioModulo("kids-crianca", "Criança",
      campoModulo("Nome da criança", "nome", c.nome, "text", true)
      + campoModulo("Nascimento", "nascimento", c.nascimento, "date")
      + selectModulo("Turma", "turmaId", opcoesTurma, c.turmaId)
      + selectUsuarioModulo("Responsável com acesso", "responsavelId", c.responsavelId,
          "Responsável sem acesso ao aplicativo")
      + campoModulo("Nome do responsável", "responsavelNome", c.responsavelNome)
      + campoModulo("Telefone do responsável", "telefone", c.telefone, "tel")
      + areaTextoModulo("Observação para a equipe", "obs", c.obs),
      estaEditandoModulo("kids-crianca"));
  }
  html += itensModulo("kids-turma").filter(i => podeVerItemModulo(usuario, i))
    .map(item => { const d = item.dados;
      return cartaoModulo(item, d.nome,
        [d.faixa, [d.dia, d.hora].filter(Boolean).join(" às "), d.local]
          .filter(Boolean).join("\n")); }).join("")
    || `<p class="vazio">Nenhuma turma Kids cadastrada ainda.</p>`;
  const criancas = itensModulo("kids-crianca")
    .filter(i => podeVerItemModulo(usuario, i));
  if (criancas.length) html += `<h3>Crianças</h3>` + criancas.map(item => {
    const d = item.dados, turma = itemModulo(d.turmaId);
    return cartaoModulo(item, d.nome,
      [turma ? turma.dados.nome : "",
       d.nascimento ? "Nascimento: " + dataBR(d.nascimento) : "",
       "Responsável: " + (d.responsavelNome || nomeUsuarioModulo(d.responsavelId)),
       d.telefone ? "Telefone: " + d.telefone : "", d.obs]
        .filter(Boolean).join("\n"));
  }).join("");
  if ($("mod-kids")) $("mod-kids").innerHTML = html;

  /* Ensino */
  html = `<h2>📚 Ensino</h2>
    <p class="nota">Estudos, escolas e turmas. Você vê onde está inscrito.</p>`;
  if (gerenciador || itensModulo("ensino").some(i => podeEditarItemModulo(usuario, i))) {
    const d = dadosEditandoModulo("ensino");
    html += formularioModulo("ensino", "Estudo, escola ou turma",
      campoModulo("Nome", "nome", d.nome, "text", true)
      + selectModulo("Tipo", "tipo", [["Estudo", "Estudo"], ["Escola", "Escola"],
          ["Turma", "Turma"], ["Curso", "Curso"]], d.tipo || "Estudo")
      + selectUsuarioModulo("Professor", "professorId", d.professorId, "Sem professor definido")
      + multiUsuariosModulo("Alunos inscritos", "alunos", d.alunos)
      + `<div class="dois">${campoModulo("Dia", "dia", d.dia)}
         ${campoModulo("Hora", "hora", d.hora, "time")}</div>`
      + campoModulo("Local", "local", d.local)
      + areaTextoModulo("Descrição", "descricao", d.descricao),
      estaEditandoModulo("ensino"));
  }
  html += itensModulo("ensino").filter(i => podeVerItemModulo(usuario, i))
    .map(item => { const d = item.dados;
      const dentro = gerenciador || d.professorId === usuario.id
        || (d.alunos || []).includes(usuario.id);
      return cartaoModulo(item, d.nome,
        [d.tipo, [d.dia, d.hora].filter(Boolean).join(" às "), d.local, d.descricao,
         d.professorId ? "Professor: " + nomeUsuarioModulo(d.professorId) : "",
         (d.alunos || []).includes(usuario.id) ? "Você está inscrito." : "",
         dentro && (d.alunos || []).length ? "Alunos: " + nomesUsuariosModulo(d.alunos) : ""]
          .filter(Boolean).join("\n")); }).join("")
    || `<p class="vazio">Nenhum estudo, escola ou turma cadastrado ainda.</p>`;
  if ($("mod-ensino")) $("mod-ensino").innerHTML = html;

  /* Patrimônio: Suporte gerencia, Pastoral consulta */
  garantirNumerosPatrimonio();
  const patrimonios = itensModulo("patrimonio")
    .filter(i => podeVerItemModulo(usuario, i) && !(i.dados || {}).excluido);
  html = `<h2>🏛️ Patrimônio</h2>
    <p class="nota">${p.suporte ? "O Suporte gerencia o patrimônio da igreja."
      : "Consulta da Pastoral. Quem gerencia é o Suporte."}</p>`;
  if (pode(p.suporte, "lancar")) {
    const d = dadosEditandoModulo("patrimonio");
    html += formularioModulo("patrimonio", "Item do patrimônio",
      campoModulo("Nome do item", "nome", d.nome, "text", true)
      + campoNumeroPatrimonio(d, estaEditandoModulo("patrimonio"))
      + campoFotoPatrimonio(d)
      + campoModulo("Categoria", "categoria", d.categoria)
      + `<div class="dois">${campoModulo("Quantidade", "quantidade", d.quantidade == null ? 1 : d.quantidade, "number")}
         ${campoModulo("Valor total estimado (R$)", "valor", d.valor, "number")}</div>`
      + campoModulo("Local / unidade", "local", d.local)
      + selectModulo("Estado", "estado", [["Bom", "Bom"], ["Regular", "Regular"],
          ["Precisa de reparo", "Precisa de reparo"], ["Inutilizado", "Inutilizado"]],
          d.estado || "Bom")
      + areaTextoModulo("Observação", "obs", d.obs),
      estaEditandoModulo("patrimonio"));
  }
  const totalPatrimonio = patrimonios.reduce((soma, i) =>
    soma + (Number(i.dados.valor) || 0), 0);
  html += patrimonios.length
    ? `<article class="bloco"><h3>Total estimado</h3><p><strong>${fmt(totalPatrimonio)}</strong>
       em ${patrimonios.length} item(ns) cadastrado(s).</p></article>` : "";
  html += patrimonios.map(item => { const d = item.dados;
    return cartaoModulo(item, d.nome,
      [d.numeroIdentificacao ? "Nº de identificação: " + d.numeroIdentificacao
         : "Sem numeração",
       d.categoria, "Quantidade: " + (d.quantidade || 1),
       "Valor estimado: " + fmt(Number(d.valor) || 0), d.local,
       "Estado: " + (d.estado || "Bom"), d.obs].filter(Boolean).join("\n"),
      d.foto ? `<img class="patrimonio-foto" src="${esc(d.foto)}"
        alt="Foto de ${esc(d.nome)}">` : "");
  }).join("") || `<p class="vazio">Nenhum item de patrimônio cadastrado ainda.</p>`;
  if ($("mod-patrimonio")) $("mod-patrimonio").innerHTML = html;

  /* Contas fixas e variáveis: só Suporte, lembrete 3 dias antes */
  const contas = itensModulo("conta").filter(i => podeVerItemModulo(usuario, i))
    .sort((a, b) => String(proximoVencimentoConta(a.dados) || "9999")
      .localeCompare(String(proximoVencimentoConta(b.dados) || "9999")));
  const vencendo = contas.filter(item => {
    const dias = diasAteDataModulo(proximoVencimentoConta(item.dados));
    return dias !== null && dias <= 3;
  });
  html = `<h2>🧾 Contas fixas e variáveis</h2>
    <p class="nota">Só o Suporte vê. Lembrete a partir de 3 dias antes do vencimento.</p>`;
  if (vencendo.length) html += `<article class="bloco"><h3>⚠️ Vencendo em até 3 dias</h3>`
    + vencendo.map(item => { const d = item.dados;
        const vencimento = proximoVencimentoConta(d);
        const dias = diasAteDataModulo(vencimento);
        return `<p><strong>${esc(d.nome)}</strong>: ${fmt(Number(d.valor) || 0)},
          vence ${dataBR(vencimento)}${dias < 0 ? " (vencida)" : dias === 0 ? " (hoje)" : ""}.</p>`;
      }).join("") + `</article>`;
  if (pode(p.suporte, "lancar")) {
    const d = dadosEditandoModulo("conta");
    html += formularioModulo("conta", "Conta a pagar",
      campoModulo("Nome da conta", "nome", d.nome, "text", true)
      + selectModulo("Tipo", "tipo", [["fixa", "Fixa"], ["variavel", "Variável"]],
          d.tipo || "fixa")
      + `<div class="dois">${campoModulo("Valor (R$)", "valor", d.valor, "number")}
         ${campoModulo("Vencimento", "vencimento", d.vencimento, "date", true)}</div>`
      + selectModulo("Repete", "recorrencia", [["mensal", "Todo mês"],
          ["anual", "Todo ano"], ["unica", "Não repete"]], d.recorrencia || "mensal")
      + areaTextoModulo("Observação", "obs", d.obs),
      estaEditandoModulo("conta"));
  }
  html += contas.map(item => { const d = item.dados;
    const vencimento = proximoVencimentoConta(d);
    const dias = diasAteDataModulo(vencimento);
    const extra = podeEditarItemModulo(usuario, item) && vencimento
      ? `<div class="acoes"><button type="button" class="botao dourado"
           data-mod-acao="pagar-conta" data-id="${esc(item.id)}">Marcar como paga</button></div>` : "";
    return cartaoModulo(item, d.nome,
      [(d.tipo === "fixa" ? "Conta fixa" : "Conta variável"),
       "Valor: " + fmt(Number(d.valor) || 0),
       vencimento ? "Próximo vencimento: " + dataBR(vencimento)
         + (dias < 0 ? " (vencida)" : dias === 0 ? " (hoje)"
           : dias <= 3 ? " (faltam " + dias + " dia(s))" : "") : "Sem vencimento pendente",
       d.pagoEm ? "Último pagamento registrado: " + dataBR(d.pagoEm) : "", d.obs]
        .filter(Boolean).join("\n"), extra);
  }).join("") || `<p class="vazio">Nenhuma conta cadastrada ainda.</p>`;
  if ($("mod-contas")) $("mod-contas").innerHTML = html;

  /* Mural separado por ministério */
  const departamentosMural = departamentos.filter(dep =>
    gerenciador || cadastradoDepartamentoModulo(usuario, dep.id));
  html = `<h2>📌 Mural do ministério</h2>
    <p class="nota">Avisos e recados de cada ministério. Publica quem está cadastrado nele pelo líder ou pelo pastor.</p>`;
  if (departamentosMural.length) {
    const d = dadosEditandoModulo("mural-ministerio");
    html += formularioModulo("mural-ministerio", "Publicar no mural do ministério",
      selectModulo("Ministério", "departamentoId",
        departamentosMural.map(dep => [dep.id, dep.dados.nome]), d.departamentoId)
      + campoModulo("Título", "titulo", d.titulo, "text", true)
      + areaTextoModulo("Recado", "texto", d.texto),
      estaEditandoModulo("mural-ministerio"));
  } else {
    html += `<p class="nota">Você ainda não está cadastrado em nenhum ministério. Peça ao líder ou ao pastor para cadastrar você.</p>`;
  }
  html += itensModulo("mural-ministerio")
    .filter(i => podeVerItemModulo(usuario, i))
    .sort((a, b) => String(b.dados.data || b.criadoEm)
      .localeCompare(String(a.dados.data || a.criadoEm)))
    .map(item => { const d = item.dados;
      const dep = departamentoModulo(d.departamentoId);
      return cartaoModulo(item, d.titulo,
        [(dep ? dep.dados.nome : ""), d.texto,
         (d.autorNome || nomeUsuarioModulo(d.autorId))
           + (d.data ? " · " + dataBR(d.data) : "")].filter(Boolean).join("\n"));
    }).join("") || `<p class="vazio">Nenhum recado nos seus ministérios ainda.</p>`;
  if ($("mod-mural-ministerio")) $("mod-mural-ministerio").innerHTML = html;

  /* Solicitação de visitas */
  html = `<h2>🚪 Solicitar visita</h2>
    <p class="nota">${p.pastoral ? "Solicitações recebidas para a Pastoral atender."
      : "Peça uma visita da igreja. Só você e a Pastoral veem o seu pedido."}</p>`;
  if (p.membro || p.pastoral) {
    const d = dadosEditandoModulo("visita");
    html += formularioModulo("visita", "Solicitação de visita",
      campoModulo("Telefone para contato", "telefone", d.telefone, "tel")
      + campoModulo("Endereço da visita", "endereco", d.endereco, "text", true)
      + areaTextoModulo("Motivo / como podemos ajudar", "motivo", d.motivo)
      + campoModulo("Data preferida", "dataPreferida", d.dataPreferida, "date")
      + (p.pastoral ? selectModulo("Situação", "status",
          [["pendente", "Pendente"], ["agendada", "Agendada"], ["atendida", "Atendida"]],
          d.status || "pendente")
        + areaTextoModulo("Observação da Pastoral", "obsPastoral", d.obsPastoral) : ""),
      estaEditandoModulo("visita"));
  }
  html += itensModulo("visita").filter(i => podeVerItemModulo(usuario, i))
    .sort((a, b) => String(b.criadoEm).localeCompare(String(a.criadoEm)))
    .map(item => { const d = item.dados;
      const rotuloStatus = { pendente: "Pendente", agendada: "Agendada",
        atendida: "Atendida" }[d.status || "pendente"];
      return cartaoModulo(item,
        (p.pastoral ? (d.autorNome || nomeUsuarioModulo(d.autorId)) + " · " : "")
          + "Visita " + rotuloStatus.toLowerCase(),
        [d.endereco, d.telefone ? "Telefone: " + d.telefone : "", d.motivo,
         d.dataPreferida ? "Data preferida: " + dataBR(d.dataPreferida) : "",
         p.pastoral && d.obsPastoral ? "Pastoral: " + d.obsPastoral : ""]
          .filter(Boolean).join("\n"));
    }).join("") || `<p class="vazio">Nenhuma solicitação de visita ainda.</p>`;
  if ($("mod-visitas")) $("mod-visitas").innerHTML = html;
}
document.addEventListener("submit", ev => {
  const form = ev.target.closest(".form-modulo");
  if (!form) return;
  ev.preventDefault();
  const usuario = usuarioAtual(), igreja = igrejaAtual();
  if (!usuario || !igreja) return;
  const tipo = form.dataset.tipo;
  const bruto = new FormData(form);
  const dados = {};
  for (const [chave, valor] of bruto.entries()) {
    if (["membros", "moderadores", "participantes", "alunos"].includes(chave)) {
      dados[chave] = bruto.getAll(chave).map(String);
    } else dados[chave] = String(valor).trim();
  }
  ["valor", "quantidade"].forEach(chave => {
    if (dados[chave] !== undefined && dados[chave] !== "")
      dados[chave] = Number(String(dados[chave]).replace(",", "."));
  });
  const editando = estaEditandoModulo(tipo) ? itemModulo(editandoModulo.id) : null;
  if (editando) {
    if (!podeEditarItemModulo(usuario, editando)) {
      recado("Você não tem permissão para editar este item."); return;
    }
    /* Moderador não muda quem modera; autor não muda a situação da visita. */
    if (!ehGerenciadorUsuario(usuario) && editando.dados.moderadores)
      dados.moderadores = editando.dados.moderadores;
    if (tipo === "visita" && !permissoesUsuario(usuario).pastoral) {
      dados.status = editando.dados.status || "pendente";
      dados.obsPastoral = editando.dados.obsPastoral || "";
      dados.autorId = editando.dados.autorId;
      dados.autorNome = editando.dados.autorNome;
    }
    if (tipo === "conta") dados.pagoEm = editando.dados.pagoEm || "";
    if (tipo === "patrimonio") {
      const erroNumero = aplicarNumeroPatrimonio(dados, editando);
      if (erroNumero) { recado(erroNumero); return; }
      dados.foto = fotoPatrimonioForm === null
        ? (editando.dados.foto || "") : fotoPatrimonioForm;
      fotoPatrimonioForm = null;
    }
    if (tipo === "mural-ministerio") {
      dados.autorId = editando.dados.autorId;
      dados.autorNome = editando.dados.autorNome;
      dados.data = editando.dados.data || hojeISO();
    }
    editando.dados = { ...editando.dados, ...dados };
    editandoModulo = null;
    salvar(); atualizarTudo(); recado("Salvo.");
    return;
  }
  if (!podeCriarTipoModulo(usuario, tipo, dados)) {
    recado("Você não tem permissão para cadastrar neste módulo."); return;
  }
  if (tipo === "mural-ministerio") {
    dados.autorId = usuario.id; dados.autorNome = usuario.nome; dados.data = hojeISO();
  }
  if (tipo === "visita") {
    dados.autorId = usuario.id; dados.autorNome = usuario.nome;
    if (!permissoesUsuario(usuario).pastoral) dados.status = "pendente";
  }
  if (tipo === "conta") dados.pagoEm = "";
  if (tipo === "patrimonio") {
    const erroNumero = aplicarNumeroPatrimonio(dados, null);
    if (erroNumero) { recado(erroNumero); return; }
    dados.foto = fotoPatrimonioForm === null ? "" : fotoPatrimonioForm;
    fotoPatrimonioForm = null;
  }
  estado.modulos = Array.isArray(estado.modulos) ? estado.modulos : [];
  estado.modulos.push({ id: uid(), igrejaId: igreja.id, modulo: tipo, dados,
    criadoPor: usuario.id, criadoEm: hojeISO(), exemplo: !!igreja.exemplo });
  salvar(); atualizarTudo(); recado("Cadastrado.");
});
document.addEventListener("change", async ev => {
  const escolhaNumero = ev.target.closest("[data-numero-patrimonio-escolha]");
  if (escolhaNumero) {
    const form = escolhaNumero.closest("form");
    const campo = form && form.querySelector("[data-numero-patrimonio-campo]");
    if (!campo) return;
    if (campo.dataset.automatico !== "1" && campo.value)
      campo.dataset.proprio = campo.value;
    if (escolhaNumero.value === "proprio") {
      campo.disabled = false; campo.required = true;
      campo.dataset.automatico = "";
      campo.value = campo.dataset.proprio || "";
      campo.placeholder = "Digite o número que o item já tem";
      campo.focus();
    } else if (escolhaNumero.value === "automatico") {
      campo.disabled = true; campo.required = false;
      campo.dataset.automatico = "1";
      campo.value = campo.dataset.proximo || "";
    } else {
      campo.disabled = true; campo.required = false;
      campo.dataset.automatico = "";
      campo.value = ""; campo.placeholder = "Sem numeração";
    }
    return;
  }
  const campoFoto = ev.target.closest("input[data-foto-patrimonio-arquivo]");
  if (!campoFoto) return;
  const arquivo = campoFoto.files[0];
  campoFoto.value = "";
  if (!arquivo) return;
  recado("Preparando a foto…");
  const imagem = await lerLogoDocumento(arquivo, { maximo: 900, alvoBytes: 240000 });
  if (!imagem) { recado("Não consegui ler essa foto. Tente outra."); return; }
  const igreja = igrejaAtual();
  const editando = estaEditandoModulo("patrimonio")
    ? itemModulo(editandoModulo.id) : null;
  const fotoAtual = fotoPatrimonioForm === null
    ? ((editando && editando.dados.foto) || "") : fotoPatrimonioForm;
  const deltaMB = Math.max(0, (bytesImagemGuardada(imagem)
    - bytesImagemGuardada(fotoAtual)) / (1024 * 1024));
  const limiteFoto = verificarLimiteGratis(igreja, "armazenamentoMB",
    estado, hojeISO(), deltaMB || 0.000001);
  if (!limiteFoto.ok) { recado(limiteFoto.mensagem); return; }
  fotoPatrimonioForm = imagem;
  const form = campoFoto.closest("form");
  const previa = form && form.querySelector("[data-foto-patrimonio-previa]");
  if (previa) { previa.src = imagem; previa.hidden = false; }
  const remover = form && form.querySelector("[data-remover-foto-patrimonio]");
  if (remover) remover.hidden = false;
  recado("Foto pronta. Salve o item para guardar.");
});
document.addEventListener("click", ev => {
  const removerFoto = ev.target.closest("[data-remover-foto-patrimonio]");
  if (removerFoto) {
    fotoPatrimonioForm = "";
    const form = removerFoto.closest("form");
    const previa = form && form.querySelector("[data-foto-patrimonio-previa]");
    if (previa) { previa.removeAttribute("src"); previa.hidden = true; }
    removerFoto.hidden = true;
    return;
  }
  const botao = ev.target.closest("[data-mod-acao]");
  if (!botao) return;
  const acao = botao.dataset.modAcao;
  if (acao === "cancelar") {
    editandoModulo = null; fotoPatrimonioForm = null; desenharModulos(); return;
  }
  const item = itemModulo(botao.dataset.id);
  if (!item) return;
  if (acao === "editar") {
    if (!podeEditarItemModulo(usuarioAtual(), item)) return;
    editandoModulo = { tipo: item.modulo, id: item.id };
    fotoPatrimonioForm = null;
    desenharModulos(); window.scrollTo({ top: 0, behavior: "smooth" });
  } else if (acao === "excluir") {
    if (!podeEditarItemModulo(usuarioAtual(), item)) return;
    if (!confirm("Excluir este item?")) return;
    if (item.modulo === "patrimonio") {
      /* Fica guardado como excluído, fora da lista e sem foto, para
         o número automático dele nunca ser reaproveitado. */
      item.dados.excluido = true;
      item.dados.excluidoEm = hojeISO();
      item.dados.foto = "";
    } else {
      estado.modulos = estado.modulos.filter(i => i.id !== item.id);
      if (item.modulo === "departamento") {
        estado.modulos = estado.modulos.filter(i =>
          !(i.dados && i.dados.departamentoId === item.id));
      }
    }
    editandoModulo = null; fotoPatrimonioForm = null;
    salvar(); atualizarTudo(); recado("Excluído.");
  } else if (acao === "pagar-conta") {
    if (!podeEditarItemModulo(usuarioAtual(), item)) return;
    item.dados.pagoEm = hojeISO();
    salvar(); atualizarTudo(); recado("Conta marcada como paga.");
  }
});


/* ---------- início ---------- */
ajustarTextosReais();
const parametrosHash = new URLSearchParams(location.hash.replace(/^#/, ""));
if (MODO_REAL && parametrosHash.get("type") === "recovery"
    && parametrosHash.get("access_token")) {
  tokenRecuperacaoReal = parametrosHash.get("access_token");
  mostrarAcesso();
  $("form-esqueci-senha").hidden = true;
  $("form-codigo-senha").hidden = false;
  document.querySelector("#form-codigo-senha h2").textContent = "Criar senha nova";
  $("codigo-email").closest("label").hidden = true;
  $("codigo-email").required = false;
  $("codigo-redefinicao").closest("label").hidden = true;
  $("codigo-redefinicao").required = false;
  $("codigo-nova-senha").focus();
} else {
  const sessao = usuarioAtual();
  if (MODO_REAL && authReal && sessao && sessao.igrejaId
      && ehUuid(sessao.igrejaId) && !sessao.igrejaId.startsWith("igreja-exemplo")) {
    carregarDadosReais()
      .then(usuarioReal => tentarEntrar(usuarioReal, estado.sessaoArea))
      .catch(() => { guardarAuthReal(null); mostrarAcesso(); });
  } else if (sessao) tentarEntrar(sessao);
  else mostrarAcesso();
}
}
