-- ============================================================
-- Migration 002: Service Functions
-- Doctor PC — Technical service operations
-- ============================================================
-- DO NOT apply to production without DIRECTOR approval.
-- Requires: schema.sql tables already applied.
-- Rollback: See bottom of this file.
-- ============================================================

begin;

-- ─── Create Service Order ───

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
language plpgsql
security definer
set search_path = public
as $$
declare
    v_id bigint;
    v_now timestamptz := now();
    v_history jsonb;
begin
    -- Authorization: at least authenticated
    if (select auth.uid()) is null then
        raise exception 'UNAUTHORIZED: Se requiere autenticacion';
    end if;

    -- Validation
    if length(trim(p_client)) = 0 then
        raise exception 'FIELDS_REQUIRED: Cliente obligatorio';
    end if;
    if length(trim(p_device)) = 0 then
        raise exception 'FIELDS_REQUIRED: Equipo obligatorio';
    end if;
    if length(trim(p_issue)) = 0 then
        raise exception 'FIELDS_REQUIRED: Falla obligatoria';
    end if;

    -- If customer_id supplied, it must match the caller or caller must be admin
    if p_customer_id is not null
       and p_customer_id <> (select auth.uid())
       and public.dp_caller_role() <> 'doctor_pc_admin' then
        raise exception 'UNAUTHORIZED: No puede crear ordenes para otro cliente';
    end if;

    v_history := jsonb_build_array(
        jsonb_build_object('status', 'Recibido', 'date', v_now)
    );

    insert into public.dp_service_orders (
        customer_id, client, phone, device, serial,
        accessories, issue, status, history,
        created_at, updated_at
    )
    values (
        coalesce(p_customer_id, (select auth.uid())),
        trim(p_client), p_phone, trim(p_device), p_serial,
        p_accessories, trim(p_issue), 'Recibido', v_history,
        v_now, v_now
    )
    returning id into v_id;

    return v_id;
end;
$$;

-- ─── Update Service Order Status (state machine) ───

