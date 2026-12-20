<?php

namespace App\Core\Services;

use App\Core\Models\Application;
use App\Core\Models\Organization;
use App\Models\User;
use App\Modules\AiProcessing\Models\AiDocumentJob;
use App\Modules\ClientPortal\Models\Client;
use App\Modules\ClientPortal\Models\DocumentRequest;
use App\Modules\ClientPortal\Models\DocumentSubmission;
use App\Modules\DigitalSignatures\Models\SignatureRequest;
use App\Modules\DocumentGenerator\Models\GeneratedDocument;
use App\Modules\Documents\Models\Document;
use App\Modules\Documents\Models\ExpiryReminder;
use App\Modules\Documents\Models\Folder;
use App\Shared\Search\SearchService;

class WorkspaceAiAssistantService
{
    public function __construct(
        private readonly SearchService $searchService,
        private readonly EntitlementService $entitlements,
        private readonly PlatformSettingsService $platformSettings,
        private readonly AiProviderClient $aiClient
    ) {}

    public function briefing(Organization $organization, User $user): array
    {
        $usage = $this->entitlements->usageSummary($organization);

        $totalDocs = Document::where('organization_id', $organization->id)->count();
        $totalFolders = Folder::where('organization_id', $organization->id)->count();
        $totalClients = Client::where('organization_id', $organization->id)->count();

        $activeRequests = DocumentRequest::where('organization_id', $organization->id)
            ->whereNotIn('status', ['completed', 'cancelled', 'draft'])
            ->count();
        $overdueRequests = DocumentRequest::where('organization_id', $organization->id)
            ->whereNotIn('status', ['completed', 'cancelled', 'draft'])
            ->whereDate('due_date', '<', now()->toDateString())
            ->count();
        $pendingReviews = DocumentSubmission::whereHas('item.request', fn ($q) => $q->where('organization_id', $organization->id))
            ->whereIn('status', ['uploaded', 'under_review'])
            ->count();

        $pendingSignatures = SignatureRequest::where('organization_id', $organization->id)
            ->whereIn('status', ['sent', 'partially_signed'])
            ->count();
        $completedSignatures = SignatureRequest::where('organization_id', $organization->id)
            ->where('status', 'completed')
            ->count();

        $pdfOutputs = Document::where('organization_id', $organization->id)
            ->where('source', 'pdf_tools')
            ->count();
        $aiJobs = AiDocumentJob::where('organization_id', $organization->id)->count();
        $generatedDocs = GeneratedDocument::where('organization_id', $organization->id)->count();

        $activeExpiries = ExpiryReminder::where('organization_id', $organization->id)
            ->where('status', 'active')
            ->get();
        $expiredCount = $activeExpiries->filter(fn ($r) => $r->daysRemaining() < 0)->count();
        $expiringSoonCount = $activeExpiries->filter(fn ($r) => $r->daysRemaining() >= 0 && $r->daysRemaining() <= 30)->count();

        $modules = Application::where('is_visible', true)
            ->orderBy('sort_order')
            ->get(['key', 'name', 'status', 'route'])
            ->map(fn ($app) => [
                'key' => $app->key,
                'name' => $app->name,
                'status' => $app->status,
                'route' => $app->route,
            ])
            ->all();

        return [
            'organization' => $organization->name,
            'plan' => $usage['plan']['name'] ?? 'Free',
            'storage_percent' => $usage['storage_percent'],
            'storage_used_bytes' => $usage['storage_used_bytes'],
            'storage_limit_bytes' => $usage['storage_limit_bytes'],
            'counts' => [
                'documents' => $totalDocs,
                'folders' => $totalFolders,
                'clients' => $totalClients,
                'active_requests' => $activeRequests,
                'overdue_requests' => $overdueRequests,
                'pending_reviews' => $pendingReviews,
                'pending_signatures' => $pendingSignatures,
                'completed_signatures' => $completedSignatures,
                'pdf_outputs' => $pdfOutputs,
                'ai_jobs' => $aiJobs,
                'generated_docs' => $generatedDocs,
                'expired_reminders' => $expiredCount,
                'expiring_soon_reminders' => $expiringSoonCount,
            ],
            'modules' => $modules,
        ];
    }

