# 💰 Controle de Gastos — como publicar

Sistema on-line e gratuito (Supabase + GitHub Pages), igual aos outros.

## 1. Supabase (banco e login)
1. Em https://supabase.com crie um projeto novo, ex.: **controle-gastos** (região *South America – São Paulo*).
2. Vá em **SQL Editor → New query**, cole todo o arquivo `supabase/schema.sql` e clique em **Run**.
3. Vá em **Authentication → Users → Add user → Create new user**:
   - E-mail: `marcelo.melo@gmail.com` (ou o e-mail que preferir)
   - Senha: a sua
   - Marque **Auto Confirm User**
4. Vá em **Project Settings → API** e copie a **Project URL** e a chave **anon public**.

## 2. Configurar
Abra `js/config.js` e preencha:
```js
SUPABASE_URL: "https://xxxx.supabase.co",
SUPABASE_ANON_KEY: "cole-a-chave-anon",
DOMINIO_EMAIL: "@gmail.com",   // o domínio do e-mail que você cadastrou
```
Assim o login é só com o usuário (ex.: `marcelo.melo`).

## 3. GitHub Pages
1. Crie um repositório, ex.: **controle-gastos**.
2. Envie as pastas e arquivos (index.html, css/, js/) — *Add file → Upload files*.
3. **Settings → Pages → Branch: main / (root) → Save**.
4. Em 1–2 minutos o site fica em `https://SEU-USUARIO.github.io/controle-gastos/`.

> Dica: no celular, abra o site e use "Adicionar à tela inicial" para virar um ícone de app.

## Como usar
- **Dashboard**: onde você mais gastou no mês, ranking por categoria comparando com o mês anterior, gráfico dos últimos 12 meses e a categoria campeã de cada mês. Clique no gráfico para abrir o mês ou a categoria.
- **Despesas**: toque numa categoria (Cartão, Água, Luz, Gás, Internet...) para lançar rápido, ou no botão **+**. Marque ✓ para pagar, ✏️ para editar, 🗑️ para excluir.
- **Parcelado**: informe o nº de parcelas e o sistema cria uma por mês.
- **Fixas**: marque "Despesa fixa" e, no mês seguinte, use **🔁 Copiar fixas do mês anterior**.
- **Categorias**: crie, renomeie, mude a cor ou exclua.
- **Exportar (CSV)**: abre no Excel.

Sem o Supabase configurado, o sistema funciona em **modo local** (dados só no navegador) — bom para testar.
