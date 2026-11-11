# EcoTrace — Relational Schema

This document presents the formal relational schema for the **EcoTrace** Carbon Compliance Platform, derived from `db/schema.sql`. The relational store is **PostgreSQL 17** (with optional pgvector), bridged to a **MongoDB 7** collection for unstructured vendor ESG documents.

---

## 1. Relations (relation-schema notation)

> Notation: `RELATION(attr₁ PK, attr₂ FK → PARENT.attr ON DELETE ..., attr₃ CHECK (...), attr₄ [NOT NULL | NULL], ...)`

### R1. DEPARTMENTS

```
DEPARTMENTS(
    dept_id      INT PK AUTO_INCREMENT,
    name         VARCHAR(100) NOT NULL UNIQUE,
    emission_cap DECIMAL(12,2) NOT NULL CHECK (emission_cap > 0)
)
```

| Attribute | Type | Constraint | Meaning |
|---|---|---|---|
| dept_id | INT | PK, AUTO_INCREMENT | Department surrogate key |
| name | VARCHAR(100) | NOT NULL, UNIQUE | Department name |
| emission_cap | DECIMAL(12,2) | NOT NULL, CHECK > 0 | Annual CO2e cap in kg |

**Comment:** Organisational departments and their annual emission caps.

---

### R2. USERS

```
USERS(
    user_id   INT PK AUTO_INCREMENT,
    name      VARCHAR(100) NOT NULL,
    email     VARCHAR(150) NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role      VARCHAR(20) NOT NULL CHECK (role IN ('auditor','dept_lead')),
    dept_id   INT NULL FK → DEPARTMENTS.dept_id ON DELETE SET NULL
)
```

| Attribute | Type | Constraint | Meaning |
|---|---|---|---|
| user_id | INT | PK, AUTO_INCREMENT | User surrogate key |
| name | VARCHAR(100) | NOT NULL | Full name |
| email | VARCHAR(150) | NOT NULL, UNIQUE | Login email |
| password_hash | TEXT | NOT NULL | bcrypt hash |
| role | VARCHAR(20) | NOT NULL, CHECK | auditor (global) or dept_lead (scoped) |
| dept_id | INT | NULL, FK → DEPARTMENTS | NULL for auditors; set NULL on dept deletion |

**Comment:** Application users. Two roles: auditor (global) and dept_lead (department scoped).

---

### R3. EMISSION_RECORDS

```
EMISSION_RECORDS(
    record_id    INT PK AUTO_INCREMENT,
    dept_id      INT NOT NULL FK → DEPARTMENTS.dept_id,
    user_id      INT NOT NULL FK → USERS.user_id,
    scope        SMALLINT NOT NULL CHECK (scope IN (1,2,3)),
    value_kgco2  DECIMAL(12,2) NOT NULL CHECK (value_kgco2 > 0),
    recorded_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    description  TEXT NULL
)
```

| Attribute | Type | Constraint | Meaning |
|---|---|---|---|
| record_id | INT | PK, AUTO_INCREMENT | Record surrogate key |
| dept_id | INT | NOT NULL, FK → DEPARTMENTS | Owning department |
| user_id | INT | NOT NULL, FK → USERS | Recording user |
| scope | SMALLINT | NOT NULL, CHECK (1\|2\|3) | GHG Protocol scope (1=direct, 2=purchased energy, 3=value chain) |
| value_kgco2 | DECIMAL(12,2) | NOT NULL, CHECK > 0 | Emission value in kg CO2e |
| recorded_at | TIMESTAMP | NOT NULL, DEFAULT NOW() | When recorded |
| description | TEXT | NULL | Free-text description |

**Comment:** Structured Scope 1/2/3 greenhouse-gas activity records in kg CO2e.

---

### R4. CARBON_CREDITS

```
CARBON_CREDITS(
    credit_id       INT PK AUTO_INCREMENT,
    dept_id         INT NOT NULL FK → DEPARTMENTS.dept_id,
    quantity        DECIMAL(10,2) NOT NULL CHECK (quantity > 0),
    price_per_unit  DECIMAL(8,2) NOT NULL CHECK (price_per_unit >= 0),
    txn_type        VARCHAR(10) NOT NULL CHECK (txn_type IN ('buy','sell','offset'))
)
```

