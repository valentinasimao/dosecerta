-- DoseCerta — draft cloud schema (Supabase / Postgres). NOT applied anywhere yet.
-- The app stays local-first; this is the target for optional accounts and sync (V0.4).
--
-- Three separate areas:
--   catalogo.*  public medicine catalogue (from ANVISA/CMED, read-only to users)
--   ofertas.*   public pharmacy offers from authorised feeds (read-only to users)
--   app.*       private health data — Row Level Security on every table, deny by default
--
-- Rules: money in integer centavos; no CPF, prescriptions or addresses stored; every private
-- row belongs to a profile that belongs to an account; caregivers get access only through
-- explicit, revocable grants; deleting an account deletes everything (ON DELETE CASCADE).

create schema if not exists catalogo;
create schema if not exists ofertas;
create schema if not exists app;

-- ── Public catalogue ───────────────────────────────────────────────
create table catalogo.versao (
  versao text primary key,               -- e.g. 20261009-b0975d3862
  publicado date not null,
  fontes jsonb not null,                 -- URLs, sha256, Last-Modified
  criado_em timestamptz not null default now()
);

create table catalogo.apresentacao (
  ggrem text primary key,                -- CMED presentation code
  versao text not null references catalogo.versao,
  produto text not null,
  substancias text[] not null,
  laboratorio text, cnpj text,
  registro text,                         -- 13-digit ANVISA registration
  apresentacao_texto text not null,
  dosagem text, concentracao text, forma text, via text,
  unidade text, quantidade numeric,
  tipo text, tarja text, restricao_hospitalar boolean,
  situacao_registro text,
  pmc_centavos jsonb,                    -- { "18": 52708, ... } regulated ceilings, not prices
  dados jsonb not null                   -- full record as published
);
create table catalogo.ean (
  ean text not null,
  ggrem text not null references catalogo.apresentacao on delete cascade,
  primary key (ean, ggrem)
);

-- ── Public offers (authorised feeds only) ──────────────────────────
create table ofertas.farmacia (
  id text primary key,                   -- provider:merchant_id
  nome text not null,
  provedor text not null                 -- awin | lomadee | parceiro
);
create table ofertas.oferta (
  id text primary key,
  ggrem text not null references catalogo.apresentacao,
  ean text not null,                     -- offers are matched by barcode only
  farmacia_id text not null references ofertas.farmacia,
  preco_centavos integer not null check (preco_centavos > 0),
  preco_integral_centavos integer check (preco_integral_centavos > 0),
  entrega_centavos integer check (entrega_centavos >= 0),
  prazo_min_dias smallint, prazo_max_dias smallint,
  disponibilidade text not null default 'unknown',
  cobertura text,                        -- 'BR', UF or CEP prefix
  url text, url_afiliado text,
  condicao jsonb,                        -- membership/coupon/PBM, if any
  verificado_em timestamptz not null,
  fonte text not null
);
create index on ofertas.oferta (ggrem);
create table ofertas.historico_preco (   -- append-only, for price history charts
  oferta_id text not null,
  preco_centavos integer not null,
  verificado_em timestamptz not null,
  primary key (oferta_id, verificado_em)
);

