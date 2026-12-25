import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/app/providers/AuthProvider";
import { QueryProvider } from "@/app/providers/QueryProvider";
import { appRoutes } from "@/app/router";
import { clearAuthToken, setAuthToken } from "@/lib/api/client";
import type { User } from "@/types/auth";

const adminUser: User = {
  id: 1,
  name: "DSWD Admin",
  email: "admin@dswd.gov.ph",
  role: "admin",
  account_status: "active",
  created_at: "2026-12-01T08:00:00+08:00",
};

const initialSchedule = {
  id: 1,
  name: "Default Compressed Workweek (Example)",
  effective_from: "2026-01-01",
  working_days: [1, 2, 3, 4],
  morning_in_opens: "07:00",
  morning_in_late_after: "08:00",
  morning_out_opens: "12:00",
  morning_out_closes: "12:20",
  afternoon_in_opens: "12:55",
  afternoon_in_late_after: "13:00",
  afternoon_out_opens: "18:00",
  day_closes: "19:00",
  grace_minutes: 0,
  required_minutes_per_day: 600,
  max_minutes_per_day: 600,
  created_by: 1,
  creator: { id: 1, name: "DSWD Admin" },
  created_at: "2026-12-01T08:00:00+08:00",
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function renderSchedulesPage() {
  setAuthToken("admin-token");
  const memoryRouter = createMemoryRouter(appRoutes, {
    initialEntries: ["/admin/schedules"],
  });
  return render(
    <QueryProvider>
      <AuthProvider>
        <RouterProvider router={memoryRouter} />
      </AuthProvider>
    </QueryProvider>,
  );
}

describe("SchedulesPage", () => {
  beforeEach(() => {
    clearAuthToken();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    clearAuthToken();
  });

  it("displays active schedule version history and creates a new version", async () => {
    const user = userEvent.setup();
    const postedBodies: Array<Record<string, unknown>> = [];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = init?.method ?? "GET";

      if (url.endsWith("/auth/me")) {
        return jsonResponse({ data: adminUser });
      }

      if (url.includes("/admin/schedules") && method === "GET") {
        return jsonResponse({
          data: [initialSchedule],
          current_schedule_id: 1,
          meta: {
            current_page: 1,
            from: 1,
            last_page: 1,
            per_page: 15,
            to: 1,
            total: 1,
          },
        });
      }

      if (url.includes("/admin/schedules") && method === "POST") {
        const body = JSON.parse(String(init?.body ?? "{}")) as Record<
          string,
          unknown
        >;
        postedBodies.push(body);
        return jsonResponse(
          {
            data: {
              ...initialSchedule,
              id: 2,
              name: body.name,
              effective_from: body.effective_from,
              working_days: body.working_days,
            },
          },
          201,
        );
      }

      return jsonResponse({ message: "Not found" }, 404);
    });

    renderSchedulesPage();

    expect(
      await screen.findAllByText("Default Compressed Workweek (Example)"),
    ).not.toHaveLength(0);

    await user.click(
      screen.getByRole("button", { name: /New Schedule Version/i }),
    );

    await user.type(
      screen.getByLabelText(/Version Name/i),
      "Mon-Fri Regular Schedule",
    );
    await user.click(screen.getByRole("button", { name: "Fri" }));
    await user.click(
      screen.getByRole("button", { name: /Save Schedule Version/i }),
    );

    await waitFor(() => {
      expect(postedBodies).toHaveLength(1);
    });

    expect(postedBodies[0].name).toBe("Mon-Fri Regular Schedule");
    expect(postedBodies[0].working_days).toEqual([1, 2, 3, 4, 5]);
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Mon-Fri Regular Schedule",
    );
  });

  it("shows full schedule details inside the view modal", async () => {
    const user = userEvent.setup();

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();

      if (url.endsWith("/auth/me")) {
        return jsonResponse({ data: adminUser });
      }

      if (url.includes("/admin/schedules")) {
        return jsonResponse({
          data: [initialSchedule],
          current_schedule_id: 1,
          meta: {
            current_page: 1,
            from: 1,
            last_page: 1,
            per_page: 15,
            to: 1,
            total: 1,
          },
        });
      }

      return jsonResponse({ message: "Not found" }, 404);
    });

    renderSchedulesPage();

    expect(
      await screen.findByText("Default Compressed Workweek (Example)"),
    ).toBeInTheDocument();
    expect(screen.getByText("Mon–Thu")).toBeInTheDocument();
    expect(screen.getByText("10 hrs")).toBeInTheDocument();
    expect(screen.queryByText("Morning Session")).not.toBeInTheDocument();

    const viewButton = screen.getByRole("button", {
      name: /View details for Default Compressed Workweek \(Example\)/i,
    });
    await user.click(viewButton);

    const dialog = screen.getByRole("dialog");
    expect(dialog).toBeInTheDocument();
    expect(dialog).toHaveFocus();
    expect(within(dialog).getByText("Morning Session")).toBeInTheDocument();
    expect(within(dialog).getByText("Afternoon Session")).toBeInTheDocument();
    expect(within(dialog).getByText("7:00 AM")).toBeInTheDocument();
    expect(within(dialog).getByText("8:00 AM")).toBeInTheDocument();
    expect(within(dialog).getByText("12:00 PM")).toBeInTheDocument();
    expect(within(dialog).getByText("12:20 PM")).toBeInTheDocument();
    expect(within(dialog).getByText("12:55 PM")).toBeInTheDocument();
    expect(within(dialog).getByText("6:00 PM")).toBeInTheDocument();
    expect(within(dialog).getByText("7:00 PM")).toBeInTheDocument();
    expect(within(dialog).getByText("Lunch break starts")).toBeInTheDocument();
    expect(within(dialog).getByText("On-time out until")).toBeInTheDocument();
    expect(within(dialog).getByText("Scanner closes")).toBeInTheDocument();
    expect(within(dialog).getByText("None")).toBeInTheDocument();
    expect(within(dialog).getByText("DSWD Admin")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: /^Close$/i }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(viewButton).toHaveFocus();
  });

  it("edits only the currently active schedule in place and keeps effective_from disabled", async () => {
    const user = userEvent.setup();
    const patchedBodies: Array<Record<string, unknown>> = [];
    const historicalSchedule = {
      ...initialSchedule,
      id: 2,
      name: "Previous 2025 Schedule",
      effective_from: "2025-01-01",
    };

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = init?.method ?? "GET";

      if (url.endsWith("/auth/me")) {
        return jsonResponse({ data: adminUser });
      }

      if (url.includes("/admin/schedules") && method === "GET") {
        return jsonResponse({
          data: [initialSchedule, historicalSchedule],
          current_schedule_id: 1,
          meta: {
            current_page: 1,
            from: 1,
            last_page: 1,
            per_page: 15,
            to: 2,
            total: 2,
          },
        });
      }

      if (url.endsWith("/admin/schedules/1") && method === "PATCH") {
        const body = JSON.parse(String(init?.body ?? "{}")) as Record<
          string,
          unknown
        >;
        patchedBodies.push(body);
        return jsonResponse({
          data: {
            ...initialSchedule,
            name: body.name,
            working_days: body.working_days,
          },
        });
      }

      return jsonResponse({ message: "Not found" }, 404);
    });

    renderSchedulesPage();

    expect(
      await screen.findByText("Default Compressed Workweek (Example)"),
    ).toBeInTheDocument();
    expect(screen.getByText("Previous 2025 Schedule")).toBeInTheDocument();

    // Only the active schedule row has an Edit button.
    const editButton = screen.getByRole("button", {
      name: /Edit current schedule Default Compressed Workweek \(Example\)/i,
    });
    expect(
      screen.queryByRole("button", {
        name: /Edit current schedule Previous 2025 Schedule/i,
      }),
    ).not.toBeInTheDocument();

    await user.click(editButton);

    const nameInput = screen.getByLabelText(/Version Name/i);
    const effectiveFromInput = screen.getByLabelText(/Effective From/i);
    expect(nameInput).toHaveValue("Default Compressed Workweek (Example)");
    expect(effectiveFromInput).toBeDisabled();
    expect(effectiveFromInput).toHaveValue("2026-01-01");

    await user.clear(nameInput);
    await user.type(nameInput, "Updated Compressed Workweek");
    await user.click(screen.getByRole("button", { name: "Fri" }));
    await user.click(screen.getByRole("button", { name: /Save Changes/i }));

    await waitFor(() => {
      expect(patchedBodies).toHaveLength(1);
    });

    expect(patchedBodies[0].name).toBe("Updated Compressed Workweek");
    expect(patchedBodies[0].working_days).toEqual([1, 2, 3, 4, 5]);
    expect("effective_from" in patchedBodies[0]).toBe(false);
    expect(await screen.findByRole("status")).toHaveTextContent(
      'Updated current schedule "Updated Compressed Workweek".',
    );
  });

  it("opens edit mode from the View modal only for the current schedule", async () => {
    const user = userEvent.setup();
    const historicalSchedule = {
      ...initialSchedule,
      id: 2,
      name: "Previous 2025 Schedule",
      effective_from: "2025-01-01",
    };

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();

      if (url.endsWith("/auth/me")) {
        return jsonResponse({ data: adminUser });
      }

      if (url.includes("/admin/schedules")) {
        return jsonResponse({
          data: [initialSchedule, historicalSchedule],
          current_schedule_id: 1,
          meta: {
            current_page: 1,
            from: 1,
            last_page: 1,
            per_page: 15,
            to: 2,
            total: 2,
          },
        });
      }

      return jsonResponse({ message: "Not found" }, 404);
    });

    renderSchedulesPage();

    expect(
      await screen.findByText("Previous 2025 Schedule"),
    ).toBeInTheDocument();

    // Historical schedule modal must not offer Edit Schedule.
    await user.click(
      screen.getByRole("button", {
        name: /View details for Previous 2025 Schedule/i,
      }),
    );
    const historicalDialog = screen.getByRole("dialog");
    expect(
      within(historicalDialog).queryByRole("button", { name: /Edit Schedule/i }),
    ).not.toBeInTheDocument();
    await user.click(
      within(historicalDialog).getByRole("button", { name: /^Close$/i }),
    );

    // Active schedule modal offers Edit Schedule, which closes modal and opens edit form.
    await user.click(
      screen.getByRole("button", {
        name: /View details for Default Compressed Workweek \(Example\)/i,
      }),
    );
    const activeDialog = screen.getByRole("dialog");
    await user.click(
      within(activeDialog).getByRole("button", { name: /Edit Schedule/i }),
    );

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("Edit Current Schedule")).toBeInTheDocument();
    expect(screen.getByLabelText(/Version Name/i)).toHaveValue(
      "Default Compressed Workweek (Example)",
    );
  });
});
