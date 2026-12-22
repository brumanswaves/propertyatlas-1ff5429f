begin;

-- Server-only binding. A request cannot have two Sessions, nor a Session two requests.
alter table public.human_review_requests
  add column stripe_checkout_session_id text unique,
  add column stripe_checkout_price_id text,
  add constraint human_review_hosted_session_pair check (
    (stripe_checkout_session_id is null and stripe_checkout_price_id is null)
    or (stripe_checkout_session_id is not null and stripe_checkout_price_id is not null
      and stripe_checkout_session_id ~ '^cs_live_[A-Za-z0-9]+$'
      and stripe_checkout_price_id ~ '^price_[A-Za-z0-9]+$')
  );

-- Retain the existing order writer and duplicate-delivery semantics. Bind, record,
-- correctly label the price source and attach in a single service transaction.
create function public.record_easy_erf_hosted_payment(
  p_request_id uuid, p_session_id text, p_price_id text, p_catalog_link_id text,
  p_event_id text, p_intent_id text, p_customer_id text, p_email text, p_name text,
  p_user_id uuid, p_parcel_id text, p_amount integer, p_currency text, p_reference text
) returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  brief public.human_review_requests%rowtype;
  result uuid;
begin
  select * into strict brief from public.human_review_requests where id=p_request_id for update;
  if p_session_id is null or p_price_id is null or p_user_id is null or p_parcel_id is null
     or p_amount is distinct from 99900 or p_currency is distinct from 'zar'
     or brief.stripe_checkout_session_id is distinct from p_session_id
     or brief.stripe_checkout_price_id is distinct from p_price_id
     or brief.user_id is distinct from p_user_id or brief.parcel_id is distinct from p_parcel_id
     or p_reference is null or brief.property_reference_hint is distinct from p_reference
     or brief.status not in ('checkout_started','paid') or brief.scope_acknowledged_at is null
     or nullif(btrim(p_intent_id),'') is null or p_catalog_link_id is null
     or p_catalog_link_id !~ '^plink_[A-Za-z0-9]+$'
  then raise exception 'Checkout binding mismatch'; end if;
  if exists (select 1 from public.report_orders
      where provider_order_ref = p_session_id and (id is distinct from brief.report_order_id
        or user_id is distinct from p_user_id or parcel_id is distinct from p_parcel_id
        or review_request_id is distinct from p_request_id
        or payload->>'stripePaymentIntentId' is distinct from p_intent_id))
  then raise exception 'Session already has a different order'; end if;
  if brief.status = 'paid' then
    if not exists (select 1 from public.report_orders where id=brief.report_order_id and provider_order_ref=p_session_id)
    then raise exception 'Order reference mismatch'; end if;
    return brief.report_order_id;
  end if;

  result := public.record_easy_erf_stripe_payment(
    p_session_id, p_event_id, p_catalog_link_id, p_intent_id, p_customer_id, p_request_id::text,
    p_email, p_name, brief.property_reference_hint, null, p_currency, p_amount, true, p_user_id, p_parcel_id);
  update public.report_orders set payload = (payload - 'stripePaymentLinkId') ||
    jsonb_build_object('stripeCatalogLinkId', p_catalog_link_id, 'stripePriceId', p_price_id,
                       'checkoutSource', 'hosted_session')
    where id=result;
  perform public.attach_easy_erf_human_review_request(result,p_request_id);
  return result;
end;
$$;
revoke all on function public.record_easy_erf_hosted_payment(
  uuid,text,text,text,text,text,text,text,text,uuid,text,integer,text,text
) from public,anon,authenticated;
grant execute on function public.record_easy_erf_hosted_payment(
  uuid,text,text,text,text,text,text,text,text,uuid,text,integer,text,text
) to service_role;
commit;
