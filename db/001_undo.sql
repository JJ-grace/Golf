-- 整個拿掉。會刪掉所有成績，先備份 golf.docs。
drop function public.golf_pull(text, text, bigint), public.golf_login(text, text), public.golf_save(text, text, jsonb), public.golf_set_code(text, text, text), public.golf_new_key(text, text);
drop schema golf cascade;
