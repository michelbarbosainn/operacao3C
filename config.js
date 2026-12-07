// Ambiente de homologação: configuração fechada por padrão.
// Não inserir service_role, secret keys ou credenciais.
window.INNOVA_PCD_CONFIG = Object.freeze({
  environment: 'homologacao',
  supabaseUrl: 'https://sinytzdvqrgztwxcvccd.supabase.co',
  supabasePublishableKey: 'SUBSTITUIR_CHAVE_PUBLICA_HOMOLOGACAO'
});
