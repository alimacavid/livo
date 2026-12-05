begin;
create index admin_bookings_visit_date_idx on public.bookings (visit_date);
create index admin_bookings_crew_idx on public.bookings (crew_lead_id);
create index admin_bookings_phone_idx on public.bookings (customer_phone);
create index admin_bookings_unpaid_idx on public.bookings (visit_date) where is_paid = false and kind = 'booking' and status <> 'cancelled';
commit;
