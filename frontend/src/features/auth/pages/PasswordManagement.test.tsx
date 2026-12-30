import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/app/providers/AuthProvider";
import { QueryProvider } from "@/app/providers/QueryProvider";
import { appRoutes } from "@/app/router";
import { clearAuthToken, setAuthToken } from "@/lib/api/client";
import type { User } from "@/types/auth";

function renderAppAt(initialPath: string) {
  const memoryRouter = createMemoryRouter(appRoutes, {
    initialEntries: [initialPath],
  });

  return render(
    <QueryProvider>
      <AuthProvider>
        <RouterProvider router={memoryRouter} />
      </AuthProvider>
    </QueryProvider>,
  );
}

describe("Password recovery and forced change flows", () => {
  beforeEach(() => {
    clearAuthToken();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    clearAuthToken();
  });

  it("submits forgot-password request and shows admin coordination confirmation", async () => {
    const user = userEvent.setup();

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          message:
            "If an active intern account matches that email, the administrator has been notified. Please coordinate with the admin to receive your temporary password.",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    renderAppAt("/login");

    await user.click(screen.getByRole("link", { name: /forgot password\?/i }));
    expect(
      await screen.findByRole("heading", { name: "Request Password Reset" }),
    ).toBeInTheDocument();

    await user.type(
      screen.getByLabelText(/email address/i),
      "intern@example.com",
    );
    await user.click(
      screen.getByRole("button", { name: /notify administrator/i }),
    );

    expect(await screen.findByText(/request submitted/i)).toBeInTheDocument();
    expect(
      screen.getByText(/coordinate with the admin/i),
    ).toBeInTheDocument();
  });

  it("redirects intern with temporary password to /change-password and unlocks portal after update", async () => {
    const user = userEvent.setup();

    const forcedIntern: User = {
      id: 9,
      name: "Ana Reyes",
      email: "ana@example.com",
      role: "intern",
      account_status: "active",
      must_change_password: true,
      created_at: "2026-12-09T08:00:00+08:00",
    };

    const updatedIntern: User = {
      ...forcedIntern,
      must_change_password: false,
    };

    let currentUserState: User = forcedIntern;

    setAuthToken("temp-token");
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/auth/me")) {
        return new Response(JSON.stringify({ data: currentUserState }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.endsWith("/auth/change-password") && init?.method === "POST") {
        currentUserState = updatedIntern;
        return new Response(
          JSON.stringify({
            message: "Password updated successfully.",
            user: updatedIntern,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/intern/me/dashboard")) {
        return new Response(
          JSON.stringify({
            data: {
              intern: {
                id: 9,
                intern_code: "OJT-2026-0009",
                full_name: "Ana Reyes",
                school: "Xavier University",
                course: "BSIT",
                start_date: "2026-12-01",
                expected_end_date: null,
                ojt_status: "ongoing",
                completed_at: null,
              },
              progress: {
                required_minutes: 28800,
                completed_minutes: 0,
                remaining_minutes: 28800,
                required_hours: 480,
                completed_hours: 0,
                remaining_hours: 480,
                progress_percent: 0,
                ojt_status: "ongoing",
                completed_at: null,
              },
              today: {
                work_date: "2026-12-12",
                arrangement: "full_day",
                status: "absent",
                display_status: "not_started",
                rendered_minutes: 0,
                rendered_hours: 0,
                credited_minutes: 0,
                credited_hours: 0,
                is_holiday: false,
                holiday_name: null,
                holiday_type: null,
                counts_toward_hours: true,
                morning_in: null,
                morning_out: null,
                afternoon_in: null,
                afternoon_out: null,
              },
              recent_records: [],
              recent_activity: [],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ message: "Not found" }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    });

    // Attempting to visit /intern directly redirects to /change-password.
    renderAppAt("/intern");

    expect(
      await screen.findByRole("heading", { name: "Set a New Password" }),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText(/^temporary password$/i), "TempPass1234");
    await user.type(screen.getByLabelText(/^new password$/i), "MyNewStrongPass99");
    await user.type(
      screen.getByLabelText(/^confirm new password$/i),
      "MyNewStrongPass99",
    );
    await user.click(
      screen.getByRole("button", { name: /update password/i }),
    );

    expect(await screen.findByText("Password updated")).toBeInTheDocument();
    expect(document.querySelector(".animate-scan-check-draw")).toBeTruthy();

    await waitFor(
      () => {
        expect(
          screen.getByRole("heading", { name: "My OJT Dashboard" }),
        ).toBeInTheDocument();
      },
      { timeout: 2500 },
    );
  });

  it("allows admin to reset an intern password and displays one-time temporary password", async () => {
    const user = userEvent.setup();

    const adminUser: User = {
      id: 1,
      name: "DSWD Admin",
      email: "admin@dswd.gov.ph",
      role: "admin",
      account_status: "active",
      must_change_password: false,
      created_at: "2026-12-01T08:00:00+08:00",
    };

    const internUser: User = {
      id: 5,
      name: "Pedro Penduko",
      email: "pedro@example.com",
      role: "intern",
      account_status: "active",
      must_change_password: false,
      created_at: "2026-12-02T08:00:00+08:00",
      intern_profile: {
        id: 5,
        intern_code: "OJT-2026-0005",
        last_name: "Penduko",
        first_name: "Pedro",
        middle_name: null,
        school: "USTP",
        course: "BSCS",
        office_id: 1,
        office: { id: 1, name: "Administrative Division", is_active: true },
        section_unit: null,
        contact_number: null,
        photo_url: null,
        required_minutes: 28800,
        required_hours: 480,
        completed_minutes: 0,
        completed_hours: 0,
        remaining_minutes: 28800,
        remaining_hours: 480,
        progress_percent: 0,
        start_date: "2026-12-02",
        expected_end_date: null,
        ojt_status: "ongoing",
        completed_at: null,
        approved_at: "2026-12-02T09:00:00+08:00",
        rejection_reason: null,
      },
    };

    setAuthToken("admin-token");
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/auth/me")) {
        return new Response(JSON.stringify({ data: adminUser }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.endsWith("/admin/interns/5")) {
        return new Response(JSON.stringify({ data: internUser }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.endsWith("/admin/offices")) {
        return new Response(JSON.stringify({ data: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/admin/notifications")) {
        return new Response(JSON.stringify({ unread_count: 0, data: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (
        url.endsWith("/admin/interns/5/reset-password") &&
        init?.method === "POST"
      ) {
        return new Response(
          JSON.stringify({
            message:
              "Intern password has been reset. Share the temporary password securely with the intern.",
            temporary_password: "AbCdEf234567",
            user: { ...internUser, must_change_password: true },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ message: "Not found" }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    });

    renderAppAt("/admin/interns/5");

    const resetBtn = await screen.findByRole("button", {
      name: /reset password/i,
    });
    await user.click(resetBtn);

    expect(
      await screen.findByRole("heading", { name: "Reset Intern Password" }),
    ).toBeInTheDocument();

    const dialog = screen.getByRole("dialog");
    await user.type(
      within(dialog).getByLabelText(/reason for reset/i),
      "Intern requested reset in person.",
    );
    await user.click(
      within(dialog).getByRole("button", { name: /^reset password$/i }),
    );

    expect(
      await screen.findByRole("heading", { name: "Temporary Password Issued" }),
    ).toBeInTheDocument();
    expect(screen.getByText("AbCdEf234567")).toBeInTheDocument();
  });
});
