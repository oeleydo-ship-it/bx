<?php

namespace App\Modules\Admin\Http\Controllers;

use App\Core\Models\Plan;
use App\Core\Services\AuditLogger;
use App\Core\Services\PlatformSettingsService;
use App\Http\Controllers\Controller;
use App\Shared\Storage\WorkspaceStorage;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

class StorageSettingsController extends Controller
{
    public function __construct(
        private readonly WorkspaceStorage $storage,
        private readonly PlatformSettingsService $settings,
        private readonly AuditLogger $audit,
    ) {}

    public function index(): Response
    {
        return Inertia::render('Admin/StorageSettings', [
            'policy' => $this->storage->policy(),
            'profiles' => $this->storage->labels(),
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        $input = $request->validate([
            'provider' => ['required', 'in:aws,wasabi,r2,s3'],
            'bucket' => ['required', 'regex:/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/D'],
            'region' => ['required_unless:provider,r2', 'nullable', 'regex:/^[a-z0-9-]{1,64}$/D'],
            'endpoint' => ['required_if:provider,r2,s3', 'nullable', 'url:https', 'max:255', 'regex:~^https://[a-zA-Z0-9.-]+(:[0-9]{1,5})?/?$~D'],
            'access_key' => ['required', 'string', 'max:256'],
            'secret_key' => ['required', 'string', 'max:512'],
            'path_style' => ['required', 'boolean'],
        ]);
        $input['region'] = $input['provider'] === 'r2' ? 'auto' : $input['region'];
        $input['endpoint'] = match ($input['provider']) {
            'aws' => null,
            'wasabi' => 'https://s3.'.$input['region'].'.wasabisys.com',
            default => rtrim($input['endpoint'], '/'),
        };
        $name = 'cloud_'.Str::uuid();
        DB::transaction(function () use ($request, $name, $input): void {
            $this->settings->set("storage.profile.{$name}", json_encode($input, JSON_THROW_ON_ERROR), true, $request->user());
            $label = strtoupper($input['provider']).' · '.$input['bucket'].' · '.$input['region'].' · '.substr($name, -6);
            $this->settings->set("storage.label.{$name}", $label, false, $request->user());
            $this->audit->log('admin.storage_profile_created', null, $request->user(), metadata: ['disk' => $name]);
        });

        return back()->with('success', 'Connection saved. Select it under Workspace defaults to use it for new documents.');
    }

    public function update(Request $request): RedirectResponse
    {
        $policy = $request->validate([
            'profile' => ['nullable', 'required_if:default,external', 'string', Rule::in(array_keys($this->storage->labels()))],
            'default' => ['required', 'in:local,external'],
        ]);
        $policy['profile'] ??= null;
        $this->settings->set('storage.policy', json_encode($policy, JSON_THROW_ON_ERROR), false, $request->user());
        $this->audit->log('admin.storage_updated', null, $request->user(), metadata: $policy);

        return back()->with('success', 'Storage updated for new files. Existing files remain in place.');
    }

    public function plan(Request $request, Plan $plan): RedirectResponse
    {
        $data = $request->validate([
            'storage_limit_gb' => ['required', 'integer', 'between:1,8388608'],
            'external' => ['required', 'boolean'],
        ]);
        DB::transaction(function () use ($plan, $data, $request): void {
            $plan->update(['storage_limit_bytes' => $data['storage_limit_gb'] * 1073741824]);
            $plan->entitlements()->updateOrCreate(['entitlement_key' => WorkspaceStorage::ENTITLEMENT], ['is_enabled' => $data['external']]);
            $this->audit->log('admin.plan_storage_updated', null, $request->user(), $plan, $data);
        });

        return back()->with('success', 'Plan storage updated.');
    }
}
