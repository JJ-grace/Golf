-- 高爾夫球隊成績：自己的 schema，不碰同一個專案裡其他 app 的東西。
-- Supabase 的網路連線不准沒有 where 的 update，所以只有一列的 golf.club 也要寫 where only_one。
-- 外面只碰得到最下面五個 public.golf_* 函式；資料表沒有開放給任何人。
create schema golf;
revoke all on schema golf from public;

-- 只有一列：網址的鑰匙和管理碼都只存雜湊
create table golf.club (
  only_one boolean primary key default true check (only_one),
  view_hash text not null,              -- sha256(網址鑰匙)
  code_hash text not null,              -- bcrypt(6 碼管理碼)
  rev bigint not null default 1,        -- 每次存檔加 1，手機用它判斷有沒有新資料
  fails int not null default 0,
  locks int not null default 0,
  locked_until timestamptz
);
-- 球員、月份、設定，一筆一列
create table golf.docs (
  kind text not null check (kind in ('player', 'month', 'settings')),
  id text not null,
  v int not null default 1,
  data jsonb not null check (jsonb_typeof(data) = 'object' and length(data::text) < 40000),
  primary key (kind, id)
);
-- 打對管理碼的手機；只存權杖的雜湊
create table golf.devices (
  token_hash text primary key,
  created_at timestamptz not null default now(),
  seen_at timestamptz not null default now()
);
alter table golf.club enable row level security;
alter table golf.docs enable row level security;
alter table golf.devices enable row level security;

create function golf.h(t text) returns text language sql immutable set search_path = '' as
$$ select encode(sha256(convert_to(coalesce(t, ''), 'UTF8')), 'hex') $$;
create function golf.key_ok(p_key text) returns boolean language sql stable set search_path = '' as
$$ select length(p_key) between 20 and 64 and exists (select 1 from golf.club where view_hash = golf.h(p_key)) $$;
create function golf.token_ok(p_token text) returns boolean language sql stable set search_path = '' as
$$ select length(p_token) = 64 and exists (select 1 from golf.devices where token_hash = golf.h(p_token)) $$;
create function golf.docs_for(is_admin boolean) returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('k', kind, 'id', id, 'v', v, 'd',
    case when is_admin or kind <> 'month' then data else jsonb_build_object('id', data->'id', 'year', data->'year', 'month', data->'month', 'published', data->'published') end)), '[]'::jsonb)
  from golf.docs where is_admin or kind <> 'month' or jsonb_typeof(data->'published') = 'object' $$;

-- 讀資料。看的人只拿得到公布過的；沒有新資料就只回 rev。
create function public.golf_pull(p_key text, p_token text default null, p_rev bigint default -1) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r bigint; a boolean;
begin
  if not coalesce(golf.key_ok(p_key), false) then return jsonb_build_object('error', 'key'); end if;
  a := coalesce(golf.token_ok(p_token), false);
  if a then update golf.devices set seen_at = now() where token_hash = golf.h(p_token) and seen_at < now() - interval '1 day'; end if;
  select rev into r from golf.club;
  if r = p_rev then return jsonb_build_object('rev', r, 'admin', a); end if;
  return jsonb_build_object('rev', r, 'admin', a, 'docs', golf.docs_for(a));
end $$;

