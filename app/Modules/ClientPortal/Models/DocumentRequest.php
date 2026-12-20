<?php

namespace App\Modules\ClientPortal\Models;

use App\Core\Models\Organization;
use App\Models\User;
use App\Modules\FormBuilder\Models\PortalForm;
use App\Modules\FormBuilder\Models\PortalFormSubmission;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class DocumentRequest extends Model
{
    use HasUuids, SoftDeletes;

    public const STATUS_DRAFT = 'draft';

    public const STATUS_SENT = 'sent';

    public const STATUS_IN_PROGRESS = 'in_progress';

    public const STATUS_SUBMITTED = 'submitted';

    public const STATUS_UNDER_REVIEW = 'under_review';

    public const STATUS_PARTIALLY_APPROVED = 'partially_approved';

    public const STATUS_COMPLETED = 'completed';

    public const STATUS_OVERDUE = 'overdue';

    public const STATUS_CANCELLED = 'cancelled';

    public const VALID_TRANSITIONS = [
        self::STATUS_DRAFT => [self::STATUS_SENT, self::STATUS_CANCELLED],
        self::STATUS_SENT => [self::STATUS_IN_PROGRESS, self::STATUS_SUBMITTED, self::STATUS_OVERDUE, self::STATUS_CANCELLED],
        self::STATUS_IN_PROGRESS => [self::STATUS_SUBMITTED, self::STATUS_UNDER_REVIEW, self::STATUS_PARTIALLY_APPROVED, self::STATUS_COMPLETED, self::STATUS_OVERDUE, self::STATUS_CANCELLED],
        self::STATUS_SUBMITTED => [self::STATUS_UNDER_REVIEW, self::STATUS_PARTIALLY_APPROVED, self::STATUS_COMPLETED, self::STATUS_IN_PROGRESS, self::STATUS_CANCELLED],
        self::STATUS_UNDER_REVIEW => [self::STATUS_PARTIALLY_APPROVED, self::STATUS_COMPLETED, self::STATUS_IN_PROGRESS, self::STATUS_CANCELLED],
        self::STATUS_PARTIALLY_APPROVED => [self::STATUS_UNDER_REVIEW, self::STATUS_COMPLETED, self::STATUS_IN_PROGRESS, self::STATUS_OVERDUE, self::STATUS_CANCELLED],
        self::STATUS_OVERDUE => [self::STATUS_IN_PROGRESS, self::STATUS_SUBMITTED, self::STATUS_UNDER_REVIEW, self::STATUS_PARTIALLY_APPROVED, self::STATUS_COMPLETED, self::STATUS_CANCELLED],
        self::STATUS_COMPLETED => [],
        self::STATUS_CANCELLED => [],
    ];

    public const VALID_PORTAL_THEMES = [
        'step_by_step',
        'split_sidebar',
        'card_grid',
        'classic_checklist',
    ];

    protected $fillable = [
        'organization_id',
        'client_id',
        'assigned_to',
        'created_by',
        'title',
        'description',
        'status',
        'portal_theme',
        'portal_form_id',
        'due_date',
        'reminder_enabled',
        'internal_notes',
        'sent_at',
        'completed_at',
    ];

    protected function casts(): array
    {
        return [
            'due_date' => 'date',
            'reminder_enabled' => 'boolean',
            'sent_at' => 'datetime',
            'completed_at' => 'datetime',
        ];
    }

    public function canTransitionTo(string $newStatus): bool
    {
        if ($this->status === $newStatus) {
            return true;
        }

        return in_array($newStatus, self::VALID_TRANSITIONS[$this->status] ?? [], true);
    }

    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class);
    }

    public function client(): BelongsTo
    {
        return $this->belongsTo(Client::class);
    }

    public function portalForm(): BelongsTo
    {
        return $this->belongsTo(PortalForm::class, 'portal_form_id');
    }

    public function formSubmissions(): HasMany
    {
        return $this->hasMany(PortalFormSubmission::class, 'document_request_id')->latest('submitted_at');
    }

    public function assignee(): BelongsTo
    {
        return $this->belongsTo(User::class, 'assigned_to');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function items(): HasMany
    {
        return $this->hasMany(DocumentRequestItem::class)->orderBy('sort_order');
    }

    public function accessTokens(): HasMany
    {
        return $this->hasMany(ClientAccessToken::class);
    }

    public function reminderSchedules(): HasMany
    {
        return $this->hasMany(ReminderSchedule::class);
    }

    public function reminderLogs(): HasMany
    {
        return $this->hasMany(ReminderLog::class);
    }
}
