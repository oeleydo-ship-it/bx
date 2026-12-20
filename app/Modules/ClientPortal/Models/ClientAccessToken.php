<?php

namespace App\Modules\ClientPortal\Models;

use App\Core\Models\Organization;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ClientAccessToken extends Model
{
    use HasUuids;

    protected $fillable = [
        'organization_id',
        'document_request_id',
        'client_id',
        'token_hash',
        'otp_required',
        'otp_code_hash',
        'otp_expires_at',
        'expires_at',
        'revoked_at',
        'last_used_at',
    ];

    protected $hidden = ['token_hash', 'otp_code_hash'];

    protected function casts(): array
    {
        return [
            'otp_required' => 'boolean',
            'otp_expires_at' => 'datetime',
            'expires_at' => 'datetime',
            'revoked_at' => 'datetime',
            'last_used_at' => 'datetime',
        ];
    }

    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class);
    }

    public function request(): BelongsTo
    {
        return $this->belongsTo(DocumentRequest::class, 'document_request_id');
    }

    public function client(): BelongsTo
    {
        return $this->belongsTo(Client::class);
    }

    public function isValid(): bool
    {
        if ($this->revoked_at !== null) {
            return false;
        }
        if ($this->expires_at !== null && $this->expires_at->isPast()) {
            return false;
        }

        return true;
    }
}