| Attribute | Type | Constraint | Meaning |
|---|---|---|---|
| credit_id | INT | PK, AUTO_INCREMENT | Transaction surrogate key |
| dept_id | INT | NOT NULL, FK → DEPARTMENTS | Owning department |
| quantity | DECIMAL(10,2) | NOT NULL, CHECK > 0 | Credits bought/sold/offset |
| price_per_unit | DECIMAL(8,2) | NOT NULL, CHECK ≥ 0 | Price per credit |
| txn_type | VARCHAR(10) | NOT NULL, CHECK | buy / sell / offset |

**Comment:** Carbon credit purchases, sales and offsets recorded per department.

---

### R5. VENDOR_REPORTS (SQL bridge table)

```
VENDOR_REPORTS(
    report_id     INT PK AUTO_INCREMENT,
    vendor_name   VARCHAR(150) NOT NULL,
    dept_id       INT NOT NULL FK → DEPARTMENTS.dept_id,
    mongo_doc_id  VARCHAR(100) NOT NULL UNIQUE,
    uploaded_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    embedding     JSON NULL [→ VECTOR(384) via pgvector]
)
```

| Attribute | Type | Constraint | Meaning |
|---|---|---|---|
| report_id | INT | PK, AUTO_INCREMENT | Bridge-record surrogate key |
| vendor_name | VARCHAR(150) | NOT NULL | Vendor name |
| dept_id | INT | NOT NULL, FK → DEPARTMENTS | Owning department |
| mongo_doc_id | VARCHAR(100) | NOT NULL, UNIQUE | Logical key → MongoDB `vendor_reports._id` |
| uploaded_at | TIMESTAMP | NOT NULL, DEFAULT NOW() | Upload timestamp |
| embedding | JSON | NULL | Optional 384-dim vector (pgvector novelty feature) |

**Comment:** Relational bridge to unstructured vendor ESG documents stored in MongoDB. `mongo_doc_id` → `_id` is an application-enforced logical bridge, **not** an RDBMS-level FK.

---

## 2. Relationships and cardinality

| Child | Parent | FK | Participation | On delete |
|---|---|---|---|---|
| USERS.dept_id | DEPARTMENTS.dept_id | R2→R1 | Partial (auditors NULL) | SET NULL |
| EMISSION_RECORDS.dept_id | DEPARTMENTS.dept_id | R3→R1 | Total | Restrict |
| EMISSION_RECORDS.user_id | USERS.user_id | R3→R2 | Total | Restrict |
| CARBON_CREDITS.dept_id | DEPARTMENTS.dept_id | R4→R1 | Total | Restrict |
| VENDOR_REPORTS.dept_id | DEPARTMENTS.dept_id | R5→R1 | Total | Restrict |
| VENDOR_REPORTS.mongo_doc_id | MongoDB `vendor_reports._id` | Logical bridge | Total (app-enforced) | N/A |

Summary of cardinality:
- `DEPARTMENTS 1 : N USERS` (optional on many side)
- `DEPARTMENTS 1 : N EMISSION_RECORDS` (mandatory on many side)
- `USERS 1 : N EMISSION_RECORDS` (mandatory on many side)
- `DEPARTMENTS 1 : N CARBON_CREDITS` (mandatory on many side)
- `DEPARTMENTS 1 : N VENDOR_REPORTS` (mandatory on many side)
- `VENDOR_REPORTS 1 : 1 vendor_reports.mongo` (logical cross-store bridge)

---

## 3. Indexes

| Index | Table | Column(s) | Type | Purpose |
|---|---|---|---|---|
| idx_emission_dept | EMISSION_RECORDS | dept_id | B-tree | Dept-scoped emission queries |
| idx_emission_date | EMISSION_RECORDS | recorded_at DESC | B-tree | Recent-activity ordering |
| idx_vendor_reports_dept | VENDOR_REPORTS | dept_id | B-tree | Dept-scoped vendor reports |
| idx_vendor_reports_uploaded | VENDOR_REPORTS | uploaded_at DESC | B-tree | Recent-upload ordering |
| idx_vendor_reports_embedding | VENDOR_REPORTS | embedding | HNSW (pgvector) | Cosine-similarity semantic search |

---

## 4. Advanced relational objects

