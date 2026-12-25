import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider, toast } from "@/components/ui/toast";
import { NotificationsPopover } from "@/features/notifications/NotificationsPopover";
import { NOTIFICATIONS_QUERY_KEY } from "@/features/notifications/useNotifications";
import {
  type AppNotification,
  notificationsApi,
} from "@/lib/api/endpoints/notifications";
import type { UserRole } from "@/types/auth";

const mockAuthState: { user: { id: number; name: string; role: UserRole } | null } = {
  user: { id: 1, name: "Admin User", role: "admin" },
};

vi.mock("@/app/providers/AuthProvider", () => ({
  useAuth: () => mockAuthState,
}));

vi.mock("@/lib/api/endpoints/notifications", () => ({
  notificationsApi: {
    list: vi.fn(),
    markAsRead: vi.fn(),
    markAllAsRead: vi.fn(),
  },
}));

const mockedApi = vi.mocked(notificationsApi);

function makeNotification(
  id: string,
  overrides: Partial<AppNotification> = {},
): AppNotification {
  return {
    id,
    type: "new_registration",
    data: {
      user_id: Number(id.replace(/\D/g, "") || "1"),
      intern_name: "Juan Dela Cruz",
      email: "juan@example.com",
      school: "University of Mindanao",
      office_name: "ICTMS",
      submitted_at: new Date().toISOString(),
    },
    read_at: null,
    created_at: new Date().toISOString(),
    ...overrides,
  };
}

function renderPopover(role: UserRole = "admin") {
  mockAuthState.user = {
    id: role === "admin" ? 1 : 2,
    name: role === "admin" ? "Admin User" : "Intern User",
    role,
  };

  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });

  const view = render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <MemoryRouter initialEntries={[role === "admin" ? "/admin" : "/intern"]}>
          <NotificationsPopover />
          <Routes>
            <Route path="/admin" element={<div>Admin Home</div>} />
            <Route path="/admin/registrations" element={<div>Registrations Route</div>} />
            <Route path="/admin/attendance" element={<div>Admin Attendance Route</div>} />
            <Route path="/admin/notifications" element={<div>Admin Notifications Page</div>} />
            <Route path="/intern" element={<div>Intern Home</div>} />
            <Route path="/intern/dtr" element={<div>Intern DTR Route</div>} />
            <Route path="/intern/profile" element={<div>Intern Profile Route</div>} />
            <Route path="/intern/notifications" element={<div>Intern Notifications Page</div>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );

  return { queryClient, ...view };
}

