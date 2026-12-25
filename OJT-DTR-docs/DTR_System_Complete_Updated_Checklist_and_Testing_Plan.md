# DTR System -- Complete Feedback, Update Checklist, Role Assignments, and Testing Plan

**Project:** Department of Social Welfare and Development (DSWD) On-the-Job Training (OJT) Daily Time Record (DTR) System\
**Document Type:** System Enhancement Checklist and User Acceptance
Testing Plan\
**Basis:** Feedback gathered during the system presentation\
**Purpose:** To organize DSWD OJT DTR system improvements by responsible role,
define expected system behavior, and test normal attendance, edge cases,
and possible attempts to bypass attendance rules.

> **Important:** This document contains proposed requirements. Confirm
> the institution's official attendance schedule, grace periods, lunch
> rules, overtime rules, privacy requirements, and approval workflow
> before implementation.

---

# 1. Roles and Responsibilities

Tasks are separated by the role responsible for performing, approving,
or verifying them. A role may coordinate with another role where a task
crosses system boundaries.

---

Role Main Responsibility

---

**System Administrator / DSWD Configure attendance policies,
Admin** manage intern records, monitor
attendance, review photos and
flagged records, approve
corrections, and view reports.

**Intern** Use their own QR code to record
attendance, review their own DTR,
and submit explanations or
correction requests when permitted.

**Scanner Operator / Authorized Keep the scanning station
Staff** operational, monitor scanner
readiness, and report technical
issues.

**System / Automated Process** Validate attendance sequence, apply
server timestamps, capture and link
photos, calculate attendance,
refresh the scanner safely, and
maintain audit logs.

**Developer / Technical Team** Implement the changes, secure the
application and API, maintain the
database, and resolve defects.

**Tester / QA Team** Execute test cases, record actual
results, report defects, and retest
fixes.

**DSWD OJT Supervisor / Project Owner** Review and approve policy-related
changes, maintenance schedules, and
final acceptance.

---

# 2. System Functionality and Time Configuration

## 2.1 System / Automated Process

<!--
- [x] **Minimum lunch break gap** (finished)
  - Enforce a minimum interval of 2 minutes between a valid lunch
    time-out and lunch time-in.
  - Example: lunch-out at 12:00 PM and lunch-in at 12:01 PM must be
    rejected; lunch-in at 12:02 PM may be accepted.
  - Validate the interval on the server, not only in the browser.
  - Do not accept a client-submitted timestamp as proof of the scan
    time.
- [x] **After-lunch time gap** (finished)
  - Apply the approved 2--3-minute gap rule after lunch as defined
    by the DSWD OJT Supervisor.
  - Clarify the exact pair of attendance events to which this rule
    applies before development.
  - Ensure the rule does not conflict with the official lunch
    schedule or create unintended deductions.
- [x] **Actual timestamp display** (finished)
  - Display the actual timestamp saved for the attendance
    transaction.
  - Example: if the server records 11:58 AM, display 11:58 AM, not
    12:00 PM.
  - Keep the existing working-hour, late, and undertime calculation
    rules unless a separate approved change request modifies them.
  - Keep the actual recorded timestamp separate from any rounded or
    policy-adjusted value used for calculations.
- [x] **Server time** (finished)
  - Generate attendance timestamps on the server.
  - Use the configured Philippine timezone: `Asia/Manila`.
  - Do not trust the device clock, browser clock, or a timestamp
    sent by the client.
  - Store timestamps consistently (preferably in UTC in the
    database) and display them in Philippine Time.
  - Record the server timestamp for every successful attendance
    transaction.
- [x] **Date format** (finished)
  - Use one date format throughout the system.
  - Recommended readable format: `Friday, 18 December 2026`.
  - Recommended compact format: `18 December 2026`.
  - Use one agreed format consistently in the admin dashboard,
    intern dashboard, DTR, reports, attendance history, and photo
    records.
  - Ensure dates sort by actual date values, not by formatted text.
- [x] **Time format** (finished)
  - Use one consistent time format throughout the system.
  - Recommended display: `10:30 AM` (12-hour format with AM/PM).
  - Distinguish 12:00 AM (midnight) from 12:00 PM (noon).
  - Apply the same format to attendance tables, DTRs, reports, photo
    timestamps, and notifications.
- [x] **Text capitalization and labels** (finished)
  - Standardize capitalization, spelling, labels, button text, table
    headers, and status names across all modules.
  - Use consistent wording for Morning Time-In, Morning Time-Out,
    Afternoon Time-In, and Afternoon Time-Out.
  - Use consistent status and remark abbreviations.
-->

## 2.2 Developer / Technical Team (finished)

<!--
- [x] Implement server-side validation for all attendance rules. (finished)
- [x] Ensure duplicate submissions and simultaneous requests cannot
      create duplicate attendance records. (finished)
- [x] Separate actual timestamps from calculated attendance values. (finished)
- [x] Ensure a failed request does not display a success message
      unless the server has saved the record. (finished)
- [x] Add appropriate error messages for invalid attendance sequences. (finished)
- [x] Add audit logging for administrative changes and corrections. (finished)
-->

## 2.3 DSWD OJT Supervisor / Project Owner

<!--
- [x] Approve the minimum lunch gap and clarify how the 2--3-minute
      after-lunch gap should work. (finished — approved uniform 2-minute
      gap for Morning Time-Out → Afternoon Time-In and In → Out before
      scheduled out window; labels standardized to Morning/Afternoon
      Time-In/Out)
- [x] Approve the official date and time display formats. (finished —
      approved `18 December 2026`, `Friday, 18 December 2026`, and
      `10:30 AM` in `Asia/Manila`)
-->

- [ ] Confirm the official attendance schedule and rules for early
      arrival, lateness, undertime, overtime, holidays, and approved
      leave.

# 3. Scanner Availability and Scheduled Browser Refresh

## 3.1 System / Automated Process

<!--
- [x] **Permanent scanner availability** (finished)
  - Remove the scanner's unnecessary expiration or duration limit.
  - Keep the scanner page available during approved operating hours
    without requiring QR scanner regeneration.
  - Maintain the existing authentication and authorization controls.
  - Permanent availability must not mean that an unauthorized person
    can access the scanner.
-->

