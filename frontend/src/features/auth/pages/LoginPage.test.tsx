import { render, screen, waitFor } from "@testing-library/react";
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

describe("Auth pages and route guards", () => {
  beforeEach(() => {
    clearAuthToken();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    clearAuthToken();
  });

  it("validates required login fields before calling API", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    renderAppAt("/login");

    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(await screen.findByText("Email is required.")).toBeInTheDocument();
    expect(screen.getByText("Password is required.")).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("shakes only invalid fields on submit when email is filled and password is empty", async () => {
    const user = userEvent.setup();

    renderAppAt("/login");

    const emailInput = screen.getByLabelText(/email address/i);
    const passwordInput = screen.getByLabelText(/^password$/i);
    const passwordGroup = passwordInput.closest("[data-shake-group]");

    await user.type(emailInput, "intern@example.com");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(
      await screen.findByText("Password is required."),
    ).toBeInTheDocument();
    expect(emailInput).toHaveAttribute("aria-invalid", "false");
    expect(passwordInput).toHaveAttribute("aria-invalid", "true");

    await waitFor(() => {
      expect(passwordGroup).toHaveClass("animate-field-shake");
    });
    expect(emailInput).not.toHaveClass("animate-field-shake");
  });

  it("navigates to pending approval page when backend returns 403 pending", async () => {
    const user = userEvent.setup();

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          message: "Your registration is pending administrator approval.",
          account_status: "pending",
        }),
        { status: 403, headers: { "Content-Type": "application/json" } },
      ),
    );

    renderAppAt("/login");

    await user.type(
      screen.getByLabelText(/email address/i),
      "pending@example.com",
    );
    await user.type(screen.getByLabelText(/^password$/i), "secret1234");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(
      await screen.findByRole("heading", {
        name: "Your registration is pending approval.",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("pending@example.com")).toBeInTheDocument();
  });

  it("redirects admin to /admin and intern to /intern after login", async () => {
    const user = userEvent.setup();

    const adminUser: User = {
      id: 1,
      name: "DSWD Admin",
      email: "admin@example.com",
      role: "admin",
      account_status: "active",
      created_at: "2026-12-09T08:00:00+08:00",
    };

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ token: "admin-token", user: adminUser }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    renderAppAt("/login");

    await user.type(
      screen.getByLabelText(/email address/i),
      "admin@example.com",
    );
    await user.type(screen.getByLabelText(/^password$/i), "secret1234");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(await screen.findByText("Welcome back, DSWD")).toBeInTheDocument();
    expect(document.querySelector(".animate-scan-check-draw")).toBeTruthy();

    expect(
      await screen.findByRole(
        "heading",
        { name: "Hi DSWD Admin" },
        { timeout: 2500 },
      ),
    ).toBeInTheDocument();
  });

  it("redirects intern away from /admin to /intern", async () => {
    const internUser: User = {
      id: 2,
      name: "Juan Intern",
      email: "juan@example.com",
      role: "intern",
      account_status: "active",
      created_at: "2026-12-09T08:00:00+08:00",
    };

    setAuthToken("intern-token");
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/auth/me")) {
        return new Response(JSON.stringify({ data: internUser }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.endsWith("/intern/me/dashboard")) {
        return new Response(
          JSON.stringify({
            data: {
              intern: {
                id: 1,
                intern_code: "OJT-2026-0002",
                full_name: "Juan Intern",
                school: "DSWD Partner University",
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

    renderAppAt("/admin");

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "My OJT Dashboard" }),
      ).toBeInTheDocument();
    });
  });
});
