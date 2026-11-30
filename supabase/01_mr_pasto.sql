-- =====================================================================================
-- MR. PASTO – banco de dados (Supabase / PostgreSQL) — schema próprio "mrpasto"
--
-- Roda no MESMO projeto do Mr. Control, sem tocar em nada dele: tudo aqui fica dentro do
-- schema "mrpasto" (o Mr. Control usa o "public"). Pode rodar de novo sem perder dados.
-- Antes: Integrations → Data API → Settings → Exposed schemas: deixe "public" E "mrpasto".
-- No final, rode a linha do "primeiro administrador" com o seu nome, usuário e senha.
--
-- Hierarquia (igual ao Mr. Control / Mr. Report):
--  * Administrador (usuário + senha): todas as fazendas; cadastra fazendas e pessoas.
--  * Técnico (usuário + senha): só as fazendas liberadas; edita tudo nelas.
--  * Capataz (usuário + senha) e Equipe da fazenda (só a senha da fazenda): lançamentos de campo
--    (salga, pesagens, curral, movimentação, avaliações, estoque, agenda); não altera cadastros.
-- Nenhuma tabela é acessível direto pelo app: tudo passa pelas funções abaixo, que conferem a sessão.
-- =====================================================================================

create schema if not exists mrpasto;
drop function if exists mrpasto.teste();   -- função de teste da instalação inicial
create extension if not exists pgcrypto with schema extensions;

-- ---------- tabelas ----------
create table if not exists mrpasto.fazendas (
  id         text primary key check (id ~ '^[a-z0-9][a-z0-9-]{1,39}$'),
  nome       text not null,
  senha_hash text not null,
  ativa      boolean not null default true,
  criada_em  timestamptz not null default now()
);
create table if not exists mrpasto.pessoas (
  id         serial primary key,
  nome       text not null,
  usuario    text not null unique check (usuario ~ '^[a-z0-9]+(\.[a-z0-9]+)+$'),
  senha_hash text not null,
  papel      text not null check (papel in ('adm', 'tecnico', 'capataz')),
  ativa      boolean not null default true,
  criado_em  timestamptz not null default now()
);
create table if not exists mrpasto.pessoa_fazendas (
  pessoa_id  int  not null references mrpasto.pessoas(id) on delete cascade,
  fazenda_id text not null references mrpasto.fazendas(id) on delete cascade,
  primary key (pessoa_id, fazenda_id)
);
create table if not exists mrpasto.sessoes (
  token      text primary key,
  fazenda_id text references mrpasto.fazendas(id) on delete cascade,   -- equipe da fazenda
  pessoa_id  int  references mrpasto.pessoas(id)  on delete cascade,   -- administrador, técnico ou capataz
  criado_em  timestamptz not null default now(),
  expira_em  timestamptz not null default now() + interval '180 days',
  check ((fazenda_id is null) <> (pessoa_id is null))
);
create table if not exists mrpasto.login_falhas (
  quando timestamptz not null default now(),
  ip     text
);
create index if not exists login_falhas_quando on mrpasto.login_falhas(quando);
create table if not exists mrpasto.registro (
  id         bigserial primary key,
  quando     timestamptz not null default now(),
  fazenda_id text references mrpasto.fazendas(id) on delete cascade,
  autor      text not null,
  acao       text not null,
  detalhe    text
);
create index if not exists registro_faz on mrpasto.registro(fazenda_id, quando desc);

-- Dados do app: um registro por item (lote, pasto, pesagem, animal…). "versao" cresce a cada gravação,
-- e o app baixa só o que mudou desde a última vez (funciona bem com dezenas de milhares de animais).
create sequence if not exists mrpasto.registros_versao;
create table if not exists mrpasto.registros (
  fazenda_id     text   not null references mrpasto.fazendas(id) on delete cascade,
  colecao        text   not null check (colecao ~ '^[a-zA-Z]{2,40}$'),
  id             text   not null check (length(id) between 1 and 80),
  dados          jsonb,                      -- null quando excluído
  excluido       boolean not null default false,
  versao         bigint not null default nextval('mrpasto.registros_versao'),
  atualizado_em  timestamptz not null default now(),
  atualizado_por text,
  primary key (fazenda_id, colecao, id)
);
create index if not exists registros_versao_idx on mrpasto.registros(fazenda_id, versao);

