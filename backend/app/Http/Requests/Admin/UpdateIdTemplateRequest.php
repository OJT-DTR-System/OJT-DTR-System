<?php

declare(strict_types=1);

namespace App\Http\Requests\Admin;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateIdTemplateRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * Strict validation schema for ID card dimensions, colors, typography, logo, QR, fields, and print sheet.
     *
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        $hexColor = ['required', 'string', 'regex:/^#[0-9A-Fa-f]{6}$/'];

        return [
            'name' => ['required', 'string', 'min:2', 'max:100'],
            'reason' => ['nullable', 'string', 'max:500'],

            'settings' => ['required', 'array'],

            // Physical card dimensions (mm) and orientation.
            'settings.dimensions' => ['required', 'array'],
            'settings.dimensions.width_mm' => ['required', 'numeric', 'min:40', 'max:150'],
            'settings.dimensions.height_mm' => ['required', 'numeric', 'min:40', 'max:150'],
            'settings.dimensions.orientation' => ['required', 'string', Rule::in(['portrait', 'landscape'])],
            'settings.dimensions.border_radius_mm' => ['required', 'numeric', 'min:0', 'max:12'],

            // Hex color palette for card branding and typography.
            'settings.colors' => ['required', 'array'],
            'settings.colors.background' => $hexColor,
            'settings.colors.header_bg' => $hexColor,
            'settings.colors.header_text' => $hexColor,
            'settings.colors.accent_primary' => $hexColor,
            'settings.colors.accent_secondary' => $hexColor,
            'settings.colors.text_primary' => $hexColor,
            'settings.colors.text_secondary' => $hexColor,
            'settings.colors.border' => $hexColor,
            'settings.colors.footer_bg' => $hexColor,
            'settings.colors.footer_text' => $hexColor,

            // Typography family and font sizes in points.
            'settings.typography' => ['required', 'array'],
            'settings.typography.font_family' => ['required', 'string', Rule::in(['Inter', 'Arial', 'Georgia', 'Roboto', 'System'])],
            'settings.typography.header_title_pt' => ['required', 'numeric', 'min:5', 'max:20'],
            'settings.typography.header_subtitle_pt' => ['required', 'numeric', 'min:4', 'max:16'],
            'settings.typography.name_pt' => ['required', 'numeric', 'min:6', 'max:24'],
            'settings.typography.intern_code_pt' => ['required', 'numeric', 'min:5', 'max:18'],
            'settings.typography.details_pt' => ['required', 'numeric', 'min:5', 'max:16'],
            'settings.typography.footer_pt' => ['required', 'numeric', 'min:4', 'max:14'],

            // Logo visibility, source, alignment, and size.
            'settings.logo' => ['required', 'array'],
            'settings.logo.visible' => ['required', 'boolean'],
            'settings.logo.source' => ['required', 'string', Rule::in(['default', 'custom'])],
            'settings.logo.position' => ['required', 'string', Rule::in(['left', 'center', 'right'])],
            'settings.logo.size_mm' => ['required', 'numeric', 'min:6', 'max:24'],

            // QR code sizing and alignment.
            'settings.qr' => ['required', 'array'],
            'settings.qr.size_mm' => ['required', 'numeric', 'min:16', 'max:50'],
            'settings.qr.position' => ['required', 'string', Rule::in(['left', 'center', 'right'])],
            'settings.qr.offset_y_mm' => ['required', 'numeric', 'min:-10', 'max:10'],

            // Displayed fields and editable agency text.
            'settings.fields' => ['required', 'array'],
            'settings.fields.show_intern_code' => ['required', 'boolean'],
            'settings.fields.show_school' => ['required', 'boolean'],
            'settings.fields.show_course' => ['required', 'boolean'],
            'settings.fields.show_footer' => ['required', 'boolean'],
            'settings.fields.header_title' => ['required', 'string', 'min:1', 'max:80'],
            'settings.fields.header_subtitle' => ['nullable', 'string', 'max:120'],
            'settings.fields.footer_text' => ['nullable', 'string', 'max:120'],

            // Multi-card print sheet layout defaults.
            'settings.print' => ['required', 'array'],
            'settings.print.paper_size' => ['required', 'string', Rule::in(['a4', 'letter'])],
            'settings.print.show_cut_guides' => ['required', 'boolean'],
            'settings.print.gap_mm' => ['required', 'numeric', 'min:2', 'max:15'],
            'settings.print.margin_mm' => ['required', 'numeric', 'min:5', 'max:25'],
        ];
    }
}
