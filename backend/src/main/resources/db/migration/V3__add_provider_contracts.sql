-- What each payment company agreed to: its fee (3% = 300) and how many days its money takes to reach the bank.
alter table source_account
    add column agreed_fee_basis_points integer check (agreed_fee_basis_points between 0 and 10000),
    add column payout_days             integer check (payout_days >= 0);

update source_account
set agreed_fee_basis_points = 300, payout_days = 1
where name in ('DemoPay', 'QuickPay');

alter table source_account
    add constraint provider_needs_a_contract
        check (kind <> 'PROVIDER' or (agreed_fee_basis_points is not null and payout_days is not null));
