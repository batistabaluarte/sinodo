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
   aparelho (IndexedDB), sem fingir que subiu para os membros. */
window.SINODO_CONFIG = { supabaseUrl: "", supabaseAnonKey: "",
  contatoDesenvolvedor: "", podcastArmazenamentoNuvem: "" };
