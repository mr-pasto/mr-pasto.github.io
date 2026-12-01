-- Mr. Pasto – anexos (nota fiscal e outros documentos das entradas de estoque)
-- Rode DEPOIS do 01_mr_pasto.sql. Pode rodar de novo sem problema (não apaga anexos existentes).
--
-- Os arquivos ficam numa tabela própria, fora da sincronização dos dados: só são baixados quando
-- alguém abre o anexo. Fotos são reduzidas no aparelho antes do envio; o limite por arquivo é 4 MB.

create table if not exists mrpasto.anexos (
  fazenda_id text not null references mrpasto.fazendas(id) on delete cascade,
  id text not null check (length(id) between 1 and 80),
  nome text not null check (length(nome) between 1 and 200),
  tipo text not null check (length(tipo) between 1 and 100),
  tamanho int not null check (tamanho between 1 and 4194304),
  dados bytea not null,
  criado_em timestamptz not null default now(),
  criado_por text,
  primary key (fazenda_id, id)
);

-- Ninguém acessa a tabela direto: só pelas funções abaixo, que conferem a sessão.
alter table mrpasto.anexos enable row level security;
revoke all on mrpasto.anexos from anon, authenticated;

-- Envia (ou substitui) um anexo. p_dados em base64.
create or replace function mrpasto.anexo_salvar(p_token text, p_fazenda text, p_id text, p_nome text, p_tipo text, p_dados text)
returns jsonb language plpgsql security definer set search_path = mrpasto as $$
declare s mrpasto.sessoes; b bytea; usado bigint;
begin
  s := mrpasto._exige(p_token, array['adm', 'tecnico', 'capataz', 'equipe'], p_fazenda);
  b := decode(p_dados, 'base64');
  if length(b) = 0 or length(b) > 4194304 then raise exception 'anexo_grande' using errcode = 'P0001'; end if;
  -- Teto por fazenda (300 MB) para não estourar o plano gratuito do banco.
  select coalesce(sum(tamanho), 0) into usado from mrpasto.anexos where fazenda_id = p_fazenda and id <> p_id;
  if usado + length(b) > 314572800 then raise exception 'anexos_cheio' using errcode = 'P0001'; end if;
  insert into mrpasto.anexos(fazenda_id, id, nome, tipo, tamanho, dados, criado_por)
  values (p_fazenda, p_id, left(p_nome, 200), left(p_tipo, 100), length(b), b, mrpasto._autor(s))
  on conflict (fazenda_id, id) do update
    set nome = excluded.nome, tipo = excluded.tipo, tamanho = excluded.tamanho, dados = excluded.dados,
        criado_em = now(), criado_por = excluded.criado_por;
  return jsonb_build_object('ok', true, 'tamanho', length(b));
end $$;

-- Baixa um anexo (base64).
create or replace function mrpasto.anexo_baixar(p_token text, p_fazenda text, p_id text)
returns jsonb language plpgsql security definer set search_path = mrpasto as $$
declare a mrpasto.anexos;
begin
  perform mrpasto._exige(p_token, array['adm', 'tecnico', 'capataz', 'equipe'], p_fazenda);
  select * into a from mrpasto.anexos where fazenda_id = p_fazenda and id = p_id;
  if a.id is null then raise exception 'anexo_nao_encontrado' using errcode = 'P0001'; end if;
  return jsonb_build_object('nome', a.nome, 'tipo', a.tipo, 'dados', encode(a.dados, 'base64'));
end $$;

create or replace function mrpasto.anexo_excluir(p_token text, p_fazenda text, p_id text)
returns jsonb language plpgsql security definer set search_path = mrpasto as $$
begin
  perform mrpasto._exige(p_token, array['adm', 'tecnico', 'capataz', 'equipe'], p_fazenda);
  delete from mrpasto.anexos where fazenda_id = p_fazenda and id = p_id;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function mrpasto.anexo_salvar(text, text, text, text, text, text) from public;
revoke all on function mrpasto.anexo_baixar(text, text, text) from public;
revoke all on function mrpasto.anexo_excluir(text, text, text) from public;
grant execute on function mrpasto.anexo_salvar(text, text, text, text, text, text) to anon;
grant execute on function mrpasto.anexo_baixar(text, text, text) to anon;
grant execute on function mrpasto.anexo_excluir(text, text, text) to anon;

-- Faz o PostgREST enxergar as funções novas na hora.
notify pgrst, 'reload schema';
