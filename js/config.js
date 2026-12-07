// ============================================================
//  CONFIGURAÇÃO DO CONTROLE DE GASTOS
//  Dados do projeto Supabase (Project Settings > API Keys)
// ============================================================
window.APP_CONFIG = {
  SUPABASE_URL: "https://tjqfufilhsofoifzjepv.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_1_cjkyGwAOrjuQj-jkkCLA_nvppTD_L",

  // Login só com o usuário: o sistema completa com este domínio.
  // ex.: usuário "marcelo.melo" = marcelo.melo@controlegastos.app no Supabase
  // (se digitar o e-mail completo, também funciona)
  DOMINIO_EMAIL: "@controlegastos.app",

  // Dias antes do vencimento para mostrar o aviso "Vence em breve"
  DIAS_AVISO: 5
};
