<?php

namespace App\Modules\DigitalSignatures\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class SignatureSigner extends Model
{
    use HasUuids;

    protected $fillable = [
        'signature_request_id',
        'name',
        'email',
        'role',
        'signing_order',
        'token_hash',
        'status',
        'signature_type',
        'signature_data',
        'display_name',
        'signature_color',
        'signature_font',
        'include_timestamp',
        'required_fields',
        'placements',
        'declined_reason',
        'ip_address',
        'user_agent',
        'signed_at',
    ];

    protected $hidden = ['token_hash'];

    protected function casts(): array
    {
        return [
            'signing_order' => 'integer',
            'include_timestamp' => 'boolean',
            'required_fields' => 'array',
            'placements' => 'array',
            'signed_at' => 'datetime',
        ];
    }

    public function request(): BelongsTo
    {
        return $this->belongsTo(SignatureRequest::class, 'signature_request_id');
    }
}
