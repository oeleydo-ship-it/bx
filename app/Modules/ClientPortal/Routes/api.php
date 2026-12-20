<?php

use App\Modules\ClientPortal\Models\Client;
use App\Modules\ClientPortal\Models\DocumentRequest;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

Route::middleware('app.access:client-portal')->group(function () {
    Route::get('/clients', function (Request $request) {
        $org = $request->attributes->get('currentOrganization');

        return response()->json(
            Client::where('organization_id', $org->id)->latest()->paginate(25)
        );
    });

    Route::get('/document-requests', function (Request $request) {
        $org = $request->attributes->get('currentOrganization');

        return response()->json(
            DocumentRequest::where('organization_id', $org->id)
                ->with(['client:id,name,email', 'items'])
                ->latest()
                ->paginate(25)
        );
    });
});
