-- ============================================================
-- Migration 001: Commerce Functions
-- Doctor PC — Transactional commerce operations
-- ============================================================
-- DO NOT apply to production without DIRECTOR approval.
-- Requires: schema.sql tables already applied.
-- Rollback: See bottom of this file.
-- ============================================================

begin;

-- ─── Idempotency Table ───

create table if not exists public.dp_idempotent_requests (
    idempotency_key uuid primary key,
    purchase_id uuid references public.dp_purchases(id),
    created_at timestamptz not null default now()
);

alter table public.dp_idempotent_requests
    enable row level security;

create policy "Idempotency own requests"
on public.dp_idempotent_requests
for select to authenticated
using (
    exists (
        select 1 from public.dp_purchases p
        where p.id = purchase_id
        and p.customer_id = (select auth.uid())
    )
    or
    (select auth.jwt()->'app_metadata'->>'role')
    = 'doctor_pc_admin'
);

grant select on public.dp_idempotent_requests
    to authenticated;

-- ─── Helper: Get caller role ───

create or replace function public.dp_caller_role()
returns text
language sql stable security invoker
as $$
    select coalesce(
        (select auth.jwt()->'app_metadata'->>'role'),
        'anonymous'
    );
$$;

-- ─── Helper: Require admin ───

create or replace function public.dp_require_admin()
returns void
language plpgsql stable security invoker
as $$
begin
    if public.dp_caller_role() <> 'doctor_pc_admin' then
        raise exception 'UNAUTHORIZED: Se requiere rol doctor_pc_admin';
    end if;
end;
$$;

-- ─── Create Product (admin-only) ───

create or replace function public.dp_create_product(
    p_name text,
    p_category text,
    p_price bigint,
    p_stock integer,
    p_cost bigint
)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
    v_id bigint;
begin
    -- Authorization check
    perform public.dp_require_admin();

    -- Validation
    if length(trim(p_name)) = 0 then
        raise exception 'VALIDATION_ERROR: Nombre obligatorio';
    end if;
    if p_price < 0 then
        raise exception 'PRICE_INVALID: Precio no puede ser negativo';
    end if;
    if p_stock < 0 then
        raise exception 'STOCK_INVALID: Stock no puede ser negativo';
    end if;
    if p_cost < 0 then
        raise exception 'PRICE_INVALID: Costo no puede ser negativo';
    end if;

    insert into public.dp_products (name, category, price, stock)
    values (trim(p_name), trim(p_category), p_price, p_stock)
    returning id into v_id;

    insert into public.dp_product_costs (product_id, cost)
    values (v_id, p_cost);

    return v_id;
end;
$$;

-- ─── Update Product (admin-only) ───

