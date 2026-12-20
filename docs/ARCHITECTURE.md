# BoxDocuments.com — Architecture & Technical Design

**Product:** BoxDocuments (`boxdocuments.com`)
**Tagline:** Collect. Organize. Manage. Automate.
**Architecture:** Modular Monolith SaaS Platform (Laravel 13 + React 19 + TypeScript + Inertia.js + PostgreSQL + Redis)

---

## 1. Three-Layer Modular Monolith

BoxDocuments is built as **one unified SaaS platform** with three cleanly separated architectural layers:

### Layer 1: Core SaaS Platform (`app/Core/`)
Shared foundation across all applications:
- **Authentication & Security:** Email/password auth, email verification, password reset, optional TOTP 2FA, session management, Sanctum API tokens.
- **Multi-Tenant Organizations:** Users belong to multiple organizations via `organization_members`. Every tenant-owned record carries `organization_id` and is strictly isolated via middleware (`EnsureOrganizationSelected`), query scoping, and policies.
- **Granular RBAC:** Default roles (`owner`, `admin`, `manager`, `member`, `viewer`) backed by granular permissions (`documents.*`, `clients.*`, `requests.*`, `organization.*`, `billing.*`).
- **Dynamic Application Registry:** Code-seeded + admin-configurable `applications` table controlling availability (`active`, `coming_soon`, `disabled`, `maintenance`), route, icon, color, sort order, required entitlement, and required permission.
- **Billing & Entitlements:** `plans`, `plan_entitlements`, `subscriptions`, `usage_records`, and Stripe webhook handling.
- **Audit Logs & Notifications:** Centralized `audit_logs` and queued in-app + email notifications.

### Layer 2: Application Modules (`app/Modules/`)
Independent business modules sharing Layer 1 and Layer 3:
1. **`app/Modules/Documents/`** — Cloud Document Management System (`/app/documents/*`)
2. **`app/Modules/ClientPortal/`** — Client Document Collection & Review (`/app/client-portal/*` + external `/portal/{token}`)
3. **`app/Modules/Admin/`** — Super Admin Panel (`/admin/*`)

**Future Application Extension Points (Registry-ready, Coming Soon):**
- `ai-processing` — AI Document Processing
- `pdf-tools` — PDF Tools
- `digital-signatures` — Digital Signatures
- `document-generator` — Document Generator
- `workflow-automation` — Workflow Automation

### Layer 3: Shared Services (`app/Shared/`)
- **`DocumentStorageService`**: S3 / Cloudflare R2 / Local private storage abstraction, server-side MIME detection, checksums, temporary signed URLs, quarantine-and-scan hook, version retention, and atomic storage quota accounting.
- **`DocumentPreviewService`**: Secure authenticated streaming for PDF, images, and text previews without exposing raw storage paths.
- **`SearchService`**: Scoped metadata search across Documents & Client Portal, designed for future full-text search drivers.
- **`BillingService` & `StripeWebhookService`**: Idempotent Stripe subscription lifecycle management.

---

## 2. Database Schema Overview

### Platform Tables
- `users` (UUID PK, `is_super_admin`, 2FA columns, `current_organization_id`)
- `organizations` (UUID PK, `name`, `slug`, `logo_path`, `storage_used_bytes`, `settings` JSONB)
- `organization_members` (`organization_id`, `user_id`, `role_id`, `joined_at`)
- `organization_invitations` (`organization_id`, `email`, `role_id`, `token_hash`, `expires_at`, `accepted_at`)
- `roles` (`id`, `slug`, `name`, `is_system`)
- `permissions` (`id`, `slug`, `name`, `module`)
- `role_permission` (`role_id`, `permission_id`)
- `applications` (`id`, `key`, `name`, `description`, `icon`, `color`, `route`, `status`, `required_entitlement`, `required_permission`, `sort_order`, `is_visible`, `metadata` JSONB)
- `organization_applications` (`organization_id`, `application_id`, `is_enabled`, `settings` JSONB)
- `plans` (`id`, `slug`, `name`, `monthly_price_cents`, `annual_price_cents`, `stripe_monthly_price_id`, `stripe_annual_price_id`, `storage_limit_bytes`, `member_limit`, `active_request_limit`, `is_active`, `sort_order`)
- `plan_entitlements` (`plan_id`, `entitlement_key`, `limit_value`, `is_enabled`)
- `subscriptions` (`id`, `organization_id`, `plan_id`, `stripe_customer_id`, `stripe_subscription_id`, `status`, `billing_cycle`, `trial_ends_at`, `current_period_end`, `cancelled_at`)
- `usage_records` (`id`, `organization_id`, `metric`, `quantity`, `recorded_at`)
- `audit_logs` (`id`, `organization_id`, `user_id`, `action`, `auditable_type`, `auditable_id`, `metadata` JSONB, `ip_address`, `user_agent`, `created_at`)
- `notifications` (Laravel standard database notifications)