<!--
- [x] **Scheduled scanner refresh** (finished — implemented via `scripts/restart-browser.ps1` + Windows Task Scheduler at 10:00 AM & 2:00 PM using a dedicated Brave profile `C:\dswd-scanner-profile`, localhost reachability check, and secret coded `/scanner/{code}` URL)
  - Schedule a scanner-page refresh at:
    - 10:00 AM -- morning maintenance refresh.
    - 2:00 PM -- afternoon maintenance refresh.
  - Treat these as proposed times, subject to approval by the DSWD
    Head.
  - Use a controlled page reload or scanner reinitialization rather
    than closing the entire browser.
  - Reinitialize the camera/scanner and return to the ready-to-scan
    screen automatically.
  - Do not clear, reset, or delete saved attendance records.
  - Do not interrupt an attendance transaction that is still being
    processed.
  - If a transaction is in progress, postpone the refresh until it
    completes.
  - Show a brief maintenance or refreshing message when appropriate.
  - If the refresh fails, show the scanner's connection/readiness
    status and provide a safe recovery process.
-->

## 3.2 Scanner Operator / Authorized Staff

- [ ] Keep the scanning device powered, connected, and positioned
      correctly during operating hours.
- [ ] Check that the camera permission is enabled.
- [ ] Verify that the scanner returns to the ready state after
      scheduled refreshes.
- [ ] Report repeated crashes, camera failures, network interruptions,
      or slow scanning.
- [ ] Do not manually alter system time to address scanner problems.

## 3.3 DSWD OJT Supervisor / Project Owner

- [ ] Approve the 10:00 AM and 2:00 PM maintenance times.
- [ ] Confirm that these periods are genuinely non-busy periods.
- [ ] Approve the fallback procedure if the scanner cannot recover
      automatically.

# 4. Security and Attendance Verification

## 4.1 System / Automated Process (finished)

<!--
- [x] **Photo capture during Time-In and Time-Out** (finished — 5-second countdown with full-face view, auto-compressed JPEG capture stored 1-to-1 in `attendance_scan_photos` on private `local` disk `storage/app/private/scan-photos/` with missing-photo fallback)
  - Capture an image during each successful attendance transaction,
    according to the approved privacy and consent policy.
  - Link the image to the exact attendance transaction.
  - Save the transaction type, intern account/ID, server timestamp,
    and image reference together.
  - Clearly identify whether photo capture succeeded or failed.
  - Do not label a transaction as photo-verified if no valid image
    was saved.
- [x] **Buddy-punching prevention** (finished — visual verification & optional identity-review flag/note without auto-altering attendance status)
  - Address QR-code sharing, where an intern sends their QR code to
    a friend to scan.
  - Capture the person present at the scanner for administrator
    review.
  - Flag suspicious or reported identity mismatches for review.
  - Do not automatically declare an intern guilty based only on a
    photo or automated flag.
- [x] **Photo record security** (finished — private `storage/app/private/scan-photos/` disk + Admin-only authenticated stream with `X-Content-Type-Options: nosniff`, `401`/`403` for interns/outsiders)
  - Store images securely.
  - Restrict access to authorized administrators and staff.
  - Prevent interns from browsing other interns' photos.
  - Apply an approved retention period and deletion policy.
  - Protect image URLs and downloads from unauthorized access.
- [x] **Admin photo details** (finished — Admin Attendance `Scan Photos` tab + `ScanPhotoModal` + `InternDailyViewDialog` `[View Photo]` with filters by intern name/ID, date, session, and photo status)
  - Display the captured image with:
    - Intern name
    - Intern ID number
    - Attendance type
    - Actual server timestamp
    - Date
    - Verification status, where applicable
  - Allow authorized administrators to review past images.
  - Provide filters for intern, ID number, date, and attendance
  type.
-->
  <!--
- [x] **Additional anti-manipulation controls** (finished)
  - Validate QR identity and attendance sequence on the server.
  - Prevent replayed requests and duplicate transactions.
  - Apply rate limits to repeated invalid scans.
  - Protect API endpoints against unauthorized direct requests.
  - Use geofencing only if it is an approved and technically
    reliable requirement.
  - Treat photo capture as evidence of the person at the scanner at
    that moment, not proof of continuous campus presence.
  - If stronger verification is required, consider an approved
    liveness check or supervised identity review. Ordinary photo
    capture alone cannot guarantee that an image is live.
    -->

## 4.2 Intern

<!--
- [x] Submit an explanation or correction request when an attendance
      record is incorrect, following the approved process. (finished)
-->

- [ ] Use only the intern's own assigned QR code.
- [ ] Present themselves at the authorized scanner for each attendance
      transaction.
- [ ] Follow the displayed instructions and wait for server
      confirmation.

## 4.3 System Administrator / DSWD OJT DTR Administrator

- [ ] Review flagged identity mismatches and suspicious attendance
      attempts.
- [ ] Compare the photo, intern details, transaction type, and
      timestamp.
- [ ] Document the investigation outcome and any approved action.
- [ ] Restrict photo access to authorized personnel.
- [ ] Avoid treating an automated flag as a final disciplinary
      finding.

# 5. Intern Dashboard and DTR

## 5.1 Developer / Technical Team

<!--
- [x] **Remove intern print function** (finished)
  - Remove the print function from the intern interface, as
    requested.
  - Ensure that the intern role cannot access the print action
    through a hidden button or direct route.
- [x] **DTR remarks** (finished)
  - Add a remarks column to the DTR.
  - Use approved abbreviations consistently.

  Remark Meaning

  ***

  U Undertime
  L Late
  A Absent
  M Missing Time Record
  P Present
  - Confirm whether multiple remarks may appear on one date.
  - Ensure remarks are generated from approved rules and can be
    reviewed by authorized administrators.
- [x] **Attendance record display** (finished)
  - Show Morning Time-In, Morning Time-Out, Afternoon Time-In, and
    Afternoon Time-Out.
  - Display the actual recorded timestamps.
  - Clearly identify missing or incomplete attendance records.
-->

- [x] **Intern ID number** (finished — returned in `/api/v1/intern/me/dtr` and displayed in the Intern DTR identity bar)
  - Display the intern's ID number on the DTR.
  - Ensure that the ID is linked to the correct intern account.

## 5.2 Intern

<!--
- [x] View only their own attendance history and DTR. (finished)
- [x] Do not access another intern's DTR or attendance photos. (finished)
- [x] Submit a correction request or explanation when allowed. (finished)
-->

- [ ] Check their own remarks and attendance status.

# 6. Admin Dashboard and Attendance Management

## 6.1 System Administrator / DSWD OJT DTR Administrator (finished)

