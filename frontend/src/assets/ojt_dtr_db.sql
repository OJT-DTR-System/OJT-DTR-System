-- phpMyAdmin SQL Dump
-- version 5.2.2
-- https://www.phpmyadmin.net/
--
-- Host: localhost:3306
-- Generation Time: Dec 14, 2026 at 09:36 AM
-- Server version: 8.4.3
-- PHP Version: 8.4.25

SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";
START TRANSACTION;
SET time_zone = "+00:00";


/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40101 SET NAMES utf8mb4 */;

--
-- Database: `ojt_dtr_db`
--

-- --------------------------------------------------------

--
-- Table structure for table `attendance_arrangements`
--

CREATE TABLE `attendance_arrangements` (
  `id` bigint UNSIGNED NOT NULL,
  `intern_profile_id` bigint UNSIGNED NOT NULL,
  `work_date` date NOT NULL,
  `arrangement` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL,
  `reason` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `set_by` bigint UNSIGNED NOT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `attendance_days`
--

CREATE TABLE `attendance_days` (
  `id` bigint UNSIGNED NOT NULL,
  `intern_profile_id` bigint UNSIGNED NOT NULL,
  `work_date` date NOT NULL,
  `work_schedule_id` bigint UNSIGNED NOT NULL,
  `arrangement` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'full_day',
  `status` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'incomplete',
  `rendered_minutes` int UNSIGNED NOT NULL DEFAULT '0',
  `remarks` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `attendance_days`
--

INSERT INTO `attendance_days` (`id`, `intern_profile_id`, `work_date`, `work_schedule_id`, `arrangement`, `status`, `rendered_minutes`, `remarks`, `created_at`, `updated_at`) VALUES
(1, 2, '2026-12-14', 1, 'full_day', 'incomplete', 0, NULL, '2026-12-13 17:11:22', '2026-12-13 17:11:22'),
(2, 3, '2026-12-14', 1, 'full_day', 'incomplete', 96, NULL, '2026-12-13 18:25:31', '2026-12-13 20:01:35');

-- --------------------------------------------------------

--
-- Table structure for table `attendance_scans`
--

CREATE TABLE `attendance_scans` (
  `id` bigint UNSIGNED NOT NULL,
  `attendance_day_id` bigint UNSIGNED NOT NULL,
  `scan_type` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL,
  `recorded_at` datetime NOT NULL,
  `method` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL,
  `is_late` tinyint(1) NOT NULL DEFAULT '0',
  `qr_code_id` bigint UNSIGNED DEFAULT NULL,
  `recorded_by` bigint UNSIGNED DEFAULT NULL,
  `corrects_scan_id` bigint UNSIGNED DEFAULT NULL,
  `is_voided` tinyint(1) NOT NULL DEFAULT '0',
  `reason` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `original_scan_key` varchar(32) COLLATE utf8mb4_unicode_ci GENERATED ALWAYS AS ((case when (`corrects_scan_id` is null) then `scan_type` else NULL end)) STORED
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `attendance_scans`
--

INSERT INTO `attendance_scans` (`id`, `attendance_day_id`, `scan_type`, `recorded_at`, `method`, `is_late`, `qr_code_id`, `recorded_by`, `corrects_scan_id`, `is_voided`, `reason`, `created_at`) VALUES
(1, 1, 'morning_in', '2026-12-14 01:11:22', 'qr', 1, 2, 2, NULL, 0, NULL, '2026-12-14 01:11:22'),
(2, 2, 'morning_in', '2026-12-14 02:25:31', 'qr', 1, 3, 2, NULL, 0, NULL, '2026-12-14 02:25:31'),
(3, 2, 'morning_out', '2026-12-14 04:01:35', 'qr', 0, 3, 2, NULL, 0, NULL, '2026-12-14 04:01:35'),
(4, 2, 'afternoon_in', '2026-12-14 05:01:10', 'qr', 1, 3, 2, NULL, 0, NULL, '2026-12-14 05:01:10'),
(5, 1, 'afternoon_in', '2026-12-14 05:04:47', 'qr', 0, 2, 2, NULL, 0, NULL, '2026-12-14 05:04:47');

-- --------------------------------------------------------

--
-- Table structure for table `audit_logs`
--

CREATE TABLE `audit_logs` (
  `id` bigint UNSIGNED NOT NULL,
  `user_id` bigint UNSIGNED DEFAULT NULL,
  `action` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `subject_type` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `subject_id` bigint UNSIGNED NOT NULL,
  `old_values` json DEFAULT NULL,
  `new_values` json DEFAULT NULL,
  `reason` text COLLATE utf8mb4_unicode_ci,
  `ip_address` varchar(45) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `audit_logs`
--

INSERT INTO `audit_logs` (`id`, `user_id`, `action`, `subject_type`, `subject_id`, `old_values`, `new_values`, `reason`, `ip_address`, `created_at`) VALUES
(1, 2, 'auth.admin_login_succeeded', 'App\\Models\\User', 2, NULL, NULL, NULL, '127.0.0.1', '2026-12-10 09:29:28'),
(2, 2, 'auth.admin_login_succeeded', 'App\\Models\\User', 2, NULL, NULL, NULL, '127.0.0.1', '2026-12-12 00:15:36'),
(3, 2, 'registration.approved', 'App\\Models\\User', 1, '{\"account_status\": \"pending\"}', '{\"intern_code\": \"OJT-2026-0001\", \"account_status\": \"active\"}', NULL, '127.0.0.1', '2026-12-12 00:19:17'),
(4, 2, 'qr.issued', 'App\\Models\\QrCode', 1, NULL, '{\"issued_at\": \"2026-12-12T00:19:17+00:00\", \"qr_code_id\": 1, \"intern_profile_id\": 1}', 'Initial QR generated on approval', '127.0.0.1', '2026-12-12 00:19:17'),
(5, 2, 'auth.admin_login_succeeded', 'App\\Models\\User', 2, NULL, NULL, NULL, '127.0.0.1', '2026-12-12 01:35:16'),
(6, 2, 'auth.admin_login_succeeded', 'App\\Models\\User', 2, NULL, NULL, NULL, '127.0.0.1', '2026-12-12 02:39:38'),
(7, 2, 'auth.admin_login_succeeded', 'App\\Models\\User', 2, NULL, NULL, NULL, '127.0.0.1', '2026-12-12 02:42:07'),
(8, 2, 'auth.admin_login_succeeded', 'App\\Models\\User', 2, NULL, NULL, NULL, '127.0.0.1', '2026-12-12 05:09:25'),
(9, 2, 'auth.admin_login_succeeded', 'App\\Models\\User', 2, NULL, NULL, NULL, '127.0.0.1', '2026-12-11 21:44:15'),
(10, 2, 'registration.approved', 'App\\Models\\User', 3, '{\"account_status\": \"pending\"}', '{\"intern_code\": \"OJT-2026-0002\", \"account_status\": \"active\"}', NULL, '127.0.0.1', '2026-12-11 21:44:37'),
(11, 2, 'qr.issued', 'App\\Models\\QrCode', 2, NULL, '{\"issued_at\": \"2026-12-12T05:44:37+00:00\", \"qr_code_id\": 2, \"intern_profile_id\": 2}', 'Initial QR generated on approval', '127.0.0.1', '2026-12-11 21:44:37'),
(12, 2, 'auth.admin_login_succeeded', 'App\\Models\\User', 2, NULL, NULL, NULL, '127.0.0.1', '2026-12-11 21:45:21'),
(13, 2, 'auth.admin_login_succeeded', 'App\\Models\\User', 2, NULL, NULL, NULL, '127.0.0.1', '2026-12-11 21:49:29'),
(14, 2, 'auth.admin_login_succeeded', 'App\\Models\\User', 2, NULL, NULL, NULL, '127.0.0.1', '2026-12-11 23:04:43'),
(15, 2, 'auth.admin_login_succeeded', 'App\\Models\\User', 2, NULL, NULL, NULL, '127.0.0.1', '2026-12-11 23:22:15'),
(16, 2, 'auth.admin_login_succeeded', 'App\\Models\\User', 2, NULL, NULL, NULL, '127.0.0.1', '2026-12-13 01:22:22'),
(17, 2, 'auth.admin_login_succeeded', 'App\\Models\\User', 2, NULL, NULL, NULL, '127.0.0.1', '2026-12-13 02:10:43'),
(18, 2, 'auth.admin_login_succeeded', 'App\\Models\\User', 2, NULL, NULL, NULL, '127.0.0.1', '2026-12-13 03:04:10'),
(19, 2, 'auth.admin_login_succeeded', 'App\\Models\\User', 2, NULL, NULL, NULL, '127.0.0.1', '2026-12-13 15:33:46'),
(20, 2, 'holiday.created', 'App\\Models\\Holiday', 1, NULL, '{\"id\": 1, \"name\": \"Hell\", \"type\": \"regular\", \"notes\": null, \"holiday_date\": \"2026-12-14\", \"attendance_required\": false, \"counts_toward_hours\": false}', NULL, '127.0.0.1', '2026-12-13 16:08:52'),
(21, 2, 'holiday.deleted', 'App\\Models\\Holiday', 1, '{\"id\": 1, \"name\": \"Hell\", \"type\": \"regular\", \"notes\": null, \"holiday_date\": \"2026-12-14\", \"attendance_required\": false, \"counts_toward_hours\": false}', NULL, 'accident', '127.0.0.1', '2026-12-13 16:09:18'),
(22, 2, 'auth.admin_login_succeeded', 'App\\Models\\User', 2, NULL, NULL, NULL, '127.0.0.1', '2026-12-13 17:12:15'),
(23, 2, 'auth.admin_login_succeeded', 'App\\Models\\User', 2, NULL, NULL, NULL, '127.0.0.1', '2026-12-13 18:24:26'),
(24, 2, 'registration.approved', 'App\\Models\\User', 4, '{\"account_status\": \"pending\"}', '{\"intern_code\": \"OJT-2026-0003\", \"account_status\": \"active\"}', NULL, '127.0.0.1', '2026-12-13 18:24:35'),
(25, 2, 'qr.issued', 'App\\Models\\QrCode', 3, NULL, '{\"issued_at\": \"2026-12-14T02:24:35+00:00\", \"qr_code_id\": 3, \"intern_profile_id\": 3}', 'Initial QR generated on approval', '127.0.0.1', '2026-12-13 18:24:35'),
(26, 2, 'auth.admin_login_succeeded', 'App\\Models\\User', 2, NULL, NULL, NULL, '127.0.0.1', '2026-12-13 18:25:24'),
(27, 2, 'id_template.logo_updated', 'App\\Models\\IdTemplate', 1, '{\"logo\": {\"source\": \"default\", \"size_mm\": 9, \"visible\": true, \"position\": \"left\", \"custom_path\": null}}', '{\"logo\": {\"source\": \"custom\", \"size_mm\": 9, \"visible\": true, \"position\": \"left\", \"custom_path\": \"id-templates/68a29fb1-e3b9-4090-a470-eda54fa26b2b.png\"}}', NULL, '127.0.0.1', '2026-12-13 18:46:20'),
(28, 2, 'id_template.logo_removed', 'App\\Models\\IdTemplate', 1, '{\"logo\": {\"source\": \"custom\", \"size_mm\": 9, \"visible\": true, \"position\": \"left\", \"custom_path\": \"id-templates/68a29fb1-e3b9-4090-a470-eda54fa26b2b.png\"}}', '{\"logo\": {\"source\": \"default\", \"size_mm\": 9, \"visible\": true, \"position\": \"left\", \"custom_path\": null}}', NULL, '127.0.0.1', '2026-12-13 18:46:23'),
(29, 2, 'id_template.updated', 'App\\Models\\IdTemplate', 1, '{\"name\": \"DSWD Standard OJT ID (CR80 Portrait)\", \"settings\": {\"qr\": {\"size_mm\": 26, \"position\": \"center\", \"offset_y_mm\": 0}, \"logo\": {\"source\": \"default\", \"size_mm\": 9, \"visible\": true, \"position\": \"left\", \"custom_path\": null}, \"print\": {\"gap_mm\": 6, \"margin_mm\": 10, \"paper_size\": \"a4\", \"show_cut_guides\": true}, \"colors\": {\"border\": \"#E2E8F0\", \"footer_bg\": \"#F8FAFC\", \"header_bg\": \"#172554\", \"background\": \"#FFFFFF\", \"footer_text\": \"#64748B\", \"header_text\": \"#FFFFFF\", \"text_primary\": \"#0F172A\", \"accent_primary\": \"#003DA5\", \"text_secondary\": \"#475569\", \"accent_secondary\": \"#CE1126\"}, \"fields\": {\"footer_text\": \"Present at the DSWD DTR Scanner Kiosk\", \"show_course\": true, \"show_footer\": true, \"show_school\": true, \"header_title\": \"DSWD OJT Intern ID\", \"header_subtitle\": \"Department of Social Welfare and Development\", \"show_intern_code\": true}, \"dimensions\": {\"width_mm\": 54, \"height_mm\": 86, \"orientation\": \"portrait\", \"border_radius_mm\": 3}, \"typography\": {\"name_pt\": 9.5, \"footer_pt\": 5.5, \"details_pt\": 6.5, \"font_family\": \"Inter\", \"intern_code_pt\": 7, \"header_title_pt\": 8.5, \"header_subtitle_pt\": 5.5}}}', '{\"name\": \"DSWD Standard OJT ID (CR80 Portrait)\", \"settings\": {\"qr\": {\"size_mm\": 34, \"position\": \"center\", \"offset_y_mm\": 0}, \"logo\": {\"source\": \"default\", \"size_mm\": 10, \"visible\": true, \"position\": \"left\", \"custom_path\": null}, \"print\": {\"gap_mm\": 6, \"margin_mm\": 10, \"paper_size\": \"a4\", \"show_cut_guides\": true}, \"colors\": {\"border\": \"#E2E8F0\", \"footer_bg\": \"#F8FAFC\", \"header_bg\": \"#172554\", \"background\": \"#FFFFFF\", \"footer_text\": \"#64748B\", \"header_text\": \"#FFFFFF\", \"text_primary\": \"#0F172A\", \"accent_primary\": \"#003DA5\", \"text_secondary\": \"#475569\", \"accent_secondary\": \"#CE1126\"}, \"fields\": {\"footer_text\": \"Present at the DSWD DTR Scanner Kiosk\", \"show_course\": true, \"show_footer\": true, \"show_school\": true, \"header_title\": \"DSWD OJT Intern ID\", \"header_subtitle\": \"Department of Social Welfare and Development\", \"show_intern_code\": true}, \"dimensions\": {\"width_mm\": 70, \"height_mm\": 105, \"orientation\": \"portrait\", \"border_radius_mm\": 3}, \"typography\": {\"name_pt\": 9.5, \"footer_pt\": 5.5, \"details_pt\": 6.5, \"font_family\": \"Inter\", \"intern_code_pt\": 7, \"header_title_pt\": 8.5, \"header_subtitle_pt\": 5.5}}}', NULL, '127.0.0.1', '2026-12-13 18:47:46'),
(30, 2, 'id_template.reset', 'App\\Models\\IdTemplate', 1, '{\"name\": \"DSWD Standard OJT ID (CR80 Portrait)\", \"settings\": {\"qr\": {\"size_mm\": 34, \"position\": \"center\", \"offset_y_mm\": 0}, \"logo\": {\"source\": \"default\", \"size_mm\": 10, \"visible\": true, \"position\": \"left\", \"custom_path\": null}, \"print\": {\"gap_mm\": 6, \"margin_mm\": 10, \"paper_size\": \"a4\", \"show_cut_guides\": true}, \"colors\": {\"border\": \"#E2E8F0\", \"footer_bg\": \"#F8FAFC\", \"header_bg\": \"#172554\", \"background\": \"#FFFFFF\", \"footer_text\": \"#64748B\", \"header_text\": \"#FFFFFF\", \"text_primary\": \"#0F172A\", \"accent_primary\": \"#003DA5\", \"text_secondary\": \"#475569\", \"accent_secondary\": \"#CE1126\"}, \"fields\": {\"footer_text\": \"Present at the DSWD DTR Scanner Kiosk\", \"show_course\": true, \"show_footer\": true, \"show_school\": true, \"header_title\": \"DSWD OJT Intern ID\", \"header_subtitle\": \"Department of Social Welfare and Development\", \"show_intern_code\": true}, \"dimensions\": {\"width_mm\": 70, \"height_mm\": 105, \"orientation\": \"portrait\", \"border_radius_mm\": 3}, \"typography\": {\"name_pt\": 9.5, \"footer_pt\": 5.5, \"details_pt\": 6.5, \"font_family\": \"Inter\", \"intern_code_pt\": 7, \"header_title_pt\": 8.5, \"header_subtitle_pt\": 5.5}}}', '{\"name\": \"DSWD Standard OJT ID (CR80 Portrait)\", \"settings\": {\"qr\": {\"size_mm\": 26, \"position\": \"center\", \"offset_y_mm\": 0}, \"logo\": {\"source\": \"default\", \"size_mm\": 9, \"visible\": true, \"position\": \"left\", \"custom_path\": null}, \"print\": {\"gap_mm\": 6, \"margin_mm\": 10, \"paper_size\": \"a4\", \"show_cut_guides\": true}, \"colors\": {\"border\": \"#E2E8F0\", \"footer_bg\": \"#F8FAFC\", \"header_bg\": \"#172554\", \"background\": \"#FFFFFF\", \"footer_text\": \"#64748B\", \"header_text\": \"#FFFFFF\", \"text_primary\": \"#0F172A\", \"accent_primary\": \"#003DA5\", \"text_secondary\": \"#475569\", \"accent_secondary\": \"#CE1126\"}, \"fields\": {\"footer_text\": \"Present at the DSWD DTR Scanner Kiosk\", \"show_course\": true, \"show_footer\": true, \"show_school\": true, \"header_title\": \"DSWD OJT Intern ID\", \"header_subtitle\": \"Department of Social Welfare and Development\", \"show_intern_code\": true}, \"dimensions\": {\"width_mm\": 54, \"height_mm\": 86, \"orientation\": \"portrait\", \"border_radius_mm\": 3}, \"typography\": {\"name_pt\": 9.5, \"footer_pt\": 5.5, \"details_pt\": 6.5, \"font_family\": \"Inter\", \"intern_code_pt\": 7, \"header_title_pt\": 8.5, \"header_subtitle_pt\": 5.5}}}', NULL, '127.0.0.1', '2026-12-13 18:47:56'),
(31, 2, 'id_template.reset', 'App\\Models\\IdTemplate', 1, '{\"name\": \"DSWD Standard OJT ID (CR80 Portrait)\", \"settings\": {\"qr\": {\"size_mm\": 26, \"position\": \"center\", \"offset_y_mm\": 0}, \"logo\": {\"source\": \"default\", \"size_mm\": 9, \"visible\": true, \"position\": \"left\", \"custom_path\": null}, \"print\": {\"gap_mm\": 6, \"margin_mm\": 10, \"paper_size\": \"a4\", \"show_cut_guides\": true}, \"colors\": {\"border\": \"#E2E8F0\", \"footer_bg\": \"#F8FAFC\", \"header_bg\": \"#172554\", \"background\": \"#FFFFFF\", \"footer_text\": \"#64748B\", \"header_text\": \"#FFFFFF\", \"text_primary\": \"#0F172A\", \"accent_primary\": \"#003DA5\", \"text_secondary\": \"#475569\", \"accent_secondary\": \"#CE1126\"}, \"fields\": {\"footer_text\": \"Present at the DSWD DTR Scanner Kiosk\", \"show_course\": true, \"show_footer\": true, \"show_school\": true, \"header_title\": \"DSWD OJT Intern ID\", \"header_subtitle\": \"Department of Social Welfare and Development\", \"show_intern_code\": true}, \"dimensions\": {\"width_mm\": 54, \"height_mm\": 86, \"orientation\": \"portrait\", \"border_radius_mm\": 3}, \"typography\": {\"name_pt\": 9.5, \"footer_pt\": 5.5, \"details_pt\": 6.5, \"font_family\": \"Inter\", \"intern_code_pt\": 7, \"header_title_pt\": 8.5, \"header_subtitle_pt\": 5.5}}}', '{\"name\": \"DSWD Standard OJT ID (CR80 Portrait)\", \"settings\": {\"qr\": {\"size_mm\": 26, \"position\": \"center\", \"offset_y_mm\": 0}, \"logo\": {\"source\": \"default\", \"size_mm\": 9, \"visible\": true, \"position\": \"left\", \"custom_path\": null}, \"print\": {\"gap_mm\": 6, \"margin_mm\": 10, \"paper_size\": \"a4\", \"show_cut_guides\": true}, \"colors\": {\"border\": \"#E2E8F0\", \"footer_bg\": \"#F8FAFC\", \"header_bg\": \"#172554\", \"background\": \"#FFFFFF\", \"footer_text\": \"#64748B\", \"header_text\": \"#FFFFFF\", \"text_primary\": \"#0F172A\", \"accent_primary\": \"#003DA5\", \"text_secondary\": \"#475569\", \"accent_secondary\": \"#CE1126\"}, \"fields\": {\"footer_text\": \"Present at the DSWD DTR Scanner Kiosk\", \"show_course\": true, \"show_footer\": true, \"show_school\": true, \"header_title\": \"DSWD OJT Intern ID\", \"header_subtitle\": \"Department of Social Welfare and Development\", \"show_intern_code\": true}, \"dimensions\": {\"width_mm\": 54, \"height_mm\": 86, \"orientation\": \"portrait\", \"border_radius_mm\": 3}, \"typography\": {\"name_pt\": 9.5, \"footer_pt\": 5.5, \"details_pt\": 6.5, \"font_family\": \"Inter\", \"intern_code_pt\": 7, \"header_title_pt\": 8.5, \"header_subtitle_pt\": 5.5}}}', NULL, '127.0.0.1', '2026-12-13 19:06:32'),
(32, 2, 'auth.admin_login_succeeded', 'App\\Models\\User', 2, NULL, NULL, NULL, '127.0.0.1', '2026-12-13 19:11:10'),
(33, 2, 'id_template.reset', 'App\\Models\\IdTemplate', 1, '{\"name\": \"DSWD Standard OJT ID (CR80 Portrait)\", \"settings\": {\"qr\": {\"size_mm\": 26, \"position\": \"center\", \"offset_y_mm\": 0}, \"logo\": {\"source\": \"default\", \"size_mm\": 9, \"visible\": true, \"position\": \"left\", \"custom_path\": null}, \"print\": {\"gap_mm\": 6, \"margin_mm\": 10, \"paper_size\": \"a4\", \"show_cut_guides\": true}, \"colors\": {\"border\": \"#E2E8F0\", \"footer_bg\": \"#F8FAFC\", \"header_bg\": \"#172554\", \"background\": \"#FFFFFF\", \"footer_text\": \"#64748B\", \"header_text\": \"#FFFFFF\", \"text_primary\": \"#0F172A\", \"accent_primary\": \"#003DA5\", \"text_secondary\": \"#475569\", \"accent_secondary\": \"#CE1126\"}, \"fields\": {\"footer_text\": \"Present at the DSWD DTR Scanner Kiosk\", \"show_course\": true, \"show_footer\": true, \"show_school\": true, \"header_title\": \"DSWD OJT Intern ID\", \"header_subtitle\": \"Department of Social Welfare and Development\", \"show_intern_code\": true}, \"dimensions\": {\"width_mm\": 54, \"height_mm\": 86, \"orientation\": \"portrait\", \"border_radius_mm\": 3}, \"typography\": {\"name_pt\": 9.5, \"footer_pt\": 5.5, \"details_pt\": 6.5, \"font_family\": \"Inter\", \"intern_code_pt\": 7, \"header_title_pt\": 8.5, \"header_subtitle_pt\": 5.5}}}', '{\"name\": \"DSWD Standard OJT ID (CR80 Portrait)\", \"settings\": {\"qr\": {\"size_mm\": 26, \"position\": \"center\", \"offset_y_mm\": 0}, \"logo\": {\"source\": \"default\", \"size_mm\": 8, \"visible\": true, \"position\": \"center\", \"custom_path\": null}, \"print\": {\"gap_mm\": 6, \"margin_mm\": 10, \"paper_size\": \"a4\", \"show_cut_guides\": true}, \"colors\": {\"border\": \"#DCE3EE\", \"footer_bg\": \"#F8FAFC\", \"header_bg\": \"#172554\", \"background\": \"#FFFFFF\", \"footer_text\": \"#526075\", \"header_text\": \"#FFFFFF\", \"text_primary\": \"#172554\", \"accent_primary\": \"#003DA5\", \"text_secondary\": \"#526075\", \"accent_secondary\": \"#CE1126\"}, \"fields\": {\"footer_text\": \"Active QR Pass\", \"show_course\": true, \"show_footer\": true, \"show_school\": true, \"header_title\": \"DSWD OJT Intern ID\", \"header_subtitle\": \"\", \"show_intern_code\": true}, \"dimensions\": {\"width_mm\": 54, \"height_mm\": 86, \"orientation\": \"portrait\", \"border_radius_mm\": 3}, \"typography\": {\"name_pt\": 8, \"footer_pt\": 5.5, \"details_pt\": 6, \"font_family\": \"Inter\", \"intern_code_pt\": 6, \"header_title_pt\": 6.5, \"header_subtitle_pt\": 5.5}}}', NULL, '127.0.0.1', '2026-12-13 19:19:09'),
(34, 2, 'id_template.reset', 'App\\Models\\IdTemplate', 1, '{\"name\": \"DSWD Standard OJT ID (CR80 Portrait)\", \"settings\": {\"qr\": {\"size_mm\": 26, \"position\": \"center\", \"offset_y_mm\": 0}, \"logo\": {\"source\": \"default\", \"size_mm\": 8, \"visible\": true, \"position\": \"center\", \"custom_path\": null}, \"print\": {\"gap_mm\": 6, \"margin_mm\": 10, \"paper_size\": \"a4\", \"show_cut_guides\": true}, \"colors\": {\"border\": \"#DCE3EE\", \"footer_bg\": \"#F8FAFC\", \"header_bg\": \"#172554\", \"background\": \"#FFFFFF\", \"footer_text\": \"#526075\", \"header_text\": \"#FFFFFF\", \"text_primary\": \"#172554\", \"accent_primary\": \"#003DA5\", \"text_secondary\": \"#526075\", \"accent_secondary\": \"#CE1126\"}, \"fields\": {\"footer_text\": \"Active QR Pass\", \"show_course\": true, \"show_footer\": true, \"show_school\": true, \"header_title\": \"DSWD OJT Intern ID\", \"header_subtitle\": \"\", \"show_intern_code\": true}, \"dimensions\": {\"width_mm\": 54, \"height_mm\": 86, \"orientation\": \"portrait\", \"border_radius_mm\": 3}, \"typography\": {\"name_pt\": 8, \"footer_pt\": 5.5, \"details_pt\": 6, \"font_family\": \"Inter\", \"intern_code_pt\": 6, \"header_title_pt\": 6.5, \"header_subtitle_pt\": 5.5}}}', '{\"name\": \"DSWD Standard OJT ID (CR80 Portrait)\", \"settings\": {\"qr\": {\"size_mm\": 26, \"position\": \"center\", \"offset_y_mm\": 0}, \"logo\": {\"source\": \"default\", \"size_mm\": 8, \"visible\": true, \"position\": \"center\", \"custom_path\": null}, \"print\": {\"gap_mm\": 6, \"margin_mm\": 10, \"paper_size\": \"a4\", \"show_cut_guides\": true}, \"colors\": {\"border\": \"#DCE3EE\", \"footer_bg\": \"#F8FAFC\", \"header_bg\": \"#172554\", \"background\": \"#FFFFFF\", \"footer_text\": \"#526075\", \"header_text\": \"#FFFFFF\", \"text_primary\": \"#172554\", \"accent_primary\": \"#003DA5\", \"text_secondary\": \"#526075\", \"accent_secondary\": \"#CE1126\"}, \"fields\": {\"footer_text\": \"Active QR Pass\", \"show_course\": true, \"show_footer\": true, \"show_school\": true, \"header_title\": \"DSWD OJT Intern ID\", \"header_subtitle\": \"\", \"show_intern_code\": true}, \"dimensions\": {\"width_mm\": 54, \"height_mm\": 86, \"orientation\": \"portrait\", \"border_radius_mm\": 3}, \"typography\": {\"name_pt\": 8, \"footer_pt\": 5.5, \"details_pt\": 6, \"font_family\": \"Inter\", \"intern_code_pt\": 6, \"header_title_pt\": 6.5, \"header_subtitle_pt\": 5.5}}}', NULL, '127.0.0.1', '2026-12-13 19:27:24'),
(35, 2, 'id_template.reset', 'App\\Models\\IdTemplate', 1, '{\"name\": \"DSWD Standard OJT ID (CR80 Portrait)\", \"settings\": {\"qr\": {\"size_mm\": 26, \"position\": \"center\", \"offset_y_mm\": 0}, \"logo\": {\"source\": \"default\", \"size_mm\": 8, \"visible\": true, \"position\": \"center\", \"custom_path\": null}, \"print\": {\"gap_mm\": 6, \"margin_mm\": 10, \"paper_size\": \"a4\", \"show_cut_guides\": true}, \"colors\": {\"border\": \"#DCE3EE\", \"footer_bg\": \"#F8FAFC\", \"header_bg\": \"#172554\", \"background\": \"#FFFFFF\", \"footer_text\": \"#526075\", \"header_text\": \"#FFFFFF\", \"text_primary\": \"#172554\", \"accent_primary\": \"#003DA5\", \"text_secondary\": \"#526075\", \"accent_secondary\": \"#CE1126\"}, \"fields\": {\"footer_text\": \"Active QR Pass\", \"show_course\": true, \"show_footer\": true, \"show_school\": true, \"header_title\": \"DSWD OJT Intern ID\", \"header_subtitle\": \"\", \"show_intern_code\": true}, \"dimensions\": {\"width_mm\": 54, \"height_mm\": 86, \"orientation\": \"portrait\", \"border_radius_mm\": 3}, \"typography\": {\"name_pt\": 8, \"footer_pt\": 5.5, \"details_pt\": 6, \"font_family\": \"Inter\", \"intern_code_pt\": 6, \"header_title_pt\": 6.5, \"header_subtitle_pt\": 5.5}}}', '{\"name\": \"DSWD Standard OJT ID (CR80 Portrait)\", \"settings\": {\"qr\": {\"size_mm\": 26, \"position\": \"center\", \"offset_y_mm\": 0}, \"logo\": {\"source\": \"default\", \"size_mm\": 8, \"visible\": true, \"position\": \"center\", \"custom_path\": null}, \"print\": {\"gap_mm\": 6, \"margin_mm\": 10, \"paper_size\": \"a4\", \"show_cut_guides\": true}, \"colors\": {\"border\": \"#DCE3EE\", \"footer_bg\": \"#F8FAFC\", \"header_bg\": \"#172554\", \"background\": \"#FFFFFF\", \"footer_text\": \"#526075\", \"header_text\": \"#FFFFFF\", \"text_primary\": \"#172554\", \"accent_primary\": \"#003DA5\", \"text_secondary\": \"#526075\", \"accent_secondary\": \"#CE1126\"}, \"fields\": {\"footer_text\": \"Active QR Pass\", \"show_course\": true, \"show_footer\": true, \"show_school\": true, \"header_title\": \"DSWD OJT Intern ID\", \"header_subtitle\": \"\", \"show_intern_code\": true}, \"dimensions\": {\"width_mm\": 54, \"height_mm\": 86, \"orientation\": \"portrait\", \"border_radius_mm\": 3}, \"typography\": {\"name_pt\": 8, \"footer_pt\": 5.5, \"details_pt\": 6, \"font_family\": \"Inter\", \"intern_code_pt\": 6, \"header_title_pt\": 6.5, \"header_subtitle_pt\": 5.5}}}', NULL, '127.0.0.1', '2026-12-13 19:30:32'),
(36, 2, 'auth.admin_login_succeeded', 'App\\Models\\User', 2, NULL, NULL, NULL, '127.0.0.1', '2026-12-13 20:00:54'),
(37, 2, 'auth.admin_login_succeeded', 'App\\Models\\User', 2, NULL, NULL, NULL, '127.0.0.1', '2026-12-13 20:01:15'),
(38, 2, 'auth.admin_login_succeeded', 'App\\Models\\User', 2, NULL, NULL, NULL, '127.0.0.1', '2026-12-13 20:40:28'),
(39, 2, 'auth.admin_login_succeeded', 'App\\Models\\User', 2, NULL, NULL, NULL, '127.0.0.1', '2026-12-14 00:37:27'),
(40, 2, 'auth.admin_login_succeeded', 'App\\Models\\User', 2, NULL, NULL, NULL, '127.0.0.1', '2026-12-14 00:40:15'),
(41, 2, 'auth.admin_login_succeeded', 'App\\Models\\User', 2, NULL, NULL, NULL, '127.0.0.1', '2026-12-14 00:47:07'),
(42, 2, 'auth.admin_login_succeeded', 'App\\Models\\User', 2, NULL, NULL, NULL, '127.0.0.1', '2026-12-14 01:26:52');

-- --------------------------------------------------------

--
-- Table structure for table `cache`
--

CREATE TABLE `cache` (
  `key` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `value` mediumtext COLLATE utf8mb4_unicode_ci NOT NULL,
  `expiration` bigint NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `cache`
--

INSERT INTO `cache` (`key`, `value`, `expiration`) VALUES
('laravel-cache-355aa21031b2bd0a870a293d1f571b6c', 'i:1;', 1797237650),
('laravel-cache-355aa21031b2bd0a870a293d1f571b6c:timer', 'i:1797237650;', 1797237650),
('laravel-cache-607d73f4da726e417db725fd1ed3af4f', 'i:1;', 1797055143),
('laravel-cache-607d73f4da726e417db725fd1ed3af4f:timer', 'i:1797055143;', 1797055143),
('laravel-cache-75b2f9d4e67c09cb0e4e270a3ad78998', 'i:1;', 1797240471),
('laravel-cache-75b2f9d4e67c09cb0e4e270a3ad78998:timer', 'i:1797240471;', 1797240471),
('laravel-cache-7f0538331e6bf895a5f661033d3b07c2', 'i:1;', 1797215959),
('laravel-cache-7f0538331e6bf895a5f661033d3b07c2:timer', 'i:1797215959;', 1797215959),
('laravel-cache-839769df29f0f7959ed8fbd2560ebdca', 'i:1;', 1797218659),
('laravel-cache-839769df29f0f7959ed8fbd2560ebdca:timer', 'i:1797218659;', 1797218659),
('laravel-cache-866b5e1955c83bbb82809e4fa4e8b887', 'i:1;', 1797052203),
('laravel-cache-866b5e1955c83bbb82809e4fa4e8b887:timer', 'i:1797052203;', 1797052203),
('laravel-cache-d14ce08f5130460ee65933db66dd5d47', 'i:1;', 1797238555),
('laravel-cache-d14ce08f5130460ee65933db66dd5d47:timer', 'i:1797238555;', 1797238555),
('laravel-cache-f0cc38e81a1eb85d268ffbf5f76e2970', 'i:1;', 1797240471),
('laravel-cache-f0cc38e81a1eb85d268ffbf5f76e2970:timer', 'i:1797240471;', 1797240471);

-- --------------------------------------------------------

--
-- Table structure for table `cache_locks`
--

CREATE TABLE `cache_locks` (
  `key` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `owner` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `expiration` bigint NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `failed_jobs`
--

CREATE TABLE `failed_jobs` (
  `id` bigint UNSIGNED NOT NULL,
  `uuid` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `connection` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `queue` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `payload` longtext COLLATE utf8mb4_unicode_ci NOT NULL,
  `exception` longtext COLLATE utf8mb4_unicode_ci NOT NULL,
  `failed_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `holidays`
--

CREATE TABLE `holidays` (
  `id` bigint UNSIGNED NOT NULL,
  `holiday_date` date NOT NULL,
  `name` varchar(160) COLLATE utf8mb4_unicode_ci NOT NULL,
  `type` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL,
  `attendance_required` tinyint(1) NOT NULL DEFAULT '0',
  `counts_toward_hours` tinyint(1) NOT NULL DEFAULT '0',
  `is_active` tinyint(1) NOT NULL DEFAULT '1',
  `notes` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_by` bigint UNSIGNED DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `holidays`
--

INSERT INTO `holidays` (`id`, `holiday_date`, `name`, `type`, `attendance_required`, `counts_toward_hours`, `is_active`, `notes`, `created_by`, `created_at`, `updated_at`) VALUES
(2, '2027-01-01', 'New Year\'s Day', 'regular', 0, 0, 1, 'Auto-confirmed statutory Philippine regular holiday', NULL, '2026-12-13 17:27:12', '2026-12-13 17:27:12'),
(3, '2027-03-25', 'Maundy Thursday', 'regular', 0, 0, 1, 'Auto-confirmed statutory Philippine regular holiday', NULL, '2026-12-13 17:27:12', '2026-12-13 17:27:12'),
(4, '2027-03-26', 'Good Friday', 'regular', 0, 0, 1, 'Auto-confirmed statutory Philippine regular holiday', NULL, '2026-12-13 17:27:12', '2026-12-13 17:27:12'),
(5, '2027-04-09', 'Day of Valor', 'regular', 0, 0, 1, 'Auto-confirmed statutory Philippine regular holiday', NULL, '2026-12-13 17:27:12', '2026-12-13 17:27:12'),
(6, '2027-05-01', 'Labour Day', 'regular', 0, 0, 1, 'Auto-confirmed statutory Philippine regular holiday', NULL, '2026-12-13 17:27:12', '2026-12-13 17:27:12'),
(7, '2027-06-12', 'Independence Day', 'regular', 0, 0, 1, 'Auto-confirmed statutory Philippine regular holiday', NULL, '2026-12-13 17:27:12', '2026-12-13 17:27:12'),
(8, '2027-08-30', 'National Heroes Day', 'regular', 0, 0, 1, 'Auto-confirmed statutory Philippine regular holiday', NULL, '2026-12-13 17:27:12', '2026-12-13 17:27:12'),
(9, '2027-11-30', 'Bonifacio Day', 'regular', 0, 0, 1, 'Auto-confirmed statutory Philippine regular holiday', NULL, '2026-12-13 17:27:12', '2026-12-13 17:27:12'),
(10, '2027-12-25', 'Christmas Day', 'regular', 0, 0, 1, 'Auto-confirmed statutory Philippine regular holiday', NULL, '2026-12-13 17:27:12', '2026-12-13 17:27:12'),
(11, '2027-12-30', 'Rizal Day', 'regular', 0, 0, 1, 'Auto-confirmed statutory Philippine regular holiday', NULL, '2026-12-13 17:27:12', '2026-12-13 17:27:12');

-- --------------------------------------------------------

--
-- Table structure for table `holiday_candidates`
--

CREATE TABLE `holiday_candidates` (
  `id` bigint UNSIGNED NOT NULL,
  `holiday_date` date NOT NULL,
  `name` varchar(160) COLLATE utf8mb4_unicode_ci NOT NULL,
  `suggested_type` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL,
  `source` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'nager_date',
  `source_ref` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `detected_at` timestamp NOT NULL,
  `status` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'pending',
  `reviewed_by` bigint UNSIGNED DEFAULT NULL,
  `reviewed_at` timestamp NULL DEFAULT NULL,
  `holiday_id` bigint UNSIGNED DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `holiday_candidates`
--

INSERT INTO `holiday_candidates` (`id`, `holiday_date`, `name`, `suggested_type`, `source`, `source_ref`, `detected_at`, `status`, `reviewed_by`, `reviewed_at`, `holiday_id`, `created_at`, `updated_at`) VALUES
(1, '2027-01-01', 'New Year\'s Day', 'regular', 'nager_date', 'https://date.nager.at/api/v3/PublicHolidays/2027/PH', '2026-12-13 16:09:34', 'confirmed', NULL, '2026-12-13 17:27:00', 2, '2026-12-13 16:09:47', '2026-12-13 17:27:12'),
(2, '2027-02-06', 'Chinese New Year', 'special_non_working', 'nager_date', 'https://date.nager.at/api/v3/PublicHolidays/2027/PH', '2026-12-13 16:09:34', 'pending', NULL, NULL, NULL, '2026-12-13 16:09:47', '2026-12-13 16:52:47'),
(3, '2027-03-25', 'Maundy Thursday', 'regular', 'nager_date', 'https://date.nager.at/api/v3/PublicHolidays/2027/PH', '2026-12-13 16:09:34', 'confirmed', NULL, '2026-12-13 17:27:00', 3, '2026-12-13 16:09:47', '2026-12-13 17:27:12'),
(4, '2027-03-26', 'Good Friday', 'regular', 'nager_date', 'https://date.nager.at/api/v3/PublicHolidays/2027/PH', '2026-12-13 16:09:34', 'confirmed', NULL, '2026-12-13 17:27:00', 4, '2026-12-13 16:09:47', '2026-12-13 17:27:12'),
(5, '2027-03-27', 'Holy Saturday', 'special_non_working', 'nager_date', 'https://date.nager.at/api/v3/PublicHolidays/2027/PH', '2026-12-13 16:09:34', 'pending', NULL, NULL, NULL, '2026-12-13 16:09:47', '2026-12-13 16:52:47'),
(6, '2027-04-09', 'Day of Valor', 'regular', 'nager_date', 'https://date.nager.at/api/v3/PublicHolidays/2027/PH', '2026-12-13 16:09:34', 'confirmed', NULL, '2026-12-13 17:27:00', 5, '2026-12-13 16:09:47', '2026-12-13 17:27:12'),
(7, '2027-05-01', 'Labour Day', 'regular', 'nager_date', 'https://date.nager.at/api/v3/PublicHolidays/2027/PH', '2026-12-13 16:09:34', 'confirmed', NULL, '2026-12-13 17:27:00', 6, '2026-12-13 16:09:47', '2026-12-13 17:27:12'),
(8, '2027-06-12', 'Independence Day', 'regular', 'nager_date', 'https://date.nager.at/api/v3/PublicHolidays/2027/PH', '2026-12-13 16:09:34', 'confirmed', NULL, '2026-12-13 17:27:00', 7, '2026-12-13 16:09:47', '2026-12-13 17:27:12'),
(9, '2027-08-21', 'Ninoy Aquino Day', 'special_non_working', 'nager_date', 'https://date.nager.at/api/v3/PublicHolidays/2027/PH', '2026-12-13 16:09:34', 'pending', NULL, NULL, NULL, '2026-12-13 16:09:47', '2026-12-13 16:52:47'),
(10, '2027-08-30', 'National Heroes Day', 'regular', 'nager_date', 'https://date.nager.at/api/v3/PublicHolidays/2027/PH', '2026-12-13 16:09:34', 'confirmed', NULL, '2026-12-13 17:27:00', 8, '2026-12-13 16:09:47', '2026-12-13 17:27:12'),
(11, '2027-10-31', 'All Saints\' Day Eve', 'special_non_working', 'nager_date', 'https://date.nager.at/api/v3/PublicHolidays/2027/PH', '2026-12-13 16:09:34', 'pending', NULL, NULL, NULL, '2026-12-13 16:09:47', '2026-12-13 16:52:47'),
(12, '2027-11-01', 'All Saints\' Day', 'special_non_working', 'nager_date', 'https://date.nager.at/api/v3/PublicHolidays/2027/PH', '2026-12-13 16:09:34', 'pending', NULL, NULL, NULL, '2026-12-13 16:09:47', '2026-12-13 16:52:47'),
(13, '2027-11-30', 'Bonifacio Day', 'regular', 'nager_date', 'https://date.nager.at/api/v3/PublicHolidays/2027/PH', '2026-12-13 16:09:34', 'confirmed', NULL, '2026-12-13 17:27:00', 9, '2026-12-13 16:09:47', '2026-12-13 17:27:12'),
(14, '2027-12-08', 'Feast of the Immaculate Conception of Mary', 'special_non_working', 'nager_date', 'https://date.nager.at/api/v3/PublicHolidays/2027/PH', '2026-12-13 16:09:34', 'pending', NULL, NULL, NULL, '2026-12-13 16:09:47', '2026-12-13 16:52:47'),
(15, '2027-12-24', 'Christmas Eve', 'special_non_working', 'nager_date', 'https://date.nager.at/api/v3/PublicHolidays/2027/PH', '2026-12-13 16:09:34', 'pending', NULL, NULL, NULL, '2026-12-13 16:09:47', '2026-12-13 16:52:47'),
(16, '2027-12-25', 'Christmas Day', 'regular', 'nager_date', 'https://date.nager.at/api/v3/PublicHolidays/2027/PH', '2026-12-13 16:09:34', 'confirmed', NULL, '2026-12-13 17:27:00', 10, '2026-12-13 16:09:47', '2026-12-13 17:27:12'),
(17, '2027-12-30', 'Rizal Day', 'regular', 'nager_date', 'https://date.nager.at/api/v3/PublicHolidays/2027/PH', '2026-12-13 16:09:34', 'confirmed', NULL, '2026-12-13 17:27:00', 11, '2026-12-13 16:09:47', '2026-12-13 17:27:12'),
(18, '2027-12-31', 'Last Day of The Year', 'special_non_working', 'nager_date', 'https://date.nager.at/api/v3/PublicHolidays/2027/PH', '2026-12-13 16:09:34', 'pending', NULL, NULL, NULL, '2026-12-13 16:09:47', '2026-12-13 16:52:47');

-- --------------------------------------------------------

--
-- Table structure for table `id_templates`
--

CREATE TABLE `id_templates` (
  `id` bigint UNSIGNED NOT NULL,
  `name` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `settings` json NOT NULL,
  `is_active` tinyint(1) NOT NULL DEFAULT '0',
  `updated_by` bigint UNSIGNED DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `id_templates`
--

INSERT INTO `id_templates` (`id`, `name`, `settings`, `is_active`, `updated_by`, `created_at`, `updated_at`) VALUES
(1, 'DSWD Standard OJT ID (CR80 Portrait)', '{\"qr\": {\"size_mm\": 26, \"position\": \"center\", \"offset_y_mm\": 0}, \"logo\": {\"source\": \"default\", \"size_mm\": 8, \"visible\": true, \"position\": \"center\", \"custom_path\": null}, \"print\": {\"gap_mm\": 6, \"margin_mm\": 10, \"paper_size\": \"a4\", \"show_cut_guides\": true}, \"colors\": {\"border\": \"#DCE3EE\", \"footer_bg\": \"#F8FAFC\", \"header_bg\": \"#172554\", \"background\": \"#FFFFFF\", \"footer_text\": \"#526075\", \"header_text\": \"#FFFFFF\", \"text_primary\": \"#172554\", \"accent_primary\": \"#003DA5\", \"text_secondary\": \"#526075\", \"accent_secondary\": \"#CE1126\"}, \"fields\": {\"footer_text\": \"Active QR Pass\", \"show_course\": true, \"show_footer\": true, \"show_school\": true, \"header_title\": \"DSWD OJT Intern ID\", \"header_subtitle\": \"\", \"show_intern_code\": true}, \"dimensions\": {\"width_mm\": 54, \"height_mm\": 86, \"orientation\": \"portrait\", \"border_radius_mm\": 3}, \"typography\": {\"name_pt\": 8, \"footer_pt\": 5.5, \"details_pt\": 6, \"font_family\": \"Inter\", \"intern_code_pt\": 6, \"header_title_pt\": 6.5, \"header_subtitle_pt\": 5.5}}', 1, 2, '2026-12-13 18:45:37', '2026-12-13 19:30:32');

-- --------------------------------------------------------

--
-- Table structure for table `intern_profiles`
--

CREATE TABLE `intern_profiles` (
  `id` bigint UNSIGNED NOT NULL,
  `user_id` bigint UNSIGNED NOT NULL,
  `intern_code` varchar(32) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `last_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `first_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `middle_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `school` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `course` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `contact_number` varchar(30) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `required_minutes` int UNSIGNED NOT NULL,
  `start_date` date NOT NULL,
  `expected_end_date` date DEFAULT NULL,
  `ojt_status` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'ongoing',
  `completed_at` datetime DEFAULT NULL,
  `approved_by` bigint UNSIGNED DEFAULT NULL,
  `approved_at` datetime DEFAULT NULL,
  `rejection_reason` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `intern_profiles`
--

INSERT INTO `intern_profiles` (`id`, `user_id`, `intern_code`, `last_name`, `first_name`, `middle_name`, `school`, `course`, `contact_number`, `required_minutes`, `start_date`, `expected_end_date`, `ojt_status`, `completed_at`, `approved_by`, `approved_at`, `rejection_reason`, `created_at`, `updated_at`) VALUES
(1, 1, 'OJT-2026-0001', 'Dela Cera', 'Jan Paul Michael', 'Maninang', 'St. Rtia\'s College of Balingasag', 'BSIT', '09354785658', 30000, '2026-12-12', '2027-03-19', 'ongoing', NULL, 2, '2026-12-12 00:19:17', NULL, '2026-12-10 02:00:32', '2026-12-12 00:19:17'),
(2, 3, 'OJT-2026-0002', 'Dela Cera', 'Jan Paul Michael', 'Maninang', 'St. Rtia\'s College of Balingasag', 'BSIT', '09392516674', 30000, '2026-12-12', NULL, 'ongoing', NULL, 2, '2026-12-12 05:44:37', NULL, '2026-12-11 21:44:03', '2026-12-11 21:44:37'),
(3, 4, 'OJT-2026-0003', 'Bahala', 'Maricar', 'Tabacon', 'St. Rita\'s College of Balingasag', 'Bachelor of Science in Information Technology (BSIT)', '+63 939-251-6674', 30000, '2026-12-07', '2027-03-19', 'ongoing', NULL, 2, '2026-12-14 02:24:35', NULL, '2026-12-13 18:24:19', '2026-12-13 18:24:35');

-- --------------------------------------------------------

--
-- Table structure for table `jobs`
--

CREATE TABLE `jobs` (
  `id` bigint UNSIGNED NOT NULL,
  `queue` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `payload` longtext COLLATE utf8mb4_unicode_ci NOT NULL,
  `attempts` smallint UNSIGNED NOT NULL,
  `reserved_at` int UNSIGNED DEFAULT NULL,
  `available_at` int UNSIGNED NOT NULL,
  `created_at` int UNSIGNED NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `job_batches`
--

CREATE TABLE `job_batches` (
  `id` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `total_jobs` int NOT NULL,
  `pending_jobs` int NOT NULL,
  `failed_jobs` int NOT NULL,
  `failed_job_ids` longtext COLLATE utf8mb4_unicode_ci NOT NULL,
  `options` mediumtext COLLATE utf8mb4_unicode_ci,
  `cancelled_at` int DEFAULT NULL,
  `created_at` int NOT NULL,
  `finished_at` int DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `migrations`
--

CREATE TABLE `migrations` (
  `id` int UNSIGNED NOT NULL,
  `migration` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `batch` int NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `migrations`
--

INSERT INTO `migrations` (`id`, `migration`, `batch`) VALUES
(1, '0001_01_01_000000_create_users_table', 1),
(2, '0001_01_01_000001_create_cache_table', 1),
(3, '0001_01_01_000002_create_jobs_table', 1),
(4, '2026_12_09_031314_create_personal_access_tokens_table', 1),
(5, '2026_12_09_161723_add_role_and_account_status_to_users_table', 2),
(6, '2026_12_09_161724_create_intern_profiles_table', 2),
(7, '2026_12_10_093305_create_audit_logs_table', 3),
(8, '2026_12_10_141500_create_work_schedules_table', 4),
(9, '2026_12_10_141501_create_attendance_arrangements_table', 4),
(10, '2026_12_10_180000_create_qr_codes_table', 5),
(11, '2026_12_12_093000_create_attendance_days_table', 6),
(12, '2026_12_12_093001_create_attendance_scans_table', 6),
(13, '2026_12_12_120000_create_holidays_table', 7),
(14, '2026_12_14_080000_create_holiday_candidates_table', 8),
(15, '2026_12_14_090000_add_is_active_to_holidays_table', 9),
(16, '2026_12_14_103000_create_id_templates_table', 10),
(17, '2026_12_14_125000_add_morning_out_closes_to_work_schedules_table', 11);

-- --------------------------------------------------------

--
-- Table structure for table `password_reset_tokens`
--

CREATE TABLE `password_reset_tokens` (
  `email` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `token` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `created_at` timestamp NULL DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `personal_access_tokens`
--

CREATE TABLE `personal_access_tokens` (
  `id` bigint UNSIGNED NOT NULL,
  `tokenable_type` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `tokenable_id` bigint UNSIGNED NOT NULL,
  `name` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `token` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `abilities` text COLLATE utf8mb4_unicode_ci,
  `last_used_at` timestamp NULL DEFAULT NULL,
  `expires_at` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `personal_access_tokens`
--

INSERT INTO `personal_access_tokens` (`id`, `tokenable_type`, `tokenable_id`, `name`, `token`, `abilities`, `last_used_at`, `expires_at`, `created_at`, `updated_at`) VALUES
(4, 'App\\Models\\User', 2, 'web', '0532c2c57322467b242bd2eb5929944977a87697cd66a21ffb4709ac2e7aeb10', '[\"*\"]', '2026-12-10 04:22:47', NULL, '2026-12-10 03:08:41', '2026-12-10 04:22:47'),
(9, 'App\\Models\\User', 2, 'web', 'd9640d3fbd3136a6b7b4bf8b3dbb61123e9290ceaca3d235f650ac25f4a98c59', '[\"*\"]', '2026-12-10 05:47:01', NULL, '2026-12-10 05:17:12', '2026-12-10 05:47:01'),
(10, 'App\\Models\\User', 2, 'web', '2ec4ce64f4f7f5cfdace8264edbcaa4b4f7033babb0a35bfa4700a0c5b74d028', '[\"*\"]', '2026-12-10 06:51:00', NULL, '2026-12-10 05:55:07', '2026-12-10 06:51:00'),
(11, 'App\\Models\\User', 2, 'web', '9b2f2d5e757f380506361e328228b60ec15148707a861a5323bf46737baff92e', '[\"*\"]', '2026-12-10 10:00:52', NULL, '2026-12-10 09:29:28', '2026-12-10 10:00:52'),
(21, 'App\\Models\\User', 2, 'web', 'd488fcbf61df80b5f79514368248f2f0a7c64e365b3d4f8c62d7b281aaaea6a6', '[\"*\"]', '2026-12-11 21:45:45', NULL, '2026-12-11 21:45:21', '2026-12-11 21:45:45'),
(22, 'App\\Models\\User', 2, 'web', 'a8b279cc8e5d6a9b511443c2718f161d2d56c2d9acab27cd6e484e3ae5c46c2a', '[\"*\"]', '2026-12-11 22:03:11', NULL, '2026-12-11 21:49:29', '2026-12-11 22:03:11'),
(30, 'App\\Models\\User', 3, 'web', '452f644fff1af4ac77773d37247c39e10d835afbd5e2588d40d8306dff60dc81', '[\"*\"]', '2026-12-13 02:10:40', NULL, '2026-12-13 01:24:39', '2026-12-13 02:10:40'),
(42, 'App\\Models\\User', 2, 'web', '89cbb470c88972e65120061eefc477fcba5f280da931cab1644524473793ed56', '[\"*\"]', '2026-12-13 19:50:00', NULL, '2026-12-13 19:11:10', '2026-12-13 19:50:00'),
(43, 'App\\Models\\User', 2, 'web', '33dc87d5032e8064e8b45bf4c98d3fff46ad81b88b8c18570a9f67c31fb4f44b', '[\"*\"]', NULL, NULL, '2026-12-13 20:00:53', '2026-12-13 20:00:53'),
(48, 'App\\Models\\User', 2, 'web', 'ca419bbd36daf61b264433248c5e2c1500ceb04d52ed903701867875375834b1', '[\"*\"]', '2026-12-14 00:38:13', NULL, '2026-12-14 00:37:27', '2026-12-14 00:38:13'),
(55, 'App\\Models\\User', 2, 'web', 'dc05dc191c94b2d3554a24efdc5c0e4e67b70899e6d7d73d0de92ad8ec6e5112', '[\"*\"]', '2026-12-14 01:33:47', NULL, '2026-12-14 01:26:52', '2026-12-14 01:33:47');

-- --------------------------------------------------------

--
-- Table structure for table `qr_codes`
--

CREATE TABLE `qr_codes` (
  `id` bigint UNSIGNED NOT NULL,
  `intern_profile_id` bigint UNSIGNED NOT NULL,
  `token` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `issued_by` bigint UNSIGNED NOT NULL,
  `issued_at` timestamp NOT NULL,
  `revoked_at` timestamp NULL DEFAULT NULL,
  `revoked_by` bigint UNSIGNED DEFAULT NULL,
  `revoke_reason` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `qr_codes`
--

INSERT INTO `qr_codes` (`id`, `intern_profile_id`, `token`, `issued_by`, `issued_at`, `revoked_at`, `revoked_by`, `revoke_reason`, `created_at`, `updated_at`) VALUES
(1, 1, '774cbf093a520540c4c94b0f637cd0880c7fe928e8ddf281da7aaa00bbce675b', 2, '2026-12-11 16:19:17', NULL, NULL, NULL, '2026-12-12 00:19:17', '2026-12-12 00:19:17'),
(2, 2, 'da4295346ed62378225a8095818ffc9f4ee48bbc69a6715490ff38e291f155ed', 2, '2026-12-11 21:44:37', NULL, NULL, NULL, '2026-12-11 21:44:37', '2026-12-11 21:44:37'),
(3, 3, '6fa05bf05374505c126d32d6fad2d790c154fc92eaf885464dd7af3556d280d6', 2, '2026-12-13 18:24:35', NULL, NULL, NULL, '2026-12-13 18:24:35', '2026-12-13 18:24:35');

-- --------------------------------------------------------

--
-- Table structure for table `sessions`
--

CREATE TABLE `sessions` (
  `id` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `user_id` bigint UNSIGNED DEFAULT NULL,
  `ip_address` varchar(45) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `user_agent` text COLLATE utf8mb4_unicode_ci,
  `payload` longtext COLLATE utf8mb4_unicode_ci NOT NULL,
  `last_activity` int NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `sessions`
--

INSERT INTO `sessions` (`id`, `user_id`, `ip_address`, `user_agent`, `payload`, `last_activity`) VALUES
('YZxOevaXq1byPCuFgTqTmAWjZCj781vIwCJlOTKX', NULL, '127.0.0.1', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36', 'eyJfdG9rZW4iOiI4Ukc2N3BjS1BKd25GYXVNdVQ1TEhSMGdTUUhkSm1uaUNlbEJLQUI0IiwiX3ByZXZpb3VzIjp7InVybCI6Imh0dHA6XC9cLzEyNy4wLjAuMTo4MDAwIiwicm91dGUiOm51bGx9LCJfZmxhc2giOnsib2xkIjpbXSwibmV3IjpbXX19', 1796793295);

-- --------------------------------------------------------

--
-- Table structure for table `users`
--

CREATE TABLE `users` (
  `id` bigint UNSIGNED NOT NULL,
  `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `email` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `email_verified_at` timestamp NULL DEFAULT NULL,
  `password` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `role` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'intern',
  `account_status` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'pending',
  `remember_token` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `users`
--

INSERT INTO `users` (`id`, `name`, `email`, `email_verified_at`, `password`, `role`, `account_status`, `remember_token`, `created_at`, `updated_at`) VALUES
(1, 'Jan Paul Michael Maninang Dela Cera', 'delacerajanpaul08@gmail.com', NULL, '$2y$12$Tnd3M93TsHZ/k7AwnoZKeuFSaCxS1vGLLXCh7GeC8TDNBlghV.ht.', 'intern', 'active', NULL, '2026-12-10 02:00:32', '2026-12-12 00:19:17'),
(2, 'DSWD Administrator', 'dswd-1@gmail.com', NULL, '$2y$12$YUPtdvqIwkUpamEYa7Rfi.U91248nQkwLe9zjB1tuufxUdQ2RmzJm', 'admin', 'active', NULL, '2026-12-10 02:47:31', '2026-12-10 02:47:31'),
(3, 'Jan Paul Michael Maninang Dela Cera', 'bianodelacera@gmail.com', NULL, '$2y$12$5PvXKuPlF9h3oSA/Q40BNu0IkIbznz.KH5P1LCDy7/GvgIZJIWygG', 'intern', 'active', NULL, '2026-12-11 21:44:03', '2026-12-11 21:44:37'),
(4, 'Maricar Tabacon Bahala', 'maricarbahala@gmail.com', NULL, '$2y$12$Zm1fyAv8LQ9u8jmAvpvLhONeyXYQ7.8xWuX/ZXYwqWy4tTIRI7ZpK', 'intern', 'active', NULL, '2026-12-13 18:24:19', '2026-12-13 18:24:35');

-- --------------------------------------------------------

--
-- Table structure for table `work_schedules`
--

CREATE TABLE `work_schedules` (
  `id` bigint UNSIGNED NOT NULL,
  `name` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL,
  `effective_from` date NOT NULL,
  `working_days` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `morning_in_opens` time NOT NULL,
  `morning_in_late_after` time NOT NULL,
  `morning_out_opens` time NOT NULL,
  `morning_out_closes` time NOT NULL DEFAULT '12:20:00',
  `afternoon_in_opens` time NOT NULL,
  `afternoon_in_late_after` time NOT NULL,
  `afternoon_out_opens` time NOT NULL,
  `day_closes` time NOT NULL,
  `grace_minutes` int UNSIGNED NOT NULL DEFAULT '0',
  `required_minutes_per_day` int UNSIGNED NOT NULL,
  `max_minutes_per_day` int UNSIGNED DEFAULT NULL,
  `created_by` bigint UNSIGNED NOT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `work_schedules`
--

INSERT INTO `work_schedules` (`id`, `name`, `effective_from`, `working_days`, `morning_in_opens`, `morning_in_late_after`, `morning_out_opens`, `morning_out_closes`, `afternoon_in_opens`, `afternoon_in_late_after`, `afternoon_out_opens`, `day_closes`, `grace_minutes`, `required_minutes_per_day`, `max_minutes_per_day`, `created_by`, `created_at`, `updated_at`) VALUES
(1, 'Default Compressed Workweek (Example)', '2026-01-01', '1,2,3,4', '07:00:00', '08:00:00', '12:00:00', '12:20:00', '12:55:00', '13:15:00', '18:00:00', '19:00:00', 0, 600, 600, 2, '2026-12-10 06:17:06', '2026-12-13 21:03:25');

--
-- Indexes for dumped tables
--

--
-- Indexes for table `attendance_arrangements`
--
ALTER TABLE `attendance_arrangements`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `attendance_arrangements_intern_profile_id_work_date_unique` (`intern_profile_id`,`work_date`),
  ADD KEY `attendance_arrangements_set_by_foreign` (`set_by`),
  ADD KEY `attendance_arrangements_work_date_index` (`work_date`);

--
-- Indexes for table `attendance_days`
--
ALTER TABLE `attendance_days`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `attendance_days_intern_profile_id_work_date_unique` (`intern_profile_id`,`work_date`),
  ADD KEY `attendance_days_work_schedule_id_foreign` (`work_schedule_id`),
  ADD KEY `attendance_days_work_date_index` (`work_date`),
  ADD KEY `attendance_days_status_index` (`status`);

--
-- Indexes for table `attendance_scans`
--
ALTER TABLE `attendance_scans`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `attendance_scans_unique_original` (`attendance_day_id`,`original_scan_key`),
  ADD KEY `attendance_scans_qr_code_id_foreign` (`qr_code_id`),
  ADD KEY `attendance_scans_recorded_by_foreign` (`recorded_by`),
  ADD KEY `attendance_scans_corrects_scan_id_foreign` (`corrects_scan_id`),
  ADD KEY `attendance_scans_attendance_day_id_scan_type_index` (`attendance_day_id`,`scan_type`),
  ADD KEY `attendance_scans_recorded_at_index` (`recorded_at`);

--
-- Indexes for table `audit_logs`
--
ALTER TABLE `audit_logs`
  ADD PRIMARY KEY (`id`),
  ADD KEY `audit_logs_user_id_foreign` (`user_id`),
  ADD KEY `audit_logs_subject_type_subject_id_index` (`subject_type`,`subject_id`),
  ADD KEY `audit_logs_action_index` (`action`),
  ADD KEY `audit_logs_created_at_index` (`created_at`);

--
-- Indexes for table `cache`
--
ALTER TABLE `cache`
  ADD PRIMARY KEY (`key`),
  ADD KEY `cache_expiration_index` (`expiration`);

--
-- Indexes for table `cache_locks`
--
ALTER TABLE `cache_locks`
  ADD PRIMARY KEY (`key`),
  ADD KEY `cache_locks_expiration_index` (`expiration`);

--
-- Indexes for table `failed_jobs`
--
ALTER TABLE `failed_jobs`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `failed_jobs_uuid_unique` (`uuid`),
  ADD KEY `failed_jobs_connection_queue_failed_at_index` (`connection`,`queue`,`failed_at`);

--
-- Indexes for table `holidays`
--
ALTER TABLE `holidays`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `holidays_holiday_date_name_unique` (`holiday_date`,`name`),
  ADD KEY `holidays_created_by_foreign` (`created_by`),
  ADD KEY `holidays_holiday_date_index` (`holiday_date`),
  ADD KEY `holidays_is_active_index` (`is_active`);

--
-- Indexes for table `holiday_candidates`
--
ALTER TABLE `holiday_candidates`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `holiday_candidates_holiday_date_name_source_unique` (`holiday_date`,`name`,`source`),
  ADD KEY `holiday_candidates_reviewed_by_foreign` (`reviewed_by`),
  ADD KEY `holiday_candidates_holiday_id_foreign` (`holiday_id`),
  ADD KEY `holiday_candidates_holiday_date_index` (`holiday_date`),
  ADD KEY `holiday_candidates_status_index` (`status`);

--
-- Indexes for table `id_templates`
--
ALTER TABLE `id_templates`
  ADD PRIMARY KEY (`id`),
  ADD KEY `id_templates_updated_by_foreign` (`updated_by`),
  ADD KEY `id_templates_is_active_index` (`is_active`);

--
-- Indexes for table `intern_profiles`
--
ALTER TABLE `intern_profiles`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `intern_profiles_user_id_unique` (`user_id`),
  ADD UNIQUE KEY `intern_profiles_intern_code_unique` (`intern_code`),
  ADD KEY `intern_profiles_approved_by_foreign` (`approved_by`),
  ADD KEY `intern_profiles_ojt_status_index` (`ojt_status`);

--
-- Indexes for table `jobs`
--
ALTER TABLE `jobs`
  ADD PRIMARY KEY (`id`),
  ADD KEY `jobs_queue_index` (`queue`);

--
-- Indexes for table `job_batches`
--
ALTER TABLE `job_batches`
  ADD PRIMARY KEY (`id`);

--
-- Indexes for table `migrations`
--
ALTER TABLE `migrations`
  ADD PRIMARY KEY (`id`);

--
-- Indexes for table `password_reset_tokens`
--
ALTER TABLE `password_reset_tokens`
  ADD PRIMARY KEY (`email`);

--
-- Indexes for table `personal_access_tokens`
--
ALTER TABLE `personal_access_tokens`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `personal_access_tokens_token_unique` (`token`),
  ADD KEY `personal_access_tokens_tokenable_type_tokenable_id_index` (`tokenable_type`,`tokenable_id`),
  ADD KEY `personal_access_tokens_expires_at_index` (`expires_at`);

--
-- Indexes for table `qr_codes`
--
ALTER TABLE `qr_codes`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `qr_codes_token_unique` (`token`),
  ADD KEY `qr_codes_issued_by_foreign` (`issued_by`),
  ADD KEY `qr_codes_revoked_by_foreign` (`revoked_by`),
  ADD KEY `qr_codes_intern_profile_id_revoked_at_index` (`intern_profile_id`,`revoked_at`);

--
-- Indexes for table `sessions`
--
ALTER TABLE `sessions`
  ADD PRIMARY KEY (`id`),
  ADD KEY `sessions_user_id_index` (`user_id`),
  ADD KEY `sessions_last_activity_index` (`last_activity`);

--
-- Indexes for table `users`
--
ALTER TABLE `users`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `users_email_unique` (`email`),
  ADD KEY `users_account_status_index` (`account_status`);

--
-- Indexes for table `work_schedules`
--
ALTER TABLE `work_schedules`
  ADD PRIMARY KEY (`id`),
  ADD KEY `work_schedules_created_by_foreign` (`created_by`),
  ADD KEY `work_schedules_effective_from_index` (`effective_from`);

--
-- AUTO_INCREMENT for dumped tables
--

--
-- AUTO_INCREMENT for table `attendance_arrangements`
--
ALTER TABLE `attendance_arrangements`
  MODIFY `id` bigint UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `attendance_days`
--
ALTER TABLE `attendance_days`
  MODIFY `id` bigint UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=3;

--
-- AUTO_INCREMENT for table `attendance_scans`
--
ALTER TABLE `attendance_scans`
  MODIFY `id` bigint UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=6;

--
-- AUTO_INCREMENT for table `audit_logs`
--
ALTER TABLE `audit_logs`
  MODIFY `id` bigint UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=43;

--
-- AUTO_INCREMENT for table `failed_jobs`
--
ALTER TABLE `failed_jobs`
  MODIFY `id` bigint UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `holidays`
--
ALTER TABLE `holidays`
  MODIFY `id` bigint UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=12;

--
-- AUTO_INCREMENT for table `holiday_candidates`
--
ALTER TABLE `holiday_candidates`
  MODIFY `id` bigint UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=19;

--
-- AUTO_INCREMENT for table `id_templates`
--
ALTER TABLE `id_templates`
  MODIFY `id` bigint UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=2;

--
-- AUTO_INCREMENT for table `intern_profiles`
--
ALTER TABLE `intern_profiles`
  MODIFY `id` bigint UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=4;

--
-- AUTO_INCREMENT for table `jobs`
--
ALTER TABLE `jobs`
  MODIFY `id` bigint UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `migrations`
--
ALTER TABLE `migrations`
  MODIFY `id` int UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=18;

--
-- AUTO_INCREMENT for table `personal_access_tokens`
--
ALTER TABLE `personal_access_tokens`
  MODIFY `id` bigint UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=56;

--
-- AUTO_INCREMENT for table `qr_codes`
--
ALTER TABLE `qr_codes`
  MODIFY `id` bigint UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=4;

--
-- AUTO_INCREMENT for table `users`
--
ALTER TABLE `users`
  MODIFY `id` bigint UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=5;

--
-- AUTO_INCREMENT for table `work_schedules`
--
ALTER TABLE `work_schedules`
  MODIFY `id` bigint UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=2;

--
-- Constraints for dumped tables
--

--
-- Constraints for table `attendance_arrangements`
--
ALTER TABLE `attendance_arrangements`
  ADD CONSTRAINT `attendance_arrangements_intern_profile_id_foreign` FOREIGN KEY (`intern_profile_id`) REFERENCES `intern_profiles` (`id`) ON DELETE RESTRICT,
  ADD CONSTRAINT `attendance_arrangements_set_by_foreign` FOREIGN KEY (`set_by`) REFERENCES `users` (`id`) ON DELETE RESTRICT;

--
-- Constraints for table `attendance_days`
--
ALTER TABLE `attendance_days`
  ADD CONSTRAINT `attendance_days_intern_profile_id_foreign` FOREIGN KEY (`intern_profile_id`) REFERENCES `intern_profiles` (`id`) ON DELETE RESTRICT,
  ADD CONSTRAINT `attendance_days_work_schedule_id_foreign` FOREIGN KEY (`work_schedule_id`) REFERENCES `work_schedules` (`id`) ON DELETE RESTRICT;

--
-- Constraints for table `attendance_scans`
--
ALTER TABLE `attendance_scans`
  ADD CONSTRAINT `attendance_scans_attendance_day_id_foreign` FOREIGN KEY (`attendance_day_id`) REFERENCES `attendance_days` (`id`) ON DELETE RESTRICT,
  ADD CONSTRAINT `attendance_scans_corrects_scan_id_foreign` FOREIGN KEY (`corrects_scan_id`) REFERENCES `attendance_scans` (`id`) ON DELETE RESTRICT,
  ADD CONSTRAINT `attendance_scans_qr_code_id_foreign` FOREIGN KEY (`qr_code_id`) REFERENCES `qr_codes` (`id`) ON DELETE RESTRICT,
  ADD CONSTRAINT `attendance_scans_recorded_by_foreign` FOREIGN KEY (`recorded_by`) REFERENCES `users` (`id`) ON DELETE RESTRICT;

--
-- Constraints for table `audit_logs`
--
ALTER TABLE `audit_logs`
  ADD CONSTRAINT `audit_logs_user_id_foreign` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT;

--
-- Constraints for table `holidays`
--
ALTER TABLE `holidays`
  ADD CONSTRAINT `holidays_created_by_foreign` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE RESTRICT;

--
-- Constraints for table `holiday_candidates`
--
ALTER TABLE `holiday_candidates`
  ADD CONSTRAINT `holiday_candidates_holiday_id_foreign` FOREIGN KEY (`holiday_id`) REFERENCES `holidays` (`id`) ON DELETE SET NULL,
  ADD CONSTRAINT `holiday_candidates_reviewed_by_foreign` FOREIGN KEY (`reviewed_by`) REFERENCES `users` (`id`) ON DELETE RESTRICT;

--
-- Constraints for table `id_templates`
--
ALTER TABLE `id_templates`
  ADD CONSTRAINT `id_templates_updated_by_foreign` FOREIGN KEY (`updated_by`) REFERENCES `users` (`id`) ON DELETE SET NULL;

--
-- Constraints for table `intern_profiles`
--
ALTER TABLE `intern_profiles`
  ADD CONSTRAINT `intern_profiles_approved_by_foreign` FOREIGN KEY (`approved_by`) REFERENCES `users` (`id`) ON DELETE RESTRICT,
  ADD CONSTRAINT `intern_profiles_user_id_foreign` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT;

--
-- Constraints for table `qr_codes`
--
ALTER TABLE `qr_codes`
  ADD CONSTRAINT `qr_codes_intern_profile_id_foreign` FOREIGN KEY (`intern_profile_id`) REFERENCES `intern_profiles` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `qr_codes_issued_by_foreign` FOREIGN KEY (`issued_by`) REFERENCES `users` (`id`) ON DELETE RESTRICT,
  ADD CONSTRAINT `qr_codes_revoked_by_foreign` FOREIGN KEY (`revoked_by`) REFERENCES `users` (`id`) ON DELETE SET NULL;

--
-- Constraints for table `work_schedules`
--
ALTER TABLE `work_schedules`
  ADD CONSTRAINT `work_schedules_created_by_foreign` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE RESTRICT;
COMMIT;

/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
