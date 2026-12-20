Receipt from {{ $receipt->businessName }}

Amount paid: {{ $receipt->amountLabel }}
Paid on: {{ $receipt->paidOn }}
Receipt number: {{ $receipt->invoiceNumber }}
@if ($receipt->workspaceName)
Workspace: {{ $receipt->workspaceName }}
@endif
@if ($receipt->cardLabel)
Payment method: {{ $receipt->cardLabel }}
@endif

{{ $receipt->description }}@if ($receipt->periodLabel) ({{ $receipt->periodLabel }})@endif: {{ $receipt->amountLabel }}

@if ($receipt->invoiceUrl)
View receipt online: {{ $receipt->invoiceUrl }}
@endif
@if ($receipt->pdfUrl)
Download PDF: {{ $receipt->pdfUrl }}
@endif

Thank you for your payment to {{ $receipt->businessName }}.
@if ($receipt->supportEmail)
Questions? Contact {{ $receipt->supportEmail }}.
@endif