-- RLS ligado e nenhum acesso direto: o app só usa as funções abaixo
alter table mrpasto.fazendas        enable row level security;
alter table mrpasto.pessoas         enable row level security;
alter table mrpasto.pessoa_fazendas enable row level security;
alter table mrpasto.sessoes         enable row level security;
alter table mrpasto.login_falhas    enable row level security;
alter table mrpasto.registro        enable row level security;
alter table mrpasto.registros       enable row level security;
revoke all on mrpasto.fazendas, mrpasto.pessoas, mrpasto.pessoa_fazendas, mrpasto.sessoes,
              mrpasto.login_falhas, mrpasto.registro, mrpasto.registros from anon, authenticated;
revoke all on sequence mrpasto.registros_versao from anon, authenticated;

-- ---------- quem é a sessão ----------
create or replace function mrpasto._ip()
returns text language sql stable as $$
  select coalesce(
    nullif(current_setting('request.headers', true)::jsonb ->> 'cf-connecting-ip', ''),
    nullif(trim(split_part(coalesce(current_setting('request.headers', true)::jsonb ->> 'x-forwarded-for', ''), ',', 1)), ''),
    'desconhecido');
$$;
create or replace function mrpasto._sessao(p_token text)
returns mrpasto.sessoes language sql stable security definer set search_path = mrpasto as $$
  select * from mrpasto.sessoes where token = p_token and expira_em > now();
$$;
-- 'adm' | 'tecnico' | 'capataz' | 'equipe' (senha da fazenda) | null (sessão inválida ou desativada)
create or replace function mrpasto._papel(s mrpasto.sessoes)
returns text language sql stable set search_path = mrpasto as $$
  select case when s.token is null then null
              when s.fazenda_id is not null then (select 'equipe' from mrpasto.fazendas where id = s.fazenda_id and ativa)
              else (select papel from mrpasto.pessoas where id = s.pessoa_id and ativa) end;
$$;
create or replace function mrpasto._acessa(s mrpasto.sessoes, p_fazenda text)
returns boolean language sql stable set search_path = mrpasto as $$
  select case mrpasto._papel(s)
           when 'adm' then exists (select 1 from mrpasto.fazendas where id = p_fazenda)
           when 'equipe' then s.fazenda_id = p_fazenda
           when 'tecnico' then exists (select 1 from mrpasto.pessoa_fazendas pf join mrpasto.fazendas f on f.id = pf.fazenda_id
                                       where pf.pessoa_id = s.pessoa_id and pf.fazenda_id = p_fazenda and f.ativa)
           when 'capataz' then exists (select 1 from mrpasto.pessoa_fazendas pf join mrpasto.fazendas f on f.id = pf.fazenda_id
                                       where pf.pessoa_id = s.pessoa_id and pf.fazenda_id = p_fazenda and f.ativa)
           else false end;
$$;
create or replace function mrpasto._autor(s mrpasto.sessoes)
returns text language sql stable set search_path = mrpasto as $$
  select case when s.fazenda_id is not null then 'equipe da ' || coalesce((select nome from mrpasto.fazendas where id = s.fazenda_id), s.fazenda_id)
              else coalesce((select nome from mrpasto.pessoas where id = s.pessoa_id), '?') end;
$$;
create or replace function mrpasto._exige(p_token text, p_papeis text[], p_fazenda text default null)
returns mrpasto.sessoes language plpgsql stable set search_path = mrpasto as $$
declare s mrpasto.sessoes;
begin
  s := mrpasto._sessao(p_token);
  if s.token is null or mrpasto._papel(s) is null then raise exception 'sessao_expirada' using errcode = '28000'; end if;
  if not (mrpasto._papel(s) = any(p_papeis)) then raise exception 'sem_permissao' using errcode = '42501'; end if;
  if p_fazenda is not null and not mrpasto._acessa(s, p_fazenda) then raise exception 'sem_permissao' using errcode = '42501'; end if;
  return s;
