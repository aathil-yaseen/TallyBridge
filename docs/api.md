# API

The screens use these addresses. All answers are JSON, and amounts are text such as `"LKR 75.00"`, so no program reads them as inexact numbers.

## Sign in

| Address | What it does |
| --- | --- |
| `GET /api/me` | Says who is signed in, and gives the CSRF token |
| `POST /api/login` | Signs in with `username` and `password`. 204 = correct, 401 = wrong, 429 = too many wrong passwords |
| `POST /api/logout` | Signs out |

Every other address answers 401 until you sign in.

- The demo people are `asha` and `bala`. Their passwords are in `application-local.properties`. Change one there and restart the application.
- The database holds only a one-way hash (bcrypt) of each password.
- The session cookie cannot be read by scripts or sent by other websites. It ends after 30 minutes without use.
- Every change also needs the CSRF token, in the `X-XSRF-TOKEN` header.
- One address can send 10 wrong passwords in 15 minutes. After that, every login from it answers 429 until the time is over. The counts are kept in memory, so they start again with the application, and many addresses together can still try more.

On your own computer, the application accepts connections only from that computer.

## Upload a file

Send `source` and `file` to `POST /api/imports`.

| Source | File |
| --- | --- |
| `Demo Shop` | `orders.csv` |
| `DemoPay` | `demopay-report.csv` |
| `QuickPay` | `quickpay-report.csv` |
| `Demo Bank` | `bank-statement.csv` |

| Answer | Meaning |
| --- | --- |
| 201 | Saved |
| 200 | We already had this exact file |
| 400 | The file cannot be used, for example it has the wrong columns. Nothing is saved |
| 403 | Uploads are switched off, as in the online demo |
| 413 | The file is bigger than 5 MB. Nothing is saved |
| 422 | Some rows are bad. The file is kept as `FAILED` with the reasons, and its rows must not be used. Correct it and upload it again |

A file is recognised by its SHA-256 fingerprint, so renaming it makes no difference. If two different files share some rows, both are saved, but matching counts each row once.

## See matched and unmatched payments

`GET /api/matching` gives a `summary`, all `payments` and the `problems`.

How a payment is followed:

1. The order reference finds the payment in the provider's report. The amount and fee are checked.
2. The report says which payout the payment is in. TallyBridge adds up that payout.
3. The payout reference finds the money on the bank statement. The amount and date are checked.

| Status | Meaning |
| --- | --- |
| `MATCHED` | The shop, the provider and the bank agree |
| `UNMATCHED` | Something does not agree. `reason` says what |
| `WAITING` | No uploaded file covers that day yet, so nothing can be decided |

One problem can affect many payments: a payout missing from the bank makes all its payments unmatched. A late payout or a repeated row is listed as a problem, but its payments still match because the money arrived.

With the sample files, the result is 276 matched, 24 unmatched and 21 problems. The 21 problems are exactly those in `answer-key.csv`, which the matcher never reads. This is made-up data, so it does not show how well matching would work on real files.

Current limits:

- Payments are matched only by exact references.
- A refund is checked only as part of its payout total, not against its order.
- Every request reads all uploaded rows again, which is fine for small files only.

## Correct a problem

One person proposes a correction and another person decides. Only an approved correction is written in the ledger.

The person always comes from the login. Whoever proposed a correction gets 403 when they try to decide it.

| Address | What it does |
| --- | --- |
| `GET /api/corrections` | Lists all corrections |
| `POST /api/corrections` | Proposes a correction. The amount comes from the matcher, not from the user |
| `POST /api/corrections/{id}/approve` | Approves it and writes the journal |
| `POST /api/corrections/{id}/reject` | Refuses it. Needs a `note` |
| `POST /api/corrections/{id}/reverse` | Proposes to cancel an approved correction. Needs a `reason` and another person's approval |
| `GET /api/ledger` | Shows all journals and account totals |

Rules that PostgreSQL also enforces:

- Nobody decides their own correction.
- One problem has only one open correction.
- Debits and credits in a journal are equal.
- Journals are never changed or deleted. A mistake is cancelled with an opposite journal.

These rules protect against mistakes in our code. The database owner could still switch them off.

Current limits:

- The ledger holds corrections only. It assumes normal sales and fees are already in the shop's books.
- Repeated rows, late payouts and conflicting files change no amounts, so they cannot be corrected here.
- A payment stays unmatched after its problem has been corrected, because the files have not changed. The screens mark it as corrected.
- The four sources on the Upload screen are written in the code, not read from the database.