### Documents Module Tables
- `folders` (UUID PK, `organization_id`, `parent_id`, `owner_id`, `name`, `source`, `client_id`, soft deletes)
- `documents` (UUID PK, `organization_id`, `folder_id`, `owner_id`, `name`, `original_filename`, `mime_type`, `size_bytes`, `storage_disk`, `storage_path`, `checksum_sha256`, `scan_status`, `description`, `is_starred`, `source`, `source_reference_id`, `current_version`, `last_accessed_at`, soft deletes)
- `document_versions` (UUID PK, `document_id`, `version_number`, `uploaded_by`, `storage_disk`, `storage_path`, `mime_type`, `size_bytes`, `checksum_sha256`, `notes`, `created_at`)
- `tags` & `document_tags`
- `document_shares` (UUID PK, `document_id`, `organization_id`, `created_by`, `shared_with_user_id`, `token_hash`, `password_hash`, `permission`, `allow_download`, `expires_at`, `revoked_at`)
- `document_access_logs` (`document_id`, `user_id`, `share_id`, `action`, `ip_address`, `created_at`)

### Client Portal Module Tables
- `clients` (UUID PK, `organization_id`, `name`, `type`, `email`, `phone`, `company_name`, `contact_person`, `status`, `notes`, `tags` JSONB, `documents_folder_id`, soft deletes)
- `document_requests` (UUID PK, `organization_id`, `client_id`, `assigned_to`, `created_by`, `title`, `description`, `status`, `due_date`, `reminder_enabled`, `internal_notes`, `completed_at`, soft deletes)
- `document_request_items` (UUID PK, `document_request_id`, `name`, `description`, `is_required`, `allowed_extensions` JSONB, `max_file_size_mb`, `allow_multiple`, `status`, `sort_order`)
- `document_submissions` (UUID PK, `document_request_item_id`, `document_id`, `version_number`, `uploaded_by_name`, `uploaded_by_email`, `status`, `submitted_at`)
- `document_reviews` (UUID PK, `document_submission_id`, `reviewer_id`, `decision`, `notes`, `created_at`)
- `document_request_templates` & `document_request_template_items`
- `client_access_tokens` (UUID PK, `organization_id`, `document_request_id`, `client_id`, `token_hash`, `otp_required`, `otp_code_hash`, `otp_expires_at`, `expires_at`, `revoked_at`, `last_used_at`)
- `reminder_schedules` & `reminder_logs`

---

## 3. Application Access Flow

Every request to `/app/{appKey}/*` passes through `EnsureApplicationAccess`:
1. Confirm the application exists in `applications`.
2. Confirm status is `active` (otherwise render `ComingSoon`, `Maintenance`, or 403 for `disabled`).
3. Confirm the active organization's subscription plan includes `required_entitlement` (otherwise render `UpgradeRequired`).
4. Confirm the authenticated user has `required_permission` in the active organization (otherwise 403).
5. Preserve active `organization_id` across all app switches via session + `users.current_organization_id`.

---

## 4. Development Phases

1. **Phase 1: Core Platform** — Auth, Organizations, RBAC, Application Registry, Application Launcher Dashboard, Global Header & App Switcher, Shared Storage Service, Docker setup.
2. **Phase 2: Documents Application** — Full DMS (Overview, My Files, Folders, Multi-file drag-and-drop upload, Previews, Versioning, Internal & External Sharing, Search, Trash, Storage quota).
3. **Phase 3: Client Portal Application** — Clients, Document Requests (state machine), Templates, External Upload Portal (`/portal/{token}`), Review/Approval/Resubmission, Automated Reminders, Activity Log.
4. **Phase 4: Cross-Application Integration** — Shared `documents` records without file duplication, Client Portal document collections inside Documents, bidirectional navigation ("View in Documents" / "Source: Client Portal"), unified storage metering.
5. **Phase 5: Billing & Super Admin** — Plans, Stripe Checkout/Portal/Webhooks, Entitlements & Usage Limits, Super Admin Panel (`/admin`).
6. **Phase 6: Production Readiness** — Comprehensive automated test suite (Auth, Multi-tenancy isolation, Documents, Client Portal, Billing), security hardening, Docker/Nginx/Horizon/Scheduler deployment config, API v1 endpoints, documentation.