end $$;
create or replace function mrpasto._fazendas_de(p_pessoa int, p_papel text)
returns jsonb language sql stable set search_path = mrpasto as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'nome', f.nome) order by f.nome), '[]')
  from mrpasto.fazendas f
  where f.ativa and (p_papel = 'adm' or exists (select 1 from mrpasto.pessoa_fazendas pf where pf.pessoa_id = p_pessoa and pf.fazenda_id = f.id));
$$;
create or replace function mrpasto._bloqueado(v_ip text)
returns boolean language sql stable set search_path = mrpasto as $$
  select (select count(*) from mrpasto.login_falhas where ip = v_ip and quando > now() - interval '15 minutes') >= 10
      or (select count(*) from mrpasto.login_falhas where quando > now() - interval '15 minutes') >= 150;
$$;
create or replace function mrpasto._registrar(p_fazenda text, p_autor text, p_acao text, p_detalhe text)
returns void language sql set search_path = mrpasto as $$
  insert into mrpasto.registro(fazenda_id, autor, acao, detalhe) values (p_fazenda, p_autor, p_acao, left(p_detalhe, 500));
$$;

-- ---------- login ----------
-- Equipe da fazenda: só a senha da fazenda.
create or replace function mrpasto.entrar(p_senha text, p_lembrar boolean default true)
returns jsonb language plpgsql security definer set search_path = mrpasto, extensions as $$
declare f record; tok text; v_ip text := mrpasto._ip();
begin
  delete from mrpasto.login_falhas where quando < now() - interval '1 day';
  delete from mrpasto.sessoes where expira_em < now();
  if mrpasto._bloqueado(v_ip) then return jsonb_build_object('erro', 'muitas_tentativas'); end if;
  if coalesce(p_senha, '') <> '' and length(p_senha) <= 200 then
    select * into f from mrpasto.fazendas where ativa and senha_hash = extensions.crypt(p_senha, senha_hash) limit 1;
    if found then
      tok := encode(extensions.gen_random_bytes(24), 'hex');
      insert into mrpasto.sessoes(token, fazenda_id, expira_em)
      values (tok, f.id, now() + case when coalesce(p_lembrar, true) then interval '180 days' else interval '12 hours' end);
      return jsonb_build_object('token', tok, 'papel', 'equipe', 'nome', null,
        'fazendas', jsonb_build_array(jsonb_build_object('id', f.id, 'nome', f.nome)));
    end if;
  end if;
  insert into mrpasto.login_falhas(ip) values (v_ip);
  perform pg_sleep(1);
  return jsonb_build_object('erro', 'senha_invalida');
end $$;

-- Administradores, técnicos e capatazes: usuário (nome.sobrenome) + senha própria.
create or replace function mrpasto.entrar_usuario(p_usuario text, p_senha text, p_lembrar boolean default true)
returns jsonb language plpgsql security definer set search_path = mrpasto, extensions as $$
declare p mrpasto.pessoas; tok text; v_ip text := mrpasto._ip();
begin
  delete from mrpasto.login_falhas where quando < now() - interval '1 day';
  delete from mrpasto.sessoes where expira_em < now();
  if mrpasto._bloqueado(v_ip) then return jsonb_build_object('erro', 'muitas_tentativas'); end if;
  select * into p from mrpasto.pessoas where usuario = lower(trim(coalesce(p_usuario, ''))) and ativa;
  if p.id is null or coalesce(p_senha, '') = '' or length(p_senha) > 200 or p.senha_hash <> extensions.crypt(p_senha, p.senha_hash) then
    insert into mrpasto.login_falhas(ip) values (v_ip);
    perform pg_sleep(1);
    return jsonb_build_object('erro', 'usuario_invalido');
  end if;
  tok := encode(extensions.gen_random_bytes(24), 'hex');
  insert into mrpasto.sessoes(token, pessoa_id, expira_em)
  values (tok, p.id, now() + case when coalesce(p_lembrar, true) then interval '180 days' else interval '12 hours' end);
  return jsonb_build_object('token', tok, 'papel', p.papel, 'nome', p.nome, 'usuario', p.usuario,
                            'fazendas', mrpasto._fazendas_de(p.id, p.papel));
end $$;

create or replace function mrpasto.sair(p_token text)
returns void language sql security definer set search_path = mrpasto as $$
  delete from mrpasto.sessoes where token = p_token;
$$;