| Object | Kind | Definition |
|---|---|---|
| `compliance_summary` | VIEW | LEFT JOIN + GROUP BY + COALESCE + CASE; YTD emissions, remaining kg, utilisation %, Compliant/Non-Compliant status per department |
| `dept_scope_summary` | VIEW | JOIN + GROUP BY + HAVING + AVG/SUM; emissions per department per GHG scope |
| `non_compliant_departments` | VIEW | Filter over `compliance_summary` where `status = 'Non-Compliant'` |
| `flag_breach()` | FUNCTION | PL/pgSQL trigger function; raises NOTICE when YTD emissions exceed cap |
| `check_cap` | TRIGGER | AFTER INSERT on EMISSION_RECORDS, FOR EACH ROW → `flag_breach()` |
| `buy_credits(...)` | PROCEDURE | Validates qty/price, locks department row (FOR UPDATE), inserts `buy` txn into CARBON_CREDITS |

---

## 5. Sample relational instance (seeded data)

### DEPARTMENTS

| dept_id | name | emission_cap |
|---|---|---|
| 1 | Engineering | 5000.00 |
| 2 | Operations | 3000.00 |
| 3 | Logistics | 4000.00 |

### USERS

| user_id | name | email | role | dept_id |
|---|---|---|---|---|
| 1 | Alice Chen | alice@eco.com | auditor | 1 |
| 2 | Bob Patel | bob@eco.com | dept_lead | 2 |
| 3 | Carol Nair | carol@eco.com | dept_lead | 3 |

### EMISSION_RECORDS (YTD 2026)

| record_id | dept_id | user_id | scope | value_kgco2 | description |
|---|---|---|---|---|---|
| 1 | 1 | 1 | 1 | 1200.00 | Diesel generator usage |
| 2 | 1 | 1 | 2 | 800.00 | Office electricity |
| 3 | 1 | 1 | 3 | 600.00 | Cloud provider emissions |
| 4 | 2 | 2 | 1 | 450.00 | Backup generator fuel |
| 5 | 2 | 2 | 2 | 380.00 | Warehouse electricity |
| 6 | 2 | 2 | 3 | 3200.00 | Supplier logistics |
| 7 | 3 | 3 | 1 | 500.00 | Fleet diesel |
| 8 | 3 | 3 | 2 | 200.00 | Cold storage power |
| 9 | 3 | 3 | 3 | 3900.00 | Third-party freight |

### CARBON_CREDITS

| credit_id | dept_id | quantity | price_per_unit | txn_type |
|---|---|---|---|---|
| 1 | 1 | 100.00 | 12.50 | buy |
| 2 | 2 | 40.00 | 13.75 | buy |
| 3 | 3 | 25.00 | 11.20 | offset |
| 4 | 1 | 10.00 | 12.80 | sell |

---

## 6. Cross-store bridge (SQL ↔ MongoDB)

| SQL side | NoSQL side | Link |
|---|---|---|
| `VENDOR_REPORTS.mongo_doc_id` | `vendor_reports._id` | Application-enforced unique bridge (not an RDBMS FK) |

MongoDB document shape (`lib/mongo.ts`):

```json
{
  "_id": "ObjectId(...)",
  "vendor_name": "string",
  "dept_id": 1,
  "raw_text": "string",
  "compliance_tags": ["array of strings"],
  "reporting_year": 2025,
  "metadata": { "pages": 12, "uploader_id": 2 },
  "createdAt": "ISODate(...)",
  "updatedAt": "ISODate(...)"
}
```

---

## 7. Entity–relationship summary (textual)

```
DEPARTMENTS (1) ──< USERS (many, optional dept_id)
DEPARTMENTS (1) ──< EMISSION_RECORDS (many, total)
USERS (1)       ──< EMISSION_RECORDS (many, total)
DEPARTMENTS (1) ──< CARBON_CREDITS (many, total)
DEPARTMENTS (1) ──< VENDOR_REPORTS (many, total)
VENDOR_REPORTS  1 : 1 vendor_reports.mongo  (logical SQL↔MongoDB bridge)
```

---

**Source of truth:** `db/schema.sql`, `db/advanced.sql`, `db/pgvector.sql`, `db/seed.sql`.  
**ER diagram source:** `docs/er-diagram.md` (DBML for dbdiagram.io).