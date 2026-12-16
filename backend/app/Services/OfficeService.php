<?php

declare(strict_types=1);

namespace App\Services;

use App\Models\Office;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Facades\DB;

class OfficeService
{
    public function __construct(
        private readonly AuditLogger $auditLogger,
    ) {}

    /**
     * Active offices for public registration dropdown, sorted alphabetically.
     *
     * @return Collection<int, Office>
     */
    public function listActive(): Collection
    {
        return Office::query()
            ->active()
            ->orderBy('name')
            ->get();
    }

    /**
     * All offices (active and inactive) for admin management, with assigned intern counts.
     *
     * @return Collection<int, Office>
     */
    public function listAll(?string $search = null, ?bool $isActive = null): Collection
    {
        return Office::query()
            ->withCount('internProfiles')
            ->when($isActive !== null, fn ($query) => $query->where('is_active', $isActive))
            ->when($search !== null && trim($search) !== '', function ($query) use ($search): void {
                $query->where('name', 'like', '%'.trim($search).'%');
            })
            ->orderBy('name')
            ->get();
    }

    /**
     * Create a new office and record an audit log entry.
     *
     * @param  array<string, mixed>  $data
     */
    public function create(array $data, User $admin, ?string $ipAddress = null): Office
    {
        return DB::transaction(function () use ($data, $admin, $ipAddress): Office {
            $office = Office::create([
                'name' => trim((string) $data['name']),
                'is_active' => (bool) ($data['is_active'] ?? true),
            ]);

            $this->auditLogger->log(
                actor: $admin,
                action: 'office.created',
                subject: $office,
                newValues: [
                    'name' => $office->name,
                    'is_active' => $office->is_active,
                ],
                ipAddress: $ipAddress,
            );

            return $office->loadCount('internProfiles');
        });
    }

    /**
     * Rename or activate/deactivate an existing office and record an audit log entry.
     *
     * @param  array<string, mixed>  $data
     */
    public function update(Office $office, array $data, User $admin, ?string $ipAddress = null): Office
    {
        return DB::transaction(function () use ($office, $data, $admin, $ipAddress): Office {
            $updates = [];
            $oldValues = [];
            $newValues = [];

            if (array_key_exists('name', $data)) {
                $incomingName = trim((string) $data['name']);
                if ($office->name !== $incomingName) {
                    $updates['name'] = $incomingName;
                    $oldValues['name'] = $office->name;
                    $newValues['name'] = $incomingName;
                }
            }

            if (array_key_exists('is_active', $data)) {
                $incomingActive = (bool) $data['is_active'];
                if ($office->is_active !== $incomingActive) {
                    $updates['is_active'] = $incomingActive;
                    $oldValues['is_active'] = $office->is_active;
                    $newValues['is_active'] = $incomingActive;
                }
            }

            if ($updates !== []) {
                $office->update($updates);

                $action = 'office.updated';
                if (array_keys($updates) === ['is_active']) {
                    $action = $updates['is_active'] ? 'office.activated' : 'office.deactivated';
                }

                $this->auditLogger->log(
                    actor: $admin,
                    action: $action,
                    subject: $office,
                    oldValues: $oldValues,
                    newValues: $newValues,
                    ipAddress: $ipAddress,
                );
            }

            return $office->fresh()->loadCount('internProfiles');
        });
    }
}
