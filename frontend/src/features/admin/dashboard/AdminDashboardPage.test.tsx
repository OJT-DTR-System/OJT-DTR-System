import { render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/app/providers/AuthProvider";
import { QueryProvider } from "@/app/providers/QueryProvider";
import { appRoutes } from "@/app/router";
import { clearAuthToken, setAuthToken } from "@/lib/api/client";
import type { User } from "@/types/auth";
import type { AdminDashboardData } from "@/types/dashboard";

const adminUser: User = {
  id: 1,
  name: "DSWD Admin",
  email: "admin@dswd.gov.ph",
  role: "admin",
  account_status: "active",
  created_at: "2026-12-01T08:00:00+08:00",
};

const pendingApplicant: User = {
  id: 14,
  name: "Maria Clara",
  email: "maria@example.com",
  role: "intern",
  account_status: "pending",
  created_at: "2026-12-09T09:00:00+08:00",
  intern_profile: {
    id: 104,
    intern_code: null,
    last_name: "Clara",
    first_name: "Maria",
    middle_name: null,
    school: "University of San Carlos",
    course: "BS Information Technology",
    contact_number: null,
    required_minutes: 30000,
    required_hours: 500,
    start_date: "2026-12-15",
    expected_end_date: null,
    ojt_status: "ongoing",
    completed_at: null,
    approved_at: null,
    rejection_reason: null,
  },
};

const dashboardPayload: AdminDashboardData = {
  summary: {
    total_interns: 12,
    pending_approvals: 3,
    approved_interns: 11,
    ongoing_interns: 9,
    completed_interns: 3,
  },
  today: {
    date: "2026-12-17",
    is_working_day: true,
    is_holiday: false,
    holiday_name: null,
    present: 6,
    late: 2,
    incomplete: 1,
    absent: 0,
  },
  hours: {
    total_rendered_minutes: 25200,
    total_rendered_hours: 420,
    total_required_minutes: 36000,
    total_required_hours: 600,
    overall_progress_percent: 70,
    ojt_progress: [],
  },
  calendar: {
    month: "2026-12",
    days: [],
    holidays: [],
  },
  upcoming_holidays: [
    {
      id: 1,
      holiday_date: "2026-12-25",
      name: "Christmas Day",
      type: "regular",
      type_label: "Regular Holiday",
      attendance_required: false,
      counts_toward_hours: false,
      is_active: true,
      notes: null,
      created_at: "2026-12-01T08:00:00+08:00",
      updated_at: "2026-12-01T08:00:00+08:00",
    },
  ],
  recent_activity: [
    {
      id: 50,
      user_id: 1,
      actor: { id: 1, name: "DSWD Admin", email: "admin@dswd.gov.ph" },
      action: "intern.approved",
      subject_type: "App\\Models\\User",
      subject_id: 22,
      old_values: null,
      new_values: { account_status: "active" },
      reason: "Verified endorsement letter",
      ip_address: "127.0.0.1",
      created_at: "2026-12-17T08:30:00+08:00",
    },
  ],
  recent_records: [],
  pending_registrations: [pendingApplicant],
  scanner_status: {
    status: "active",
    created_at: "2026-12-17T07:00:00+08:00",
    expires_at: "2026-12-17T23:59:59+08:00",
    last_used_at: "2026-12-17T08:05:00+08:00",
    created_by_name: "DSWD Admin",
  },
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("AdminDashboardPage", () => {
  beforeEach(() => {
    clearAuthToken();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    clearAuthToken();
  });

  it("renders clean summary cards, recent activity, pending queue, and upcoming holidays", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url =
        typeof input === "string"
          ? input
          : input instanceof Request
            ? input.url
            : String(input);

      if (url.endsWith("/api/v1/auth/me")) {
        return jsonResponse({ data: adminUser });
      }
      if (url.includes("/api/v1/admin/dashboard")) {
        return jsonResponse({ data: dashboardPayload });
      }
      return jsonResponse({ message: "Not found" }, 404);
    });

    setAuthToken("admin-token");
    const router = createMemoryRouter(appRoutes, {
      initialEntries: ["/admin"],
    });

    render(
      <QueryProvider>
        <AuthProvider>
          <RouterProvider router={router} />
        </AuthProvider>
      </QueryProvider>,
    );

    expect(
      await screen.findByRole("heading", { name: "Hi DSWD Admin" }),
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(
        screen.getByRole("link", { name: /Total Interns.*12/ }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("link", { name: /Pending Approvals.*3/ }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("link", { name: /Approved Interns.*11/ }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("link", { name: /Ongoing Interns.*9/ }),
      ).toBeInTheDocument();
      expect(screen.getByText("Intern Approved")).toBeInTheDocument();
      expect(screen.getByText("Clara, Maria")).toBeInTheDocument();
      expect(screen.getByText("Christmas Day")).toBeInTheDocument();

      expect(screen.queryByText("Today's Attendance")).not.toBeInTheDocument();
      expect(
        screen.queryByText("OJT Progress Overview"),
      ).not.toBeInTheDocument();
      expect(screen.queryByText("Attendance Calendar")).not.toBeInTheDocument();
      expect(
        screen.queryByText("Recent Attendance Records"),
      ).not.toBeInTheDocument();
    });
  });
});
