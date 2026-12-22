begin;

-- Only the service role can insert a brief. Legacy and test requests remain untouched.
alter table public.human_review_requests
  add column public_checkout_link_id text
  check (public_checkout_link_id is null or public_checkout_link_id ~ '^plink_[A-Za-z0-9]+$');

-- Reserve one checkout per customer and plot, including while Stripe confirmation
-- is in flight. Only a confirmed expired, unpaid session may release a bound slot.
create unique index human_review_public_checkout_slot
  on public.human_review_requests (user_id, lower(parcel_id))
  where public_checkout_link_id is not null and status in ('checkout_started', 'paid');

commit;
