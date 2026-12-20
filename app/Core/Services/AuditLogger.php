<?php

namespace App\Core\Services;

use App\Core\Models\AuditLog;
use App\Core\Models\Organization;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;

class AuditLogger
{
    public function log(
        string $action,
        ?Organization $organization = null,
        ?User $user = null,
        ?Model $auditable = null,
        array $metadata = [],
        ?Request $request = null
    ): AuditLog {
        $req = $request ?? request();

        return AuditLog::create([
            'organization_id' => $organization?->id,
            'user_id' => $user?->id ?? auth()->id(),
            'action' => $action,
            'auditable_type' => $auditable ? $auditable->getMorphClass() : null,
            'auditable_id' => $auditable ? (string) $auditable->getKey() : null,
            'metadata' => $metadata,
            'ip_address' => $req?->ip(),
            'user_agent' => $req?->userAgent(),
            'created_at' => now(),
        ]);
    }
}
