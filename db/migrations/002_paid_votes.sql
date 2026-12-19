-- Paid votes through PayShap. PayShap has no merchant API we can call, so every order
-- is approved by an Etwatwa TV admin after they see the payment (with its reference) in their bank app.
create table if not exists vote_orders (
  id            bigserial primary key,
  ref           text not null unique,
  voter_id      text not null,
  category_id   int  not null references categories(id),
  nominee_id    int  not null references nominees(id),
  bundle        text not null,
  amount_cents  int  not null check (amount_cents > 0),
  votes         int  not null check (votes > 0),
  status        text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  created_at    timestamptz not null default now(),
  decided_at    timestamptz,
  decided_by    text,
  note          text,
  ip_hash       text,
  ua_family     text
);
create index if not exists vote_orders_voter_idx on vote_orders(voter_id, category_id, created_at);
create index if not exists vote_orders_status_idx on vote_orders(status, created_at);
create index if not exists vote_orders_nominee_idx on vote_orders(nominee_id) where status = 'approved';
