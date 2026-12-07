create table if not exists categories (
  id          serial primary key,
  slug        text not null unique,
  name        text not null,
  blurb       text not null default '',
  sort        int  not null default 0,
  visible     boolean not null default true,
  created_at  timestamptz not null default now()
);

create table if not exists nominees (
  id           serial primary key,
  category_id  int  not null references categories(id) on delete cascade,
  display_name text not null,
  tagline      text not null default '',
  social_url   text not null default '',
  photo_url    text not null default '',
  phone_enc    text,
  sort         int  not null default 0,
  created_at   timestamptz not null default now()
);
create index if not exists nominees_category_idx on nominees(category_id);

create table if not exists votes (
  id           bigserial primary key,
  voter_id     text not null,
  category_id  int  not null references categories(id),
  nominee_id   int  not null references nominees(id),
  created_at   timestamptz not null default now(),
  ip_hash      text,
  ua_family    text,
  status       text not null default 'valid' check (status in ('valid', 'voided')),
  void_reason  text,
  constraint votes_one_per_category unique (voter_id, category_id)
);
create index if not exists votes_nominee_idx on votes(nominee_id) where status = 'valid';
create index if not exists votes_created_idx on votes(created_at);

create table if not exists settings (
  key    text primary key,
  value  text not null
);

create table if not exists audit_log (
  id      bigserial primary key,
  actor   text not null,
  action  text not null,
  target  text,
  detail  jsonb,
  at      timestamptz not null default now()
);