    /**
     * Answer a user's workspace question grounded in live tenant-isolated data.
     *
     * @return array{reply: string, cards: array<int, array<string, mixed>>, suggestions: array<int, string>}
     */
    public function answer(Organization $organization, User $user, string $message): array
    {
        $aiCfg = $this->platformSettings->aiConfig();
        if (! $aiCfg['chat_enabled']) {
            return [
                'reply' => 'The Workspace AI Assistant is currently disabled by the platform administrator.',
                'cards' => [],
                'suggestions' => [],
            ];
        }

        $localResult = $this->answerLocally($organization, $user, $message);

        // If Super Admin configured an external LLM (OpenAI / Gemini / Anthropic), enrich the reply
        if ($this->aiClient->isExternalConfigured()) {
            $brief = $this->briefing($organization, $user);
            $contextJson = json_encode([
                'organization' => $brief['organization'],
                'plan' => $brief['plan'],
                'storage_percent' => $brief['storage_percent'],
                'counts' => $brief['counts'],
                'matched_cards' => $localResult['cards'],
            ]);

            $llmReply = $this->aiClient->complete(
                'You are BoxDocuments AI, a concise SaaS workspace assistant. Answer the user using ONLY the provided live workspace JSON context. Use brief bullet points and bold key numbers. Never invent documents or numbers.',
                "Workspace context:\n{$contextJson}\n\nUser question: {$message}"
            );

            if ($llmReply !== null && trim($llmReply) !== '') {
                $localResult['reply'] = trim($llmReply);
            }
        }

        return $localResult;
    }

