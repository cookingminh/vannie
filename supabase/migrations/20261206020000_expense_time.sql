-- Expenses can carry the time they happened, so the calendar can show a spending
-- log (e.g. a snack bought on the way, logged on the spot with the current time).

alter table public.expenses add column spent_at time;

grant update (spent_at) on public.expenses to authenticated;

drop function if exists public.save_expense(uuid, uuid, text, bigint, public.spend_category, date, uuid, uuid[], uuid, text);

create or replace function public.save_expense(
  p_trip_id uuid,
  p_id uuid,
  p_title text,
  p_amount bigint,
  p_category public.spend_category,
  p_spent_on date,
  p_paid_by uuid,
  p_split uuid[],
  p_activity_id uuid default null,
  p_note text default null,
  p_spent_at time default null
)
returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare
  v_id uuid := p_id;
  v_user uuid;
begin
  if coalesce(array_length(p_split, 1), 0) = 0 then
    raise exception 'Chọn ít nhất một người để chia';
  end if;
  foreach v_user in array p_split loop
    if not public.is_member_of(p_trip_id, v_user) then
      raise exception 'Chỉ chia cho thành viên của chuyến đi';
    end if;
  end loop;

  if v_id is null then
    insert into public.expenses (trip_id, title, amount, category, spent_on, spent_at, paid_by, activity_id, note)
    values (p_trip_id, trim(p_title), p_amount, p_category, p_spent_on, p_spent_at, p_paid_by, p_activity_id,
            nullif(trim(p_note), ''))
    returning id into v_id;
  else
    update public.expenses
       set title = trim(p_title), amount = p_amount, category = p_category, spent_on = p_spent_on,
           spent_at = p_spent_at, paid_by = p_paid_by, activity_id = p_activity_id, note = nullif(trim(p_note), '')
     where id = v_id and trip_id = p_trip_id;
    if not found then
      raise exception 'Không tìm thấy khoản chi';
    end if;
    delete from public.expense_shares where expense_id = v_id;
  end if;

  insert into public.expense_shares (expense_id, trip_id, user_id)
  select v_id, p_trip_id, u from (select distinct unnest(p_split) as u) s;

  return v_id;
end;
$$;

revoke execute on function public.save_expense(uuid, uuid, text, bigint, public.spend_category, date, uuid, uuid[], uuid, text, time)
  from public, anon;
grant execute on function public.save_expense(uuid, uuid, text, bigint, public.spend_category, date, uuid, uuid[], uuid, text, time)
  to authenticated;
