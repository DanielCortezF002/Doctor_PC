begin;

create schema if not exists dp_private;

revoke all on schema dp_private
from public, anon, authenticated;

grant usage on schema dp_private to authenticated;

-- IDEMPOTENCY: PRIVATE AND SCOPED TO AUTHENTICATED ACTOR

create table dp_private.dp_idempotent_requests (
    actor_id uuid not null,
    idempotency_key uuid not null,
    payload jsonb not null,
    purchase_id uuid references public.dp_purchases(id),
    created_at timestamptz not null default now(),
    primary key (actor_id, idempotency_key)
);

alter table dp_private.dp_idempotent_requests
enable row level security;

revoke all on table dp_private.dp_idempotent_requests
from public, anon, authenticated;

-- SECURITY HELPERS

create or replace function dp_private.dp_require_user()
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
    if auth.uid() is null
       or coalesce(auth.jwt()->>'is_anonymous', 'false') = 'true' then
        raise exception 'UNAUTHORIZED: Autenticacion requerida';
    end if;
end;
$$;

create or replace function dp_private.dp_require_admin()
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
    perform dp_private.dp_require_user();

    if (auth.jwt()->'app_metadata'->>'role')
       is distinct from 'doctor_pc_admin' then
        raise exception 'UNAUTHORIZED: Administrador requerido';
    end if;
end;
$$;

-- CREATE PRODUCT

