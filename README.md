# BoxDocuments.com

**Collect. Organize. Manage. Automate.**

BoxDocuments is a unified, multi-tenant, modular SaaS platform built with **Laravel 13**, **React**, **TypeScript**, **Inertia.js**, **Tailwind CSS**, **PostgreSQL**, and **Redis**.

It operates as **one SaaS platform containing multiple interconnected document applications** sharing authentication, multi-tenant organizations, granular RBAC, billing & entitlements, audit logging, and private document storage.

---

## Applications

### Active Applications
1. **Documents (`/app/documents`)** — Cloud Document Management System: nested folders, drag-and-drop multi-file uploads, server-side MIME & malware signature checks, inline PDF/image/text previews, document versioning & restore, internal & password-protected/expiring external sharing links (`/s/{token}`), search/filter/sort, trash & quota-reclaiming permanent deletion.
2. **Client Portal (`/app/client-portal`)** — Client Document Collection & Review: client CRM, structured document requests with state machine, built-in & custom templates, branded external client upload portal (`/portal/{token}`) with optional email OTP, approve/reject/resubmission workflows with full review history, idempotent automated reminders (`php artisan portal:send-reminders`), and zero-duplication integration with Documents.

### Future Applications (Registered & Ready in Application Registry)
3. **AI Processing** (`/app/ai-processing`) — Coming Soon
4. **PDF Tools** (`/app/pdf-tools`) — Coming Soon
5. **Digital Signatures** (`/app/digital-signatures`) — Coming Soon
6. **Document Generator** (`/app/document-generator`) — Coming Soon
7. **Workflow Automation** (`/app/workflow-automation`) — Coming Soon

---

## Quick Start (Local Development)

```bash
# 1. Install dependencies
composer install
npm install

# 2. Configure environment
cp .env.example .env
php artisan key:generate

# 3. Run database migrations and seed roles, plans, applications, templates, and demo workspace
php artisan migrate --seed

# 4. Build frontend assets (or run `npm run dev` for HMR)
npm run build

# 5. Start the server
php artisan serve
```

### Seeded Evaluation Account
- **Email:** `admin@boxdocuments.com`
- **Password:** `password`
- **Workspace:** `Apex Advisory Group` (Professional plan + Super Admin access at `/admin`)

---

## Docker Setup (PostgreSQL + Redis + Nginx + Queue + Scheduler + Mailpit)

```bash
docker compose up -d --build
docker compose exec app php artisan migrate --seed
```

- Web App: `http://localhost:8080`
- Mailpit UI: `http://localhost:8025`

---

## Running Automated Tests

```bash
php artisan test
```

Test suites cover:
- `CorePlatformTest`: Registration, Application Launcher, multi-org switching, Coming Soon apps
- `DocumentsModuleTest`: Upload, folders, versioning/restore, trash/storage quota reclamation, password-protected external shares & revocation, cross-tenant isolation
- `ClientPortalModuleTest`: Plan entitlement gating, full client upload -> reject -> resubmit -> approve -> auto-complete workflow, zero-duplication Documents integration, idempotent reminders, cross-tenant isolation
- `BillingAndAdminTest`: Plan upgrades/downgrades, idempotent Stripe webhook processing, Super Admin panel & application registry control, Sanctum API v1 endpoints

---

## Architecture Documentation

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the complete 3-layer modular monolith architecture, database schema, and application access flow.
