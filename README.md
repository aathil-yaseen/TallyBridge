# TallyBridge

[![Tests](https://github.com/aathil-yaseen/TallyBridge/actions/workflows/tests.yml/badge.svg)](https://github.com/aathil-yaseen/TallyBridge/actions/workflows/tests.yml)

TallyBridge finds missing money for online shops. It compares three records that should agree: the shop's orders, the payment companies' reports and the bank statement. When they do not agree, it says where the money was lost, and lets two people correct the books together.

![The overview: matched and unmatched orders, and the money of each day](docs/images/overview.png)

## The problem

A shop sells for LKR 15,000 through a payment company that takes a 3% fee.

| Step | Amount (LKR) |
| --- | ---: |
| Sales | 15,000 |
| Agreed fee (3%) | -450 |
| Refund | -2,000 |
| **Expected in the bank** | **12,550** |
| Arrived | 12,475 |
| **Missing** | **75** |

The company took 3.5% instead of 3%. Nobody notices 75 rupees in one payout, but it happens in every payout. TallyBridge checks each order and each payout, and names the reason.

## What it does

- **Import** CSV files in four formats. Every row is checked, and the same file is never saved twice.
- **Match** each order with the provider's report and the bank statement. It finds 11 kinds of problems, such as wrong fees, missing payouts and customers who paid twice.
- **Correct** a problem with two people: one proposes, another approves. Nobody can approve their own correction.
- **Record** each approved correction in a double-entry ledger that cannot be changed. A mistake is cancelled with an opposite journal.

| A payment, step by step | On a phone |
| --- | --- |
| ![The details of one payment that does not match](docs/images/payment.png) | ![The corrections screen on a phone](docs/images/phone.png) |

## How it is built

```mermaid
flowchart LR
    browser["Screens<br/>React, TypeScript"] -->|"JSON, session cookie, CSRF token"| security["Login and security"]
    subgraph server["Spring Boot application"]
        security --> ingestion["Import<br/>checks every row"]
        security --> matching["Matching<br/>orders, reports, bank"]
        security --> correction["Corrections<br/>two people"]
        correction --> matching
        correction --> ledger["Ledger<br/>double entry"]
        matching --> ingestion
    end
    ingestion --> db[("PostgreSQL")]
    correction --> db
    ledger --> db
```

| Part | Technology |
| --- | --- |
| Backend | Java 21, Spring Boot 4, Spring Security, Flyway, plain SQL with `JdbcClient` |
| Database | PostgreSQL 18 |
| Frontend | React 19, TypeScript (strict), Tailwind CSS 4, Vite |
| Tests | JUnit with a real temporary PostgreSQL, Vitest with Testing Library |
| Delivery | Docker, GitHub Actions |

Some decisions behind it:

- **Money is stored in whole cents**, never as a decimal number, because `double` cannot hold 0.10 exactly.
- **PostgreSQL enforces the most important rules too**: a unique fingerprint for each file, equal debits and credits, a ledger that cannot be changed, and no approval of your own correction. A mistake in the Java code cannot break them.
- **An approval and its journal are one transaction.** Both are saved, or neither is.
- **The matcher uses no database.** It receives records and returns a report, so it is easy to test.
- **The charts, icons and dialogs use no library.** React is the only package that the finished screens need.

## Run it on your computer

You need Java 21, Node.js 24 and PostgreSQL 18. Maven is downloaded automatically. The commands are for PowerShell.

1. Create the database user and the database. Choose a new password when asked:

   ```powershell
   createuser -U postgres -h localhost -P tallybridge
   createdb -U postgres -h localhost -O tallybridge tallybridge
   ```

2. Build the screens:

   ```powershell
   cd frontend
   npm ci
   npm run build
   ```

3. Make your settings file. Write the password from step 1 in it, and choose a password for each of the two demo people, `asha` and `bala`:

   ```powershell
   cd ..\backend
   Copy-Item application-local.properties.example application-local.properties
   notepad application-local.properties
   ```

4. Create the sample files, then start the application:

   ```powershell
   .\mvnw.cmd spring-boot:run "-Dspring-boot.run.main-class=lk.tallybridge.sampledata.GenerateSampleData"
   .\mvnw.cmd spring-boot:run
   ```

5. Open http://localhost:8080 and sign in as `asha`. Upload the four files from the `sample-data` folder on the Upload screen, or run this in a second window in the main folder:

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\load-sample-data.ps1
   ```

To see an approval, propose a correction as `asha`, then sign in as `bala` and decide it.

To work on the screens, keep the application running and start `npm run dev` in the `frontend` folder. Changes show at once on http://localhost:5173.

## Settings

| Setting | Where | Purpose |
| --- | --- | --- |
| `spring.datasource.password` | `backend/application-local.properties` | Password of your local database |
| `tallybridge.demo-passwords.asha`, `.bala` | `backend/application-local.properties` | Passwords of the demo people, at least 12 letters |
| `SPRING_PROFILES_ACTIVE` | Environment, online demo only | `online` starts the public demo |
| `DEMO_DATABASE_URL` | Environment, online demo only | Database address with its password. Secret |
| `PORT` | Environment, online demo only | Set by the host. 8080 without it |

`application-local.properties` is in `.gitignore`. Copy [its example](backend/application-local.properties.example) and never commit your own.

## Tests

```powershell
cd backend
.\mvnw.cmd verify
```

```powershell
cd frontend
npm test
npm run typecheck
```

The backend tests start their own temporary PostgreSQL and never touch yours. GitHub Actions runs everything on each push to `main`, builds the Docker image and starts it once.

## Sample data

All data is made up. One run creates 300 orders for November 2026 and hides 21 faults in them. The same seed always gives the same files.

| File | What it is |
| --- | --- |
| `orders.csv` | The shop's own sales |
| `demopay-report.csv` | What the first payment company says it collected, charged and refunded |
| `quickpay-report.csv` | The same from the second one, with other column names and dates like 30/11/2026 |
| `bank-statement.csv` | What reached the bank |
| `answer-key.csv` | The hidden faults. A test compares them with what the matcher found |

The result is 276 matched orders, 24 unmatched orders and 21 problems, exactly those in the answer key. This is made-up data, so it does not show how well matching would work on real files.

## Limits

- Payments are matched only by exact references.
- A refund is checked only as part of its payout, not against its order.
- Every request reads all uploaded rows again, which is fine for small files only.
- The ledger holds corrections only. It assumes normal sales and fees are already in the shop's books.
- There are two fixed demo people, and no screen to add others.

## Online demo

The `online` profile is for a public demo. **It empties its database at every start**, so never point it at a database that you want to keep. Its two passwords are public on purpose, and uploads are refused, so nobody can put real data in it.

It is made for [Render](https://render.com) and [Neon](https://neon.com):

1. Create a Neon project. Under **Connect**, turn **Connection pooling** off, choose **Java** and copy the address that starts with `jdbc:postgresql://`.
2. In Render, choose **New > Blueprint** and this repository. Render reads `render.yaml` and asks for `DEMO_DATABASE_URL`. Paste the address there.

## Find your way around

```text
backend/src/main/java/lk/tallybridge
  ingestion    Receives files, checks every row, saves each file only once
  matching     Compares the shop, the providers and the bank
  correction   Proposals, approvals, rejections and reversals
  ledger       Double-entry journals and account totals
  money        Exact amounts
  security     Login, password hashes and the limit on wrong passwords
  sampledata   Creates the sample files and the answer key
  demo         Fresh data at every start of the online demo
backend/src/main/resources/db/migration
               Database tables. Never edit an applied file; add a new one
frontend/src
  screens      One file for each screen
  components   What the screens share: buttons, dialogs, charts, the logo
  reconcile.ts Filters, sorts and counts. It shows nothing, so it is easy to test
  store.ts     Keeps loaded data, so that screens open at once
  api.ts       Every request to the server
```

The addresses that the screens use are described in [docs/api.md](docs/api.md).
