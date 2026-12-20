<?php

namespace App\Modules\FormBuilder\Models;

use App\Core\Models\Organization;
use App\Modules\ClientPortal\Models\Client;
use App\Modules\ClientPortal\Models\DocumentRequest;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class PortalFormSubmission extends Model
{
    use HasUuids;

    protected $fillable = [
        'portal_form_id',
        'organization_id',
        'document_request_id',
        'client_id',
        'submitted_by_name',
        'submitted_by_email',
        'responses',
        'submitted_at',
    ];

    protected function casts(): array
    {
        return [
            'responses' => 'array',
            'submitted_at' => 'datetime',
        ];
    }

    public function form(): BelongsTo
    {
        return $this->belongsTo(PortalForm::class, 'portal_form_id');
    }

    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class);
    }

    public function documentRequest(): BelongsTo
    {
        return $this->belongsTo(DocumentRequest::class, 'document_request_id');
    }

    public function client(): BelongsTo
    {
        return $this->belongsTo(Client::class);
    }
}
