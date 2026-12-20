<?php

use App\Modules\Documents\Models\Document;
use App\Modules\Documents\Models\Folder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

Route::middleware('app.access:documents')->group(function () {
    Route::get('/documents', function (Request $request) {
        $org = $request->attributes->get('currentOrganization');

        return response()->json(
            Document::where('organization_id', $org->id)
                ->with(['owner:id,name', 'folder:id,name'])
                ->latest()
                ->paginate(25)
        );
    });

    Route::get('/folders', function (Request $request) {
        $org = $request->attributes->get('currentOrganization');

        return response()->json([
            'data' => Folder::where('organization_id', $org->id)->orderBy('name')->get(),
        ]);
    });
});
