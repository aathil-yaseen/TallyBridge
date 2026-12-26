-- Where records come from: our shop, a payment provider or a bank.
create table source_account (
    id         bigint generated always as identity primary key,
    name       text        not null unique check (name <> ''),
    kind       text        not null check (kind in ('SHOP', 'PROVIDER', 'BANK')),
    currency   text        not null check (currency ~ '^[A-Z]{3}$'),
    created_at timestamptz not null default now()
);

-- One uploaded file. The fingerprint (SHA-256 of the file) stops the same file being imported twice.
create table import_batch (
    id                bigint generated always as identity primary key,
    source_account_id bigint      not null references source_account (id),
    file_name         text        not null check (file_name <> ''),
    file_sha256       text        not null check (file_sha256 ~ '^[0-9a-f]{64}$'),
    status            text        not null default 'PROCESSING'
                                  check (status in ('PROCESSING', 'COMPLETED', 'FAILED')),
    created_at        timestamptz not null default now(),
    unique (source_account_id, file_sha256)
);

-- Every row exactly as it was in the file, with the reason if we could not read it.
create table raw_record (
    id              bigint generated always as identity primary key,
    import_batch_id bigint not null references import_batch (id),
    row_number      integer not null check (row_number > 0),
    content         text    not null,
    error           text,
    unique (import_batch_id, row_number)
);