    /**
     * Deterministic database-grounded answer engine (always works offline/locally).
     *
     * @return array{reply: string, cards: array<int, array<string, mixed>>, suggestions: array<int, string>}
     */
    private function answerLocally(Organization $organization, User $user, string $message): array
    {
        $text = trim($message);
        $lower = strtolower($text);
        $brief = $this->briefing($organization, $user);
        $c = $brief['counts'];
        $cards = [];

        // 0. Explicit Find / Search / Locate query takes priority
        if (
            preg_match('/^(please\s+)?(can you\s+)?(help me\s+)?(find|search|locate|look for|where is)\b/i', $text)
            && ! $this->matchesAny($lower, ['recent', 'latest', 'expir', 'renew', 'pending', 'signature'])
        ) {
            $searchTerm = $this->extractSearchTerm($text);
            if ($searchTerm !== '') {
                $found = $this->buildSearchResponse($organization, $user, $searchTerm);
                if ($found !== null) {
                    return $found;
                }
            }
        }

        // 1. Renewals & Document Expiries
        if ($this->matchesAny($lower, ['expir', 'renew', 'subscription', 'license', 'visa', 'insurance'])) {
            $reminders = ExpiryReminder::where('organization_id', $organization->id)
                ->where('status', 'active')
                ->orderBy('expires_on')
                ->limit(8)
                ->get();

            if ($reminders->isEmpty()) {
                return [
                    'reply' => "You currently have no active document expiry or SaaS subscription renewal reminders in **{$organization->name}**.\n\nYou can schedule trade license, visa, contract, or SaaS subscription renewal alerts with cost tracking inside **Renewal & Expiry Reminders**.",
                    'cards' => [[
                        'type' => 'action',
                        'title' => 'Open Renewal & Expiry Reminders',
                        'subtitle' => 'Track expiring documents, SaaS renewals & cost analytics',
                        'badge' => 'Renewals',
                        'href' => '/app/renewals',
                    ]],
                    'suggestions' => ['Show pending signatures', 'Full status of all modules', 'Find my recent documents'],
                ];
            }

            foreach ($reminders as $r) {
                $days = $r->daysRemaining();
                $badge = $days < 0 ? 'Expired' : ($days <= 30 ? "In {$days}d" : "In {$days}d");
                $cards[] = [
                    'type' => 'expiry',
                    'title' => $r->title,
                    'subtitle' => ucfirst(str_replace('_', ' ', $r->category)).' · Due '.$r->expires_on->format('M j, Y'),
                    'badge' => $badge,
                    'tone' => $days < 0 ? 'red' : ($days <= 30 ? 'amber' : 'blue'),
                    'href' => '/app/renewals',
                ];
            }

            return [
                'reply' => sprintf(
                    "Here is your renewal & expiry summary for **%s**:\n• **%d expired** item(s) requiring immediate action\n• **%d expiring within 30 days**\n• **%d total active** reminders tracked",
                    $organization->name,
                    $c['expired_reminders'],
                    $c['expiring_soon_reminders'],
                    $reminders->count()
                ),
                'cards' => $cards,
                'suggestions' => ['What needs my signature?', 'Show pending client reviews', 'Full status of all modules'],
            ];
        }

        // 2. Digital Signatures (Pending / Need Signature)
        if ($this->matchesAny($lower, ['sign', 'signature', 'envelope'])) {
            $envelopes = SignatureRequest::where('organization_id', $organization->id)
                ->with(['signers', 'document:id,name'])
                ->whereIn('status', ['sent', 'partially_signed'])
                ->latest()
                ->limit(6)
                ->get();

            foreach ($envelopes as $env) {
                $pendingNames = $env->signers->where('status', '!=', 'signed')->pluck('name')->implode(', ');
                $cards[] = [
                    'type' => 'signature',
                    'title' => $env->title,
                    'subtitle' => ($env->document?->name ?? 'PDF').' · Waiting on: '.($pendingNames ?: 'Signers'),
                    'badge' => str_replace('_', ' ', $env->status),
                    'tone' => 'amber',
                    'href' => '/app/digital-signatures',
                ];
            }

            $reply = $envelopes->isEmpty()
                ? "All caught up! You have **0 pending signature requests** ({$c['completed_signatures']} completed)."
                : "You have **{$c['pending_signatures']} pending signature envelope(s)** waiting for completion ({$c['completed_signatures']} already completed).";

            if ($envelopes->isEmpty()) {
                $cards[] = [
                    'type' => 'action',
                    'title' => 'Open Digital Signatures',
                    'subtitle' => 'Send a PDF contract for verifiable e-signature',
                    'badge' => 'Active',
                    'href' => '/app/digital-signatures',
                ];
            }

            return [
                'reply' => $reply,
                'cards' => $cards,
                'suggestions' => ['What renewals are expiring?', 'Show pending client reviews', 'Full status of all modules'],
            ];
        }

        // 3. Pending Reviews, Overdue Requests & Client Portal
        if ($this->matchesAny($lower, ['pending', 'review', 'overdue', 'portal', 'request', 'client', 'attention', 'todo', 'action'])) {
            $pendingSubs = DocumentSubmission::with(['document:id,name', 'item.request.client:id,name'])
                ->whereHas('item.request', fn ($q) => $q->where('organization_id', $organization->id))
                ->whereIn('status', ['uploaded', 'under_review'])
                ->latest('submitted_at')
                ->limit(5)
                ->get();

            foreach ($pendingSubs as $sub) {
                $cards[] = [
                    'type' => 'review',
                    'title' => "{$sub->item->name} — {$sub->item->request->client->name}",
                    'subtitle' => "Uploaded file: {$sub->document->name}",
                    'badge' => 'Needs Review',
                    'tone' => 'purple',
                    'href' => "/app/client-portal/requests/{$sub->item->request->id}",
                ];
            }

            $pendingSigs = SignatureRequest::where('organization_id', $organization->id)
                ->whereIn('status', ['sent', 'partially_signed'])
                ->latest()
                ->limit(3)
                ->get();

            foreach ($pendingSigs as $env) {
                $cards[] = [
                    'type' => 'signature',
                    'title' => $env->title,
                    'subtitle' => 'Signature envelope awaiting signer(s)',
                    'badge' => 'Pending Signature',
                    'tone' => 'amber',
                    'href' => '/app/digital-signatures',
                ];
            }

            $urgentExpiries = ExpiryReminder::where('organization_id', $organization->id)
                ->where('status', 'active')
                ->whereDate('expires_on', '<=', now()->addDays(30)->toDateString())
                ->orderBy('expires_on')
                ->limit(3)
                ->get();

            foreach ($urgentExpiries as $exp) {
                $cards[] = [
                    'type' => 'expiry',
                    'title' => $exp->title,
                    'subtitle' => 'Expires '.$exp->expires_on->format('M j, Y'),
                    'badge' => $exp->daysRemaining() < 0 ? 'Expired' : 'Expiring Soon',
                    'tone' => $exp->daysRemaining() < 0 ? 'red' : 'amber',
                    'href' => '/app/documents/expiries',
                ];
            }

            $reply = sprintf(
                "Here is everything currently pending across **%s**:\n• **%d client submission(s)** awaiting review (%d active requests, %d overdue)\n• **%d signature envelope(s)** pending signature\n• **%d expired** & **%d expiring soon** renewal reminder(s)",
                $organization->name,
                $c['pending_reviews'],
                $c['active_requests'],
                $c['overdue_requests'],
                $c['pending_signatures'],
                $c['expired_reminders'],
                $c['expiring_soon_reminders']
            );

            return [
                'reply' => $reply,
                'cards' => $cards,
                'suggestions' => ['Full status of all modules', 'Find my recent documents', 'Check storage usage'],
            ];
        }

        // 4. Full Status of All Modules / Workspace Analysis
        if ($this->matchesAny($lower, ['status', 'module', 'overview', 'summary', 'health', 'analyze', 'app', 'report', 'storage', 'quota'])) {
            $activeModules = collect($brief['modules'])->where('status', 'active')->count();
            $upcomingModules = collect($brief['modules'])->where('status', 'coming_soon')->count();

            $reply = sprintf(
                "**%s — Full Platform Status (%s Plan)**\n\n"
                ."• **Documents**: %d files across %d folders (%s%% storage used)\n"
                ."• **Expiry & Renewals**: %d expired, %d expiring within 30 days\n"
                ."• **Client Portal**: %d clients, %d active requests (%d overdue), %d awaiting review\n"
                ."• **PDF Tools**: %d processed PDF/Word outputs\n"
                ."• **AI Processing**: %d completed document analyses\n"
                ."• **Digital Signatures**: %d pending envelopes, %d completed\n"
                ."• **Document Generator**: %d generated documents\n"
                ."• **Registry**: %d active modules, %d upcoming",
                $organization->name,
                $brief['plan'],
                $c['documents'],
                $c['folders'],
                $brief['storage_percent'],
                $c['expired_reminders'],
                $c['expiring_soon_reminders'],
                $c['clients'],
                $c['active_requests'],
                $c['overdue_requests'],
                $c['pending_reviews'],
                $c['pdf_outputs'],
                $c['ai_jobs'],
                $c['pending_signatures'],
                $c['completed_signatures'],
                $c['generated_docs'],
                $activeModules,
                $upcomingModules
            );

            $cards = [
                ['type' => 'module', 'title' => 'Documents & Renewals', 'subtitle' => "{$c['documents']} files · {$c['expiring_soon_reminders']} expiring soon", 'badge' => 'Active', 'tone' => 'blue', 'href' => '/app/documents'],
                ['type' => 'module', 'title' => 'Client Portal', 'subtitle' => "{$c['active_requests']} active requests · {$c['pending_reviews']} pending reviews", 'badge' => 'Active', 'tone' => 'purple', 'href' => '/app/client-portal'],
                ['type' => 'module', 'title' => 'PDF Tools', 'subtitle' => "{$c['pdf_outputs']} processed outputs · Editor & Word converter", 'badge' => 'Active', 'tone' => 'red', 'href' => '/app/pdf-tools'],
                ['type' => 'module', 'title' => 'Digital Signatures', 'subtitle' => "{$c['pending_signatures']} pending · {$c['completed_signatures']} completed", 'badge' => 'Active', 'tone' => 'green', 'href' => '/app/digital-signatures'],
            ];

            return [
                'reply' => $reply,
                'cards' => $cards,
                'suggestions' => ['What needs my attention?', 'What renewals are expiring?', 'Find my recent documents'],
            ];
        }

        // 5. Find Documents / Conversational Search
        $searchTerm = $this->extractSearchTerm($text);
        if ($searchTerm !== '' && ! $this->matchesAny($lower, ['recent', 'latest', 'all files', 'my files'])) {
            $found = $this->buildSearchResponse($organization, $user, $searchTerm);
            if ($found !== null) {
                return $found;
            }
        }

        // Default / Recent Documents fallback
        $recentDocs = Document::where('organization_id', $organization->id)
            ->latest('updated_at')
            ->limit(5)
            ->get(['id', 'name', 'extension', 'folder_id', 'source']);

        foreach ($recentDocs as $doc) {
            $cards[] = [
                'type' => 'document',
                'title' => $doc->name,
                'subtitle' => strtoupper($doc->extension).' · '.str_replace('_', ' ', $doc->source),
                'badge' => 'Recent File',
                'tone' => 'blue',
                'href' => $doc->folder_id
                    ? "/app/documents/files?folder={$doc->folder_id}"
                    : '/app/documents/files?search='.urlencode($doc->name),
            ];
        }

        $reply = $recentDocs->isEmpty()
            ? "I didn't find specific matches for \"{$text}\". You have **0 documents** stored so far. Try uploading a document, creating a renewal reminder, or asking for a **full status of all modules**."
            : "Here are your most recent documents in **{$organization->name}** (you can also ask me to find a specific filename, check **expiring renewals**, list **pending signatures**, or give a **full status of all modules**):";

        return [
            'reply' => $reply,
            'cards' => $cards,
            'suggestions' => ['Full status of all modules', 'What renewals are expiring?', 'Show pending signatures & reviews'],
        ];
    }