-- fazendas da sessão (o app atualiza ao abrir: acesso dado ou retirado vale sem sair)
create or replace function mrpasto.minhas_fazendas(p_token text)
returns jsonb language plpgsql security definer set search_path = mrpasto as $$
declare s mrpasto.sessoes;
begin
  s := mrpasto._exige(p_token, array['adm', 'tecnico', 'capataz', 'equipe']);
  if mrpasto._papel(s) = 'equipe' then
    return (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'nome', nome)), '[]') from mrpasto.fazendas where id = s.fazenda_id and ativa);
  end if;
  return mrpasto._fazendas_de(s.pessoa_id, mrpasto._papel(s));
end $$;

create or replace function mrpasto.trocar_senha(p_token text, p_atual text, p_nova text)
returns void language plpgsql security definer set search_path = mrpasto, extensions as $$
declare s mrpasto.sessoes; p mrpasto.pessoas;
begin
  s := mrpasto._exige(p_token, array['adm', 'tecnico', 'capataz']);
  select * into p from mrpasto.pessoas where id = s.pessoa_id;
  if p.senha_hash <> extensions.crypt(coalesce(p_atual, ''), p.senha_hash) then raise exception 'senha_atual_errada' using errcode = 'P0001'; end if;
  if length(coalesce(p_nova, '')) < 6 + 2 * (mrpasto._papel(s) <> 'capataz')::int then raise exception 'senha_curta_pessoa' using errcode = 'P0001'; end if;
  update mrpasto.pessoas set senha_hash = extensions.crypt(p_nova, extensions.gen_salt('bf')) where id = p.id;
  delete from mrpasto.sessoes where pessoa_id = p.id and token <> p_token;   -- sai dos outros aparelhos
end $$;

-- ---------- dados da fazenda ----------
-- Coleções que capataz e equipe da fazenda podem gravar (lançamentos de campo).
create or replace function mrpasto._colecao_de_campo(p_colecao text)
returns boolean language sql immutable as $$
  select p_colecao = any(array['fornecimentos','pesagens','pesagensAnimais','animais','alocacoesAnimais','ajustes',
                               'ocupacoes','logsLotes','avaliacoes','movEstoque','batidas','eventos']);
$$;

-- Baixa o que mudou desde "p_desde" (0 = tudo). Vem em páginas de até 5.000 registros ("mais" = há outra página).
create or replace function mrpasto.carregar(p_token text, p_fazenda text, p_desde bigint default 0)
returns jsonb language plpgsql security definer set search_path = mrpasto as $$
declare lim int := 5000; linhas jsonb; n int; ate bigint;
begin
  perform mrpasto._exige(p_token, array['adm', 'tecnico', 'capataz', 'equipe'], p_fazenda);
  select coalesce(jsonb_agg(jsonb_build_object('c', r.colecao, 'id', r.id, 'd', r.dados, 'x', r.excluido) order by r.versao), '[]'),
         count(*), coalesce(max(r.versao), coalesce(p_desde, 0))
    into linhas, n, ate
    from (select * from mrpasto.registros where fazenda_id = p_fazenda and versao > coalesce(p_desde, 0) order by versao limit lim) r;
  return jsonb_build_object('registros', linhas, 'versao', ate, 'mais', n >= lim,
                            'fazenda', (select jsonb_build_object('id', id, 'nome', nome) from mrpasto.fazendas where id = p_fazenda));
end $$;

