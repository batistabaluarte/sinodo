/* SINODO — configuração real (Junio autorizou em 30/12/2026).
   Banco: projeto Supabase existente da Baluarte, tabelas sinodo_*
   separadas, sem alterar dados da igreja. Rodar migracao-sinodo.sql
   inteiro no SQL Editor antes de publicar esta versão.
   Só chave pública (publishable); nunca chave secreta aqui.
   O banco real só é usado em redesinodo.com.br (e www); no link de
   teste local e nas igrejas de exemplo marcadas EXEMPLO, o SINODO
   continua no aparelho, para conhecer sem cadastrar cliente real.
   contatoDesenvolvedor: pedido guardado em
   sinodo_contatos_desenvolvedor e listado com notificação em
   Desenvolvedor: Angel, K.; o e-mail do desenvolvedor não aparece.
   podcastArmazenamentoNuvem: bucket privado sinodo-podcast, Pastoral
   envia e a comunidade da própria igreja ouve o publicado.
   areaDono: conta real de Desenvolvedor: Angel, K. (e-mail e senha),
   liberada na tabela sinodo_donos.
   redefinicaoSenhaEmail: envio real pelo Supabase Auth (link para
   redesinodo.com.br); sem fingir envio quando a rede falhar. */
window.SINODO_CONFIG = {
  supabaseUrl: "https://ytqyhltjguowhqthdhcf.supabase.co",
  supabaseAnonKey: "sb_publishable_aa75QdG1SfRsLDwmcd3tSw_HzoitAKa",
  contatoDesenvolvedor: "sinodo_contatos_desenvolvedor",
  podcastArmazenamentoNuvem: "sinodo-podcast",
  areaDono: "sinodo_donos",
  redefinicaoSenhaEmail: "supabase-auth-recover",
  dominioReal: "redesinodo.com.br"
};
