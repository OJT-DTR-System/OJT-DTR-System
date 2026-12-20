<?php

declare(strict_types=1);

use App\Http\Middleware\EnsureAccountApproved;
use App\Http\Middleware\EnsureRole;
use App\Http\Middleware\EnsureScannerAccess;
use App\Http\Middleware\EnsureTokenAbility;
use App\Http\Middleware\SecurityHeaders;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->append(SecurityHeaders::class);
        $middleware->alias([
            'ability' => EnsureTokenAbility::class,
            'approved' => EnsureAccountApproved::class,
            'role' => EnsureRole::class,
            'scanner.access' => EnsureScannerAccess::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );
    })->create();
