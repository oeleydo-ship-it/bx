<?php

namespace Database\Seeders;

use App\Core\Models\Permission;
use App\Core\Models\Role;
use Illuminate\Database\Seeder;

class RolesAndPermissionsSeeder extends Seeder
{
    public function run(): void
    {
        $permissions = [
            // Documents
            ['slug' => 'documents.view', 'name' => 'View Documents', 'module' => 'documents'],
            ['slug' => 'documents.upload', 'name' => 'Upload Documents', 'module' => 'documents'],
            ['slug' => 'documents.edit', 'name' => 'Edit Documents & Folders', 'module' => 'documents'],
            ['slug' => 'documents.delete', 'name' => 'Delete Documents', 'module' => 'documents'],
            ['slug' => 'documents.share', 'name' => 'Share Documents', 'module' => 'documents'],

            // Client Portal
            ['slug' => 'clients.view', 'name' => 'View Clients', 'module' => 'client-portal'],
            ['slug' => 'clients.create', 'name' => 'Create & Edit Clients', 'module' => 'client-portal'],
            ['slug' => 'clients.delete', 'name' => 'Delete Clients', 'module' => 'client-portal'],
            ['slug' => 'requests.view', 'name' => 'View Document Requests', 'module' => 'client-portal'],
            ['slug' => 'requests.create', 'name' => 'Create Document Requests', 'module' => 'client-portal'],
            ['slug' => 'requests.review', 'name' => 'Review Client Submissions', 'module' => 'client-portal'],
            ['slug' => 'requests.manage', 'name' => 'Manage Templates & Reminders', 'module' => 'client-portal'],

            // Digital Signatures
            ['slug' => 'signatures.view', 'name' => 'View Signature Requests', 'module' => 'signatures'],
            ['slug' => 'signatures.send', 'name' => 'Create & Send Signature Requests', 'module' => 'signatures'],
            ['slug' => 'signatures.void', 'name' => 'Void Signature Requests', 'module' => 'signatures'],

            // Renewal & Expiry Reminders
            ['slug' => 'renewals.view', 'name' => 'View Renewals', 'module' => 'renewals'],
            ['slug' => 'renewals.manage', 'name' => 'Create & Edit Renewals', 'module' => 'renewals'],
            ['slug' => 'renewals.delete', 'name' => 'Delete Renewals', 'module' => 'renewals'],

            // Organization & Billing
            ['slug' => 'organization.view', 'name' => 'View Organization Settings', 'module' => 'platform'],
            ['slug' => 'organization.manage', 'name' => 'Manage Organization & Members', 'module' => 'platform'],
            ['slug' => 'billing.manage', 'name' => 'Manage Billing & Subscriptions', 'module' => 'platform'],
            ['slug' => 'audit.view', 'name' => 'View Audit Logs', 'module' => 'platform'],
        ];

        foreach ($permissions as $perm) {
            Permission::updateOrCreate(['slug' => $perm['slug']], $perm);
        }

        $allPermissionIds = Permission::pluck('id', 'slug');

        $roles = [
            'owner' => [
                'name' => 'Owner',
                'description' => 'Full organization access including ownership and billing.',
                'permissions' => $allPermissionIds->keys()->all(),
            ],
            'admin' => [
                'name' => 'Administrator',
                'description' => 'Manage organization operations, applications, and team members.',
                'permissions' => [
                    'documents.view', 'documents.upload', 'documents.edit', 'documents.delete', 'documents.share',
                    'clients.view', 'clients.create', 'clients.delete',
                    'requests.view', 'requests.create', 'requests.review', 'requests.manage',
                    'signatures.view', 'signatures.send', 'signatures.void',
                    'renewals.view', 'renewals.manage', 'renewals.delete',
                    'organization.view', 'organization.manage', 'billing.manage', 'audit.view',
                ],
            ],
            'manager' => [
                'name' => 'Manager',
                'description' => 'Manage documents, clients, document requests, and approvals.',
                'permissions' => [
                    'documents.view', 'documents.upload', 'documents.edit', 'documents.delete', 'documents.share',
                    'clients.view', 'clients.create',
                    'requests.view', 'requests.create', 'requests.review', 'requests.manage',
                    'signatures.view', 'signatures.send', 'signatures.void',
                    'renewals.view', 'renewals.manage', 'renewals.delete',
                    'organization.view',
                ],
            ],
            'member' => [
                'name' => 'Member',
                'description' => 'Access authorized documents and collaborate on assigned work.',
                'permissions' => [
                    'documents.view', 'documents.upload', 'documents.edit', 'documents.share',
                    'clients.view', 'requests.view', 'requests.create', 'requests.review',
                    'signatures.view', 'signatures.send', 'renewals.view', 'renewals.manage',
                    'organization.view',
                ],
            ],
            'viewer' => [
                'name' => 'Viewer',
                'description' => 'Read-only access to permitted documents and client requests.',
                'permissions' => [
                    'documents.view', 'clients.view', 'requests.view', 'signatures.view', 'renewals.view',
                    'organization.view',
                ],
            ],
        ];

        foreach ($roles as $slug => $config) {
            $role = Role::updateOrCreate(
                ['slug' => $slug],
                [
                    'name' => $config['name'],
                    'description' => $config['description'],
                    'is_system' => true,
                ]
            );

            $ids = collect($config['permissions'])
                ->map(fn ($p) => $allPermissionIds[$p] ?? null)
                ->filter()
                ->all();

            $role->permissions()->sync($ids);
        }
    }
}