create or replace function public.dp_update_order_status(
    p_order_id bigint,
    p_target_status text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    v_current_status text;
    v_customer_id uuid;
    v_expected_next text;
    v_now timestamptz := now();
    v_valid_statuses text[] := array[
        'Recibido', 'Diagnostico', 'Presupuesto emitido',
        'Presupuesto aprobado', 'En reparacion',
        'Listo para retiro', 'Entregado'
    ];
    v_current_idx integer;
begin
    if (select auth.uid()) is null then
        raise exception 'UNAUTHORIZED: Se requiere autenticacion';
    end if;

    -- Lock and read current state
    select status, customer_id into v_current_status, v_customer_id
    from public.dp_service_orders
    where id = p_order_id
    for update;

    if v_current_status is null then
        raise exception 'ORDER_NOT_FOUND: Orden inexistente';
    end if;

    -- Permission: admin or order owner
    if v_customer_id <> (select auth.uid())
       and public.dp_caller_role() <> 'doctor_pc_admin' then
        raise exception 'UNAUTHORIZED: No tiene permisos sobre esta orden';
    end if;

    -- Validate target status is a known status
    if p_target_status <> all(v_valid_statuses) then
        raise exception 'INVALID_TRANSITION: Estado destino desconocido';
    end if;

    -- Find current index
    v_current_idx := array_position(v_valid_statuses, v_current_status);
    if v_current_idx is null then
        raise exception 'INVALID_TRANSITION: Estado actual desconocido';
    end if;

    -- The only valid next is current_idx + 1
    if v_current_idx >= array_length(v_valid_statuses, 1) then
        raise exception 'INVALID_TRANSITION: La orden ya fue entregada';
    end if;

    v_expected_next := v_valid_statuses[v_current_idx + 1];

    if p_target_status <> v_expected_next then
        raise exception 'INVALID_TRANSITION: Transicion invalida de % a %',
            v_current_status, p_target_status;
    end if;

    -- Special: "Presupuesto emitido" requires diagnosis via dp_issue_quote
    if p_target_status = 'Presupuesto emitido' then
        raise exception 'DIAGNOSIS_REQUIRED: Registrar diagnostico y presupuesto con dp_issue_quote';
    end if;

    update public.dp_service_orders
    set
        status = p_target_status,
        updated_at = v_now,
        history = history || jsonb_build_array(
            jsonb_build_object('status', p_target_status, 'date', v_now)
        )
    where id = p_order_id;
end;
$$;

-- ─── Issue Quote (diagnosis + budget → "Presupuesto emitido") ───

create or replace function public.dp_issue_quote(
    p_order_id bigint,
    p_diagnosis text,
    p_solution text,
    p_parts_cost bigint,
    p_labor_price bigint
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    v_status text;
    v_customer_id uuid;
    v_total_quote bigint;
    v_now timestamptz := now();
begin
    if (select auth.uid()) is null then
        raise exception 'UNAUTHORIZED: Se requiere autenticacion';
    end if;

    -- Lock and read
    select status, customer_id into v_status, v_customer_id
    from public.dp_service_orders
    where id = p_order_id
    for update;

    if v_status is null then
        raise exception 'ORDER_NOT_FOUND: Orden inexistente';
    end if;

    -- Permission: admin or owner
    if v_customer_id <> (select auth.uid())
       and public.dp_caller_role() <> 'doctor_pc_admin' then
        raise exception 'UNAUTHORIZED: No tiene permisos sobre esta orden';
    end if;

    if v_status <> 'Diagnostico' then
        raise exception 'INVALID_TRANSITION: La orden debe estar en Diagnostico';
    end if;

    -- Validation
    if length(trim(p_diagnosis)) = 0 or length(trim(p_solution)) = 0 then
        raise exception 'FIELDS_REQUIRED: Diagnostico y solucion obligatorios';
    end if;

    if p_parts_cost < 0 then
        raise exception 'AMOUNT_INVALID: Costo de repuestos no puede ser negativo';
    end if;

    if p_labor_price < 0 then
        raise exception 'AMOUNT_INVALID: Precio de mano de obra no puede ser negativo';
    end if;

    v_total_quote := p_parts_cost + p_labor_price;

    -- Check overflow (unlikely but safe)
    if v_total_quote < 0 then
        raise exception 'AMOUNT_OVERFLOW: Presupuesto fuera de rango';
    end if;

    update public.dp_service_orders
    set
        diagnosis = trim(p_diagnosis),
        solution = trim(p_solution),
        parts_cost = p_parts_cost,
        labor_price = p_labor_price,
        status = 'Presupuesto emitido',
        updated_at = v_now,
        history = history || jsonb_build_array(
            jsonb_build_object('status', 'Presupuesto emitido', 'date', v_now)
        )
    where id = p_order_id;
end;
$$;

-- ─── Get Order History ───

create or replace function public.dp_get_order_history(
    p_order_id bigint
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_result jsonb;
    v_customer_id uuid;
begin
    if (select auth.uid()) is null then
        raise exception 'UNAUTHORIZED: Se requiere autenticacion';
    end if;

    select customer_id into v_customer_id
    from public.dp_service_orders
    where id = p_order_id;

    if v_customer_id is null then
        raise exception 'ORDER_NOT_FOUND: Orden inexistente';
    end if;

    if v_customer_id <> (select auth.uid())
       and public.dp_caller_role() <> 'doctor_pc_admin' then
        raise exception 'UNAUTHORIZED: No tiene permisos sobre esta orden';
    end if;

    select to_jsonb(o) into v_result
    from public.dp_service_orders o
    where o.id = p_order_id;

    return v_result;
end;
$$;

commit;

-- ============================================================
-- ROLLBACK (execute manually if needed):
--
-- drop function if exists public.dp_get_order_history(bigint);
-- drop function if exists public.dp_issue_quote(bigint, text, text, bigint, bigint);
-- drop function if exists public.dp_update_order_status(bigint, text);
-- drop function if exists public.dp_create_service_order(text, text, text, uuid, text, text, text);
-- ============================================================
