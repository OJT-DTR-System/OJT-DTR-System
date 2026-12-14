<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Intern;

use App\Http\Controllers\Controller;
use App\Http\Requests\Intern\ListOwnDtrRequest;
use App\Http\Requests\Intern\PrintOwnDtrRequest;
use App\Http\Resources\InternDtrResource;
use App\Models\User;
use App\Services\Attendance\InternDtrService;
use Illuminate\Http\Response;

class DtrController extends Controller
{
    public function __construct(
        private readonly InternDtrService $internDtrService,
    ) {}

    public function index(ListOwnDtrRequest $request): InternDtrResource
    {
        /** @var User $intern */
        $intern = $request->user();

        return new InternDtrResource($this->internDtrService->getDtr(
            user: $intern,
            from: $request->validated('from'),
            to: $request->validated('to'),
        ));
    }

    public function print(PrintOwnDtrRequest $request): Response
    {
        /** @var User $intern */
        $intern = $request->user();

        $viewData = $this->internDtrService->getPrintableMonthData(
            user: $intern,
            month: $request->validated('month'),
        );

        return response()->view('OJT-DTR', $viewData);
    }
}
