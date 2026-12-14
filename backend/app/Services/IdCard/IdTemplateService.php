<?php

declare(strict_types=1);

namespace App\Services\IdCard;

use App\Enums\AccountStatus;
use App\Enums\UserRole;
use App\Models\IdTemplate;
use App\Models\InternProfile;
use App\Models\User;
use App\Services\AuditLogger;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class IdTemplateService
{
    public const DEFAULT_NAME = 'DSWD Standard OJT ID (CR80 Portrait)';

    public const LOGO_DIRECTORY = 'id-templates';

    public function __construct(
        private readonly AuditLogger $auditLogger,
    ) {}

    /**
     * Authoritative default ID template settings (Decision D7: Portrait CR80 54x86mm, A4 sheet, DSWD branding).
     *
     * @return array<string, mixed>
     */
    public static function defaultSettings(): array
    {
        return [
            'dimensions' => [
                'width_mm' => 54,
                'height_mm' => 86,
                'orientation' => 'portrait',
                'border_radius_mm' => 3,
            ],
            'colors' => [
                'background' => '#FFFFFF',
                'header_bg' => '#172554',
                'header_text' => '#FFFFFF',
                'accent_primary' => '#003DA5',
                'accent_secondary' => '#CE1126',
                'text_primary' => '#172554',
                'text_secondary' => '#526075',
                'border' => '#DCE3EE',
                'footer_bg' => '#F8FAFC',
                'footer_text' => '#526075',
            ],
            'typography' => [
                'font_family' => 'Inter',
                'header_title_pt' => 6.5,
                'header_subtitle_pt' => 5.5,
                'name_pt' => 8.0,
                'intern_code_pt' => 6.0,
                'details_pt' => 6.0,
                'footer_pt' => 5.5,
            ],
            'logo' => [
                'visible' => true,
                'source' => 'default',
                'custom_path' => null,
                'position' => 'center',
                'size_mm' => 8,
            ],
            'qr' => [
                'size_mm' => 26,
                'position' => 'center',
                'offset_y_mm' => 0,
            ],
            'fields' => [
                'show_intern_code' => true,
                'show_school' => true,
                'show_course' => true,
                'show_footer' => true,
                'header_title' => 'DSWD OJT Intern ID',
                'header_subtitle' => '',
                'footer_text' => 'Active QR Pass',
            ],
            'print' => [
                'paper_size' => 'a4',
                'show_cut_guides' => true,
                'gap_mm' => 6,
                'margin_mm' => 10,
            ],
        ];
    }

    /**
     * Return the active ID template, creating the default record if none exists yet.
     */
    public function getActive(): IdTemplate
    {
        $template = IdTemplate::query()
            ->with('updatedByUser:id,name,email')
            ->active()
            ->first();

        if ($template !== null) {
            return $template;
        }

        // Seed a single default active template inside a transaction to prevent duplicates.
        return DB::transaction(function (): IdTemplate {
            $existing = IdTemplate::query()->active()->lockForUpdate()->first();
            if ($existing !== null) {
                return $existing->load('updatedByUser:id,name,email');
            }

            IdTemplate::query()->where('is_active', true)->update(['is_active' => false]);

            $created = IdTemplate::create([
                'name' => self::DEFAULT_NAME,
                'settings' => self::defaultSettings(),
                'is_active' => true,
                'updated_by' => null,
            ]);

            // Re-fetch so GET /id-template returns HTTP 200 rather than 201 on first auto-seed.
            return $created->fresh(['updatedByUser:id,name,email']) ?? $created;
        });
    }

    /**
     * Update the active template settings, enforce single-active invariant, and write an audit entry.
     *
     * @param  array{name: string, settings: array<string, mixed>, reason?: string|null}  $data
     */
    public function update(User $admin, array $data, ?string $ipAddress = null): IdTemplate
    {
        return DB::transaction(function () use ($admin, $data, $ipAddress): IdTemplate {
            $template = $this->lockOrCreateActiveTemplate();

            $oldValues = [
                'name' => $template->name,
                'settings' => $template->settings,
            ];

            // Preserve server-managed custom_path unless logo source is reverted to default.
            $existingCustomPath = $template->settings['logo']['custom_path'] ?? null;
            $incomingSettings = $data['settings'];
            $incomingSource = $incomingSettings['logo']['source'] ?? 'default';

            if ($incomingSource === 'custom' && is_string($existingCustomPath) && $existingCustomPath !== '') {
                $incomingSettings['logo']['custom_path'] = $existingCustomPath;
            } else {
                $incomingSettings['logo']['source'] = 'default';
                $incomingSettings['logo']['custom_path'] = $existingCustomPath;
            }

            // Guarantee only one active template exists in the table.
            IdTemplate::query()
                ->where('id', '!=', $template->id)
                ->where('is_active', true)
                ->update(['is_active' => false]);

            $template->update([
                'name' => $data['name'],
                'settings' => $incomingSettings,
                'is_active' => true,
                'updated_by' => $admin->id,
            ]);

            $this->auditLogger->log(
                actor: $admin,
                action: 'id_template.updated',
                subject: $template,
                oldValues: $oldValues,
                newValues: [
                    'name' => $template->name,
                    'settings' => $template->settings,
                ],
                reason: $data['reason'] ?? null,
                ipAddress: $ipAddress,
            );

            return $template->fresh(['updatedByUser:id,name,email']) ?? $template;
        });
    }

    /**
     * Store an uploaded custom logo file, attach it to the active template, and audit-log the change.
     */
    public function uploadLogo(User $admin, UploadedFile $file, ?string $ipAddress = null): IdTemplate
    {
        // Derive file extension strictly from verified MIME type, never untrusted client filename.
        $extension = match ($file->getMimeType()) {
            'image/png' => 'png',
            'image/jpeg' => 'jpg',
            'image/svg+xml' => 'svg',
            default => throw new \InvalidArgumentException('Unsupported logo MIME type.'),
        };

        $filename = Str::uuid()->toString().'.'.$extension;
        $storedPath = $file->storeAs(self::LOGO_DIRECTORY, $filename, 'local');

        if (! is_string($storedPath) || $storedPath === '') {
            throw new \RuntimeException('Failed to store uploaded logo file.');
        }

        $previousPath = null;

        try {
            $template = DB::transaction(function () use ($admin, $storedPath, $ipAddress, &$previousPath): IdTemplate {
                $template = $this->lockOrCreateActiveTemplate();
                $settings = $template->settings;
                $previousPath = $settings['logo']['custom_path'] ?? null;

                $oldLogo = $settings['logo'] ?? self::defaultSettings()['logo'];
                $settings['logo'] = array_merge($oldLogo, [
                    'visible' => true,
                    'source' => 'custom',
                    'custom_path' => $storedPath,
                ]);

                $template->update([
                    'settings' => $settings,
                    'updated_by' => $admin->id,
                ]);

                $this->auditLogger->log(
                    actor: $admin,
                    action: 'id_template.logo_updated',
                    subject: $template,
                    oldValues: ['logo' => $oldLogo],
                    newValues: ['logo' => $settings['logo']],
                    ipAddress: $ipAddress,
                );

                return $template->fresh(['updatedByUser:id,name,email']) ?? $template;
            });
        } catch (\Throwable $e) {
            Storage::disk('local')->delete($storedPath);
            throw $e;
        }

        // Remove the replaced custom logo file after the DB transaction commits.
        if (is_string($previousPath) && $previousPath !== '' && $previousPath !== $storedPath) {
            Storage::disk('local')->delete($previousPath);
        }

        return $template;
    }

    /**
     * Remove custom logo, revert to built-in DSWD logo, and audit-log the change.
     */
    public function removeLogo(User $admin, ?string $ipAddress = null): IdTemplate
    {
        $previousPath = null;

        $template = DB::transaction(function () use ($admin, $ipAddress, &$previousPath): IdTemplate {
            $template = $this->lockOrCreateActiveTemplate();
            $settings = $template->settings;
            $oldLogo = $settings['logo'] ?? self::defaultSettings()['logo'];
            $previousPath = $oldLogo['custom_path'] ?? null;

            $settings['logo'] = array_merge($oldLogo, [
                'source' => 'default',
                'custom_path' => null,
            ]);

            $template->update([
                'settings' => $settings,
                'updated_by' => $admin->id,
            ]);

            $this->auditLogger->log(
                actor: $admin,
                action: 'id_template.logo_removed',
                subject: $template,
                oldValues: ['logo' => $oldLogo],
                newValues: ['logo' => $settings['logo']],
                ipAddress: $ipAddress,
            );

            return $template->fresh(['updatedByUser:id,name,email']) ?? $template;
        });

        if (is_string($previousPath) && $previousPath !== '') {
            Storage::disk('local')->delete($previousPath);
        }

        return $template;
    }

    /**
     * Reset the active template back to DSWD CR80 defaults and audit-log the reset.
     */
    public function reset(User $admin, ?string $ipAddress = null): IdTemplate
    {
        $previousPath = null;

        $template = DB::transaction(function () use ($admin, $ipAddress, &$previousPath): IdTemplate {
            $template = $this->lockOrCreateActiveTemplate();
            $oldValues = [
                'name' => $template->name,
                'settings' => $template->settings,
            ];
            $previousPath = $template->settings['logo']['custom_path'] ?? null;

            $defaults = self::defaultSettings();

            $template->update([
                'name' => self::DEFAULT_NAME,
                'settings' => $defaults,
                'is_active' => true,
                'updated_by' => $admin->id,
            ]);

            $this->auditLogger->log(
                actor: $admin,
                action: 'id_template.reset',
                subject: $template,
                oldValues: $oldValues,
                newValues: [
                    'name' => self::DEFAULT_NAME,
                    'settings' => $defaults,
                ],
                ipAddress: $ipAddress,
            );

            return $template->fresh(['updatedByUser:id,name,email']) ?? $template;
        });

        if (is_string($previousPath) && $previousPath !== '') {
            Storage::disk('local')->delete($previousPath);
        }

        return $template;
    }

    /**
     * Build preview payload: active template, realistic sample card, and requested intern cards.
     *
     * @param  list<int>  $internIds
     * @return array{template: IdTemplate, sample_card: array<string, mixed>, cards: Collection<int, InternProfile>}
     */
    public function previewData(array $internIds = []): array
    {
        $template = $this->getActive();

        /** @var Collection<int, InternProfile> $cards */
        $cards = new Collection;

        if ($internIds !== []) {
            $cards = InternProfile::query()
                ->with(['user:id,account_status', 'activeQrCode'])
                ->whereIn('user_id', $internIds)
                ->whereHas('user', fn ($query) => $query
                    ->where('role', UserRole::Intern->value)
                    ->where('account_status', AccountStatus::Active->value))
                ->orderBy('last_name')
                ->orderBy('first_name')
                ->get();
        }

        $sampleCard = [
            'user_id' => 0,
            'intern_code' => 'DSWD-2026-0001',
            'full_name' => 'Juan Dela Cruz',
            'first_name' => 'Juan',
            'middle_name' => null,
            'last_name' => 'Dela Cruz',
            'school' => 'Polytechnic University of the Philippines',
            'course' => 'BS Information Technology',
            'account_status' => AccountStatus::Active->value,
            'qr_code' => [
                'id' => 0,
                'token' => 'DSWD-OJT-PREVIEW-SAMPLE-TOKEN-00000000000000000000000000000000',
                'is_active' => true,
                'issued_at' => now('Asia/Manila')->toIso8601String(),
                'revoked_at' => null,
            ],
        ];

        return [
            'template' => $template,
            'sample_card' => $sampleCard,
            'cards' => $cards,
        ];
    }

    /**
     * Resolve a safe storage path for a public logo filename, returning null if invalid or missing.
     */
    public function resolveLogoStoragePath(string $filename): ?string
    {
        if (preg_match('/^[A-Za-z0-9._-]+$/', $filename) !== 1 || str_contains($filename, '..')) {
            return null;
        }

        $relativePath = self::LOGO_DIRECTORY.'/'.$filename;
        if (! Storage::disk('local')->exists($relativePath)) {
            return null;
        }

        return $relativePath;
    }

    /**
     * Lock the active template row for update, enforce the single-active invariant, or seed one if none exists.
     */
    private function lockOrCreateActiveTemplate(): IdTemplate
    {
        $template = IdTemplate::query()->active()->lockForUpdate()->first();
        if ($template !== null) {
            IdTemplate::query()
                ->where('id', '!=', $template->id)
                ->where('is_active', true)
                ->update(['is_active' => false]);

            return $template;
        }

        return IdTemplate::create([
            'name' => self::DEFAULT_NAME,
            'settings' => self::defaultSettings(),
            'is_active' => true,
            'updated_by' => null,
        ]);
    }
}
