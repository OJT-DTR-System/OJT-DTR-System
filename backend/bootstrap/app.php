<?php

declare(strict_types=1);

use App\Http\Middleware\EnsureAccountApproved;
use App\Http\Middleware\EnsurePasswordChanged;
use App\Http\Middleware\EnsureRole;
use App\Http\Middleware\EnsureScannerAccess;
use App\Http\Middleware\EnsureTokenAbility;
use App\Http\Middleware\SecurityHeaders;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;
use Illuminate\Routing\Middleware\SubstituteBindings;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->append(SecurityHeaders::class);
        // Ensure all authorization and session guards run before route-model binding (SubstituteBindings)
        // in strict order: account approval -> token ability -> role -> forced password change -> scanner access.
        $middleware->prependToPriorityList(SubstituteBindings::class, EnsureAccountApproved::class);
        $middleware->prependToPriorityList(SubstituteBindings::class, EnsureTokenAbility::class);
        $middleware->prependToPriorityList(SubstituteBindings::class, EnsureRole::class);
        $middleware->prependToPriorityList(SubstituteBindings::class, EnsurePasswordChanged::class);
        $middleware->prependToPriorityList(SubstituteBindings::class, EnsureScannerAccess::class);
        $middleware->alias([
            'ability' => EnsureTokenAbility::class,
            'approved' => EnsureAccountApproved::class,
            'password.changed' => EnsurePasswordChanged::class,
            'role' => EnsureRole::class,
            'scanner.access' => EnsureScannerAccess::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );
    })->create();
