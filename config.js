/* SINODO — configuração.
   Vazio = versão de teste, dados só neste aparelho.
   Para uso real, preencher com a URL do projeto e a chave pública
   (anon/publishable) depois de rodar migracao-sinodo.sql.
   Nunca colocar chave secreta aqui.
   contatoDesenvolvedor: link de contato que Junio informar
   (por exemplo, WhatsApp ou e-mail). Vazio = botão preparado,
   sem fingir envio, até Junio passar o contato.
   podcastArmazenamentoNuvem: porta preparada para o áudio do
   podcast na versão real (por exemplo, bucket de armazenamento
   do banco, com Pastoral enviando e membro ouvindo o publicado).
   Vazio = neste teste o áudio enviado fica guardado só neste
   aparelho (IndexedDB), sem fingir que subiu para os membros.
   areaDono: porta preparada para a conta real de Desenvolvedor: Angel, K. na versão real, com as igrejas, planos, pagamentos,
   vencimentos e bloqueio/liberação no banco (ver migracao-sinodo.sql).
   Vazio = neste teste Desenvolvedor: Angel, K. pede a senha de teste
   (não aparece na tela) e os dados ficam só neste aparelho; a
   ligação real entre aparelhos e a cobrança entram depois. */
window.SINODO_CONFIG = { supabaseUrl: "", supabaseAnonKey: "",
  contatoDesenvolvedor: "", podcastArmazenamentoNuvem: "", areaDono: "" };
