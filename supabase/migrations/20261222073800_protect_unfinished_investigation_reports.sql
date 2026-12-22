begin;

-- Approval and delivery are separate. The version reader already enforces this,
-- but the order also holds a copy of the review while the team works on it.
-- Keep all earlier ownership, suspension and administrator policies in force.
create policy keep_unfinished_reports_private on public.report_orders
as restrictive for select to authenticated
using (
  (review_content is null and pdf_storage_path is null)
  or (status_enum::text = 'complete' and status = 'ready' and completed_at is not null)
  or (select public.has_role(auth.uid(), 'admin'::public.app_role))
);

-- No caller-supplied account, staff override, document, draft or receipt.
-- Buyers still need to see work in progress when the raw row is withheld.
create function public.list_my_investigation_status()
returns setof jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'id', o.id, 'user_id', o.user_id, 'parcel_id', o.parcel_id,
    'review_request_id', o.review_request_id, 'report_type', o.report_type,
    'status', o.status, 'status_enum', o.status_enum, 'price_cents', o.price_cents,
    'created_at', o.created_at, 'completed_at', o.completed_at,
    'review_focus', o.review_focus, 'intended_use', o.intended_use,
    'payload', jsonb_build_object(
      'propertyReference', o.payload->>'propertyReference',
      'clientReferenceId', o.payload->>'clientReferenceId',
      'orderKind', o.payload->>'orderKind', 'livemode', o.payload->'livemode',
      'currency', o.payload->>'currency', 'paymentStatus', o.payload->>'paymentStatus'
    )
  )
  from public.report_orders o
  where o.user_id = (select auth.uid()) and o.provider = 'stripe'
    and (select public.account_access_allowed())
  order by o.created_at desc, o.id;
$$;
revoke all on function public.list_my_investigation_status() from public, anon, service_role;
grant execute on function public.list_my_investigation_status() to authenticated;
notify pgrst, 'reload schema';
commit;
