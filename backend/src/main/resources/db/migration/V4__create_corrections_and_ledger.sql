-- Demo people. Real login comes later.
create table app_user (
    username text primary key check (username <> '')
);

insert into app_user (username)
values ('asha'), ('bala');

-- One person proposes a correction, another person decides.
create table correction (
    id            bigint generated always as identity primary key,
    problem_type  text        not null,
    source        text        not null,
    reference     text        not null,
    amount_minor  bigint      not null check (amount_minor <> 0),
    currency      text        not null check (currency ~ '^[A-Z]{3}$'),
    reason        text        not null check (reason <> ''),
    status        text        not null default 'PROPOSED'
                              check (status in ('PROPOSED', 'APPROVED', 'REJECTED', 'REVERSED')),
    proposed_by   text        not null references app_user (username),
    proposed_at   timestamptz not null default now(),
    decided_by    text references app_user (username),
    decided_at    timestamptz,
    decision_note text,
    -- Set when this correction cancels an earlier one.
    reverses_id   bigint references correction (id),
    constraint nobody_decides_their_own_correction check (decided_by <> proposed_by),
    constraint decided_corrections_name_the_person
        check ((status = 'PROPOSED') = (decided_by is null) and (decided_by is null) = (decided_at is null))
);

-- The same problem cannot be corrected twice, and the same correction cannot be reversed twice.
create unique index one_open_correction_per_problem on correction (problem_type, source, reference)
    where reverses_id is null and status in ('PROPOSED', 'APPROVED');
create unique index one_open_reversal_per_correction on correction (reverses_id)
    where status in ('PROPOSED', 'APPROVED');

-- The ledger. One approved correction makes one journal with two or more lines.
create table journal (
    id            bigint generated always as identity primary key,
    correction_id bigint      not null unique references correction (id),
    posted_at     timestamptz not null default now()
);

create table journal_line (
    id           bigint generated always as identity primary key,
    journal_id   bigint not null references journal (id),
    account      text   not null check (account in ('BANK', 'PROVIDER_RECEIVABLE', 'PAYMENT_FEES',
                                                    'TO_RECOVER_FROM_PROVIDER', 'UNIDENTIFIED_RECEIPTS',
                                                    'CUSTOMER_REFUNDS_OWED')),
    side         text   not null check (side in ('DEBIT', 'CREDIT')),
    amount_minor bigint not null check (amount_minor > 0),
    currency     text   not null check (currency ~ '^[A-Z]{3}$')
);
create index journal_line_journal on journal_line (journal_id);

-- Rule 1: debits and credits must be equal. Checked at the end of the transaction, when all lines are there.
create function check_journal_balances() returns trigger language plpgsql as $$
declare
    checked_journal bigint;
begin
    if tg_table_name = 'journal' then
        checked_journal := new.id;
    else
        checked_journal := new.journal_id;
    end if;
    if not (select count(*) >= 2
                   and count(distinct currency) = 1
                   and sum(case side when 'DEBIT' then amount_minor else -amount_minor end) = 0
            from journal_line where journal_id = checked_journal) then
        raise exception 'Journal % does not balance', checked_journal using errcode = 'check_violation';
    end if;
    return null;
end $$;

create constraint trigger journal_must_balance after insert on journal
    deferrable initially deferred for each row execute function check_journal_balances();
create constraint trigger journal_line_must_balance after insert on journal_line
    deferrable initially deferred for each row execute function check_journal_balances();

-- Rule 2: the ledger is never changed or deleted. A mistake is fixed with a new, opposite journal.
create function refuse_ledger_change() returns trigger language plpgsql as $$
begin
    raise exception 'The ledger cannot be changed. Post a reversal instead' using errcode = 'restrict_violation';
end $$;

create trigger journal_is_permanent before update or delete or truncate on journal
    for each statement execute function refuse_ledger_change();
create trigger journal_line_is_permanent before update or delete or truncate on journal_line
    for each statement execute function refuse_ledger_change();