create or replace function dp_private.dp_create_product(
    p_name text,
    p_category text,
    p_price bigint,
    p_stock integer,
    p_cost bigint
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_id bigint;
begin
    perform dp_private.dp_require_admin();

    if nullif(trim(p_name), '') is null
       or nullif(trim(p_category), '') is null then
        raise exception 'VALIDATION_ERROR: Nombre y categoria obligatorios';
    end if;

    if p_price is null or p_cost is null
       or p_price < 0 or p_cost < 0
       or p_price > 9007199254740991
       or p_cost > 9007199254740991 then
        raise exception 'PRICE_INVALID: Precio o costo invalido';
    end if;

    if p_stock is null or p_stock < 0 then
        raise exception 'STOCK_INVALID: Stock invalido';
    end if;

    insert into public.dp_products (
        name, category, price, stock
    )
    values (
        trim(p_name), trim(p_category), p_price, p_stock
    )
    returning id into v_id;

    insert into public.dp_product_costs(product_id, cost)
    values (v_id, p_cost);

    return v_id;
end;
$$;

-- UPDATE PRODUCT

create or replace function dp_private.dp_update_product(
    p_product_id bigint,
    p_name text default null,
    p_category text default null,
    p_price bigint default null,
    p_cost bigint default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_archived boolean;
begin
    perform dp_private.dp_require_admin();

    select archived into v_archived
    from public.dp_products
    where id = p_product_id
    for update;

    if not found then
        raise exception 'PRODUCT_NOT_FOUND: Producto inexistente';
    end if;

    if v_archived then
        raise exception 'PRODUCT_ARCHIVED: Producto archivado';
    end if;

    if (p_name is not null and trim(p_name) = '')
       or (p_category is not null and trim(p_category) = '') then
        raise exception 'VALIDATION_ERROR: Campos obligatorios';
    end if;

    if p_price < 0 or p_cost < 0
       or p_price > 9007199254740991
       or p_cost > 9007199254740991 then
        raise exception 'PRICE_INVALID: Precio o costo invalido';
    end if;

    update public.dp_products
    set name = coalesce(trim(p_name), name),
        category = coalesce(trim(p_category), category),
        price = coalesce(p_price, price),
        updated_at = now()
    where id = p_product_id;

    if p_cost is not null then
        insert into public.dp_product_costs(product_id, cost)
        values (p_product_id, p_cost)
        on conflict (product_id)
        do update set cost = excluded.cost;
    end if;
end;
$$;

-- ARCHIVE PRODUCT

create or replace function dp_private.dp_archive_product(
    p_product_id bigint
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_stock integer;
begin
    perform dp_private.dp_require_admin();

    select stock into v_stock
    from public.dp_products
    where id = p_product_id
    for update;

    if not found then
        raise exception 'PRODUCT_NOT_FOUND: Producto inexistente';
    end if;

    if v_stock <> 0 then
        raise exception 'STOCK_INVALID: Producto con stock disponible';
    end if;

    update public.dp_products
    set archived = true,
        updated_at = now()
    where id = p_product_id;
end;
$$;

-- INVENTORY MOVEMENT

create or replace function dp_private.dp_manage_inventory(
    p_product_id bigint,
    p_action text,
    p_quantity integer
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_stock integer;
    v_new_stock bigint;
    v_archived boolean;
begin
    perform dp_private.dp_require_admin();

    if p_action is null
       or p_action not in ('entry', 'exit') then
        raise exception 'VALIDATION_ERROR: Accion invalida';
    end if;

    if p_quantity is null or p_quantity <= 0 then
        raise exception 'QUANTITY_INVALID: Cantidad invalida';
    end if;

    select stock, archived into v_stock, v_archived
    from public.dp_products
    where id = p_product_id
    for update;

    if not found then
        raise exception 'PRODUCT_NOT_FOUND: Producto inexistente';
    end if;

    if v_archived then
        raise exception 'PRODUCT_ARCHIVED: Producto archivado';
    end if;

    v_new_stock := v_stock::bigint +
        case when p_action = 'entry'
             then p_quantity::bigint
             else -p_quantity::bigint
        end;

    if v_new_stock < 0 then
        raise exception 'STOCK_INSUFFICIENT: Stock insuficiente';
    end if;

    if v_new_stock > 2147483647 then
        raise exception 'STOCK_INVALID: Stock fuera de rango';
    end if;

    update public.dp_products
    set stock = v_new_stock::integer,
        updated_at = now()
    where id = p_product_id;

    return v_new_stock::integer;
end;
$$;

-- PURCHASE TRANSACTION

create or replace function dp_private.dp_create_purchase(
    p_items jsonb,
    p_customer_id uuid,
    p_idempotency_key uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_actor uuid;
    v_admin boolean;
    v_purchase uuid;
    v_existing uuid;
    v_payload jsonb;
    v_previous_payload jsonb;
    v_item jsonb;
    v_product_id bigint;
    v_quantity integer;
    v_discount bigint;
    v_price bigint;
    v_cost bigint;
    v_stock integer;
    v_archived boolean;
    v_name text;
    v_subtotal numeric;
    v_total numeric := 0;
    v_line_total bigint;
begin
    perform dp_private.dp_require_user();

    v_actor := auth.uid();

    v_admin := (
        auth.jwt()->'app_metadata'->>'role'
    ) is not distinct from 'doctor_pc_admin';

    if not v_admin
       and p_customer_id is distinct from v_actor then
        raise exception 'UNAUTHORIZED: Cliente invalido';
    end if;

    if p_idempotency_key is null then
        raise exception 'VALIDATION_ERROR: Idempotency key requerida';
    end if;

    if jsonb_typeof(p_items) is distinct from 'array' then
        raise exception 'VALIDATION_ERROR: Carrito invalido';
    end if;

    if jsonb_array_length(p_items) = 0
       or jsonb_array_length(p_items) > 100 then
        raise exception 'VALIDATION_ERROR: Carrito invalido';
    end if;

    -- Validate items before touching stock.

    for v_item in
        select value from jsonb_array_elements(p_items)
    loop
        if jsonb_typeof(v_item) is distinct from 'object' then
            raise exception 'VALIDATION_ERROR: Item invalido';
        end if;

        if jsonb_typeof(v_item->'product_id') is distinct from 'number'
           or coalesce(v_item->>'product_id', '') !~ '^[0-9]+$'
           or jsonb_typeof(v_item->'quantity') is distinct from 'number'
           or coalesce(v_item->>'quantity', '') !~ '^[0-9]+$' then
            raise exception 'QUANTITY_INVALID: Producto o cantidad invalida';
        end if;

        if (v_item->>'product_id')::numeric not between 1 and 9007199254740991
           or (v_item->>'quantity')::numeric not between 1 and 2147483647 then
            raise exception 'QUANTITY_INVALID: Valor fuera de rango';
        end if;

        if v_item ? 'discount' then
            if jsonb_typeof(v_item->'discount') is distinct from 'number'
               or coalesce(v_item->>'discount', '') !~ '^[0-9]+$' then
                raise exception 'DISCOUNT_INVALID: Descuento invalido';
            end if;

            if (v_item->>'discount')::numeric > 9007199254740991 then
                raise exception 'DISCOUNT_INVALID: Descuento fuera de rango';
            end if;

            if not v_admin
               and (v_item->>'discount')::numeric <> 0 then
                raise exception 'UNAUTHORIZED: Descuento administrativo';
            end if;
        end if;
    end loop;

    if (
        select count(distinct (value->>'product_id')::bigint)
        from jsonb_array_elements(p_items)
    ) <> jsonb_array_length(p_items) then
        raise exception 'PRODUCT_DUPLICATE: Producto duplicado';
    end if;

    v_payload := jsonb_build_object(
        'customer_id', p_customer_id,
        'items', p_items
    );

    -- Concurrent retries serialize on the unique actor/key.

    insert into dp_private.dp_idempotent_requests (
        actor_id, idempotency_key, payload
    )
    values (
        v_actor, p_idempotency_key, v_payload
    )
    on conflict (actor_id, idempotency_key)
    do nothing;

    select purchase_id, payload
    into v_existing, v_previous_payload
    from dp_private.dp_idempotent_requests
    where actor_id = v_actor
      and idempotency_key = p_idempotency_key
    for update;

    if v_previous_payload is distinct from v_payload then
        raise exception 'IDEMPOTENCY_CONFLICT: Solicitud diferente';
    end if;

    if v_existing is not null then
        return v_existing;
    end if;

    insert into public.dp_purchases (
        customer_id, total
    )
    values (p_customer_id, 0)
    returning id into v_purchase;

    -- Lock products in consistent order to reduce deadlocks.

    for v_item in
        select value
        from jsonb_array_elements(p_items)
        order by (value->>'product_id')::bigint
    loop
        v_product_id := (v_item->>'product_id')::bigint;
        v_quantity := (v_item->>'quantity')::integer;
        v_discount := coalesce(
            (v_item->>'discount')::bigint, 0
        );

        select name, price, stock, archived
        into v_name, v_price, v_stock, v_archived
        from public.dp_products
        where id = v_product_id
        for update;

        if not found then
            raise exception 'PRODUCT_NOT_FOUND: Producto inexistente';
        end if;

        if v_archived then
            raise exception 'PRODUCT_ARCHIVED: Producto archivado';
        end if;

        if v_stock < v_quantity then
            raise exception 'STOCK_INSUFFICIENT: Stock insuficiente';
        end if;

        select cost into v_cost
        from public.dp_product_costs
        where product_id = v_product_id;

        if not found then
            raise exception 'VALIDATION_ERROR: Costo de producto no registrado';
        end if;

        v_subtotal := v_price::numeric * v_quantity;

        if v_subtotal > 9007199254740991
           or v_cost::numeric * v_quantity > 9007199254740991 then
            raise exception 'AMOUNT_OVERFLOW: Monto fuera de rango';
        end if;

        if v_discount > v_subtotal then
            raise exception 'DISCOUNT_INVALID: Descuento excesivo';
        end if;

        v_line_total := (v_subtotal - v_discount)::bigint;
        v_total := v_total + v_line_total;

        if v_total > 9007199254740991 then
            raise exception 'AMOUNT_OVERFLOW: Total fuera de rango';
        end if;

        insert into public.dp_purchase_items (
            purchase_id, product_id, product_name,
            quantity, unit_price, discount
        )
        values (
            v_purchase, v_product_id, v_name,
            v_quantity, v_price, v_discount
        );

        insert into public.dp_sale_costs (
            purchase_id, product_id, unit_cost
        )
        values (
            v_purchase, v_product_id, v_cost
        );

        update public.dp_products
        set stock = stock - v_quantity,
            updated_at = now()
        where id = v_product_id;
    end loop;

    update public.dp_purchases
    set total = v_total::bigint
    where id = v_purchase;

    update dp_private.dp_idempotent_requests
    set purchase_id = v_purchase
    where actor_id = v_actor
      and idempotency_key = p_idempotency_key;

    return v_purchase;
end;
$$;

-- PROFIT REPORT: ADMIN WITH EXISTING RLS

create or replace function public.dp_get_profit_report()
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
    v_result jsonb;
begin
    perform dp_private.dp_require_admin();

    select jsonb_build_object(
        'lines', coalesce(
            jsonb_agg(
                jsonb_build_object(
                    'product_id', r.product_id,
                    'product_name', r.product_name,
                    'quantity_sold', r.quantity_sold,
                    'revenue', r.revenue,
                    'cost', r.total_cost,
                    'gross_profit', r.revenue - r.total_cost,
                    'margin_pct', case when r.revenue > 0
                        then round(
                            (r.revenue - r.total_cost)
                            / r.revenue * 100, 2
                        )
                        else null
                    end
                ) order by r.revenue desc
            ), '[]'::jsonb
        ),
        'total_revenue', coalesce(sum(r.revenue), 0),
        'total_cost', coalesce(sum(r.total_cost), 0),
        'total_gross_profit',
            coalesce(sum(r.revenue - r.total_cost), 0),
        'overall_margin_pct', case
            when sum(r.revenue) > 0 then round(
                sum(r.revenue - r.total_cost)
                / sum(r.revenue) * 100, 2
            )
            else null
        end
    )
    into v_result
    from (
        select
            pi.product_id,
            pi.product_name,
            sum(pi.quantity) as quantity_sold,
            sum(pi.total::numeric) as revenue,
            sum(pi.quantity::numeric * sc.unit_cost) as total_cost
        from public.dp_purchase_items pi
        join public.dp_sale_costs sc
          on sc.purchase_id = pi.purchase_id
         and sc.product_id = pi.product_id
        group by pi.product_id, pi.product_name
    ) r;

    return v_result;
end;
$$;

-- PUBLIC RPC WRAPPERS

create or replace function public.dp_create_product(
    p_name text, p_category text, p_price bigint,
    p_stock integer, p_cost bigint
)
returns bigint
language sql security invoker set search_path = ''
as $$
    select dp_private.dp_create_product(
        p_name, p_category, p_price, p_stock, p_cost
    );
$$;

create or replace function public.dp_update_product(
    p_product_id bigint,
    p_name text default null,
    p_category text default null,
    p_price bigint default null,
    p_cost bigint default null
)
returns void
language sql security invoker set search_path = ''
as $$
    select dp_private.dp_update_product(
        p_product_id, p_name, p_category, p_price, p_cost
    );
$$;

create or replace function public.dp_archive_product(
    p_product_id bigint
)
returns void
language sql security invoker set search_path = ''
as $$
    select dp_private.dp_archive_product(p_product_id);
$$;

create or replace function public.dp_manage_inventory(
    p_product_id bigint,
    p_action text,
    p_quantity integer
)
returns integer
language sql security invoker set search_path = ''
as $$
    select dp_private.dp_manage_inventory(
        p_product_id, p_action, p_quantity
    );
$$;

create or replace function public.dp_create_purchase(
    p_items jsonb,
    p_customer_id uuid,
    p_idempotency_key uuid
)
returns uuid
language sql security invoker set search_path = ''
as $$
    select dp_private.dp_create_purchase(
        p_items, p_customer_id, p_idempotency_key
    );
$$;

-- EXPLICIT PERMISSIONS

revoke all on function
    dp_private.dp_require_user(),
    dp_private.dp_require_admin(),
    dp_private.dp_create_product(text,text,bigint,integer,bigint),
    dp_private.dp_update_product(bigint,text,text,bigint,bigint),
    dp_private.dp_archive_product(bigint),
    dp_private.dp_manage_inventory(bigint,text,integer),
    dp_private.dp_create_purchase(jsonb,uuid,uuid),
    public.dp_create_product(text,text,bigint,integer,bigint),
    public.dp_update_product(bigint,text,text,bigint,bigint),
    public.dp_archive_product(bigint),
    public.dp_manage_inventory(bigint,text,integer),
    public.dp_create_purchase(jsonb,uuid,uuid),
    public.dp_get_profit_report()
from public, anon, authenticated;

grant execute on function
    dp_private.dp_require_user(),
    dp_private.dp_require_admin(),
    dp_private.dp_create_product(text,text,bigint,integer,bigint),
    dp_private.dp_update_product(bigint,text,text,bigint,bigint),
    dp_private.dp_archive_product(bigint),
    dp_private.dp_manage_inventory(bigint,text,integer),
    dp_private.dp_create_purchase(jsonb,uuid,uuid),
    public.dp_create_product(text,text,bigint,integer,bigint),
    public.dp_update_product(bigint,text,text,bigint,bigint),
    public.dp_archive_product(bigint),
    public.dp_manage_inventory(bigint,text,integer),
    public.dp_create_purchase(jsonb,uuid,uuid),
    public.dp_get_profit_report()
to authenticated;

commit;