<?php

namespace App\Modules\Documents\Models;

use App\Models\User;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ExpiryReminderAttachment extends Model
{
    use HasUuids;

    protected $table = 'expiry_reminder_documents';

    public const VALID_ROLES = [
        'primary_document',
        'renewal_quote',
        'payment_receipt',
        'renewed_certificate',
        'supporting_file',
    ];

    protected $fillable = [
        'expiry_reminder_id',
        'document_id',
        'uploaded_by',
        'role',
        'label',
    ];

    public function reminder(): BelongsTo
    {
        return $this->belongsTo(ExpiryReminder::class, 'expiry_reminder_id');
    }

    public function document(): BelongsTo
    {
        return $this->belongsTo(Document::class, 'document_id');
    }

    public function uploader(): BelongsTo
    {
        return $this->belongsTo(User::class, 'uploaded_by');
    }
}