-- 打管理碼。要先有網址鑰匙才能試；錯 5 次鎖 15 分鐘，再錯就加倍，最多一天。已經登入的手機不受影響。
create function public.golf_login(p_key text, p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c golf.club; t text;
begin
  if not coalesce(golf.key_ok(p_key), false) then return jsonb_build_object('error', 'key'); end if;
  select * into c from golf.club for update;
  if c.locked_until > now() then return jsonb_build_object('error', 'locked', 'wait', ceil(extract(epoch from c.locked_until - now()))); end if;
  if coalesce(p_code, '') !~ '^[0-9]{6}$' or extensions.crypt(p_code, c.code_hash) <> c.code_hash then
    if c.fails + 1 >= 5 then
      update golf.club set fails = 0, locks = locks + 1, locked_until = now() + least(interval '15 minutes' * power(2, least(c.locks, 10)), interval '1 day')
        where only_one returning locked_until into c.locked_until;
      return jsonb_build_object('error', 'locked', 'wait', ceil(extract(epoch from c.locked_until - now())));
    end if;
    update golf.club set fails = fails + 1 where only_one;
    return jsonb_build_object('error', 'code', 'left', 4 - c.fails);
  end if;
  update golf.club set fails = 0, locks = 0, locked_until = null where only_one;
  t := encode(extensions.gen_random_bytes(32), 'hex');
  insert into golf.devices (token_hash) values (golf.h(t));
  delete from golf.devices where token_hash not in (select token_hash from golf.devices order by seen_at desc, created_at desc limit 30);
  return jsonb_build_object('token', t);
end $$;

-- 存檔：一批一起成功或一起不算。v 是手機手上那份的版本（新的一筆是 0），對不上就代表別支手機改過。
create function public.golf_save(p_key text, p_token text, p_docs jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare x jsonb; bad jsonb; r bigint;
begin
  if not coalesce(golf.key_ok(p_key), false) then return jsonb_build_object('error', 'key'); end if;
  if not coalesce(golf.token_ok(p_token), false) then return jsonb_build_object('error', 'token'); end if;
  if coalesce(jsonb_typeof(p_docs), '') <> 'array' or jsonb_array_length(p_docs) not between 1 and 200 then return jsonb_build_object('error', 'bad'); end if;
  perform 1 from golf.club for update;
  for x in select * from jsonb_array_elements(p_docs) loop
    if not coalesce(jsonb_typeof(x->'d') = 'object' and length((x->'d')::text) < 40000 and x->>'v' ~ '^[0-9]{1,9}$' and case x->>'k'
        when 'player' then x->>'id' ~ '^p[0-9]{2,4}$' and x->'d'->>'id' = x->>'id' and length(x->'d'->>'name') between 1 and 20
        when 'month' then x->>'id' ~ '^1[0-9]{2}-(0[1-9]|1[0-2])$' and x->'d'->>'id' = x->>'id'
        when 'settings' then x->>'id' = 'main' and x->'d'->>'year' ~ '^1[0-9]{2}$'
        else false end, false)
    then return jsonb_build_object('error', 'bad'); end if;
  end loop;
  select jsonb_agg(jsonb_build_object('k', e->>'k', 'id', e->>'id', 'v', coalesce(d.v, 0), 'd', d.data)) into bad
    from jsonb_array_elements(p_docs) e left join golf.docs d on d.kind = e->>'k' and d.id = e->>'id'
    where coalesce(d.v, 0) <> (e->>'v')::int;
  if bad is not null then return jsonb_build_object('conflict', bad); end if;
  if (select count(*) from golf.docs) > 1500 then return jsonb_build_object('error', 'full'); end if;
  insert into golf.docs as d (kind, id, v, data) select e->>'k', e->>'id', 1, e->'d' from jsonb_array_elements(p_docs) e
    on conflict (kind, id) do update set v = d.v + 1, data = excluded.data;
  update golf.club set rev = rev + 1 where only_one returning rev into r;
  return jsonb_build_object('rev', r);
end $$;

-- 換管理碼：其他手機都要重打
create function public.golf_set_code(p_key text, p_token text, p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce(golf.key_ok(p_key), false) then return jsonb_build_object('error', 'key'); end if;
  if not coalesce(golf.token_ok(p_token), false) then return jsonb_build_object('error', 'token'); end if;
  if coalesce(p_code, '') !~ '^[0-9]{6}$' then return jsonb_build_object('error', 'bad'); end if;
  update golf.club set code_hash = extensions.crypt(p_code, extensions.gen_salt('bf', 8)), fails = 0, locks = 0, locked_until = null where only_one;
  delete from golf.devices where token_hash <> golf.h(p_token);
  return jsonb_build_object('ok', true);
end $$;

-- 換網址：舊網址馬上失效
create function public.golf_new_key(p_key text, p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare k text;
begin
  if not coalesce(golf.key_ok(p_key), false) then return jsonb_build_object('error', 'key'); end if;
  if not coalesce(golf.token_ok(p_token), false) then return jsonb_build_object('error', 'token'); end if;
  select string_agg(substr('abcdefghjkmnpqrstuvwxyz23456789', 1 + get_byte(b, i) % 31, 1), '') into k
    from (select extensions.gen_random_bytes(28) b) s, generate_series(0, 27) i;
  update golf.club set view_hash = golf.h(k) where only_one;
  return jsonb_build_object('key', k);
end $$;

revoke all on all tables in schema golf from public, anon, authenticated, service_role;
revoke all on all functions in schema golf from public, anon, authenticated, service_role;
revoke all on function public.golf_pull(text, text, bigint), public.golf_login(text, text), public.golf_save(text, text, jsonb), public.golf_set_code(text, text, text), public.golf_new_key(text, text) from public, anon, authenticated, service_role;
grant execute on function public.golf_pull(text, text, bigint), public.golf_login(text, text), public.golf_save(text, text, jsonb), public.golf_set_code(text, text, text), public.golf_new_key(text, text) to anon;
