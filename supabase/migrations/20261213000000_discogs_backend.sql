-- Backend do RECORD ROOM: login com o Discogs e personalizações dos discos.
--
-- Nenhuma tabela é lida pelo navegador: tudo passa pela Edge Function `api`
-- (que usa a service role). RLS ligado e sem policies + sem grants para
-- anon/authenticated = a Data API pública não enxerga nada daqui.

-- Login em andamento (OAuth 1.0a): o segredo do request token fica aqui
-- entre o "login" e o "callback" (alguns minutos).
create table public.oauth_requests (
  token       text primary key,
  secret      text not null,
  return_to   text not null,
  created_at  timestamptz not null default now()
);

-- Uma linha por usuário do Discogs que entrou no app. O access token do
-- Discogs nunca sai do servidor.
create table public.accounts (
  discogs_id     bigint primary key,
  username       text not null,
  access_token   text not null,
  access_secret  text not null,
  -- trocar este número invalida todas as sessões (ex.: "sair de todo lugar")
  session_version integer not null default 1,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- Personalização de cada disco: capa, contracapa, miolo, zoom e vinil.
create table public.artwork (
  discogs_id  bigint not null references public.accounts (discogs_id) on delete cascade,
  release_id  bigint not null,
  data        jsonb not null,
  updated_at  timestamptz not null default now(),
  primary key (discogs_id, release_id),
  constraint artwork_data_size check (pg_column_size(data) < 4096)
);

alter table public.oauth_requests enable row level security;
alter table public.accounts       enable row level security;
alter table public.artwork        enable row level security;

revoke all on public.oauth_requests, public.accounts, public.artwork
  from anon, authenticated;
