<?php

namespace App\Core\Http\Controllers;

use App\Core\Models\Organization;
use App\Core\Models\OrganizationInvitation;
use App\Core\Models\OrganizationMember;
use App\Core\Models\Plan;
use App\Core\Models\Role;
use App\Core\Services\AuditLogger;
use App\Core\Services\EntitlementService;
use App\Core\Services\OrganizationService;
use App\Http\Controllers\Controller;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Exists;
use Inertia\Inertia;
use Inertia\Response;

class OrganizationController extends Controller
{
    public function create(): Response
    {
        return Inertia::render('Organizations/Create', [
            'plans' => Plan::with('entitlements')->where('is_active', true)->orderBy('sort_order')->get(),
        ]);
    }

    public function store(Request $request, OrganizationService $orgService): RedirectResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'industry' => ['nullable', 'string', 'max:255'],
            'country' => ['nullable', 'string', 'max:100'],
            'plan' => ['nullable', 'string', 'exists:plans,slug'],
        ]);

        $orgService->create(
            owner: $request->user(),
            data: $validated,
            planSlug: $validated['plan'] ?? 'starter'
        );

        return redirect()->route('dashboard')->with('success', 'Workspace created successfully.');
    }

    public function switch(Request $request, Organization $organization, OrganizationService $orgService): RedirectResponse
    {
        $orgService->switchOrganization($request->user(), $organization);

        return redirect()->route('dashboard')->with('success', "Switched to {$organization->name}.");
    }

    public function settings(Request $request): Response
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        if (! $request->user()->hasPermissionIn($organization, 'organization.view')) {
            abort(403);
        }

        return Inertia::render('Organizations/Settings', [
            'organization' => $organization,
        ]);
    }

    public function updateSettings(Request $request, AuditLogger $auditLogger): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        if (! $request->user()->hasPermissionIn($organization, 'organization.manage')) {
            abort(403);
        }

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'industry' => ['nullable', 'string', 'max:255'],
            'website' => ['nullable', 'url', 'max:255'],
            'phone' => ['nullable', 'string', 'max:50'],
            'address' => ['nullable', 'string', 'max:500'],
            'country' => ['nullable', 'string', 'max:100'],
            'settings' => ['nullable', 'array'],
        ]);

        $organization->update($validated);

        $auditLogger->log('organization.settings_updated', $organization, $request->user(), $organization);

        return back()->with('success', 'Organization settings updated.');
    }

    public function members(Request $request): Response
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        if (! $request->user()->hasPermissionIn($organization, 'organization.view')) {
            abort(403);
        }

        return Inertia::render('Organizations/Members', [
            'members' => $organization->members()
                ->with(['user:id,name,email,avatar_path', 'role:id,slug,name'])
                ->orderBy('joined_at')
                ->get(),
            'invitations' => $organization->invitations()
                ->with(['role:id,slug,name', 'inviter:id,name'])
                ->whereNull('accepted_at')
                ->where('expires_at', '>', now())
                ->latest()
                ->get(),
            'roles' => Role::availableTo($organization)->orderByRaw('organization_id is null desc')->orderBy('id')->get(['id', 'slug', 'name', 'description', 'organization_id']),
        ]);
    }

    public function invite(
        Request $request,
        OrganizationService $orgService,
        EntitlementService $entitlements
    ): RedirectResponse {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        if (! $request->user()->hasPermissionIn($organization, 'organization.manage')) {
            abort(403);
        }

        if (! $entitlements->canAddMember($organization)) {
            return back()->with('error', 'Team member limit reached for your current plan. Upgrade to invite more members.');
        }

        $validated = $request->validate([
            'email' => ['required', 'email', 'max:255'],
            'role_id' => ['required', $this->assignableRoleRule($organization)],
        ]);

        $role = Role::findOrFail($validated['role_id']);
        $result = $orgService->inviteMember($organization, $request->user(), $validated['email'], $role);

        return back()->with('success', "Invitation created for {$validated['email']}. Invite link: ".url("/invitations/{$result['token']}"));
    }

    public function acceptInvitation(Request $request, string $token, OrganizationService $orgService): RedirectResponse
    {
        $invitation = OrganizationInvitation::where('token_hash', hash('sha256', $token))
            ->whereNull('accepted_at')
            ->firstOrFail();

        if ($invitation->isExpired()) {
            abort(410, 'This invitation has expired.');
        }

        try {
            $orgService->acceptInvitation($invitation, $request->user());
        } catch (\RuntimeException $exception) {
            return redirect()->route('dashboard')->with('error', $exception->getMessage());
        }

        return redirect()->route('dashboard')->with('success', "You have joined {$invitation->organization->name}.");
    }

    public function updateMemberRole(Request $request, OrganizationMember $member, AuditLogger $auditLogger): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        if ($member->organization_id !== $organization->id || ! $request->user()->hasPermissionIn($organization, 'organization.manage')) {
            abort(403);
        }

        $validated = $request->validate([
            'role_id' => ['required', $this->assignableRoleRule($organization)],
        ]);

        $member->update(['role_id' => $validated['role_id']]);

        $auditLogger->log('organization.member_role_updated', $organization, $request->user(), $member, [
            'role_id' => $validated['role_id'],
        ]);

        return back()->with('success', 'Member role updated.');
    }

    /** A role this workspace may hand out: a system role or one of its own custom roles. */
    private function assignableRoleRule(Organization $organization): Exists
    {
        return Rule::exists('roles', 'id')->where(
            fn ($query) => $query->whereNull('organization_id')->orWhere('organization_id', $organization->id)
        );
    }

    public function removeMember(Request $request, OrganizationMember $member, AuditLogger $auditLogger): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        if ($member->organization_id !== $organization->id || ! $request->user()->hasPermissionIn($organization, 'organization.manage')) {
            abort(403);
        }

        if ($member->user_id === $request->user()->id) {
            return back()->with('error', 'You cannot remove yourself from the organization.');
        }

        $member->delete();

        $auditLogger->log('organization.member_removed', $organization, $request->user(), $member);

        return back()->with('success', 'Member removed from workspace.');
    }

    public function auditLogs(Request $request, EntitlementService $entitlements): Response
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        if (! $request->user()->hasPermissionIn($organization, 'audit.view')) {
            abort(403);
        }

        $historyDays = $entitlements->auditHistoryDays($organization);

        $logs = $organization->auditLogs()
            ->with('user:id,name,email')
            ->when($historyDays !== null, fn ($q) => $q->where('created_at', '>=', now()->subDays($historyDays)))
            ->when($request->query('action'), fn ($q, $action) => $q->where('action', 'like', "%{$action}%"))
            ->latest('created_at')
            ->paginate(25)
            ->withQueryString();

        return Inertia::render('Organizations/AuditLogs', [
            'logs' => $logs,
            'filters' => $request->only(['action']),
            'historyDays' => $historyDays,
        ]);
    }
}