-- ── Private data ───────────────────────────────────────────────────
create table app.conta (
  id uuid primary key references auth.users on delete cascade,
  criado_em timestamptz not null default now()
);
create table app.consentimento (          -- LGPD art. 11 I: specific, highlighted consent per purpose
  id bigserial primary key,
  conta_id uuid not null references app.conta on delete cascade,
  finalidade text not null,              -- 'sincronizacao', 'compartilhar_cuidador', 'relato_preco_comunitario'
  versao_texto text not null,
  concedido boolean not null,
  em timestamptz not null default now()
);
create table app.perfil (
  id uuid primary key default gen_random_uuid(),
  conta_id uuid not null references app.conta on delete cascade,
  nome text not null,                    -- a nickname is enough ("Mãe")
  cor text
);
create table app.acesso_cuidador (        -- explicit, revocable sharing of one profile
  perfil_id uuid not null references app.perfil on delete cascade,
  conta_id uuid not null references app.conta on delete cascade,
  papel text not null check (papel in ('leitura','edicao')),
  concedido_em timestamptz not null default now(),
  primary key (perfil_id, conta_id)
);
create table app.medicamento (
  id uuid primary key default gen_random_uuid(),
  perfil_id uuid not null references app.perfil on delete cascade,
  nome text not null,
  principio_ativo text, concentracao text,
  unidade text not null,
  ggrem text references catalogo.apresentacao,  -- optional link to the public catalogue
  codigos_barras text[] not null default '{}',
  estoque numeric not null default 0,
  tamanho_embalagem numeric,
  aviso_dias smallint not null default 7,
  observacoes text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create table app.esquema (                -- schedule exactly as prescribed, entered by the user
  medicamento_id uuid primary key references app.medicamento on delete cascade,
  dose numeric not null check (dose > 0),
  horarios time[] not null,
  dias_semana smallint[] not null default '{}',
  inicio date, fim date
);
create table app.evento_dose (
  id uuid primary key default gen_random_uuid(),
  medicamento_id uuid not null references app.medicamento on delete cascade,
  data date not null, horario time not null,
  status text not null check (status in ('taken','skipped')),
  registrado_em timestamptz not null default now(),
  unique (medicamento_id, data, horario)          -- no duplicate confirmations
);
create table app.movimento_estoque (
  id uuid primary key default gen_random_uuid(),
  medicamento_id uuid not null references app.medicamento on delete cascade,
  delta numeric not null,
  motivo text not null check (motivo in ('compra','ajuste','dose','desfazer','remocao-compra')),
  estoque_depois numeric not null,
  em timestamptz not null default now()
);
create table app.compra (
  id uuid primary key default gen_random_uuid(),
  medicamento_id uuid references app.medicamento on delete cascade,
  perfil_id uuid not null references app.perfil on delete cascade,
  ggrem text references catalogo.apresentacao,
  farmacia text not null,
  unidades numeric not null check (unidades > 0),
  total_centavos integer not null check (total_centavos >= 0),
  data date not null,
  comprado boolean not null              -- false = price seen, not bought
);
create table app.preferencia_notificacao (
  perfil_id uuid primary key references app.perfil on delete cascade,
  push boolean not null default false,
  calendario_privado boolean not null default false,
  horario_compra time
);

-- Community price reports (V1+): separate, minimal, opt-in, no link to health data.
create table ofertas.relato_preco (
  id uuid primary key default gen_random_uuid(),
  ean text not null,
  ggrem text references catalogo.apresentacao,
  farmacia text not null,
  unidades numeric not null check (unidades > 0),
  total_centavos integer not null check (total_centavos > 0),
  data_compra date not null,
  regiao text,                           -- city/UF only
  conta_hash text not null,              -- salted hash for rate limiting / duplicates, not the account id
  status text not null default 'pendente' check (status in ('pendente','aprovado','rejeitado')),
  criado_em timestamptz not null default now()
);

-- ── Row Level Security ─────────────────────────────────────────────
alter table app.conta enable row level security;
alter table app.consentimento enable row level security;
alter table app.perfil enable row level security;
alter table app.acesso_cuidador enable row level security;
alter table app.medicamento enable row level security;
alter table app.esquema enable row level security;
alter table app.evento_dose enable row level security;
alter table app.movimento_estoque enable row level security;
alter table app.compra enable row level security;
alter table app.preferencia_notificacao enable row level security;
alter table ofertas.relato_preco enable row level security;

create function app.pode_ver(p uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from app.perfil where id = p and conta_id = auth.uid())
      or exists (select 1 from app.acesso_cuidador where perfil_id = p and conta_id = auth.uid())
$$;
create function app.pode_editar(p uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from app.perfil where id = p and conta_id = auth.uid())
      or exists (select 1 from app.acesso_cuidador where perfil_id = p and conta_id = auth.uid() and papel = 'edicao')
$$;

create policy conta_dono on app.conta for all using (id = auth.uid()) with check (id = auth.uid());
create policy consent_dono on app.consentimento for all using (conta_id = auth.uid()) with check (conta_id = auth.uid());
create policy perfil_ver on app.perfil for select using (app.pode_ver(id));
create policy perfil_dono on app.perfil for all using (conta_id = auth.uid()) with check (conta_id = auth.uid());
create policy cuidador_dono on app.acesso_cuidador for all
  using (exists (select 1 from app.perfil where id = perfil_id and conta_id = auth.uid()))
  with check (exists (select 1 from app.perfil where id = perfil_id and conta_id = auth.uid()));
create policy med_ver on app.medicamento for select using (app.pode_ver(perfil_id));
create policy med_editar on app.medicamento for all using (app.pode_editar(perfil_id)) with check (app.pode_editar(perfil_id));
create policy esq_ver on app.esquema for select using (app.pode_ver((select perfil_id from app.medicamento m where m.id = medicamento_id)));
create policy esq_editar on app.esquema for all using (app.pode_editar((select perfil_id from app.medicamento m where m.id = medicamento_id))) with check (app.pode_editar((select perfil_id from app.medicamento m where m.id = medicamento_id)));
create policy dose_ver on app.evento_dose for select using (app.pode_ver((select perfil_id from app.medicamento m where m.id = medicamento_id)));
create policy dose_editar on app.evento_dose for all using (app.pode_editar((select perfil_id from app.medicamento m where m.id = medicamento_id))) with check (app.pode_editar((select perfil_id from app.medicamento m where m.id = medicamento_id)));
create policy mov_ver on app.movimento_estoque for select using (app.pode_ver((select perfil_id from app.medicamento m where m.id = medicamento_id)));
create policy mov_editar on app.movimento_estoque for insert with check (app.pode_editar((select perfil_id from app.medicamento m where m.id = medicamento_id)));
create policy compra_ver on app.compra for select using (app.pode_ver(perfil_id));
create policy compra_editar on app.compra for all using (app.pode_editar(perfil_id)) with check (app.pode_editar(perfil_id));
create policy notif_dono on app.preferencia_notificacao for all using (app.pode_editar(perfil_id)) with check (app.pode_editar(perfil_id));
-- Community reports: users may only insert; reading goes through an aggregated view after moderation.
create policy relato_inserir on ofertas.relato_preco for insert with check (auth.uid() is not null and status = 'pendente');

-- Public schemas are read-only to clients.
grant usage on schema catalogo, ofertas to anon, authenticated;
grant select on all tables in schema catalogo to anon, authenticated;
grant select on ofertas.farmacia, ofertas.oferta to anon, authenticated;
revoke all on ofertas.relato_preco from anon;
grant insert on ofertas.relato_preco to authenticated;
