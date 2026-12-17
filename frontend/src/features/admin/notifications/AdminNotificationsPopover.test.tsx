import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider, toast } from "@/components/ui/toast";
import { AdminNotificationsPopover } from "@/features/admin/notifications/AdminNotificationsPopover";
import { ADMIN_NOTIFICATIONS_QUERY_KEY } from "@/features/admin/notifications/useAdminNotifications";
import {
  type AdminNotification,
  notificationsApi,
} from "@/lib/api/endpoints/notifications";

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
  internName: string,
  overrides: Partial<AdminNotification> = {},
): AdminNotification {
  return {
    id,
    type: "new_registration",
    data: {
      user_id: Number(id.replace(/\D/g, "") || "1"),
      intern_name: internName,
      email: `${internName.toLowerCase().replace(/\s+/g, ".")}@example.com`,
      school: "University of Mindanao",
      office_name: "ICTMS",
      submitted_at: new Date().toISOString(),
    },
    read_at: null,
    created_at: new Date().toISOString(),
    ...overrides,
  };
}

function renderPopover() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });

  const view = render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <MemoryRouter initialEntries={["/admin"]}>
          <AdminNotificationsPopover />
          <Routes>
            <Route path="/admin" element={<div>Admin Home</div>} />
            <Route
              path="/admin/registrations"
              element={<div>Registrations Route</div>}
            />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );

  return { queryClient, ...view };
}

describe("AdminNotificationsPopover", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    toast.dismiss();
  });

  afterEach(() => {
    toast.dismiss();
  });

  it("displays unread badge, lists registrations, marks single read, and navigates", async () => {
    const user = userEvent.setup();
    const n1 = makeNotification("n-1", "Juan Dela Cruz");
    mockedApi.list.mockResolvedValue({ unread_count: 1, data: [n1] });
    mockedApi.markAsRead.mockResolvedValue({
      ...n1,
      read_at: new Date().toISOString(),
    });

    renderPopover();

    const trigger = await screen.findByRole("button", {
      name: "Notifications (1 unread)",
    });
    expect(trigger).toHaveTextContent("1");

    await user.click(trigger);

    expect(await screen.findByText("Juan Dela Cruz")).toBeInTheDocument();
    expect(screen.getByText("New intern registration")).toBeInTheDocument();
    expect(screen.getByText("University of Mindanao · ICTMS")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Juan Dela Cruz/i }));

    expect(mockedApi.markAsRead).toHaveBeenCalledWith("n-1");
    expect(await screen.findByText("Registrations Route")).toBeInTheDocument();
  });

  it("marks all notifications read when Mark all read is clicked", async () => {
    const user = userEvent.setup();
    mockedApi.list.mockResolvedValue({
      unread_count: 2,
      data: [
        makeNotification("n-1", "Ana Reyes"),
        makeNotification("n-2", "Ben Santos"),
      ],
    });
    mockedApi.markAllAsRead.mockResolvedValue({
      marked_count: 2,
      unread_count: 0,
    });

    renderPopover();

    const trigger = await screen.findByRole("button", {
      name: "Notifications (2 unread)",
    });
    await user.click(trigger);

    await user.click(screen.getByRole("button", { name: /mark all read/i }));

    expect(mockedApi.markAllAsRead).toHaveBeenCalledTimes(1);
  });

  it("shows a single toast when 1 new registration arrives and a grouped toast for multiple", async () => {
    const n1 = makeNotification("n-1", "Initial Intern");
    const n2 = makeNotification("n-2", "Maria Clara");
    const n3 = makeNotification("n-3", "Jose Rizal");
    const n4 = makeNotification("n-4", "Andres Bonifacio");

    mockedApi.list
      .mockResolvedValueOnce({ unread_count: 1, data: [n1] })
      .mockResolvedValueOnce({ unread_count: 2, data: [n2, n1] })
      .mockResolvedValueOnce({ unread_count: 4, data: [n4, n3, n2, n1] });

    const { queryClient } = renderPopover();

    // Wait for initial load (no toast should fire for pre-existing unread items).
    await screen.findByRole("button", { name: "Notifications (1 unread)" });
    expect(
      screen.queryByText("New intern registration"),
    ).not.toBeInTheDocument();

    // Simulate next poll with 1 newly arrived registration.
    await queryClient.refetchQueries({
      queryKey: ADMIN_NOTIFICATIONS_QUERY_KEY,
    });

    expect(
      await screen.findByText("New intern registration"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Maria Clara — University of Mindanao · ICTMS"),
    ).toBeInTheDocument();

    // Simulate batch poll with 2 more registrations arriving together.
    await queryClient.refetchQueries({
      queryKey: ADMIN_NOTIFICATIONS_QUERY_KEY,
    });

    await waitFor(() => {
      expect(
        screen.getByText("2 new intern registrations"),
      ).toBeInTheDocument();
    });
  });
});
