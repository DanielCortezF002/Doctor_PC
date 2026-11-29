begin;

-- Internal privileged functions: do not expose this schema.
create schema if not exists dp_private;

revoke all on schema dp_private
from public, anon, authenticated;

grant usage on schema dp_private to authenticated;

-- CREATE SERVICE ORDER: ADMIN ONLY

create or replace function dp_private.dp_create_service_order(
    p_client text,
    p_device text,
    p_issue text,
    p_customer_id uuid default null,
    p_phone text default null,
    p_serial text default null,
    p_accessories text default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_id bigint;
    v_now timestamptz := now();
begin
    if auth.uid() is null
       or (auth.jwt()->'app_metadata'->>'role')
          is distinct from 'doctor_pc_admin' then
        raise exception 'UNAUTHORIZED: Administrador requerido';
    end if;

    if nullif(trim(p_client), '') is null
       or nullif(trim(p_device), '') is null
       or nullif(trim(p_issue), '') is null then
        raise exception 'FIELDS_REQUIRED: Campos obligatorios';
    end if;

    insert into public.dp_service_orders (
        customer_id, client, phone, device, serial,
        accessories, issue, status, history,
        created_at, updated_at
    )
    values (
        p_customer_id,
        trim(p_client), p_phone, trim(p_device),
        p_serial, p_accessories, trim(p_issue),
        'Recibido',
        jsonb_build_array(
            jsonb_build_object(
                'status', 'Recibido',
                'date', v_now
            )
        ),
        v_now, v_now
    )
    returning id into v_id;

    return v_id;
end;
$$;

-- SERVICE TRANSITIONS

create or replace function dp_private.dp_update_order_status(
    p_order_id bigint,
    p_target_status text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_status text;
    v_customer_id uuid;
    v_expected text;
    v_admin boolean;
    v_now timestamptz := now();
begin
    if auth.uid() is null
       or coalesce(auth.jwt()->>'is_anonymous', 'false') = 'true' then
        raise exception 'UNAUTHORIZED: Autenticacion requerida';
    end if;

    v_admin := (
        auth.jwt()->'app_metadata'->>'role'
    ) is not distinct from 'doctor_pc_admin';

    if p_target_status is null then
        raise exception 'INVALID_TRANSITION: Estado obligatorio';
    end if;

    select status, customer_id
    into v_status, v_customer_id
    from public.dp_service_orders
    where id = p_order_id
    for update;

    if not found then
        raise exception 'ORDER_NOT_FOUND: Orden inexistente';
    end if;

    if p_target_status = 'Presupuesto aprobado' then

        if v_admin
           or v_customer_id is distinct from auth.uid() then
            raise exception 'UNAUTHORIZED: Solo el cliente propietario puede aprobar';
        end if;

    elsif not v_admin then

        raise exception 'UNAUTHORIZED: Administrador requerido';

    end if;

    v_expected := case v_status
        when 'Recibido' then 'Diagnostico'
        when 'Diagnostico' then 'Presupuesto emitido'
        when 'Presupuesto emitido' then 'Presupuesto aprobado'
        when 'Presupuesto aprobado' then 'En reparacion'
        when 'En reparacion' then 'Listo para retiro'
        when 'Listo para retiro' then 'Entregado'
        else null
    end;

    if v_expected is null
       or p_target_status is distinct from v_expected then
        raise exception 'INVALID_TRANSITION: Transicion invalida';
    end if;

    if p_target_status = 'Presupuesto emitido' then
        raise exception 'DIAGNOSIS_REQUIRED: Registrar diagnostico y presupuesto';
    end if;

    update public.dp_service_orders
    set status = p_target_status,
        updated_at = v_now,
        history = history || jsonb_build_array(
            jsonb_build_object(
                'status', p_target_status,
                'date', v_now
            )
        )
    where id = p_order_id;
end;
$$;

-- DIAGNOSIS AND QUOTE: ADMIN ONLY

create or replace function dp_private.dp_issue_quote(
    p_order_id bigint,
    p_diagnosis text,
    p_solution text,
    p_parts_cost bigint,
    p_labor_price bigint
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_status text;
    v_now timestamptz := now();
begin
    if auth.uid() is null
       or (auth.jwt()->'app_metadata'->>'role')
          is distinct from 'doctor_pc_admin' then
        raise exception 'UNAUTHORIZED: Administrador requerido';
    end if;

    select status into v_status
    from public.dp_service_orders
    where id = p_order_id
    for update;

    if not found then
        raise exception 'ORDER_NOT_FOUND: Orden inexistente';
    end if;

    if v_status is distinct from 'Diagnostico' then
        raise exception 'INVALID_TRANSITION: La orden debe estar en Diagnostico';
    end if;

    if nullif(trim(p_diagnosis), '') is null
       or nullif(trim(p_solution), '') is null then
        raise exception 'FIELDS_REQUIRED: Diagnostico y solucion obligatorios';
    end if;

    if p_parts_cost is null or p_labor_price is null
       or p_parts_cost < 0 or p_labor_price < 0 then
        raise exception 'AMOUNT_INVALID: Montos invalidos';
    end if;

    if p_parts_cost::numeric + p_labor_price::numeric
       > 9007199254740991 then
        raise exception 'AMOUNT_OVERFLOW: Presupuesto fuera de rango';
    end if;

    update public.dp_service_orders
    set diagnosis = trim(p_diagnosis),
        solution = trim(p_solution),
        parts_cost = p_parts_cost,
        labor_price = p_labor_price,
        status = 'Presupuesto emitido',
        updated_at = v_now,
        history = history || jsonb_build_array(
            jsonb_build_object(
                'status', 'Presupuesto emitido',
                'date', v_now
            )
        )
    where id = p_order_id;
end;
$$;

-- PUBLIC RPC INTERFACE: SECURITY INVOKER

create or replace function public.dp_create_service_order(
    p_client text,
    p_device text,
    p_issue text,
    p_customer_id uuid default null,
    p_phone text default null,
    p_serial text default null,
    p_accessories text default null
)
returns bigint
language sql
security invoker
set search_path = ''
as $$
    select dp_private.dp_create_service_order(
        p_client, p_device, p_issue, p_customer_id,
        p_phone, p_serial, p_accessories
    );
$$;

create or replace function public.dp_update_order_status(
    p_order_id bigint,
    p_target_status text
)
returns void
language sql
security invoker
set search_path = ''
as $$
    select dp_private.dp_update_order_status(
        p_order_id, p_target_status
    );
$$;

create or replace function public.dp_issue_quote(
    p_order_id bigint,
    p_diagnosis text,
    p_solution text,
    p_parts_cost bigint,
    p_labor_price bigint
)
returns void
language sql
security invoker
set search_path = ''
as $$
    select dp_private.dp_issue_quote(
        p_order_id, p_diagnosis, p_solution,
        p_parts_cost, p_labor_price
    );
$$;

-- READ ORDER: EXISTING RLS CONTROLS ACCESS

create or replace function public.dp_get_order_history(
    p_order_id bigint
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
    v_result jsonb;
begin
    if auth.uid() is null
       or coalesce(auth.jwt()->>'is_anonymous', 'false') = 'true' then
        raise exception 'UNAUTHORIZED: Autenticacion requerida';
    end if;

    select to_jsonb(o)
    into v_result
    from public.dp_service_orders o
    where o.id = p_order_id;

    if not found then
        raise exception 'ORDER_NOT_FOUND: Orden no disponible';
    end if;

    return v_result;
end;
$$;

-- EXPLICIT EXECUTION PERMISSIONS

revoke all on function
    dp_private.dp_create_service_order(text,text,text,uuid,text,text,text),
    dp_private.dp_update_order_status(bigint,text),
    dp_private.dp_issue_quote(bigint,text,text,bigint,bigint),
    public.dp_create_service_order(text,text,text,uuid,text,text,text),
    public.dp_update_order_status(bigint,text),
    public.dp_issue_quote(bigint,text,text,bigint,bigint),
    public.dp_get_order_history(bigint)
from public, anon, authenticated;

grant execute on function
    dp_private.dp_create_service_order(text,text,text,uuid,text,text,text),
    dp_private.dp_update_order_status(bigint,text),
    dp_private.dp_issue_quote(bigint,text,text,bigint,bigint),
    public.dp_create_service_order(text,text,text,uuid,text,text,text),
    public.dp_update_order_status(bigint,text),
    public.dp_issue_quote(bigint,text,text,bigint,bigint),
    public.dp_get_order_history(bigint)
to authenticated;

commit;