<!--
- [x] **Attendance progress indicator** (finished — `InternService::getProgressSummary` + `InternsPage` progress strip showing Today's Completed DTR & OJT Completed `X / Y Interns` from unique records)
  - Display completed DTRs or attendance records against the total
    number of interns.
  - Example: `200 / 500 Interns`.
  - Define exactly what counts as completed (for example, all
    required daily attendance events recorded and validated).
  - Distinguish completed, incomplete, absent, and pending records.
  - Calculate totals from valid unique records, not page views or
    repeated scans.
- [x] **Attendance photo records** (finished — Admin Attendance `Scan Photos` tab + `ScanPhotoModal` + `InternDailyViewDialog` `[View Photo]`)
  - View the captured photo with its intern details, attendance
    type, and timestamp.
  - Filter by intern, ID, date, and attendance type.
  - Restrict viewing to authorized roles.
- [x] **Logbook data integration** (finished — `POST /api/v1/admin/attendance/import-logbook` + `ImportLogbookDialog` CSV dry-run preview & import tagged as `Manual` without overwriting live QR scans, audit-logged)
  - Encode or import existing physical logbook attendance data.
  - Preserve the source date and recorded time.
  - Identify manually encoded/imported entries where possible.
  - Prevent imported records from being mistaken for live QR scans.
  - Verify imported data against the physical logbook.
- [x] **DTR remarks management** (finished)
  - Review late, undertime, absent, and missing-record remarks.
  - Review requests for corrections.
  - Record the reason, administrator, date, and before/after values
    for approved corrections.
- [x] **Audit trail** (finished)
  - Keep a history of attendance edits, corrections, approvals, and
    administrative actions.
  - Do not silently overwrite original attendance data.
  - Record who made a change, when it was made, and why.
-->

## 6.2 DSWD OJT Supervisor / Project Owner

- [ ] Review attendance summaries and exceptions.
- [ ] Approve corrections or policy exceptions where required.
- [ ] Review unresolved suspicious records and recurring system
      issues.

# 7. Sorting, Pagination, and Table Display

## 7.1 Developer / Technical Team (finished)

<!--
- [x] Add a Show Entries dropdown to tables throughout the system. (finished — `DataTable` & `InternDtrPage` default `Show entries: 5, 10, 25, 50, 100`)
- [x] Provide options: 5, 10, 25, 50, and 100 records per page. (finished)
- [x] Add Previous, Next, and page-number controls. (finished)
- [x] Add ascending and descending sorting for relevant columns. (finished — `AttendancePage`, `AuditLogsPage`, `ConfirmedHoliday`, `OfficesPage`, `InternsPage`, `RegistrationsPage`, `SchedulesPage`, `InternDtrPage`)
- [x] Ensure sorting uses the underlying date/time values, not formatted display strings. (finished — ISO `work_date`/`created_at`/`recorded_at` + server-side `sort_by`/`sort_dir` on admin attendance)
- [x] Keep pagination and sorting consistent across all applicable admin and intern tables. (finished)
- [x] Ensure filters remain applied when changing pages, where appropriate. (finished)
-->

## 7.2 System Administrator / DSWD OJT DTR Administrator and Intern

- [ ] Use the available page-size options to reduce excessive
      scrolling.
- [ ] Sort records using the available columns.
- [ ] Confirm that the displayed record count matches the selected
      filters.

# 8. Expanded Use Case Testing and Validation

## Testing Instructions

For every test case, record:

1.  Test Case ID
2.  Role performing the action
3.  Preconditions and test data
4.  Scenario / action
5.  Expected result
6.  Actual result
7.  Status: Not Tested, Passed, Failed, or For Revision
8.  Remarks / defect reference

**Note on Test Case IDs:** Test case numbering in this addendum starts at `TC-47` (continuing from earlier core functional test cases `TC-1`–`TC-46`). Existing IDs are preserved as-is to maintain cross-references with automated Pest/Vitest test suites and codebase comments.

**Sample test schedule for the scenarios below:**

Attendance Event Sample Scheduled Time

---

Morning Time-In 8:00 AM
Morning Time-Out 12:00 PM
Afternoon Time-In 1:00 PM
Afternoon Time-Out 5:00 PM

These times are test data only. Replace them with the official schedule
when executing acceptance tests. The exact rules for early arrival,
grace periods, lateness, undertime, overtime, and lunch must be approved
by the DSWD OJT Supervisor.

## A. Morning Time-In Scenarios (finished)

<!--
---

ID Role Scenario / Action Expected Result

---

TC-47 (finished) Intern Scan at 7:30 AM. Record actual
server time;
apply the
approved
early-arrival
calculation rule.

TC-48 (finished) Intern Scan at 7:59 AM. Record 7:59 AM
accurately.

TC-49 (finished) Intern Scan exactly at Record the
8:00 AM. correct on-time
attendance.

TC-50 (finished) Intern Scan at 8:01 AM. Record actual
time and apply
the approved late
rule.

TC-51 (finished) Intern Scan at 8:30 AM. Record actual
time and
calculate
lateness
correctly.

TC-52 (finished) Intern Scan at 9:00 AM. Record 9:00 AM;
do not treat it
as an 8:00 AM
arrival.

TC-53 (finished) Intern Scan a second Reject duplicate
morning Time-In Time-In and
after a preserve the
successful one. original record.

TC-54 (finished) Intern / System Use another Capture the
intern's QR code. person at the
scanner,
associate the
scan with the QR
account, and flag
it for review if
suspicious.

TC-55 (finished — early scans accepted & credited at morning_in_opens; scans after day_closes return invalid_time) Intern Attempt to scan Apply the
before the configured
permitted early-scan policy
attendance and give a clear
window. response.

TC-56 (finished — morning-absent at/after lunch start records afternoon_in with warning & admin flag) Intern / System Attempt morning Reject or flag
Time-In after the the
lunch period has out-of-sequence
started. transaction; do
not silently
create a normal
record.

---
-->

## B. Morning Time-Out Scenarios (finished)

<!--
---

ID Role Scenario / Action Expected Result

---

TC-57 (finished) Intern Scan lunch-out at Record actual time and
11:30 AM. apply the approved early
lunch-out rule.

TC-58 (finished) Intern Scan lunch-out at Record 11:59 AM accurately.
11:59 AM.

TC-59 (finished) Intern Scan lunch-out Accept if it follows the
exactly at 12:00 approved schedule.
PM.

TC-60 (finished — actual time recorded, credited capped at morning_out_opens; late-out tagging disabled per policy) Intern Scan lunch-out at Record actual time and flag
12:30 PM. late lunch-out if the
policy requires it.

TC-61 (finished) Intern Attempt a second Reject
lunch-out without duplicate/out-of-sequence
lunch-in. lunch-out.

TC-62 (finished) Intern Attempt lunch-out Reject or flag the invalid
without morning attendance sequence.
Time-In.

TC-63 (finished) Intern Attempt lunch-out Reject the invalid sequence
after already and flag it for review.
recording  
 afternoon  
 Time-In.

TC-64 (finished) Intern Attempt lunch-out Apply schedule validation
at an unusually and flag the unusual
early time. transaction where
appropriate.

---
-->

## C. Afternoon Time-In Scenarios (finished)

<!--
---

ID Role Scenario / Action Expected Result

---

TC-65 (finished) Intern Lunch-out at Reject because
12:00 PM; the 2-minute
lunch-in at 12:01 minimum gap is
PM. not satisfied.

TC-66 (finished) Intern Lunch-out at Accept if the
12:00 PM; approved rule
lunch-in at 12:02 allows the
PM. minimum gap.

TC-67 (finished) Intern Lunch-out at Accept if the
12:00 PM; approved rule
lunch-in at 12:03 allows it.
PM.

TC-68 (finished) Intern Scan lunch-in at Record actual
12:30 PM. time and
calculate
according to
approved rules.

TC-69 (finished) Intern Scan lunch-in at Record the actual
1:00 PM. lunch-in time.

TC-70 (finished) Intern Scan lunch-in at Record actual
1:30 PM. time and apply
the approved
late-return rule.

TC-71 (finished) Intern Scan lunch-in Reject invalid
without a attendance
previous sequence.
lunch-out.

TC-72 (finished) Intern Scan lunch-in Accept only one
multiple times. valid lunch-in;
reject
duplicates.

TC-73 (finished) Intern / System Change device Use server time;
clock before device clock must
lunch-in. not change the
official
timestamp.

TC-74 (finished) Intern / System Use another Capture the
person's QR code person at the
for lunch-in. scanner and flag
for administrator
verification
where suspicious.

---
-->

## D. Afternoon Time-Out Scenarios

---

ID Role Scenario / Action Expected Result

---

TC-75 (finished) Intern Scan at 4:00 PM. Record actual
time and
calculate
undertime
according to
policy.

TC-76 (finished) Intern Scan at 4:30 PM. Record actual
time and
calculate
undertime
according to
policy.

TC-77 (finished) Intern Scan at 4:59 PM. Record 4:59 PM
accurately.

TC-78 (finished) Intern Scan exactly at Record the
5:00 PM. correct scheduled
Time-Out.

TC-79 Intern Scan at 5:30 PM. Record actual
time; apply
overtime only if
approved.

TC-80 Intern Scan at 6:00 PM. Record actual
time; do not
automatically
count overtime
without approval.

TC-81 (finished) Intern Attempt another Reject duplicate
Time-Out after Time-Out.
completing the  
 day.

TC-82 (finished) Intern Attempt afternoon Reject or flag
Time-Out without incomplete
afternoon attendance
Time-In. sequence.

TC-83 (finished) Intern Attempt Time-Out Reject or flag
before lunch-in. invalid sequence.

TC-84 (finished) Intern Attempt to record Do not backdate;
yesterday's require the
Time-Out as a new approved
scan today. correction
process.

---

## E. Suspicious Attendance and Possible System Abuse

---

ID Role Scenario / Action Expected Result

---

TC-85 (finished) Intern / System Intern sends a QR Capture the
screenshot to a person at the
friend. scanner and make
the record
available for
admin review.

TC-86 (finished) Intern / System Friend scans the Save the
intern's QR code. transaction
evidence and flag
a possible
identity
mismatch; do not
automatically
decide
misconduct.

TC-87 (finished) Intern / System Use another Record the QR
intern's QR account identity
code/account. and photo
evidence; flag
for review.

TC-88 (finished) Intern / System Reuse a saved QR Validate the QR
screenshot. identity and
attendance
sequence; capture
a new image for
the new scan.

TC-89 (finished) Intern / System Change phone Server timestamp
date/time before remains
scanning. authoritative.

TC-90 (finished) Intern / System Change device Display and store
timezone. attendance using
the configured
server timezone.

TC-91 (finished) Intern / System Replay an old Reject replayed
attendance or duplicate
request. transaction
request.

TC-92 Intern Refresh the page Prevent duplicate
during a scan. or incomplete
records; show
success only
after server
confirmation.

TC-93 Intern Disconnect the Do not show a
internet after confirmed success
submitting a unless the server
scan. saved the
transaction; show
a clear
pending/error
state.

TC-94 (finished) Intern / System Modify displayed Server ignores
values using client-side
browser developer changes to
tools. protected
attendance
fields.

TC-95 (finished) Intern Change a URL or Deny unauthorized
record ID to access.
access another  
 intern's DTR.

TC-96 (finished) Intern Attempt to edit Deny intern
or delete a saved access to
attendance protected edits
record. and preserve the
original record.

TC-97 (finished) Intern Scan from a Apply the same
different device. identity, QR,
sequence, and
server-side
rules.

TC-98 Intern / System Scan outside the Apply the
authorized configured
location, if location rule and
geofencing is record the result
enabled. for review.

TC-99 (finished) Intern / System Repeatedly submit Apply rate
invalid scans. limiting and log
suspicious
attempts.

TC-100 (finished) Intern / System Submit two Process only one
attendance valid transaction
requests and prevent
simultaneously. duplicates.

---

## F. Incomplete Attendance and Missing Records (finished)

<!--
---

ID Role Scenario / Action Expected Result

---

TC-101 (finished) System Morning Time-In Mark the day's
exists but attendance as
lunch-out is incomplete.
missing.

TC-102 (finished) System Lunch-out exists Flag missing
but lunch-in is lunch-in.
missing.

TC-103 (finished) System Lunch-in exists Flag missing
but afternoon Time-Out.
Time-Out is  
 missing.

TC-104 (finished) System No attendance Apply the
records exist for approved absence
the day. rule; do not
assume absence
before the
attendance
day/process is
finalized.

TC-105 (finished) System Only one Flag incomplete
attendance event DTR.
exists for the  
 day.

TC-106 (finished) Admin Review an intern Show all affected
with multiple dates and missing
incomplete days. events.

TC-107 (finished) Intern Submit a request Create a pending
to correct a correction
missing time request for
record. authorized
review.

TC-108 (finished) Admin Correct an Preserve original
attendance value, corrected
record. value, reason,
administrator,
and timestamp in
the audit log.

TC-109 (finished) Intern Submit the same Detect or prevent
correction duplicate
request twice. requests.

TC-110 (finished) Intern Submit a Request the
correction required
request without information
required before
explanation. submission.

---
-->

## G. Special Attendance Situations

---

ID Role Scenario / Action Expected Result

---

TC-111 (finished) System Intern arrives late Record late arrival
but completes the and actual Time-Out
shift. separately.

TC-112 (finished) System Intern arrives early Calculate attendance
but leaves early. using actual records
and approved rules.

TC-113 (finished) System Intern takes an Record actual lunch
extended lunch break. duration and apply
approved policy.

TC-114 (finished) System Intern misses Flag missing
lunch-in but records lunch-in; do not
afternoon Time-Out. fabricate a record.

TC-115 (finished) Admin Review a report that Do not infer
an intern left campus continuous presence
during working hours. from Time-In/Time-Out
alone; follow
approved verification
procedure.

TC-116 (finished) Admin Intern has approved Reflect the approved
leave or excuse. status and retain
approval evidence.

TC-117 System Intern has a Apply the assigned
different approved schedule, not the
schedule. default schedule.

TC-118 (finished) System Intern is assigned on Apply the configured
a holiday/non-working holiday/special-day
day. policy.

TC-119 Admin / System Intern has approved Record actual
overtime. Time-Out and apply
approved overtime
rules.

TC-120 (finished) Admin Intern has an Display corrected
approved attendance record and retain
correction. audit history.

---

## H. Browser Restart and Scanner Maintenance

---

ID Role Scenario / Action Expected Result

---

TC-121 (finished) System Scanner reaches Refresh during the
10:00 AM. approved maintenance
window, if safe.

TC-122 (finished) System Scanner reaches Refresh during the
2:00 PM. approved maintenance
window, if safe.

TC-123 (finished — off-peak 10 AM / 2 PM OS restart) System Attendance Postpone refresh
transaction is until transaction
processing at completes.
refresh time.

TC-124 (finished) System Scanner refresh Reopen/reinitialize
completes. scanner
automatically.

TC-125 (finished — skips restart if localhost unreachable) Scanner Operator Scanner loses Show connection
connection after status and provide
refresh. safe recovery.

TC-126 (finished) System Scanner refreshes Do not affect saved
while admin attendance records or
dashboard is admin session.
open.

TC-127 (finished) Scanner Operator Manually refresh Scanner returns to
the scanner page. ready state without
QR regeneration.

TC-128 Tester Keep scanner open Scanner remains
for several functional without
hours. unacceptable
performance
degradation.

---

## I. Date, Time, and Calculation Validation

---

ID Role Scenario / Action Expected Result

---

TC-129 (finished) Intern / System Scan at 11:58 AM. Display exactly
11:58 AM.

TC-130 (finished) System Record attendance Save the correct
near midnight. date and
timestamp.

TC-131 (finished) Admin / Intern View the same Show the same
record on official date and
different time.
devices.

TC-132 Admin Change a display Do not alter the
preference, if original saved
configurable. timestamp.

TC-133 (finished) Admin View an Photo record and
attendance photo. DTR transaction
timestamp match.

TC-134 System Record attendance Display the
on the last day correct month and
of a month. year.

TC-135 System Record attendance Handle the year
on December 31. transition
correctly.

TC-136 (finished) Admin Sort records Sort
across different chronologically
months. using actual date
values.

TC-137 System Record a Correctly
transaction at distinguish
12:00 AM. midnight.

TC-138 System Record a Correctly
transaction at distinguish noon.
12:00 PM.

---

## J. Admin Monitoring and Audit Trail (finished)

<!--
---

ID Role Scenario / Action Expected Result

---

TC-139 (finished) Admin Open an intern's Display complete
attendance attendance
record. history.

TC-140 (finished) Admin Review a Display
suspicious associated
attendance photo. intern, date,
time, and
attendance type.

TC-141 (finished) Admin Review repeated Display recorded
failed scans. attempts and
relevant details.

TC-142 (finished) Admin Correct an Record
attendance administrator
record. identity and
correction
reason.

TC-143 (finished) Admin Attempt to delete Restrict
an attendance unauthorized
transaction. deletion and
preserve audit
history.

TC-144 (finished) Admin Filter attendance Display records
by date. within the
selected date
range.

TC-145 (finished) Admin Check completed Show accurate
DTR totals. completed and
incomplete counts
based on the
defined rule.

TC-146 (finished) Admin Compare logbook Make differences
and digital DTR. identifiable for
review.

TC-147 (finished) Admin Review records Ensure photos and
from multiple attendance
interns. records are
linked to the
correct intern.

---
-->

## K. Additional Wise-Intern Loophole Testing

These scenarios test attempts to make attendance appear complete without
following the attendance process. They should be used for authorized
defensive testing only.

---

ID Role Possible Loophole / Expected Result
Action

---

TC-148 Intern / Admin Intern scans in, Time-In is
then leaves campus recorded, but the
immediately. system does not
claim it proves
continuous
presence. Any
further monitoring
must follow
approved policy.

TC-149 (finished) Intern / System Friend scans both Capture evidence
morning and at each scan and
afternoon using the flag for
intern's QR. administrator
review.

TC-150 (finished) Intern / System Use a printed QR Apply the same
code. account validation
and photo
verification as
any other QR
presentation.

TC-151 (finished) Intern / System Reuse a QR image Enforce attendance
for repeated scans. sequence and
duplicate
prevention;
capture a new
image for each
accepted
transaction.

TC-152 (finished) Intern / System Open the scanner in Server-side
two browser tabs. validation
prevents duplicate
or conflicting
transactions.

TC-153 Intern Close the browser Show success only
immediately after if the server has
scanning. saved the
attendance
transaction.

TC-154 (finished) Intern / System Change Server-generated
browser-displayed timestamp remains
time using authoritative.
developer tools.

TC-155 Intern / System Attempt to scan Apply configured
from an geofence rules, if
unauthorized enabled, and log
location. the result.

TC-156 (finished) Intern / Admin Present a photo or Do not claim
replayed image to ordinary photo
the camera. capture proves
liveness; use
approved liveness
checks or admin
verification if
required.

TC-157 (finished) Intern / System Refresh repeatedly Calculate progress
to influence from unique valid
attendance totals. records only.

TC-158 (finished) Intern / System Scan using another Preserve account
person's identity and photo
account/QR. evidence; flag for
review.

TC-159 (finished) Intern / System Attempt to create Require server
records through authentication,
direct API authorization, and
requests. full validation.

TC-160 (finished) Intern / System Submit an earlier Ignore
timestamp in the client-supplied
request. time and use
trusted server
time.

---

## L. Additional Boundary, Recovery, and Concurrency Tests

---

ID Role Scenario / Action Expected Result

---

TC-161 (finished) Intern / System Scan at exactly Accept or reject
the minimum according to the
allowed gap documented
boundary. inclusive/exclusive
rule; behavior must
be consistent.

TC-162 (finished) Intern / System Scan just before Reject and show the
the minimum gap remaining wait time,
expires. if appropriate.

TC-163 (finished) Intern / System Two devices Only one valid
submit the same transaction is saved.
intern's scan at  
 nearly the same  
 time.

TC-164 System Server receives a A retry must not
request but the create a second
browser times out attendance record;
before receiving show the saved
the response. transaction status.

TC-165 System Database is Do not falsely
temporarily confirm attendance;
unavailable log the failure and
during a scan. provide a safe retry
procedure.

TC-166 (finished) System Camera permission Show a clear error
is denied. and follow the
approved exception
procedure.

TC-167 (finished) System Camera is already Show a clear
in use by another camera-unavailable
application. message; do not
create a
photo-verified
record.

TC-168 (finished) System Captured photo Apply the approved
upload fails but policy for incomplete
attendance photo evidence;
request reaches clearly flag the
server. record.

TC-169 (finished) Admin Attempt to view a Deny access and log
photo without the unauthorized
permission. attempt where
appropriate.

TC-170 (finished — skips restart if localhost unreachable) System Scanner refresh Recover safely
occurs during a without duplicate or
network lost confirmed
interruption. transactions.

TC-171 (finished) System Attendance Assign the correct
request arrives date based on the
at a date authoritative server
boundary near timestamp and
midnight. configured
attendance-day
policy.

TC-172 (finished) Admin / System Intern's assigned Apply the correct
schedule changes. effective schedule
and preserve
historical schedule
context for past
records.

TC-173 (finished) Admin Two Prevent silent
administrators overwrites; require
attempt to conflict handling and
correct the same retain audit history.
record.

TC-174 (finished) Admin Admin enters an Reject the correction
invalid or require an
correction (for authorized exception
example, Time-Out with a recorded
before Time-In). reason.

TC-175 (finished) System A valid record is Detect possible
imported from the duplicate and require
logbook and a QR reconciliation
scan already instead of silently
exists for the double-counting.
same event.

TC-176 (finished) System Intern has an Apply the approved
approved leave, status and do not
holiday, or incorrectly flag an
non-working day. ordinary absence.

TC-177 System Intern has a Correctly associate
schedule crossing events with the
midnight, if assigned shift/work
supported. date.

TC-178 (finished) Admin Admin exports or Report reflects the
views a report approved current
after a record and preserves
correction. correction history.

TC-179 (finished) System Server time Raise a technical
service is alert; do not
unavailable or silently use an
server clock is untrusted device
out of sync. timestamp.

TC-180 Tester Run the same Previously passing
valid and invalid attendance rules
scenarios after a continue to work
software update. (regression test).

---

# 9. Testing Priority

---

Priority Area Reason

---

**Critical** QR sharing and buddy Helps detect attendance
punching recorded by another
person.

**Critical** Server time validation Prevents device-clock
manipulation.

**Critical** Duplicate and invalid Protects attendance
scans data integrity.

**Critical** Attendance sequence Prevents invalid or
validation incomplete event
sequences.

**Critical** Authorization and API Prevents unauthorized
security record access or
changes.

**High** Actual timestamp and Ensures accurate
DTR calculations records and
calculations.

**High** Photo capture and admin Supports identity
monitoring review.

**High** Missing records and Maintains reliable DTR
corrections records.

**High** Concurrency and Prevents duplicate/lost
recovery records during
failures.

**Medium** Browser refresh and Maintains scanner
scanner recovery availability.

**Medium** Pagination, sorting, Improves usability and
and formatting readability.

---

# 10. Test Case Execution Record

Use this template for each test case. The tester should enter the actual
result after executing the test; do not mark a test as Passed based only
on the expected result.

Field Details

---

Test Case ID  
 Responsible Role  
 Tester  
 Test Date  
 Preconditions / Test Data  
 Scenario / Action  
 Expected Result  
 Actual Result  
 Status Not Tested / Passed / Failed / For Revision
Defect / Issue Reference  
 Remarks

# 11. Documentation and Change Requests

## Developer / Technical Team

- [ ] Update functional requirements based on approved changes.
- [ ] Update database design and API documentation where needed.
- [ ] Update user interface and role-permission documentation.
- [ ] Update use cases and test cases.
- [ ] Document scanner refresh behavior and recovery.
- [ ] Document photo storage, access control, and retention.
- [ ] Document server timezone and date/time formatting.
- [ ] Fix defects and record the changes made.

## Tester / QA Team

- [ ] Execute the approved test cases.
- [ ] Record actual results and evidence.
- [ ] Report failed tests with steps to reproduce.
- [ ] Retest fixed defects.
- [ ] Perform regression testing.
- [ ] Prepare a final testing summary.

## System Administrator / DSWD OJT DTR Administrator

- [ ] Verify intern records and ID numbers.
- [ ] Verify imported logbook records.
- [ ] Review DTR remarks and attendance calculations.
- [ ] Review photo records and access permissions.
- [ ] Verify attendance progress totals.
- [ ] Confirm admin correction and audit-trail workflows.

## DSWD OJT Supervisor / Project Owner

- [ ] Review and approve the requested changes.
- [ ] Confirm official attendance policies and schedule rules.
- [ ] Approve the scanner maintenance times.
- [ ] Approve photo verification, access, privacy, and retention
      procedures.
- [ ] Review test results and unresolved issues.
- [ ] Provide final acceptance before deployment.

# 12. Final Acceptance Checklist

<!--
- [x] Server time is used for attendance transactions. (finished)
- [x] Actual timestamps display correctly. (finished)
- [x] Lunch gap and attendance sequence rules work as approved. (finished)
- [x] Duplicate and replayed attendance requests are prevented. (finished)
- [x] Interns can only access their own DTR. (finished)
- [x] Photo evidence is linked to the correct transaction and
      protected. (finished)
- [x] Admin can review flagged attendance records. (finished)
- [x] Attendance progress is calculated accurately. (finished)
- [x] Logbook data is reconciled and identifiable. (finished)
-->

- [ ] All approved changes have been implemented.
- [x] DTR remarks and ID numbers display correctly. (finished)
- [ ] Scanner remains available and scheduled refresh recovers safely.
- [x] Tables support consistent sorting and pagination. (finished)
- [ ] All critical and high-priority tests pass.
- [ ] Failed tests have documented fixes and successful retests.
- [ ] DSWD OJT Supervisor / Project Owner has approved final deployment.

---

# 13. Important Implementation and Policy Notes

1.  **Actual Time vs. Calculated Time:** Display the actual timestamp
    exactly as recorded. Keep existing working-hour, lateness, and
    undertime calculations unchanged unless a separate change is
    approved.

2.  **Lunch Gap:** The minimum 2-minute gap is a validation rule between
    the specified attendance events. Confirm whether the 2--3-minute
    after-lunch gap is a separate rule or the same rule before
    implementation.

3.  **Scanner Refresh:** The 10:00 AM and 2:00 PM refreshes must not
    interrupt an active transaction, erase records, or require QR
    regeneration.

4.  **Server Time:** Use trusted server time and the `Asia/Manila`
    timezone. The device's local clock must not determine the official
    attendance timestamp.

5.  **Photo Verification:** A photo proves only what was captured at the
    scan moment. It does not prove continuous presence. Use secure
    storage, limited access, a retention policy, and an approved review
    process.

6.  **Fair Review:** Suspicious records should be flagged for authorized
    review, not automatically treated as proven misconduct. Provide a
    documented process for interns to explain or dispute an incorrect
    record.

7.  **Change Approval:** Attendance calculations, official schedules,
    grace periods, overtime, leave, and disciplinary consequences must
    follow the institution's approved policies.

**Final Objective:** Improve the accuracy, security, reliability, and
usability of the DTR System while ensuring that attendance records are
properly monitored, verified, calculated, and auditable.

## Additional Feature: Intern DTR Time-In / Time-Out Correction Request

### Feature Overview

Interns may submit a correction request when they notice that their recorded DTR time-in or time-out is incorrect, incomplete, or missing. Submitting a request does **not** automatically change the DTR record. The intern must personally visit the DSWD Admin Office and present the request for verification and approval. Only an authorized administrator may edit the official DTR entry.

### Assigned Responsibilities

| Responsible Role           | Tasks                                                                                                                                                                                                                                                                                                                                                      |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Intern                     | Review personal DTR records; submit a correction request; select the affected date and record (time-in or time-out); enter the requested correct time and reason; submit the request; visit the Admin Office for verification and approval; monitor the request status.                                                                                    |
| DSWD OJT DTR Administrator | View pending correction requests; verify the intern's identity and supporting explanation or evidence; discuss/confirm the requested correction with the intern in person; approve or reject the request; if approved, manually update the official DTR record; record the original value, corrected value, reason, approver, and date/time of the change. |
| System / Automated Process | Save the request without changing the official DTR; assign a unique request reference; track status and timestamps; notify or display the decision to the intern; retain a complete audit trail.                                                                                                                                                           |
| Tester / QA Team           | Verify request submission, status changes, approval/rejection, record updates, audit history, and access restrictions.                                                                                                                                                                                                                                     |
| Developer / Technical Team | Implement the request workflow, role permissions, validation, status tracking, and audit logging.                                                                                                                                                                                                                                                          |

### Suggested Request Workflow

1. The intern opens their personal DTR page and selects **Request DTR Correction**.
2. The intern selects the affected date and record type: **Time-In** or **Time-Out**.
3. The system displays the currently recorded time, if available.
4. The intern enters the requested correct time and provides a reason for the correction. Supporting evidence may be attached if the system supports uploads or if the administrator requires it.
5. The intern reviews and submits the request.
6. The system creates a request with the status **Pending – For In-Person Verification**. The official DTR remains unchanged.
7. The intern visits the DSWD Admin Office and informs the administrator of the submitted request. The intern may show the request reference number.
8. The administrator checks the request against available records and verifies the details with the intern.
9. The administrator chooses one of the following:
   - **Approve:** The administrator manually corrects the official time-in or time-out record.
   - **Reject:** The administrator records a reason for rejection. The official DTR remains unchanged.
   - **Return for Clarification:** The administrator asks the intern to provide more information. The request remains unresolved until the intern responds.
10. After approval, the system saves the corrected DTR value and an audit entry showing the original value, new value, reason, administrator, and approval date/time.
11. The intern can view the final request status and the updated DTR record.

### Request Statuses

| Status                               | Meaning                                                                                     |
| ------------------------------------ | ------------------------------------------------------------------------------------------- |
| Draft                                | The intern has started but has not submitted the request.                                   |
| Pending – For In-Person Verification | Submitted; the intern must visit the Admin Office.                                          |
| Under Admin Review                   | The administrator is checking the request.                                                  |
| Returned for Clarification           | More information is needed from the intern.                                                 |
| Approved – DTR Updated               | The administrator approved the request and updated the official DTR.                        |
| Rejected                             | The administrator declined the request; the official DTR was not changed.                   |
| Cancelled                            | The intern cancelled the request before a decision, if cancellation is permitted by policy. |

### Functional Requirements and Rules

- Interns may create requests only for their own DTR records.
- The request must identify the date, record type (time-in or time-out), currently recorded value (if any), requested value, and reason.
- The system must not modify the official DTR when a request is created, submitted, returned, or rejected.
- Only an authorized DSWD OJT DTR Administrator may approve a request and perform the official correction.
- Approval must be based on in-person verification at the Admin Office, according to the organization's procedure.
- The administrator must be able to see the intern's original entry and requested correction before deciding.
- The administrator must enter a decision and, when rejecting or returning a request, provide a reason.
- Once approved, the system must preserve the original value in the audit history rather than silently overwriting it.
- The system must record who made the change and when it was made, using the server's official timestamp and configured timezone.
- The intern may view request status and the final corrected DTR entry but must not directly edit the official record.
- Duplicate or overlapping pending requests for the same date and time-record type should be prevented or clearly flagged.
- The system should prevent unauthorized users from viewing or acting on another intern's requests.
- Any correction must follow the DSWD OJT attendance policy; the feature must not be used to fabricate attendance or bypass verification.

### Suggested Data to Store

| Field               | Description                                                |
| ------------------- | ---------------------------------------------------------- |
| Request ID          | Unique correction request reference.                       |
| Intern ID           | Intern who owns the DTR record.                            |
| DTR Record ID       | The attendance record being corrected, if one exists.      |
| Attendance Date     | Date of the affected attendance.                           |
| Record Type         | Time-In or Time-Out.                                       |
| Original Time       | Existing recorded value; may be blank for a missing entry. |
| Requested Time      | Time the intern is asking the administrator to enter.      |
| Reason              | Intern's explanation for the correction.                   |
| Supporting Evidence | Optional file or evidence reference, if enabled.           |
| Status              | Current request workflow status.                           |
| Admin Decision      | Approve, reject, or return for clarification.              |
| Admin Remarks       | Administrator's explanation or verification notes.         |
| Reviewed By         | Administrator account that handled the request.            |
| Reviewed At         | Server-generated date and time of the decision.            |
| Updated DTR Record  | Reference to the corrected official DTR entry.             |

### Additional Use-Case Tests (finished)

<!--
| Test ID | Scenario                                                                             | Expected Result                                                                                                                  | Responsible Role       |
| ------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| TC-181 (finished) | Intern opens the correction request page.                                            | Intern can access the request feature for their own DTR only.                                                                    | Intern / Tester        |
| TC-182 (finished) | Intern submits a time-in correction request with all required fields.                | Request is saved with a unique reference (`CR-YYYY-NNNN`) and Pending – For In-Person Verification status. Official DTR remains unchanged. | Intern / System        |
| TC-183 (finished) | Intern submits a time-out correction request.                                        | Request is saved correctly and linked to the selected date and DTR record.                                                       | Intern / System        |
| TC-184 (finished) | Intern submits a request without selecting a date or record type.                    | System blocks submission and identifies the missing required fields.                                                             | Intern / Tester        |
| TC-185 (finished) | Intern submits a request without a reason.                                           | System requires a reason before submission.                                                                                      | Intern / Tester        |
| TC-186 (finished) | Intern attempts to request a correction for another intern's DTR.                    | System denies access and does not expose or modify the other intern's record.                                                    | Intern / Tester        |
| TC-187 (finished) | Intern submits a request and checks the official DTR immediately.                    | Original DTR value remains unchanged while the request is pending.                                                               | Intern / System        |
| TC-188 (finished) | Intern visits the Admin Office and provides the request reference.                   | Administrator can locate the correct pending request (search by `CR-YYYY-NNNN`, name, or Intern ID).                             | Intern / Administrator |
| TC-189 (finished) | Administrator approves a verified time-in correction.                                | Administrator updates the official time-in; request becomes Approved – DTR Updated; original and corrected values are audited.   | Administrator / System |
| TC-190 (finished) | Administrator approves a verified time-out correction.                               | Administrator updates the official time-out; request becomes Approved – DTR Updated; original and corrected values are audited.  | Administrator / System |
| TC-191 (finished) | Administrator rejects a request and enters a reason.                                 | Request becomes Rejected; official DTR remains unchanged; rejection reason is visible to the intern.                             | Administrator / System |
| TC-192 (finished) | Administrator tries to reject a request without entering a reason.                   | System requires a rejection reason before saving the decision.                                                                   | Administrator / Tester |
| TC-193 (N/A) | Administrator returns a request for clarification.                                   | Skipped per policy — Approve / Reject only.                                                                                      | Administrator / System |
| TC-194 (N/A) | Intern responds to a returned request.                                               | Skipped per policy — Approve / Reject only.                                                                                      | Intern / System        |
| TC-195 (finished) | Intern submits a duplicate pending request for the same date and record type.        | System blocks the duplicate or warns the intern and links to the existing pending request.                                       | Intern / System        |
| TC-196 (finished) | Unauthorized staff account attempts to approve a request.                            | System denies the action. Only authorized administrators can approve and update DTR records.                                     | Tester / System        |
| TC-197 (finished) | Administrator edits a DTR record without an approved correction request.             | System follows the configured admin-edit policy and records the reason and audit details for any permitted manual edit.          | Administrator / System |
| TC-198 (finished) | Administrator approves a request for a date with no existing time-in/time-out value. | System creates or fills the missing value only after approval and records the prior value as blank/missing in the audit history. | Administrator / System |
| TC-199 (finished) | Intern views a completed approved request.                                           | Intern sees the approved status and corrected DTR value but has no direct edit control.                                          | Intern / Tester        |
| TC-200 (finished) | Administrator views the correction request history.                                  | System displays request details, decisions, timestamps, and the administrator responsible.                                       | Administrator / Tester |
| TC-201 (finished) | Audit history is checked after a correction.                                         | Audit log contains intern, affected date, field changed, old value, new value, reason, approver, and server timestamp.           | Tester / Administrator |
| TC-202 (finished) | User attempts to alter request status through a direct URL or API call.              | System rejects unauthorized status changes and preserves the valid workflow.                                                     | Tester / Developer     |
| TC-203 (finished) | Two administrators attempt to process the same pending request.                      | System prevents conflicting decisions or detects that the request has already been processed (`lockForUpdate()`).                | Administrator / System |
| TC-204 (finished) | Intern cancels a request that has not yet been reviewed, if cancellation is allowed. | Request is marked Cancelled (kept in history + audit logged) and the official DTR remains unchanged.                             | Intern / System        |
-->

### Acceptance Criteria for DTR Correction Requests

<!--
- [x] Intern can submit a time-in or time-out correction request for their own record. (finished — Add Missing, Change Time, Remove/Void via DTR slot click or Request Correction button, plus self-cancel while pending)
- [x] The request requires an attendance date, record type, requested time (when Add/Change), and reason. (finished)
- [x] A submitted request does not automatically change the official DTR. (finished)
- [x] Only an authorized administrator can approve and apply the correction. (finished)
- [x] The corrected record displays the approved time. (finished)
- [x] The original value and all correction details remain available in the audit history. (finished)
- [x] Interns cannot edit official DTR records directly or change another intern's records. (finished)
- [x] The intern can track the request status and view the final outcome. (finished)
-->

<!--
- [x] The intern is instructed to visit the DSWD Admin Office for in-person verification. (finished — `Pending – For In-Person Verification` status label + `CR-YYYY-NNNN` reference number)
- [x] The administrator can approve or reject a request. (finished — Return for Clarification skipped per policy)
- [x] Rejection decisions include administrator remarks. (finished)
-->
