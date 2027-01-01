-- SINODO: módulos de 01/01/2027 (Junio)
-- Departamentos com escalas, grupos/células, Kids, ensino,
-- patrimônio, contas fixas e variáveis, mural por ministério e
-- solicitação de visitas.
-- Rodar inteiro no SQL Editor do Supabase uma vez.
-- Não altera dados existentes: cria só a tabela nova e suas regras.

create table if not exists public.sinodo_modulos_itens (
  id uuid primary key,
  igreja_id uuid not null references public.sinodo_igrejas(id) on delete cascade,
  modulo text not null check (modulo in (
    'departamento','escala','grupo','kids-turma','kids-crianca',
    'ensino','patrimonio','conta','mural-ministerio','visita')),
  dados jsonb not null default '{}'::jsonb,
  criado_por uuid,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists sinodo_modulos_itens_igreja_modulo
  on public.sinodo_modulos_itens (igreja_id, modulo);

alter table public.sinodo_modulos_itens enable row level security;

create or replace function public.sinodo_acesso_modulo(p_igreja uuid)
returns table (membro boolean, suporte_papel text, pastoral_nivel text)
language sql stable security definer set search_path = public as $$
  select coalesce(a.membro, a.tipo in ('membro','administrativo')),
         a.suporte_papel, a.pastoral_nivel
  from public.sinodo_acessos a
  where a.user_id = auth.uid() and a.igreja_id = p_igreja
  limit 1;
$$;

drop policy if exists sinodo_modulos_ler on public.sinodo_modulos_itens;
create policy sinodo_modulos_ler on public.sinodo_modulos_itens
for select to authenticated using (
  exists (
    select 1 from public.sinodo_acesso_modulo(igreja_id) a
    where case modulo
      when 'conta' then a.suporte_papel is not null
      when 'patrimonio' then a.suporte_papel is not null or a.pastoral_nivel is not null
      when 'visita' then a.pastoral_nivel is not null
        or dados->>'autorId' = auth.uid()::text
      when 'kids-crianca' then a.pastoral_nivel in ('gerenciador','principal')
        or dados->>'responsavelId' = auth.uid()::text
        or exists (select 1 from public.sinodo_modulos_itens t
                   where t.id::text = dados->>'turmaId'
                     and t.igreja_id = igreja_id and t.modulo = 'kids-turma'
                     and t.dados->'moderadores' ? auth.uid()::text)
      when 'escala' then a.pastoral_nivel in ('gerenciador','principal')
        or dados->'participantes' ? auth.uid()::text
        or exists (select 1 from public.sinodo_modulos_itens d
                   where d.id::text = dados->>'departamentoId'
                     and d.igreja_id = igreja_id and d.modulo = 'departamento'
                     and d.dados->>'liderId' = auth.uid()::text)
      when 'mural-ministerio' then a.pastoral_nivel in ('gerenciador','principal')
        or exists (select 1 from public.sinodo_modulos_itens d
                   where d.id::text = dados->>'departamentoId'
                     and d.igreja_id = igreja_id and d.modulo = 'departamento'
                     and (d.dados->>'liderId' = auth.uid()::text
                          or d.dados->'membros' ? auth.uid()::text))
      else a.membro or a.pastoral_nivel is not null
    end
  )
);

-- Escrita: mesma regra para inserir, atualizar e excluir, com a
-- diferença de que Suporte "lancar" cria patrimônio/conta, mas só
-- Suporte "editar" altera ou exclui.
drop policy if exists sinodo_modulos_criar on public.sinodo_modulos_itens;
create policy sinodo_modulos_criar on public.sinodo_modulos_itens
for insert to authenticated with check (
  exists (
    select 1 from public.sinodo_acesso_modulo(igreja_id) a
    where case modulo
      when 'departamento' then a.pastoral_nivel in ('gerenciador','principal')
      when 'grupo' then a.pastoral_nivel in ('gerenciador','principal')
      when 'kids-turma' then a.pastoral_nivel in ('gerenciador','principal')
      when 'ensino' then a.pastoral_nivel in ('gerenciador','principal')
      when 'escala' then a.pastoral_nivel in ('gerenciador','principal')
        or exists (select 1 from public.sinodo_modulos_itens d
                   where d.id::text = dados->>'departamentoId'
                     and d.igreja_id = igreja_id and d.modulo = 'departamento'
                     and d.dados->>'liderId' = auth.uid()::text)
      when 'kids-crianca' then a.pastoral_nivel in ('gerenciador','principal')
        or exists (select 1 from public.sinodo_modulos_itens t
                   where t.id::text = dados->>'turmaId'
                     and t.igreja_id = igreja_id and t.modulo = 'kids-turma'
                     and t.dados->'moderadores' ? auth.uid()::text)
      when 'patrimonio' then a.suporte_papel in ('lancar','editar')
      when 'conta' then a.suporte_papel in ('lancar','editar')
      when 'mural-ministerio' then dados->>'autorId' = auth.uid()::text
        and (a.pastoral_nivel in ('gerenciador','principal')
          or exists (select 1 from public.sinodo_modulos_itens d
                     where d.id::text = dados->>'departamentoId'
                       and d.igreja_id = igreja_id and d.modulo = 'departamento'
                       and (d.dados->>'liderId' = auth.uid()::text
                            or d.dados->'membros' ? auth.uid()::text)))
      when 'visita' then dados->>'autorId' = auth.uid()::text
        and (a.membro or a.pastoral_nivel is not null)
      else false
    end
  )
);

drop policy if exists sinodo_modulos_editar on public.sinodo_modulos_itens;
create policy sinodo_modulos_editar on public.sinodo_modulos_itens
for update to authenticated using (
  exists (
    select 1 from public.sinodo_acesso_modulo(igreja_id) a
    where case modulo
      when 'departamento' then a.pastoral_nivel in ('gerenciador','principal')
      when 'grupo' then a.pastoral_nivel in ('gerenciador','principal')
        or dados->'moderadores' ? auth.uid()::text
      when 'kids-turma' then a.pastoral_nivel in ('gerenciador','principal')
        or dados->'moderadores' ? auth.uid()::text
      when 'ensino' then a.pastoral_nivel in ('gerenciador','principal')
        or dados->>'professorId' = auth.uid()::text
      when 'escala' then a.pastoral_nivel in ('gerenciador','principal')
        or exists (select 1 from public.sinodo_modulos_itens d
                   where d.id::text = dados->>'departamentoId'
                     and d.igreja_id = igreja_id and d.modulo = 'departamento'
                     and d.dados->>'liderId' = auth.uid()::text)
      when 'kids-crianca' then a.pastoral_nivel in ('gerenciador','principal')
        or exists (select 1 from public.sinodo_modulos_itens t
                   where t.id::text = dados->>'turmaId'
                     and t.igreja_id = igreja_id and t.modulo = 'kids-turma'
                     and t.dados->'moderadores' ? auth.uid()::text)
      when 'patrimonio' then a.suporte_papel = 'editar'
      when 'conta' then a.suporte_papel = 'editar'
      when 'mural-ministerio' then a.pastoral_nivel in ('gerenciador','principal')
        or dados->>'autorId' = auth.uid()::text
        or exists (select 1 from public.sinodo_modulos_itens d
                   where d.id::text = dados->>'departamentoId'
                     and d.igreja_id = igreja_id and d.modulo = 'departamento'
                     and d.dados->>'liderId' = auth.uid()::text)
      when 'visita' then a.pastoral_nivel is not null
        or (dados->>'autorId' = auth.uid()::text
            and coalesce(dados->>'status','pendente') = 'pendente')
      else false
    end
  )
) with check (
  exists (select 1 from public.sinodo_acesso_modulo(igreja_id))
);

drop policy if exists sinodo_modulos_excluir on public.sinodo_modulos_itens;
create policy sinodo_modulos_excluir on public.sinodo_modulos_itens
for delete to authenticated using (
  exists (
    select 1 from public.sinodo_acesso_modulo(igreja_id) a
    where case modulo
      when 'patrimonio' then a.suporte_papel = 'editar'
      when 'conta' then a.suporte_papel = 'editar'
      when 'grupo' then a.pastoral_nivel in ('gerenciador','principal')
        or dados->'moderadores' ? auth.uid()::text
      when 'kids-turma' then a.pastoral_nivel in ('gerenciador','principal')
        or dados->'moderadores' ? auth.uid()::text
      when 'ensino' then a.pastoral_nivel in ('gerenciador','principal')
        or dados->>'professorId' = auth.uid()::text
      when 'escala' then a.pastoral_nivel in ('gerenciador','principal')
        or exists (select 1 from public.sinodo_modulos_itens d
                   where d.id::text = dados->>'departamentoId'
                     and d.igreja_id = igreja_id and d.modulo = 'departamento'
                     and d.dados->>'liderId' = auth.uid()::text)
      when 'kids-crianca' then a.pastoral_nivel in ('gerenciador','principal')
        or exists (select 1 from public.sinodo_modulos_itens t
                   where t.id::text = dados->>'turmaId'
                     and t.igreja_id = igreja_id and t.modulo = 'kids-turma'
                     and t.dados->'moderadores' ? auth.uid()::text)
      when 'mural-ministerio' then a.pastoral_nivel in ('gerenciador','principal')
        or dados->>'autorId' = auth.uid()::text
        or exists (select 1 from public.sinodo_modulos_itens d
                   where d.id::text = dados->>'departamentoId'
                     and d.igreja_id = igreja_id and d.modulo = 'departamento'
                     and d.dados->>'liderId' = auth.uid()::text)
      when 'visita' then a.pastoral_nivel is not null
        or dados->>'autorId' = auth.uid()::text
      else a.pastoral_nivel in ('gerenciador','principal')
    end
  )
);
