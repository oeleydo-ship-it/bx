<?php

namespace App\Core\Services;

use App\Core\Models\Organization;
use App\Models\User;
use App\Modules\ClientPortal\Models\DocumentRequest;
use App\Modules\ClientPortal\Models\DocumentSubmission;
use App\Modules\DigitalSignatures\Models\SignatureRequest;
use App\Modules\Documents\Models\ExpiryReminder;

/**
 * Builds the Home dashboard's "Needs Attention" queues and "Quick Actions".
 *
 * Each queue and action is only included when the user can open the application behind it
 * (the same check the module routes run), plus any permission the target flow requires.
 */
class HomeDashboardService
{
    public const EXPIRING_SOON_DAYS = 30;

    /**
     * @param  array<int, array{key: string, has_access: bool}>  $activeApplications
     * @return array<int, array{key: string, label: string, description: string, count: int, href: string}>
     */
    public function needsAttention(Organization $organization, array $activeApplications): array
    {
        $accessible = $this->accessibleApplicationKeys($activeApplications);
        $queues = [];

        if (isset($accessible['client-portal'])) {
            $queues[] = [
                'key' => 'pending_reviews',
                'label' => 'Pending reviews',
                'description' => 'Client uploads waiting for your review',
                'count' => DocumentSubmission::query()
                    ->whereIn('status', ['uploaded', 'under_review'])
                    ->whereHas('item.request', fn ($query) => $query->where('organization_id', $organization->id))
                    ->count(),
                'href' => '/app/client-portal/pending-reviews',
            ];
        }

        if (isset($accessible['digital-signatures'])) {
            $queues[] = [
                'key' => 'awaiting_signature',
                'label' => 'Awaiting signature',
                'description' => 'Envelopes sent and not yet fully signed',
                'count' => SignatureRequest::query()
                    ->where('organization_id', $organization->id)
                    ->whereIn('status', ['sent', 'partially_signed'])
                    ->count(),
                'href' => '/app/digital-signatures?status=pending',
            ];
        }

        if (isset($accessible['client-portal'])) {
            $queues[] = [
                'key' => 'document_requests',
                'label' => 'Open document requests',
                'description' => 'Requests still waiting on clients',
                'count' => DocumentRequest::query()
                    ->where('organization_id', $organization->id)
                    ->whereNotIn('status', ['completed', 'cancelled', 'draft'])
                    ->count(),
                'href' => '/app/client-portal/requests',
            ];
        }

        if (isset($accessible['renewal-reminders'])) {
            $today = now()->startOfDay();

            $queues[] = [
                'key' => 'expiring_soon',
                'label' => 'Expiring soon',
                'description' => 'Renewals due within '.self::EXPIRING_SOON_DAYS.' days',
                'count' => ExpiryReminder::query()
                    ->where('organization_id', $organization->id)
                    ->whereIn('status', ExpiryReminder::OPEN_STATUSES)
                    ->whereDate('expires_on', '>=', $today)
                    ->whereDate('expires_on', '<=', $today->copy()->addDays(self::EXPIRING_SOON_DAYS))
                    ->count(),
                'href' => '/app/renewals?status=expiring_soon',
            ];
        }

        return $queues;
    }

    /**
     * @param  array<int, array{key: string, has_access: bool}>  $activeApplications
     * @return array<int, array{key: string, label: string, description: string, href: string}>
     */
    public function quickActions(Organization $organization, User $user, array $activeApplications): array
    {
        $accessible = $this->accessibleApplicationKeys($activeApplications);
        $actions = [];

        if (isset($accessible['documents']) && $user->hasPermissionIn($organization, 'documents.upload')) {
            $actions[] = [
                'key' => 'upload',
                'label' => 'Upload documents',
                'description' => 'Add files to My Files',
                'href' => '/app/documents/files?upload=1',
            ];
        }

        if (isset($accessible['client-portal']) && $user->hasPermissionIn($organization, 'requests.create')) {
            $actions[] = [
                'key' => 'document_request',
                'label' => 'New document request',
                'description' => 'Ask a client for documents',
                'href' => '/app/client-portal/requests?new=1',
            ];
        }

        if (isset($accessible['digital-signatures']) && $user->hasPermissionIn($organization, 'signatures.send')) {
            $actions[] = [
                'key' => 'signature_request',
                'label' => 'New signature request',
                'description' => 'Send a PDF for signature',
                'href' => '/app/digital-signatures/create',
            ];
        }

        return $actions;
    }

    /**
     * @param  array<int, array{key: string, has_access: bool}>  $activeApplications
     * @return array<string, true>
     */
    private function accessibleApplicationKeys(array $activeApplications): array
    {
        $keys = [];

        foreach ($activeApplications as $application) {
            if ($application['has_access']) {
                $keys[$application['key']] = true;
            }
        }

        return $keys;
    }
}