    private function buildSearchResponse(Organization $organization, User $user, string $searchTerm): ?array
    {
        $results = $this->searchService->search($organization, $user, $searchTerm);
        $cards = [];

        foreach (collect($results['documents'])->take(5) as $doc) {
            $cards[] = [
                'type' => 'document',
                'title' => $doc->name,
                'subtitle' => strtoupper($doc->extension).' · Source: '.str_replace('_', ' ', $doc->source),
                'badge' => 'Document',
                'tone' => 'blue',
                'href' => $doc->folder_id
                    ? "/app/documents/files?folder={$doc->folder_id}"
                    : '/app/documents/files?search='.urlencode($doc->name),
            ];
        }

        foreach (collect($results['clients'])->take(3) as $cl) {
            $cards[] = [
                'type' => 'client',
                'title' => $cl->name,
                'subtitle' => $cl->email,
                'badge' => 'Client',
                'tone' => 'purple',
                'href' => "/app/client-portal/clients/{$cl->id}",
            ];
        }

        foreach (collect($results['requests'])->take(3) as $rq) {
            $cards[] = [
                'type' => 'request',
                'title' => $rq->title,
                'subtitle' => 'Status: '.str_replace('_', ' ', $rq->status),
                'badge' => 'Request',
                'tone' => 'purple',
                'href' => "/app/client-portal/requests/{$rq->id}",
            ];
        }

        if (empty($cards)) {
            return null;
        }

        return [
            'reply' => 'I found **'.count($cards).' match(es)** for **"'.$searchTerm.'"** across your workspace:',
            'cards' => $cards,
            'suggestions' => ['Full status of all modules', 'What renewals are expiring?', 'Show pending signatures'],
        ];
    }

    private function matchesAny(string $haystack, array $keywords): bool
    {
        foreach ($keywords as $kw) {
            if (str_contains($haystack, $kw)) {
                return true;
            }
        }

        return false;
    }

    private function extractSearchTerm(string $input): string
    {
        $cleaned = preg_replace(
            '/^(please\s+)?(can you\s+)?(help me\s+)?(find|search|locate|show|look for|where is|get)(\s+me)?(\s+the|\s+my|\s+a|\s+document|\s+file|\s+documents|\s+files|\s+named|\s+called)*/i',
            '',
            trim($input)
        ) ?? '';

        return trim($cleaned, " \t\n\r\0\x0B?.\"'");
    }
}
