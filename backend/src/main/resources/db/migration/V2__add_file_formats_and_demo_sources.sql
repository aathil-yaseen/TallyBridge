-- Every source sends its files in its own format.
alter table source_account
    add column file_format text not null
        check (file_format in ('SHOP_ORDERS', 'DEMOPAY_REPORT', 'QUICKPAY_REPORT', 'BANK_STATEMENT'));

-- The made-up shop, payment companies and bank from the sample data.
insert into source_account (name, kind, currency, file_format)
values ('Demo Shop', 'SHOP', 'LKR', 'SHOP_ORDERS'),
       ('DemoPay', 'PROVIDER', 'LKR', 'DEMOPAY_REPORT'),
       ('QuickPay', 'PROVIDER', 'LKR', 'QUICKPAY_REPORT'),
       ('Demo Bank', 'BANK', 'LKR', 'BANK_STATEMENT');