-- Grava um lote de mudanças: [{c: coleção, id, d: dados | null, x: excluído}] (até 1.000 por chamada).
create or replace function mrpasto.salvar(p_token text, p_fazenda text, p_mudancas jsonb)
returns jsonb language plpgsql security definer set search_path = mrpasto as $$
declare s mrpasto.sessoes; papel text; autor text; m jsonb; n int := 0;
begin
  s := mrpasto._exige(p_token, array['adm', 'tecnico', 'capataz', 'equipe'], p_fazenda);
  papel := mrpasto._papel(s);
  autor := mrpasto._autor(s);
  if jsonb_typeof(p_mudancas) <> 'array' or jsonb_array_length(p_mudancas) > 1000 then raise exception 'lote_invalido' using errcode = 'P0001'; end if;
  for m in select * from jsonb_array_elements(p_mudancas) loop
    if coalesce(m ->> 'c', '') !~ '^[a-zA-Z]{2,40}$' or length(coalesce(m ->> 'id', '')) not between 1 and 80 then
      raise exception 'registro_invalido' using errcode = 'P0001'; end if;
    if papel in ('capataz', 'equipe') and not mrpasto._colecao_de_campo(m ->> 'c') then
      raise exception 'sem_permissao' using errcode = '42501'; end if;
    if length(coalesce((m -> 'd')::text, '')) > 50000 then raise exception 'registro_grande' using errcode = 'P0001'; end if;
    insert into mrpasto.registros(fazenda_id, colecao, id, dados, excluido, versao, atualizado_em, atualizado_por)
    values (p_fazenda, m ->> 'c', m ->> 'id',
            case when coalesce((m ->> 'x')::boolean, false) then null else m -> 'd' end,
            coalesce((m ->> 'x')::boolean, false), nextval('mrpasto.registros_versao'), now(), autor)
    on conflict (fazenda_id, colecao, id) do update
      set dados = excluded.dados, excluido = excluded.excluido, versao = excluded.versao,
          atualizado_em = excluded.atualizado_em, atualizado_por = excluded.atualizado_por;
    n := n + 1;
  end loop;
  return jsonb_build_object('gravados', n);
end $$;

create or replace function mrpasto.registro_fazenda(p_token text, p_fazenda text)
returns jsonb language plpgsql security definer set search_path = mrpasto as $$
begin
  perform mrpasto._exige(p_token, array['adm', 'tecnico'], p_fazenda);
  return (select coalesce(jsonb_agg(jsonb_build_object('quando', quando, 'autor', autor, 'acao', acao, 'detalhe', detalhe) order by quando desc), '[]')
          from (select * from mrpasto.registro where fazenda_id = p_fazenda or (fazenda_id is null and acao like '%pessoa%') order by quando desc limit 200) r);
end $$;

-- ---------- cadastros (só administrador) ----------
create or replace function mrpasto.adm_listar_fazendas(p_token text)
returns jsonb language plpgsql security definer set search_path = mrpasto as $$
begin
  perform mrpasto._exige(p_token, array['adm']);
  return (select coalesce(jsonb_agg(jsonb_build_object(
            'id', f.id, 'nome', f.nome, 'ativa', f.ativa, 'criada_em', f.criada_em,
            'n_registros', (select count(*) from mrpasto.registros r where r.fazenda_id = f.id and not r.excluido),
            'ultima_alteracao', (select max(atualizado_em) from mrpasto.registros r where r.fazenda_id = f.id),
            'pessoas', (select coalesce(jsonb_agg(p.nome order by p.nome), '[]') from mrpasto.pessoa_fazendas pf join mrpasto.pessoas p on p.id = pf.pessoa_id
                        where pf.fazenda_id = f.id and p.ativa)) order by f.nome), '[]')
          from mrpasto.fazendas f);
end $$;

create or replace function mrpasto.adm_salvar_fazenda(p_token text, p_id text, p_nome text, p_senha text, p_ativa boolean default true)
returns jsonb language plpgsql security definer set search_path = mrpasto, extensions as $$
declare s mrpasto.sessoes; existe boolean; autor text;
begin
  s := mrpasto._exige(p_token, array['adm']);
  autor := mrpasto._autor(s);
  p_id := lower(trim(coalesce(p_id, '')));
  if p_id !~ '^[a-z0-9][a-z0-9-]{1,39}$' then raise exception 'codigo_invalido' using errcode = 'P0001'; end if;
  if coalesce(trim(p_nome), '') = '' then raise exception 'nome_obrigatorio' using errcode = 'P0001'; end if;
  if coalesce(p_senha, '') <> '' then
    if length(p_senha) < 6 then raise exception 'senha_curta' using errcode = 'P0001'; end if;
    if exists (select 1 from mrpasto.fazendas f where f.id <> p_id and f.senha_hash = extensions.crypt(p_senha, f.senha_hash)) then
      raise exception 'senha_repetida' using errcode = 'P0001'; end if;
  end if;
  select true into existe from mrpasto.fazendas where id = p_id;
  if existe is null then
    if coalesce(p_senha, '') = '' then raise exception 'senha_equipe_obrigatoria' using errcode = 'P0001'; end if;
    insert into mrpasto.fazendas(id, nome, senha_hash, ativa) values (p_id, trim(p_nome), extensions.crypt(p_senha, extensions.gen_salt('bf')), coalesce(p_ativa, true));
    perform mrpasto._registrar(p_id, autor, 'cadastrou a fazenda', trim(p_nome));
  else
    update mrpasto.fazendas set nome = trim(p_nome), ativa = coalesce(p_ativa, true) where id = p_id;
    if coalesce(p_senha, '') <> '' then
      update mrpasto.fazendas set senha_hash = extensions.crypt(p_senha, extensions.gen_salt('bf')) where id = p_id;
      delete from mrpasto.sessoes where fazenda_id = p_id;        -- troca de senha derruba a equipe logada
    end if;
    if not coalesce(p_ativa, true) then delete from mrpasto.sessoes where fazenda_id = p_id; end if;
    perform mrpasto._registrar(p_id, autor, 'alterou a fazenda', trim(p_nome) || case when coalesce(p_senha, '') <> '' then ' (nova senha)' else '' end
                                                                 || case when coalesce(p_ativa, true) then '' else ' (desativada)' end);
  end if;
  return jsonb_build_object('id', p_id, 'criada', existe is null);
