# RECORD ROOM

Sua coleção do Discogs como uma prateleira de discos: capas em 3D, vinil
personalizável, player do Spotify e estatísticas.

- **Front:** React + Vite (site estático).
- **Back:** Supabase — uma Edge Function (`supabase/functions/api`) faz o
  login com o Discogs, assina as chamadas à API e guarda as personalizações
  dos discos no Postgres (`supabase/migrations`).

Nenhum segredo vai para o navegador: o consumer secret do Discogs e o token
de cada usuário ficam só no servidor. O navegador guarda apenas a sessão do
app (um token assinado pelo servidor).

## Variáveis

| Onde | Arquivo | O que |
|---|---|---|
| Front (público) | `.env` | `VITE_API_URL` — endereço da função |
| Função (secreto) | `supabase/functions/.env` | `DISCOGS_CONSUMER_KEY`, `DISCOGS_CONSUMER_SECRET`, `SESSION_SECRET`, `ALLOWED_ORIGINS`, `API_PUBLIC_URL` (só local) |

Modelos em `.env.example` e `supabase/functions/.env.example`. Os dois `.env`
estão no `.gitignore`.

## Rodar local

Precisa do Docker Desktop aberto.

```bash
pnpm install
pnpm sb:start      # Postgres + API local (aplica as migrations)
pnpm sb:fn         # a Edge Function, em http://127.0.0.1:54321/functions/v1/api
pnpm dev           # o app, em http://localhost:3000
```

## Publicar

1. Crie um projeto em [supabase.com](https://supabase.com) e anote o
   *project ref* (o `xxxx` de `https://xxxx.supabase.co`).
2. Ligue este repositório ao projeto (pede a senha do banco, a que você
   definiu ao criar o projeto — dá para trocar em Project Settings → Database):
   ```bash
   pnpm exec supabase login
   pnpm exec supabase link xxxx
   ```
   A CLI v3 roda **no local por padrão**: tudo que mexe no projeto hospedado
   leva `--remote` e pede confirmação (responda `y`).
3. Segredos da função em produção — copie `supabase/functions/.env` para
   `supabase/functions/.env.production`, **apague a linha `API_PUBLIC_URL`**
   e troque `ALLOWED_ORIGINS` pelo endereço do site publicado. Depois:
   ```bash
   pnpm exec supabase secrets set --env-file supabase/functions/.env.production
   ```
4. Banco (cria as tabelas) e função:
   ```bash
   pnpm sb:migrate                                   # = supabase db push --remote
   pnpm exec supabase migration list --remote        # confere: Local e Remote iguais
   pnpm exec supabase db advisors --remote --type security
   pnpm sb:deploy-fn                                 # publica a função (sem Docker)
   ```
5. Front: publique a pasta `dist` (`pnpm build`) em qualquer host estático
   (Vercel, Netlify, Cloudflare Pages…), com
   `VITE_API_URL=https://xxxx.supabase.co/functions/v1/api` e redirecionando
   todas as rotas para `index.html` (é uma SPA).
6. No [Discogs → Developers](https://www.discogs.com/settings/developers), o
   app pode ficar com qualquer callback: a função manda a dela a cada login.

## Scripts

`pnpm dev` · `pnpm build` · `pnpm check` (Biome) · `pnpm sb:start` /
`sb:stop` / `sb:fn` / `sb:migrate` / `sb:deploy-fn`
