-- A one-way hash of the password, never the password itself. Without a hash, the person cannot sign in.
alter table app_user
    add column password_hash text check (password_hash <> '');
