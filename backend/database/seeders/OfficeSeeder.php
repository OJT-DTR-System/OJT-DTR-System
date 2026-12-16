<?php

declare(strict_types=1);

namespace Database\Seeders;

use App\Models\Office;
use Illuminate\Database\Seeder;

class OfficeSeeder extends Seeder
{
    /**
     * Authoritative 52-item DSWD Region 10 offices/divisions seed list.
     *
     * @var list<string>
     */
    public const OFFICES = [
        'Office of the Regional Director (ORD)',
        'Office of the Assistant Regional Director for Operations (ARDO)',
        'Office of the Assistant Regional Director for General Administration and Support Services (ARGASS)',
        'Policy and Plans Division (PPD)',
        'Promotive Services Division',
        'Protective Services Division',
        'Disaster Response Management Division (DRMD)',
        'Financial Management Division (FMD)',
        'Administrative Division (AD)',
        'Human Resource Management and Development Division (HRMDD)',
        'Pantawid Pamilyang Pilipino Program Division (4Ps)',
        'Innovations Division',
        'Regional Information and Communications Technology Management Section (RICT)',
        'Policy Development and Planning Section',
        'National Household Targeting Section',
        'Standards Section',
        'Accounting Section',
        'Budget Section',
        'Cash Section',
        'Property and Supply Section',
        'Procurement Section',
        'Records Management Section',
        'General Services Section',
        'Personnel Administration Section',
        'Learning and Development Section',
        'Human Resource Planning and Performance Management Section',
        'Human Resource Welfare Section',
        'Capacity Building Section',
        'Crisis Intervention Section',
        'Community-Based Section',
        'Center-Based Section',
        'Adoption Resources and Referral Unit',
        'Social Pension Program Management Office',
        'Supplementary Feeding Program Management Office',
        'Sustainable Livelihood Program Management Office',
        'KALAHI-CIDSS Program Management Office',
        'Disaster Response and Rehabilitation Section',
        'Regional Resource Operations Section',
        'Disaster Response Information and Management Section',
        'Internal Audit Unit (IAU)',
        'Social Marketing Unit (SMU)',
        'Peace and Development – Buong Bansa Mapayapa Program',
        'Bukidnon SWAD Office',
        'Camiguin SWAD Office',
        'Lanao del Norte SWAD Office',
        'Misamis Occidental SWAD Office',
        'Misamis Oriental SWAD Office',
        'Regional Rehabilitation Center for Youth (RRCY)',
        'Reception and Study Center for Children (RSCC)',
        'Home for Girls (HFG)',
        'Regional Haven for Women (RHW)',
        'Bahay Silungan',
    ];

    public function run(): void
    {
        /* Idempotently seed all DSWD Region 10 offices without overwriting admin edits */
        foreach (self::OFFICES as $name) {
            Office::firstOrCreate(
                ['name' => $name],
                ['is_active' => true],
            );
        }
    }
}
