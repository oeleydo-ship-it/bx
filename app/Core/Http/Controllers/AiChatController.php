<?php

namespace App\Core\Http\Controllers;

use App\Core\Models\Organization;
use App\Core\Services\WorkspaceAiAssistantService;
use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AiChatController extends Controller
{
    public function briefing(Request $request, WorkspaceAiAssistantService $assistant): JsonResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        return response()->json(
            $assistant->briefing($organization, $request->user())
        );
    }

    public function message(Request $request, WorkspaceAiAssistantService $assistant): JsonResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        $validated = $request->validate([
            'message' => ['required', 'string', 'max:1000'],
        ]);

        return response()->json(
            $assistant->answer($organization, $request->user(), $validated['message'])
        );
    }
}
