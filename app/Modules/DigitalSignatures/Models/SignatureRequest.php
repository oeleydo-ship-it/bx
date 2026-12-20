<?php

namespace App\Modules\DigitalSignatures\Models;

use App\Core\Models\Organization;
use App\Models\User;
use App\Modules\Documents\Models\Document;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class SignatureRequest extends Model
{
    use HasUuids, SoftDeletes;

    protected $fillable = [
        'organization_id',
        'document_id',
        'signed_document_id',
        'created_by',
        'title',
        'message',
        'status',
        'expires_at',
        'completed_at',
    ];

    protected function casts(): array
    {
        return [
            'expires_at' => 'datetime',
            'completed_at' => 'datetime',
        ];
    }

    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class);
    }

    public function document(): BelongsTo
    {
        return $this->belongsTo(Document::class);
    }

    public function signedDocument(): BelongsTo
    {
        return $this->belongsTo(Document::class, 'signed_document_id');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function signers(): HasMany
    {
        return $this->hasMany(SignatureSigner::class)->orderBy('signing_order');
    }

    public function auditEvents(): HasMany
    {
        return $this->hasMany(SignatureAuditEvent::class)->orderByDesc('created_at');
    }
}
