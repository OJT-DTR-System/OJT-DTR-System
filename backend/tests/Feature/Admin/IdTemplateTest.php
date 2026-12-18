<?php

declare(strict_types=1);

use App\Models\AuditLog;
use App\Models\IdTemplate;
use App\Models\InternProfile;
use App\Models\QrCode;
use App\Models\User;
use App\Services\IdCard\IdTemplateService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;

uses(RefreshDatabase::class);

it('rejects unauthenticated and intern access to ID template endpoints', function (): void {
    $this->getJson('/api/v1/admin/id-template')->assertUnauthorized();

    $intern = User::factory()->intern()->create();
    Sanctum::actingAs($intern);

    $this->getJson('/api/v1/admin/id-template')->assertForbidden();
    $this->putJson('/api/v1/admin/id-template', [])->assertForbidden();
    $this->getJson('/api/v1/admin/id-template/preview')->assertForbidden();
});

it('auto-creates and returns the default CR80 portrait active ID template', function (): void {
    $admin = User::factory()->admin()->create();
    Sanctum::actingAs($admin);

    $response = $this->getJson('/api/v1/admin/id-template')->assertOk();

    $response->assertJsonPath('data.name', IdTemplateService::DEFAULT_NAME)
        ->assertJsonPath('data.is_active', true)
        ->assertJsonPath('data.settings.dimensions.width_mm', 54)
        ->assertJsonPath('data.settings.dimensions.height_mm', 86)
        ->assertJsonPath('data.settings.dimensions.orientation', 'portrait')
        ->assertJsonPath('data.settings.print.paper_size', 'a4')
        ->assertJsonPath('data.settings.print.show_cut_guides', true)
        ->assertJsonPath('data.custom_logo_url', null);

    expect(IdTemplate::query()->active()->count())->toBe(1);
});

it('updates template settings, enforces single active template, and writes audit log', function (): void {
    $admin = User::factory()->admin()->create();
    Sanctum::actingAs($admin);

    // Seed an extra active template row to confirm update enforces the single-active invariant.
    IdTemplate::create([
        'name' => 'Legacy Active',
        'settings' => IdTemplateService::defaultSettings(),
        'is_active' => true,
        'updated_by' => $admin->id,
    ]);
    IdTemplate::create([
        'name' => 'Duplicate Active',
        'settings' => IdTemplateService::defaultSettings(),
        'is_active' => true,
        'updated_by' => $admin->id,
    ]);

    $settings = IdTemplateService::defaultSettings();
    $settings['dimensions']['width_mm'] = 86;
    $settings['dimensions']['height_mm'] = 54;
    $settings['dimensions']['orientation'] = 'landscape';
    $settings['colors']['header_bg'] = '#003DA5';
    $settings['typography']['name_pt'] = 11;
    $settings['qr']['size_mm'] = 24;
    $settings['qr']['position'] = 'right';
    $settings['fields']['header_title'] = 'DSWD Field Office ID';

    $response = $this->putJson('/api/v1/admin/id-template', [
        'name' => 'DSWD Landscape Badge',
        'reason' => 'Switch to landscape lanyard holders',
        'settings' => $settings,
    ])->assertOk();

    $response->assertJsonPath('data.name', 'DSWD Landscape Badge')
        ->assertJsonPath('data.settings.dimensions.orientation', 'landscape')
        ->assertJsonPath('data.settings.colors.header_bg', '#003DA5')
        ->assertJsonPath('data.updated_by.id', $admin->id);

    expect(IdTemplate::query()->active()->count())->toBe(1);

    $audit = AuditLog::query()
        ->where('action', 'id_template.updated')
        ->latest('id')
        ->first();

    expect($audit)->not->toBeNull()
        ->and($audit->user_id)->toBe($admin->id)
        ->and($audit->reason)->toBe('Switch to landscape lanyard holders')
        ->and($audit->old_values['name'])->toBe('Legacy Active')
        ->and($audit->new_values['name'])->toBe('DSWD Landscape Badge');
});

it('rejects invalid template schema values', function (): void {
    $admin = User::factory()->admin()->create();
    Sanctum::actingAs($admin);

    $badSettings = IdTemplateService::defaultSettings();
    $badSettings['dimensions']['width_mm'] = 10; // below min 40
    $badSettings['colors']['header_bg'] = 'not-a-hex';
    $badSettings['typography']['name_pt'] = 99; // above max 24
    $badSettings['qr']['position'] = 'floating';
    $badSettings['print']['paper_size'] = 'tabloid';

    $this->putJson('/api/v1/admin/id-template', [
        'name' => 'Invalid Template',
        'settings' => $badSettings,
    ])->assertUnprocessable()
        ->assertJsonValidationErrors([
            'settings.dimensions.width_mm',
            'settings.colors.header_bg',
            'settings.typography.name_pt',
            'settings.qr.position',
            'settings.print.paper_size',
        ]);
});

