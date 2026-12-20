<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * @var array<string, array{name: string, module: string}>
     */
    private array $permissions = [
        'signatures.view' => ['name' => 'View Signature Requests', 'module' => 'signatures'],
        'signatures.send' => ['name' => 'Create & Send Signature Requests', 'module' => 'signatures'],
        'signatures.void' => ['name' => 'Void Signature Requests', 'module' => 'signatures'],
        'renewals.view' => ['name' => 'View Renewals', 'module' => 'renewals'],
        'renewals.manage' => ['name' => 'Create & Edit Renewals', 'module' => 'renewals'],
        'renewals.delete' => ['name' => 'Delete Renewals', 'module' => 'renewals'],
    ];

    /**
     * @var array<string, array<int, string>>
     */
    private array $systemRoleDefaults = [
        'owner' => ['signatures.view', 'signatures.send', 'signatures.void', 'renewals.view', 'renewals.manage', 'renewals.delete'],
        'admin' => ['signatures.view', 'signatures.send', 'signatures.void', 'renewals.view', 'renewals.manage', 'renewals.delete'],
        'manager' => ['signatures.view', 'signatures.send', 'signatures.void', 'renewals.view', 'renewals.manage', 'renewals.delete'],
        'member' => ['signatures.view', 'signatures.send', 'renewals.view', 'renewals.manage'],
        'viewer' => ['signatures.view', 'renewals.view'],
    ];

    /**
     * Custom roles keep the access they had when both apps only checked document permissions.
     *
     * @var array<string, array<int, string>>
     */
    private array $customRoleMapping = [
        'documents.view' => ['signatures.view', 'renewals.view'],
        'documents.upload' => ['signatures.send', 'renewals.manage'],
        'documents.delete' => ['signatures.void', 'renewals.delete'],
    ];

    public function up(): void
    {
        $now = now();
        foreach ($this->permissions as $slug => $permission) {
            if (! DB::table('permissions')->where('slug', $slug)->exists()) {
                DB::table('permissions')->insert([...$permission, 'slug' => $slug, 'created_at' => $now, 'updated_at' => $now]);
            }
        }
        $permissionIds = DB::table('permissions')->pluck('id', 'slug');

        foreach ($this->systemRoleDefaults as $roleSlug => $slugs) {
            $roleId = DB::table('roles')->where('slug', $roleSlug)->whereNull('organization_id')->value('id');
            if ($roleId) {
                $this->grant($roleId, collect($slugs)->map(fn (string $slug) => $permissionIds[$slug]));
            }
        }

        $customRoles = DB::table('roles')->whereNotNull('organization_id')->pluck('id');
        foreach ($customRoles as $roleId) {
            $held = DB::table('role_permission')
                ->join('permissions', 'permissions.id', '=', 'role_permission.permission_id')
                ->where('role_permission.role_id', $roleId)
                ->pluck('permissions.slug');
            $granted = $held
                ->flatMap(fn (string $slug) => $this->customRoleMapping[$slug] ?? [])
                ->unique()
                ->map(fn (string $slug) => $permissionIds[$slug]);
            $this->grant($roleId, $granted);
        }

        DB::table('applications')->where('key', 'digital-signatures')->update(['required_permission' => 'signatures.view']);
        DB::table('applications')->where('key', 'renewal-reminders')->update(['required_permission' => 'renewals.view']);
    }

    public function down(): void
    {
        DB::table('applications')->whereIn('key', ['digital-signatures', 'renewal-reminders'])->update(['required_permission' => 'documents.view']);
        $ids = DB::table('permissions')->whereIn('slug', array_keys($this->permissions))->pluck('id');
        DB::table('role_permission')->whereIn('permission_id', $ids)->delete();
        DB::table('permissions')->whereIn('id', $ids)->delete();
    }

    /**
     * @param  Collection<int, int>  $permissionIds
     */
    private function grant(int|string $roleId, $permissionIds): void
    {
        foreach ($permissionIds as $permissionId) {
            DB::table('role_permission')->insertOrIgnore(['role_id' => $roleId, 'permission_id' => $permissionId]);
        }
    }
};
