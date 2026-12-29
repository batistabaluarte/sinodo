/* SINODO — configuração.
   Vazio = versão de teste, dados só neste aparelho.
   Para uso real, preencher com a URL do projeto e a chave pública
   (anon/publishable) depois de rodar migracao-sinodo.sql.
   Nunca colocar chave secreta aqui.
   contatoDesenvolvedor: porta real dos pedidos de contato.
   Em vez de mandar por e-mail, o pedido do formulário (nome,
   telefone, e-mail, igreja, cargo na igreja e motivo ou mensagem)
   fica guardado e aparece com notificação de novo pedido na área
   Desenvolvedor: Angel, K., para marcar como visto ou atendido.
   O e-mail do desenvolvedor não aparece para ninguém, nem neste
   arquivo. Vazio = neste teste local o pedido fica guardado neste
   aparelho e listado na área do desenvolvedor; na versão real, a
   tabela de contatos da migração guarda o pedido no banco e a
   área do desenvolvedor mostra a notificação.
   podcastArmazenamentoNuvem: porta preparada para o áudio do
   podcast na versão real (por exemplo, bucket de armazenamento
   do banco, com Pastoral enviando e membro ouvindo o publicado).
   Vazio = neste teste o áudio enviado fica guardado só neste
   aparelho (IndexedDB), sem fingir que subiu para os membros.
   areaDono: porta preparada para a conta real de Desenvolvedor: Angel, K. na versão real, com as igrejas, planos, pagamentos,
   vencimentos e bloqueio/liberação no banco (ver migracao-sinodo.sql).
   Vazio = neste teste Desenvolvedor: Angel, K. pede a senha de teste
   (não aparece na tela) e os dados ficam só neste aparelho; a
   ligação real entre aparelhos e a cobrança entram depois.
   redefinicaoSenhaEmail: porta real do Esqueci minha senha.
   Vazio = neste teste local nenhum e-mail é enviado e nada finge
   que enviou; o pedido fica registrado neste aparelho, a Pastoral
   redefine a senha de todos da igreja dela e Desenvolvedor: Angel,
   K. redefine a senha do pastor. Na versão real, preencher com o
   serviço de envio: o link ou código para criar a senha nova chega
   no e-mail da pessoa, com validade curta, sem mostrar a senha
   atual de ninguém. Ver sinodo_pedidos_senha na migração. */
window.SINODO_CONFIG = { supabaseUrl: "", supabaseAnonKey: "",
  contatoDesenvolvedor: "", podcastArmazenamentoNuvem: "", areaDono: "",
  redefinicaoSenhaEmail: "" };
