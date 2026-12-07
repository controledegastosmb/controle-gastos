// ============================================================
//  CONFIGURAÇÃO DO CONTROLE DE GASTOS
//  Cole aqui os dados do seu projeto Supabase
//  (Supabase > Project Settings > API)
//  Enquanto ficar em branco, o sistema funciona em "modo local"
//  (dados salvos só no navegador, bom para testar).
// ============================================================
window.APP_CONFIG = {
  SUPABASE_URL: "",        // ex.: "https://abcdefgh.supabase.co"
  SUPABASE_ANON_KEY: "",   // chave "anon public"

  // Login só com o usuário: o sistema completa com este domínio.
  // ex.: usuário "marcelo.melo" + domínio "@gmail.com" = marcelo.melo@gmail.com
  // (se digitar o e-mail completo, também funciona)
  DOMINIO_EMAIL: "@gmail.com",

  // Dias antes do vencimento para mostrar o aviso "Vence em breve"
  DIAS_AVISO: 5
};