describe("NotificationsPopover", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    toast.dismiss();
  });

  afterEach(() => {
    toast.dismiss();
  });

  it("filters All vs Unread tabs and supports Mark read + Review pills on actionable items", async () => {
    const user = userEvent.setup();
    const unreadItem = makeNotification("n-1", {
      type: "correction_request_submitted",
      data: {
        request_id: 12,
        reference_number: "CR-2026-0012",
        intern_name: "Maria Clara",
        work_date: "2026-12-21",
        scan_type: "morning_in",
        reason: "Forgot to scan at kiosk",
      },
    });
    const readItem = makeNotification("n-2", {
      read_at: new Date().toISOString(),
      data: {
        intern_name: "Jose Rizal",
        school: "Ateneo",
        office_name: "ICTMS",
      },
    });

    mockedApi.list.mockResolvedValue({
      unread_count: 1,
      data: [unreadItem, readItem],
    });
    mockedApi.markAsRead.mockResolvedValue({
      ...unreadItem,
      read_at: new Date().toISOString(),
    });

    renderPopover("admin");

    await user.click(
      await screen.findByRole("button", { name: "Notifications (1 unread)" }),
    );

    // All tab shows both unread and read items.
    expect(await screen.findByText("Maria Clara")).toBeInTheDocument();
    expect(screen.getByText("Jose Rizal")).toBeInTheDocument();

    // Unread tab hides already-read item.
    await user.click(screen.getByRole("tab", { name: "Unread" }));
    expect(screen.getByText("Maria Clara")).toBeInTheDocument();
    expect(screen.queryByText("Jose Rizal")).not.toBeInTheDocument();

    // Clicking "Mark read" marks single read without navigating.
    await user.click(screen.getByRole("button", { name: "Mark read" }));
    expect(mockedApi.markAsRead).toHaveBeenCalledWith("admin", "n-1");
    expect(screen.queryByText("Admin Attendance Route")).not.toBeInTheDocument();

    // Clicking "Review" navigates to attendance route.
    await user.click(screen.getByRole("button", { name: "Review" }));
    expect(await screen.findByText("Admin Attendance Route")).toBeInTheDocument();
  });

  it("marks all notifications read when Mark all read is clicked", async () => {
    const user = userEvent.setup();
    mockedApi.list.mockResolvedValue({
      unread_count: 2,
      data: [
        makeNotification("n-1"),
        makeNotification("n-2", {
          data: { intern_name: "Ben Santos", school: "UM", office_name: "ICTMS" },
        }),
      ],
    });
    mockedApi.markAllAsRead.mockResolvedValue({
      marked_count: 2,
      unread_count: 0,
    });

    renderPopover("admin");

    await user.click(
      await screen.findByRole("button", { name: "Notifications (2 unread)" }),
    );
    await user.click(screen.getByRole("button", { name: /mark all read/i }));

    expect(mockedApi.markAllAsRead).toHaveBeenCalledWith("admin");
  });

  it("renders intern notifications, navigates to profile on QR change, and pops Sonner toast on poll", async () => {
    const user = userEvent.setup();
    const initial = makeNotification("i-1", {
      type: "correction_request_reviewed",
      data: {
        reference_number: "CR-2026-0001",
        decision: "approved",
        work_date: "2026-12-20",
        scan_type: "morning_in",
      },
    });
    const qrAlert = makeNotification("i-2", {
      type: "qr_status_changed",
      data: {
        action: "replaced",
        reason: "Damaged ID card",
      },
    });

    mockedApi.list
      .mockResolvedValueOnce({ unread_count: 1, data: [initial] })
      .mockResolvedValueOnce({ unread_count: 2, data: [qrAlert, initial] });
    mockedApi.markAsRead.mockResolvedValue({
      ...qrAlert,
      read_at: new Date().toISOString(),
    });

    const { queryClient } = renderPopover("intern");

    await screen.findByRole("button", { name: "Notifications (1 unread)" });
    expect(mockedApi.list).toHaveBeenCalledWith("intern", 10);

    // Poll detects newly arrived QR notification -> Sonner toast pops.
    await queryClient.refetchQueries({ queryKey: NOTIFICATIONS_QUERY_KEY });
    expect(await screen.findByText("QR code replaced")).toBeInTheDocument();

    // Open popover and click QR notification -> navigates to /intern/profile.
    await user.click(
      screen.getByRole("button", { name: "Notifications (2 unread)" }),
    );
    await user.click(screen.getByRole("button", { name: /QR ID Card/i }));

    expect(mockedApi.markAsRead).toHaveBeenCalledWith("intern", "i-2");
    expect(await screen.findByText("Intern Profile Route")).toBeInTheDocument();
  });

  it("shows grouped Sonner toast when multiple notifications arrive in one poll", async () => {
    const n1 = makeNotification("n-1");
    const n2 = makeNotification("n-2");
    const n3 = makeNotification("n-3");

    mockedApi.list
      .mockResolvedValueOnce({ unread_count: 1, data: [n1] })
      .mockResolvedValueOnce({ unread_count: 3, data: [n3, n2, n1] });

    const { queryClient } = renderPopover("admin");

    await screen.findByRole("button", { name: "Notifications (1 unread)" });
    await queryClient.refetchQueries({ queryKey: NOTIFICATIONS_QUERY_KEY });

    await waitFor(() => {
      expect(screen.getByText("2 new notifications")).toBeInTheDocument();
    });
  });

  it("navigates to dedicated notifications page when View all notifications is clicked", async () => {
    const user = userEvent.setup();
    mockedApi.list.mockResolvedValue({ unread_count: 0, data: [] });

    renderPopover("admin");

    await user.click(
      await screen.findByRole("button", { name: "Notifications" }),
    );
    await user.click(
      screen.getByRole("button", { name: "View all notifications" }),
    );

    expect(
      await screen.findByText("Admin Notifications Page"),
    ).toBeInTheDocument();
  });
});