end $$;

create or replace function mrpasto.adm_listar_pessoas(p_token text)
returns jsonb language plpgsql security definer set search_path = mrpasto as $$
begin
  perform mrpasto._exige(p_token, array['adm']);
  return (select coalesce(jsonb_agg(jsonb_build_object(
            'id', p.id, 'nome', p.nome, 'usuario', p.usuario, 'papel', p.papel, 'ativa', p.ativa,
            'fazendas', (select coalesce(jsonb_agg(pf.fazenda_id order by pf.fazenda_id), '[]') from mrpasto.pessoa_fazendas pf where pf.pessoa_id = p.id))
            order by p.ativa desc, p.nome), '[]')
          from mrpasto.pessoas p);
end $$;

create or replace function mrpasto.adm_salvar_pessoa(p_token text, p_id int, p_nome text, p_usuario text, p_senha text,
                                                     p_papel text, p_ativa boolean, p_fazendas text[])
returns int language plpgsql security definer set search_path = mrpasto, extensions as $$
declare s mrpasto.sessoes; v_id int := p_id; autor text;
begin
  s := mrpasto._exige(p_token, array['adm']);
  autor := mrpasto._autor(s);
  p_usuario := lower(trim(coalesce(p_usuario, '')));
  if coalesce(trim(p_nome), '') = '' then raise exception 'nome_obrigatorio' using errcode = 'P0001'; end if;
  if p_usuario !~ '^[a-z0-9]+(\.[a-z0-9]+)+$' then raise exception 'usuario_invalido_formato' using errcode = 'P0001'; end if;
  if p_papel not in ('adm', 'tecnico', 'capataz') then raise exception 'papel_invalido' using errcode = 'P0001'; end if;
  if exists (select 1 from mrpasto.pessoas where usuario = p_usuario and id is distinct from v_id) then
    raise exception 'usuario_repetido' using errcode = 'P0001'; end if;
  if coalesce(p_senha, '') <> '' and length(p_senha) < 6 + 2 * (p_papel <> 'capataz')::int then raise exception 'senha_curta_pessoa' using errcode = 'P0001'; end if;
  -- não deixa ficar sem nenhum administrador ativo
  if v_id is not null and (p_papel <> 'adm' or not coalesce(p_ativa, true))
     and exists (select 1 from mrpasto.pessoas where id = v_id and papel = 'adm' and ativa)
     and (select count(*) from mrpasto.pessoas where papel = 'adm' and ativa) <= 1 then
    raise exception 'ultimo_adm' using errcode = 'P0001'; end if;
  if v_id is null then
    if coalesce(p_senha, '') = '' then raise exception 'senha_obrigatoria' using errcode = 'P0001'; end if;
    insert into mrpasto.pessoas(nome, usuario, senha_hash, papel, ativa)
    values (trim(p_nome), p_usuario, extensions.crypt(p_senha, extensions.gen_salt('bf')), p_papel, coalesce(p_ativa, true)) returning id into v_id;
    perform mrpasto._registrar(null, autor, 'cadastrou a pessoa', trim(p_nome) || ' (' || p_papel || ')');
  else
    if not exists (select 1 from mrpasto.pessoas where id = v_id) then raise exception 'pessoa_inexistente' using errcode = 'P0001'; end if;
    update mrpasto.pessoas set nome = trim(p_nome), usuario = p_usuario, papel = p_papel, ativa = coalesce(p_ativa, true) where id = v_id;
    if coalesce(p_senha, '') <> '' then update mrpasto.pessoas set senha_hash = extensions.crypt(p_senha, extensions.gen_salt('bf')) where id = v_id; end if;
    if (coalesce(p_senha, '') <> '' or not coalesce(p_ativa, true)) and v_id is distinct from s.pessoa_id then
      delete from mrpasto.sessoes where pessoa_id = v_id; end if;    -- vale na hora
    perform mrpasto._registrar(null, autor, 'alterou a pessoa', trim(p_nome) || ' (' || p_papel || case when coalesce(p_ativa, true) then '' else ', desativada' end || ')');
  end if;
  delete from mrpasto.pessoa_fazendas where pessoa_id = v_id;
  if p_papel in ('tecnico', 'capataz') and p_fazendas is not null then
    insert into mrpasto.pessoa_fazendas(pessoa_id, fazenda_id)
    select v_id, f.id from mrpasto.fazendas f where f.id = any(p_fazendas) on conflict do nothing;
  end if;
  return v_id;
