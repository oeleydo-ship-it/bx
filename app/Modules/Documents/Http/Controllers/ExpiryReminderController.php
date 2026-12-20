<?php

namespace App\Modules\Documents\Http\Controllers;

use App\Core\Models\Organization;
use App\Core\Services\AuditLogger;
use App\Core\Services\EntitlementService;
use App\Http\Controllers\Controller;
use App\Modules\ClientPortal\Models\Client;
use App\Modules\Documents\Models\Document;
use App\Modules\Documents\Models\ExpiryReminder;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;

class ExpiryReminderController extends Controller
{
    public function index(Request $request): RedirectResponse
    {
        return redirect()->route('renewals.index', $request->query());
    }

    public function store(Request $request, AuditLogger $auditLogger, EntitlementService $entitlements): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        if ($quotaReason = $entitlements->quotaBlockReason($organization, 'app.renewal-reminders')) {
            return back()->with('error', $quotaReason);
        }

        $validated = $request->validate([
            'title' => ['required', 'string', 'max:255'],
            'category' => ['required', 'in:document_expiry,license_renewal,contract_renewal,subscription_renewal,insurance_renewal,visa_id_expiry'],
            'expires_on' => ['required', 'date'],
            'started_on' => ['nullable', 'date', 'before_or_equal:expires_on', 'before_or_equal:today'],
            'recipient_email' => ['required', 'email', 'max:255'],
            'document_id' => ['nullable', 'uuid'],
            'client_id' => ['nullable', 'uuid'],
            'notify_days_before' => ['nullable', 'array'],
            'amount_dollars' => ['nullable', 'numeric', 'min:0'],
            'billing_cycle' => ['nullable', 'in:monthly,quarterly,annual,one_time'],
            'notes' => ['nullable', 'string', 'max:1000'],
        ]);

        $docId = ! empty($validated['document_id'])
            ? Document::where('organization_id', $organization->id)->findOrFail($validated['document_id'])->id
            : null;
        $clientId = ! empty($validated['client_id'])
            ? Client::where('organization_id', $organization->id)->findOrFail($validated['client_id'])->id
            : null;

        $reminder = ExpiryReminder::create([
            'organization_id' => $organization->id,
            'document_id' => $docId,
            'client_id' => $clientId,
            'created_by' => $request->user()->id,
            'title' => $validated['title'],
            'category' => $validated['category'],
            'expires_on' => $validated['expires_on'],
            'started_on' => $validated['started_on'] ?? null,
            'notify_days_before' => $validated['notify_days_before'] ?? [30, 14, 7, 1, 0],
            'recipient_email' => strtolower(trim($validated['recipient_email'])),
            'status' => 'active',
            'amount_cents' => isset($validated['amount_dollars']) ? (int) round(((float) $validated['amount_dollars']) * 100) : null,
            'billing_cycle' => $validated['billing_cycle'] ?? null,
            'notes' => $validated['notes'] ?? null,
        ]);

        $auditLogger->log('documents.expiry_reminder_created', $organization, $request->user(), $reminder);

        return back()->with('success', "Expiry / renewal reminder \"{$reminder->title}\" scheduled.");
    }

    public function markRenewed(Request $request, ExpiryReminder $reminder, AuditLogger $auditLogger): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        if ($reminder->organization_id !== $organization->id) {
            abort(403);
        }

        $nextDate = $request->input('next_expires_on');
        if ($nextDate) {
            $reminder->update([
                'expires_on' => $nextDate,
                'status' => 'active',
                'renewed_at' => now(),
            ]);
            $msg = "Renewed and rolled over next expiry to {$nextDate}.";
        } else {
            $reminder->update([
                'status' => 'renewed',
                'renewed_at' => now(),
            ]);
            $msg = 'Marked as renewed.';
        }

        $auditLogger->log('documents.expiry_reminder_renewed', $organization, $request->user(), $reminder);

        return back()->with('success', $msg);
    }

    public function destroy(Request $request, ExpiryReminder $reminder): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        if ($reminder->organization_id !== $organization->id) {
            abort(403);
        }

        $reminder->delete();

        return back()->with('success', 'Reminder deleted.');
    }
}