it('uploads to private local disk with MIME-derived extension, serves safely, and removes custom logo', function (): void {
    Storage::fake('local');

    $admin = User::factory()->admin()->create();
    Sanctum::actingAs($admin);

    // Spoofed client extension (.html) with valid SVG MIME must still be stored as .svg on local disk.
    $file = UploadedFile::fake()->create('evil.html', 12, 'image/svg+xml');

    $uploadResponse = $this->post('/api/v1/admin/id-template/logo', [
        'logo' => $file,
    ])->assertOk();

    $customPath = $uploadResponse->json('data.settings.logo.custom_path');
    $customLogoUrl = $uploadResponse->json('data.custom_logo_url');

    expect($uploadResponse->json('data.settings.logo.source'))->toBe('custom')
        ->and($customPath)->toBeString()
        ->and($customPath)->toEndWith('.svg')
        ->and($customLogoUrl)->toContain('/api/v1/id-templates/logo/');

    Storage::disk('local')->assertExists($customPath);

    // Public logo endpoint serves the file with nosniff + sandbox CSP headers.
    $filename = basename((string) $customPath);
    $this->get("/api/v1/id-templates/logo/{$filename}")
        ->assertOk()
        ->assertHeader('X-Content-Type-Options', 'nosniff')
        ->assertHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");

    expect(AuditLog::query()->where('action', 'id_template.logo_updated')->exists())->toBeTrue();

    // Removing the custom logo deletes the stored file and reverts to default DSWD logo.
    $this->deleteJson('/api/v1/admin/id-template/logo')
        ->assertOk()
        ->assertJsonPath('data.settings.logo.source', 'default')
        ->assertJsonPath('data.settings.logo.custom_path', null)
        ->assertJsonPath('data.custom_logo_url', null);

    Storage::disk('local')->assertMissing($customPath);
    expect(AuditLog::query()->where('action', 'id_template.logo_removed')->exists())->toBeTrue();
});

it('rejects invalid logo uploads and blocks missing or traversal logo requests', function (): void {
    Storage::fake('local');

    $admin = User::factory()->admin()->create();
    Sanctum::actingAs($admin);

    $badMime = UploadedFile::fake()->create('script.php', 10, 'application/x-php');
    $this->postJson('/api/v1/admin/id-template/logo', ['logo' => $badMime])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['logo']);

    $tooLarge = UploadedFile::fake()->create('huge.png', 600, 'image/png');
    $this->postJson('/api/v1/admin/id-template/logo', ['logo' => $tooLarge])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['logo']);

    $this->get('/api/v1/id-templates/logo/nonexistent.png')->assertNotFound();
    $this->get('/api/v1/id-templates/logo/..%2F.env')->assertNotFound();
});

it('resets the active template back to defaults, deletes custom logo file, and writes an audit log', function (): void {
    Storage::fake('local');

    $admin = User::factory()->admin()->create();
    Sanctum::actingAs($admin);

    $upload = $this->post('/api/v1/admin/id-template/logo', [
        'logo' => UploadedFile::fake()->create('logo.svg', 8, 'image/svg+xml'),
    ])->assertOk();
    $customPath = (string) $upload->json('data.settings.logo.custom_path');
    Storage::disk('local')->assertExists($customPath);

    $this->postJson('/api/v1/admin/id-template/reset')
        ->assertOk()
        ->assertJsonPath('data.name', IdTemplateService::DEFAULT_NAME)
        ->assertJsonPath('data.settings.colors.header_bg', '#172554')
        ->assertJsonPath('data.custom_logo_url', null);

    Storage::disk('local')->assertMissing($customPath);
    expect(AuditLog::query()->where('action', 'id_template.reset')->exists())->toBeTrue();
});

it('returns preview data with active template, sample card, and requested active intern cards', function (): void {
    $admin = User::factory()->admin()->create();
    $activeIntern = User::factory()->intern()->create();
    $activeProfile = InternProfile::factory()->create([
        'user_id' => $activeIntern->id,
        'intern_code' => 'OJT-2026-0101',
        'first_name' => 'Maria',
        'last_name' => 'Santos',
        'approved_at' => now('UTC'),
    ]);
    QrCode::create([
        'intern_profile_id' => $activeProfile->id,
        'token' => str_repeat('a', 64),
        'is_active' => true,
        'issued_by' => $admin->id,
        'issued_at' => now('UTC'),
    ]);

    $pendingIntern = User::factory()->intern()->pending()->create();
    InternProfile::factory()->create([
        'user_id' => $pendingIntern->id,
        'intern_code' => null,
    ]);

    Sanctum::actingAs($admin);

    $response = $this->getJson(
        "/api/v1/admin/id-template/preview?intern_ids[]={$activeIntern->id}&intern_ids[]={$pendingIntern->id}"
    )->assertOk();

    $response->assertJsonPath('data.template.is_active', true)
        ->assertJsonPath('data.sample_card.intern_code', 'DSWD-2026-0001')
        ->assertJsonCount(1, 'data.cards')
        ->assertJsonPath('data.cards.0.user_id', $activeIntern->id)
        ->assertJsonPath('data.cards.0.intern_code', 'OJT-2026-0101')
        ->assertJsonPath('data.cards.0.qr_code.token', str_repeat('a', 64));
});

it('allows approved interns to read the active id template for profile sync', function (): void {
    $this->getJson('/api/v1/intern/id-template')->assertUnauthorized();

    $pendingIntern = User::factory()->intern()->pending()->create();
    Sanctum::actingAs($pendingIntern, ['session:web']);
    $this->getJson('/api/v1/intern/id-template')->assertForbidden();

    $activeIntern = User::factory()->intern()->create();
    Sanctum::actingAs($activeIntern, ['session:web']);

    $this->getJson('/api/v1/intern/id-template')
        ->assertOk()
        ->assertJsonPath('data.is_active', true)
        ->assertJsonPath('data.name', IdTemplateService::DEFAULT_NAME);
});
