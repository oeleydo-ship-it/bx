<?php

namespace App\Core\Http\Controllers;

use App\Core\Models\Organization;
use App\Core\Models\Permission;
use App\Core\Models\Role;
use App\Core\Services\AuditLogger;
use App\Core\Services\EntitlementService;
use App\Http\Controllers\Controller;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Advanced permissions: workspace-specific roles with a hand-picked set of permissions.
 * Creating and editing them is a plan feature; roles already assigned keep working after a downgrade.
 */
class RoleController extends Controller
{
    public const ENTITLEMENT = 'permissions.advanced';

    public function index(Request $request, EntitlementService $entitlements): Response
    {
        $organization = $this->organization($request);

        if (! $request->user()->hasPermissionIn($organization, 'organization.view')) {
            abort(403);
        }

        return Inertia::render('Organizations/Roles', [
            'roles' => Role::availableTo($organization)
                ->with('permissions:id,slug')
                ->withCount(['members' => fn ($q) => $q->where('organization_id', $organization->id)])
                ->orderByRaw('organization_id is null desc')
                ->orderBy('id')
                ->get()
                ->map(fn (Role $role) => [
                    'id' => $role->id,
                    'name' => $role->name,
                    'description' => $role->description,
                    'is_custom' => $role->isCustom(),
                    'is_owner' => $role->slug === 'owner',
                    'members_count' => $role->members_count,
                    'permissions' => $role->permissions->pluck('slug')->values(),
                ]),
            'permissionGroups' => Permission::orderBy('id')
                ->get(['slug', 'name', 'module'])
                ->groupBy('module')
                ->map(fn ($permissions, $module) => [
                    'module' => $module,
                    'permissions' => $permissions->map->only(['slug', 'name'])->values(),
                ])
                ->values(),
            'canManage' => $request->user()->hasPermissionIn($organization, 'organization.manage'),
            'planAllowsCustomRoles' => $entitlements->hasEntitlement($organization, self::ENTITLEMENT),
        ]);
    }

    public function store(Request $request, EntitlementService $entitlements, AuditLogger $auditLogger): RedirectResponse
    {
        $organization = $this->organization($request);
        $this->authorizeEditing($request, $organization, $entitlements);

        $validated = $this->validateRole($request, $organization, null);

        $role = DB::transaction(function () use ($organization, $validated): Role {
            $role = Role::create([
                'organization_id' => $organization->id,
                'slug' => 'custom-'.Str::lower(Str::random(12)),
                'name' => $validated['name'],
                'description' => $validated['description'] ?? null,
                'is_system' => false,
            ]);
            $role->permissions()->sync(Permission::whereIn('slug', $validated['permissions'])->pluck('id'));

            return $role;
        });

        $auditLogger->log('organization.role_created', $organization, $request->user(), $role, [
            'name' => $role->name,
            'permissions' => $validated['permissions'],
        ]);

        return back()->with('success', "Role \"{$role->name}\" created.");
    }

    public function update(Request $request, Role $role, EntitlementService $entitlements, AuditLogger $auditLogger): RedirectResponse
    {
        $organization = $this->organization($request);
        $this->ensureOwnCustomRole($role, $organization);
        $this->authorizeEditing($request, $organization, $entitlements);

        $validated = $this->validateRole($request, $organization, $role);

        DB::transaction(function () use ($role, $validated): void {
            $role->update(['name' => $validated['name'], 'description' => $validated['description'] ?? null]);
            $role->permissions()->sync(Permission::whereIn('slug', $validated['permissions'])->pluck('id'));
        });

        $auditLogger->log('organization.role_updated', $organization, $request->user(), $role, [
            'name' => $role->name,
            'permissions' => $validated['permissions'],
        ]);

        return back()->with('success', "Role \"{$role->name}\" updated. Members with this role have the new permissions now.");
    }

    public function destroy(Request $request, Role $role, AuditLogger $auditLogger): RedirectResponse
    {
        $organization = $this->organization($request);
        $this->ensureOwnCustomRole($role, $organization);

        if (! $request->user()->hasPermissionIn($organization, 'organization.manage')) {
            abort(403);
        }

        if ($role->members()->exists() || $role->invitations()->whereNull('accepted_at')->exists()) {
            return back()->with('error', "\"{$role->name}\" is still assigned to members or pending invitations. Give them another role first.");
        }

        $role->delete();
        $auditLogger->log('organization.role_deleted', $organization, $request->user(), null, ['name' => $role->name]);

        return back()->with('success', "Role \"{$role->name}\" deleted.");
    }

    private function organization(Request $request): Organization
    {
        return $request->attributes->get('currentOrganization');
    }

    private function authorizeEditing(Request $request, Organization $organization, EntitlementService $entitlements): void
    {
        if (! $request->user()->hasPermissionIn($organization, 'organization.manage')) {
            abort(403);
        }

        if (! $entitlements->hasEntitlement($organization, self::ENTITLEMENT)) {
            abort(403, 'Custom roles are part of the Business plan. Upgrade in Plan and Billing to use them.');
        }
    }

    /** System roles are shared by every workspace and another workspace's roles are off limits. */
    private function ensureOwnCustomRole(Role $role, Organization $organization): void
    {
        if ($role->organization_id !== $organization->id) {
            abort(404);
        }
    }

    /**
     * @return array{name: string, description?: string|null, permissions: array<int, string>}
     */
    private function validateRole(Request $request, Organization $organization, ?Role $role): array
    {
        return $request->validate([
            'name' => [
                'required', 'string', 'max:60',
                Rule::unique('roles', 'name')
                    ->where(fn ($q) => $q->whereNull('organization_id')->orWhere('organization_id', $organization->id))
                    ->ignore($role?->id),
            ],
            'description' => ['nullable', 'string', 'max:255'],
            'permissions' => ['required', 'array', 'min:1'],
            'permissions.*' => ['string', 'distinct', Rule::exists('permissions', 'slug')],
        ], [
            'name.unique' => 'A role with this name already exists in your workspace.',
            'permissions.required' => 'Choose at least one permission.',
        ]);
    }
}
