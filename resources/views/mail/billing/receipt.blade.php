@php($r = $receipt)
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Receipt from {{ $r->businessName }}</title>
</head>
<body style="margin:0;padding:0;background:#F7F6F9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#191823;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F7F6F9;padding:32px 12px;">
    <tr>
        <td align="center">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFFFF;border:1px solid #E3E1E8;border-radius:12px;">
                <tr>
                    <td style="padding:28px 32px 8px;">
                        <div style="font-size:18px;font-weight:700;color:#26065D;">{{ $r->businessName }}</div>
                        <div style="margin-top:20px;font-size:14px;color:#5B5966;">Receipt from {{ $r->businessName }}</div>
                        <div style="margin-top:6px;font-size:30px;font-weight:700;">{{ $r->amountLabel }}</div>
                        <div style="margin-top:4px;font-size:14px;color:#5B5966;">Paid {{ $r->paidOn }}</div>
                    </td>
                </tr>
                <tr>
                    <td style="padding:20px 32px;">
                        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;border-top:1px solid #ECEBF0;">
                            <tr>
                                <td style="padding:10px 0;color:#5B5966;">Receipt number</td>
                                <td style="padding:10px 0;text-align:right;">{{ $r->invoiceNumber }}</td>
                            </tr>
                            @if ($r->workspaceName)
                                <tr>
                                    <td style="padding:10px 0;color:#5B5966;border-top:1px solid #ECEBF0;">Workspace</td>
                                    <td style="padding:10px 0;text-align:right;border-top:1px solid #ECEBF0;">{{ $r->workspaceName }}</td>
                                </tr>
                            @endif
                            @if ($r->cardLabel)
                                <tr>
                                    <td style="padding:10px 0;color:#5B5966;border-top:1px solid #ECEBF0;">Payment method</td>
                                    <td style="padding:10px 0;text-align:right;border-top:1px solid #ECEBF0;">{{ $r->cardLabel }}</td>
                                </tr>
                            @endif
                            <tr>
                                <td style="padding:10px 0;border-top:1px solid #ECEBF0;">
                                    <div>{{ $r->description }}</div>
                                    @if ($r->periodLabel)
                                        <div style="font-size:12px;color:#5B5966;margin-top:2px;">{{ $r->periodLabel }}</div>
                                    @endif
                                </td>
                                <td style="padding:10px 0;text-align:right;border-top:1px solid #ECEBF0;">{{ $r->amountLabel }}</td>
                            </tr>
                            <tr>
                                <td style="padding:12px 0;font-weight:700;border-top:1px solid #E3E1E8;">Amount paid</td>
                                <td style="padding:12px 0;text-align:right;font-weight:700;border-top:1px solid #E3E1E8;">{{ $r->amountLabel }}</td>
                            </tr>
                        </table>
                    </td>
                </tr>
                @if ($r->invoiceUrl || $r->pdfUrl)
                    <tr>
                        <td style="padding:0 32px 24px;">
                            @if ($r->invoiceUrl)
                                <a href="{{ $r->invoiceUrl }}" style="display:inline-block;background:#26065D;color:#FFFFFF;text-decoration:none;font-size:14px;font-weight:600;padding:10px 18px;border-radius:8px;">View receipt online</a>
                            @endif
                            @if ($r->pdfUrl)
                                <a href="{{ $r->pdfUrl }}" style="display:inline-block;margin-left:8px;color:#26065D;font-size:14px;font-weight:600;padding:10px 4px;">Download PDF</a>
                            @endif
                        </td>
                    </tr>
                @endif
                <tr>
                    <td style="padding:16px 32px 28px;border-top:1px solid #ECEBF0;font-size:12px;color:#5B5966;line-height:1.6;">
                        Thank you for your payment to {{ $r->businessName }}.
                        @if ($r->supportEmail)
                            Questions about this receipt? Contact <a href="mailto:{{ $r->supportEmail }}" style="color:#26065D;">{{ $r->supportEmail }}</a>.
                        @endif
                    </td>
                </tr>
            </table>
        </td>
    </tr>
</table>
</body>
</html>