end $$;

-- ---------- primeiro administrador (rode no SQL Editor; não funciona pelo app) ----------
create or replace function mrpasto.definir_primeiro_adm(p_nome text, p_usuario text, p_senha text)
returns text language plpgsql security definer set search_path = mrpasto, extensions as $$
begin
  if exists (select 1 from mrpasto.pessoas where papel = 'adm' and ativa) then
    return 'Já existe administrador no Mr. Pasto. Cadastre as próximas pessoas pelo app (Acesso → Pessoas).';
  end if;
  if lower(trim(p_usuario)) !~ '^[a-z0-9]+(\.[a-z0-9]+)+$' then raise exception 'Usuário deve ser nome.sobrenome (minúsculas, sem acento)'; end if;
  if length(coalesce(p_senha, '')) < 8 then raise exception 'A senha precisa ter pelo menos 8 caracteres'; end if;
  insert into mrpasto.pessoas(nome, usuario, senha_hash, papel) values (trim(p_nome), lower(trim(p_usuario)), extensions.crypt(p_senha, extensions.gen_salt('bf')), 'adm')
  on conflict (usuario) do update set senha_hash = excluded.senha_hash, papel = 'adm', ativa = true, nome = excluded.nome;
  return 'Administrador do Mr. Pasto criado. Entre no app com o usuário ' || lower(trim(p_usuario)) || '.';
end $$;

-- ---------- permissões: o app (chave pública) só executa as funções abaixo — só no schema mrpasto ----------
revoke execute on all functions in schema mrpasto from public, anon, authenticated;
grant usage on schema mrpasto to anon;
grant execute on function
  mrpasto.entrar(text, boolean), mrpasto.entrar_usuario(text, text, boolean), mrpasto.sair(text), mrpasto.minhas_fazendas(text),
  mrpasto.trocar_senha(text, text, text), mrpasto.carregar(text, text, bigint), mrpasto.salvar(text, text, jsonb),
  mrpasto.registro_fazenda(text, text),
  mrpasto.adm_listar_fazendas(text), mrpasto.adm_salvar_fazenda(text, text, text, text, boolean),
  mrpasto.adm_listar_pessoas(text), mrpasto.adm_salvar_pessoa(text, int, text, text, text, text, boolean, text[])
to anon;
notify pgrst, 'reload schema';

select 'Mr. Pasto instalado no schema mrpasto. Agora rode a linha do primeiro administrador.' as resultado;

-- ============ DEPOIS DE RODAR TUDO ACIMA ============
-- Troque nome, usuário (nome.sobrenome) e senha (8+ caracteres) pelos seus e rode só esta linha:
-- select mrpasto.definir_primeiro_adm('Seu Nome Completo', 'nome.sobrenome', 'uma-senha-forte');
