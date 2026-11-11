# EcoTrace — Project Report

**Course:** DBMS Mini Project — Semester 5  
**Project:** EcoTrace — Carbon Compliance Platform  
**Stack:** PostgreSQL 17 + pgvector, MongoDB 7, Next.js 15 (App Router, TypeScript, Tailwind)

---

## 1. Problem Statement

Organisations must track greenhouse-gas (GHG) emissions against departmental caps, combining:
- **Structured** emissions, users, departments, and carbon-credit transactions (relational, ACID-safe).
- **Unstructured** vendor ESG disclosure documents (flexible document store).
- A **bridge** between both stores so every vendor report links back to its department.

Key requirements:
1. Five core relational tables with PK/FK/UNIQUE/CHECK/NOT NULL constraints.
2. One `ALTER TABLE` example.
3. Indexes on query-heavy columns.
4. Four advanced SQL artefacts: views (GROUP BY + HAVING, CASE/COALESCE), trigger + function, stored procedure, explicit transaction wrapper.
5. DML demonstration: INSERT / UPDATE / DELETE inside a repeatable transaction block.
6. Subquery with `IN`, JOIN + GROUP BY + ORDER BY + aggregate + HAVING.
7. MongoDB collection with documents + aggregation pipeline (NoSQL advanced feature).
8. pgvector semantic search (novelty feature) with graceful fallback to MongoDB `$text`.
9. Role-based access control: auditor (global) vs dept_lead (department scoped).
10. Three pages: `/dashboard`, `/reports`, `/search`.

---

## 2. What We Have Done

### 2.1 Relational schema (PostgreSQL)

Designed and implemented **five core relations** (`db/schema.sql`):

| Relation | Purpose |
|---|---|
| `departments` | Organisational departments and their annual emission caps (`emission_cap`) |
| `users` | Application users with roles `auditor` / `dept_lead`; optional department scoping |
| `emission_records` | Structured Scope 1/2/3 GHG activity records in kg CO2e |
| `carbon_credits` | Carbon credit buy/sell/offset transactions per department |
| `vendor_reports` | Relational bridge to unstructured vendor ESG documents in MongoDB |

Constraints applied:
- Primary keys on every table.
- `UNIQUE` on `departments.name`, `users.email`, `vendor_reports.mongo_doc_id`.
- `CHECK` on `emission_cap > 0`, `scope IN (1,2,3)`, `value_kgco2 > 0`, `quantity > 0`, `price_per_unit >= 0`, `txn_type IN (...)`, `role IN (...)`.
- `NOT NULL` on all mandatory attributes.
- Foreign keys: `users.dept_id → departments.dept_id (ON DELETE SET NULL)`, `emission_records.{dept_id,user_id}`, `carbon_credits.dept_id`, `vendor_reports.dept_id`.

Indexes created: `idx_emission_dept`, `idx_emission_date`, `idx_vendor_reports_dept`, `idx_vendor_reports_uploaded`, plus an optional HNSW vector index (`idx_vendor_reports_embedding`).

One `ALTER TABLE` example is demonstrated in `db/pgvector.sql`, which adds `vendor_reports.embedding VECTOR(384)` to the existing table without creating a sixth table.

### 2.2 Advanced SQL objects (`db/advanced.sql`)

| # | Artefact | SQL features used |
|---|---|---|
| 1 | View `dept_scope_summary` | JOIN, GROUP BY, HAVING, AVG, SUM, COUNT |
| 2 | View `compliance_summary` | LEFT JOIN, COALESCE, CASE, GREATEST, percentage calculation |
| 3 | View `non_compliant_departments` | Filter over `compliance_summary` (`status = 'Non-Compliant'`) |
| 4 | Trigger `check_cap` + function `flag_breach()` | AFTER INSERT, row-level trigger, PL/pgSQL, NOTICE on cap breach |
| 5 | Procedure `buy_credits(...)` | Input validation, `FOR UPDATE` row locking, `INSERT`, exception handling |
| 6 | Transaction wrapper | `BEGIN; CALL buy_credits(...); COMMIT;` — atomic credit purchase |

### 2.3 DML demonstration (`db/dml-demo.sql`)

Runs inside `BEGIN ... ROLLBACK` so it is fully repeatable and leaves seeded data untouched:
- `INSERT` into `emission_records` (exercises `check_cap` trigger).
- `UPDATE departments SET emission_cap = ...`.
- `DELETE FROM vendor_reports WHERE report_id = 3`.
- `SELECT ... JOIN ... GROUP BY ... HAVING SUM(...) > 100 ORDER BY ...`.
- Subquery with `IN` to find departments whose YTD emissions exceed 3000 kg.

### 2.4 MongoDB (NoSQL)

Collection `vendor_reports` on MongoDB 7 (Docker `mongo:7` or Atlas free tier). Documents store:
- `vendor_name`, `raw_text`, `compliance_tags` (array), `reporting_year`, `metadata`, timestamps.

NoSQL advanced feature — aggregation pipeline (average compliance tags per year):

```javascript
db.vendor_reports.aggregate([
  { $group: { _id: "$reporting_year", vendors: { $sum: 1 },
              avg_tags: { $avg: { $size: "$compliance_tags" } } }},
  { $sort: { _id: -1 } }
])
```

A text index on `vendor_name`, `raw_text`, and `compliance_tags` powers full-text search used by `/api/search`.