create or replace function public.dp_update_product(
    p_product_id bigint,
    p_name text default null,
    p_category text default null,
    p_price bigint default null,
    p_cost bigint default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
    perform public.dp_require_admin();

    -- Check product exists
    if not exists (select 1 from public.dp_products where id = p_product_id) then
        raise exception 'PRODUCT_NOT_FOUND: Producto inexistente';
    end if;

    -- Validate inputs
    if p_name is not null and length(trim(p_name)) = 0 then
        raise exception 'VALIDATION_ERROR: Nombre obligatorio';
    end if;
    if p_price is not null and p_price < 0 then
        raise exception 'PRICE_INVALID: Precio no puede ser negativo';
    end if;
    if p_cost is not null and p_cost < 0 then
        raise exception 'PRICE_INVALID: Costo no puede ser negativo';
    end if;

    update public.dp_products
    set
        name = coalesce(trim(p_name), name),
        category = coalesce(trim(p_category), category),
        price = coalesce(p_price, price),
        updated_at = now()
    where id = p_product_id;

    if p_cost is not null then
        insert into public.dp_product_costs (product_id, cost)
        values (p_product_id, p_cost)
        on conflict (product_id)
        do update set cost = excluded.cost;
    end if;
end;
$$;

-- ─── Archive Product (admin-only) ───

create or replace function public.dp_archive_product(
    p_product_id bigint
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    v_stock integer;
begin
    perform public.dp_require_admin();

    select stock into v_stock
    from public.dp_products
    where id = p_product_id;

    if v_stock is null then
        raise exception 'PRODUCT_NOT_FOUND: Producto inexistente';
    end if;

    if v_stock > 0 then
        raise exception 'STOCK_INVALID: Producto con stock disponible';
    end if;

    update public.dp_products
    set archived = true, updated_at = now()
    where id = p_product_id;
end;
$$;

-- ─── Manage Inventory (admin-only) ───

create or replace function public.dp_manage_inventory(
    p_product_id bigint,
    p_action text,       -- 'entry' or 'exit'
    p_quantity integer
)
returns integer          -- new stock
language plpgsql
security definer
set search_path = public
as $$
declare
    v_current_stock integer;
    v_new_stock integer;
    v_archived boolean;
begin
    perform public.dp_require_admin();

    -- Validate action
    if p_action not in ('entry', 'exit') then
        raise exception 'VALIDATION_ERROR: Accion debe ser entry o exit';
    end if;

    -- Validate quantity
    if p_quantity is null or p_quantity <= 0 then
        raise exception 'QUANTITY_INVALID: Cantidad debe ser positiva';
    end if;

    -- Lock the row for concurrent safety
    select stock, archived into v_current_stock, v_archived
    from public.dp_products
    where id = p_product_id
    for update;

    if v_current_stock is null then
        raise exception 'PRODUCT_NOT_FOUND: Producto inexistente';
    end if;

    if v_archived then
        raise exception 'PRODUCT_ARCHIVED: Producto archivado';
    end if;

    -- Calculate new stock
    if p_action = 'entry' then
        v_new_stock := v_current_stock + p_quantity;
    else
        v_new_stock := v_current_stock - p_quantity;
    end if;

    if v_new_stock < 0 then
        raise exception 'STOCK_INSUFFICIENT: Stock resultante invalido';
    end if;

    update public.dp_products
    set stock = v_new_stock, updated_at = now()
    where id = p_product_id;

    return v_new_stock;
end;
$$;

-- ─── Create Purchase (atomic, idempotent) ───

create or replace function public.dp_create_purchase(
    p_items jsonb,            -- [{"product_id": 1, "quantity": 2}, ...]
    p_customer_id uuid,
    p_idempotency_key uuid
)
returns uuid                  -- purchase_id
language plpgsql
security definer
set search_path = public
as $$
declare
    v_purchase_id uuid;
    v_existing_purchase_id uuid;
    v_item jsonb;
    v_product_id bigint;
    v_quantity integer;
    v_price bigint;
    v_cost bigint;
    v_stock integer;
    v_archived boolean;
    v_line_total bigint;
    v_purchase_total bigint := 0;
    v_product_name text;
begin
    -- Require authenticated caller
    if (select auth.uid()) is null then
        raise exception 'UNAUTHORIZED: Se requiere autenticacion';
    end if;

    -- Enforce that customer_id matches the authenticated user
    if p_customer_id <> (select auth.uid()) then
        raise exception 'UNAUTHORIZED: customer_id no coincide con el usuario autenticado';
    end if;

    -- Validate items array
    if p_items is null or jsonb_array_length(p_items) = 0 then
        raise exception 'VALIDATION_ERROR: El carrito esta vacio';
    end if;

    -- Idempotency check
    select purchase_id into v_existing_purchase_id
    from public.dp_idempotent_requests
    where idempotency_key = p_idempotency_key;

    if v_existing_purchase_id is not null then
        return v_existing_purchase_id;
    end if;

    -- Check for duplicate product_ids in request
    if (
        select count(distinct (item->>'product_id'))
        from jsonb_array_elements(p_items) as item
    ) <> jsonb_array_length(p_items) then
        raise exception 'VALIDATION_ERROR: Producto duplicado en carrito';
    end if;

    -- Create purchase header (total updated below)
    v_purchase_id := gen_random_uuid();

    insert into public.dp_purchases (id, customer_id, total)
    values (v_purchase_id, p_customer_id, 0);

    -- Process each item
    for v_item in select * from jsonb_array_elements(p_items)
    loop
        v_product_id := (v_item->>'product_id')::bigint;
        v_quantity := (v_item->>'quantity')::integer;

        -- Validate quantity
        if v_quantity is null or v_quantity <= 0 then
            raise exception 'QUANTITY_INVALID: Cantidad invalida para producto %', v_product_id;
        end if;

        -- Lock product row and read server-side data
        select p.price, p.stock, p.archived, p.name, coalesce(c.cost, 0)
        into v_price, v_stock, v_archived, v_product_name, v_cost
        from public.dp_products p
        left join public.dp_product_costs c on c.product_id = p.id
        where p.id = v_product_id
        for update of p;

        if v_price is null then
            raise exception 'PRODUCT_NOT_FOUND: Producto % inexistente', v_product_id;
        end if;

        if v_archived then
            raise exception 'PRODUCT_ARCHIVED: Producto % archivado', v_product_id;
        end if;

        if v_quantity > v_stock then
            raise exception 'STOCK_INSUFFICIENT: Stock insuficiente para producto %', v_product_id;
        end if;

        -- Calculate line total (price comes from server, NOT from client)
        v_line_total := v_price * v_quantity;
        v_purchase_total := v_purchase_total + v_line_total;

        -- Insert purchase item
        insert into public.dp_purchase_items (
            purchase_id, product_id, product_name,
            quantity, unit_price, discount
        )
        values (
            v_purchase_id, v_product_id, v_product_name,
            v_quantity, v_price, 0
        );

        -- Insert sale cost (historical record)
        insert into public.dp_sale_costs (
            purchase_id, product_id, unit_cost
        )
        values (v_purchase_id, v_product_id, v_cost);

        -- Decrement stock
        update public.dp_products
        set stock = stock - v_quantity, updated_at = now()
        where id = v_product_id;
    end loop;

    -- Update purchase total
    update public.dp_purchases
    set total = v_purchase_total
    where id = v_purchase_id;

    -- Record idempotency key
    insert into public.dp_idempotent_requests (idempotency_key, purchase_id)
    values (p_idempotency_key, v_purchase_id);

    return v_purchase_id;
end;
$$;

-- ─── Profit Report (admin-only) ───

create or replace function public.dp_get_profit_report()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_result jsonb;
begin
    perform public.dp_require_admin();

    select jsonb_build_object(
        'lines', coalesce(jsonb_agg(
            jsonb_build_object(
                'product_id', r.product_id,
                'product_name', r.product_name,
                'quantity_sold', r.quantity_sold,
                'revenue', r.revenue,
                'cost', r.total_cost,
                'gross_profit', r.revenue - r.total_cost,
                'margin_pct', case
                    when r.revenue > 0
                    then round(((r.revenue - r.total_cost)::numeric / r.revenue) * 100, 2)
                    else null
                end
            ) order by r.revenue desc
        ), '[]'::jsonb),
        'total_revenue', coalesce(sum(r.revenue), 0),
        'total_cost', coalesce(sum(r.total_cost), 0),
        'total_gross_profit', coalesce(sum(r.revenue - r.total_cost), 0),
        'overall_margin_pct', case
            when coalesce(sum(r.revenue), 0) > 0
            then round(((sum(r.revenue) - sum(r.total_cost))::numeric / sum(r.revenue)) * 100, 2)
            else null
        end
    ) into v_result
    from (
        select
            pi.product_id,
            pi.product_name,
            sum(pi.quantity) as quantity_sold,
            sum(pi.quantity * pi.unit_price - pi.discount) as revenue,
            sum(pi.quantity * sc.unit_cost) as total_cost
        from public.dp_purchase_items pi
        join public.dp_sale_costs sc
            on sc.purchase_id = pi.purchase_id
            and sc.product_id = pi.product_id
        group by pi.product_id, pi.product_name
    ) r;

    return v_result;
end;
$$;

commit;

-- ============================================================
-- ROLLBACK (execute manually if needed):
--
-- drop function if exists public.dp_get_profit_report();
-- drop function if exists public.dp_create_purchase(jsonb, uuid, uuid);
-- drop function if exists public.dp_manage_inventory(bigint, text, integer);
-- drop function if exists public.dp_archive_product(bigint);
-- drop function if exists public.dp_update_product(bigint, text, text, bigint, bigint);
-- drop function if exists public.dp_create_product(text, text, bigint, integer, bigint);
-- drop function if exists public.dp_require_admin();
-- drop function if exists public.dp_caller_role();
-- drop table if exists public.dp_idempotent_requests;
-- ============================================================