### 2.5 pgvector novelty feature (`db/pgvector.sql`)

- `CREATE EXTENSION vector`.
- `ALTER TABLE vendor_reports ADD COLUMN embedding vector(384)`.
- HNSW index `idx_vendor_reports_embedding` with `vector_cosine_ops` for fast cosine-similarity search.
- Embeddings generated offline with a deterministic 384-dim feature hash (`lib/embeddings.ts`) — no external embedding API required.
- Graceful fallback to MongoDB `$text` if pgvector is unavailable.

### 2.6 Role-based access control

Two roles from the brief:
- **auditor** — global access to all departments.
- **dept_lead** — scoped to their own department only.

Implemented via signed HttpOnly JWT cookie (`ecotrace_session`, HS256 via `jose`), bcrypt passwords (cost 10), and middleware protecting `/dashboard`, `/reports`, `/search`, and `/admin` (auditor-only). Demo accounts: `alice@eco.com` (auditor), `bob@eco.com` (dept_lead → Operations), `carol@eco.com` (dept_lead → Logistics).

### 2.7 Application layer (Next.js 15)

| Page | Contents |
|---|---|
| `/dashboard` | KPI cards, department × scope stacked bar chart, cap-status bars, recent activity, scope mix, "Log emission" modal |
| `/reports` | Scope breakdown, compliance, top emitters, cap breaches; per-tab SQL shown; CSV export |
| `/search` | MongoDB full-text search + pgvector semantic search; vendor document cards with similarity scores; upload modal (dual-write to Mongo + Postgres + vector) |

API routes: `/api/auth/{login,logout,me}`, `/api/emissions`, `/api/reports`, `/api/search`, `/api/upload`, `/api/health`.

### 2.8 Verification

- `npm run build` — type-checked production build.
- `npm run smoke` — 40 end-to-end assertions, all passed.
- `npm run db:verify` — inspects relational objects, MongoDB state, and pgvector state.

---

## 3. Novelty Implemented

### Novelty one-liner

> *"EcoTrace routes structured emissions data to PostgreSQL for ACID-safe analytics, and unstructured vendor ESG text to MongoDB for flexible document storage — with pgvector enabling semantic compliance search across both."*

### What makes this project novel

| Novelty aspect | Implementation |
|---|---|
| **Polyglot persistence** | PostgreSQL for ACID-safe structured emissions data + MongoDB for unstructured vendor ESG documents, bridged by `vendor_reports.mongo_doc_id` → `_id`. |
| **pgvector semantic search on vendor reports** | 384-dim embeddings stored on the bridge table `vendor_reports.embedding`, queried via HNSW cosine similarity — vendors can be found by meaning, not just keyword match, without an external embedding API (deterministic local feature hash). |
| **Graceful degradation** | If pgvector is unavailable, `/api/search` transparently falls back to MongoDB `$text` full-text search — no downtime, no code change. |
| **Row-level security via roles** | Auditor vs department-lead scoping enforced at the application/middleware layer, reflected in every API route and page. |
| **Trigger-based cap enforcement** | `check_cap` trigger fires `AFTER INSERT` on every emission record and raises a server-side `NOTICE` when a department's YTD total breaches its cap — proactive, database-level compliance feedback. |
| **Atomic credit purchasing** | `buy_credits` procedure validates input, locks the department row (`FOR UPDATE`), and inserts the credit transaction inside an explicit `BEGIN … COMMIT` transaction — preventing partial credit purchases. |
| **Dual-write upload pipeline** | `/api/upload` writes to MongoDB (vendor document), PostgreSQL (bridge row), and pgvector (embedding) in one flow, keeping both stores consistent. |

---

## 4. Files produced

| File | Contents |
|---|---|
| `db/schema.sql` | Five tables, PK/FK/UNIQUE/CHECK/NOT NULL, indexes, one `ALTER TABLE` example (via pgvector) |
| `db/advanced.sql` | 3 views, trigger + function, stored procedure, transaction wrapper |
| `db/seed.sql` | Sample departments, users, emission records, carbon credits |
| `db/dml-demo.sql` | Repeatable INSERT/UPDATE/DELETE + SELECT with subquery/IN |
| `db/pgvector.sql` | pgvector extension, embedding column, HNSW index |
| `db/verify.sql` | Object inspection + compliance report |
| `lib/mongo.ts` | Mongoose `VendorReport` model + aggregation |
| `lib/embeddings.ts` | Deterministic 384-dim feature hash |
| `docs/database.md` | Full database documentation incl. DBML ER source |
| `docs/er-diagram.md` | DBML for dbdiagram.io + Mermaid data-flow diagram |
| `docs/relational-schema.md` | **This project's formal relational schema (relation-schema notation)** |
| `docs/project-report.md` | **This project report (work done + novelty)** |

---

## 5. How to run

```bash
cp .env.example .env.local
npm install
docker compose up -d          # PostgreSQL 17 + pgvector, MongoDB 7
npm run db:setup              # schema, seed, views, trigger, procedure, pgvector, MongoDB docs
npm run db:verify             # inspect objects + compliance view
npm run dev                   # open http://localhost:3000
npm run smoke                 # 40 end-to-end assertions
```

Demo accounts (password `password123`):
- `alice@eco.com` — Auditor — all departments
- `bob@eco.com` — Dept lead — Operations
- `carol@eco.com` — Dept lead — Logistics