import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NotificationsPage } from "@/features/notifications/NotificationsPage";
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
    listPaginated: vi.fn(),
    markAsRead: vi.fn(),
    markAllAsRead: vi.fn(),
  },
}));

const mockedApi = vi.mocked(notificationsApi);

function makeItem(id: string, readAt: string | null = null): AppNotification {
  return {
    id,
    type: "new_registration",
    data: {
      intern_name: `Intern ${id}`,
      school: "University of Mindanao",
      office_name: "ICTMS",
    },
    read_at: readAt,
    created_at: new Date().toISOString(),
  };
}

function renderPage(role: UserRole = "admin") {
  mockAuthState.user = { id: 1, name: "User", role };
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[`/${role}/notifications`]}>
        <Routes>
          <Route path="/admin/notifications" element={<NotificationsPage />} />
          <Route path="/intern/notifications" element={<NotificationsPage />} />
          <Route path="/admin/registrations" element={<div>Registrations</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("NotificationsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("loads paginated notifications, switches to Unread filter, and marks all read", async () => {
    const user = userEvent.setup();
    mockedApi.listPaginated.mockResolvedValue({
      unread_count: 2,
      data: [makeItem("1"), makeItem("2", new Date().toISOString())],
      meta: { current_page: 1, last_page: 2, per_page: 15, total: 18 },
    });
    mockedApi.markAllAsRead.mockResolvedValue({
      marked_count: 2,
      unread_count: 0,
    });

    renderPage("admin");

    expect(await screen.findByText("Intern 1")).toBeInTheDocument();
    expect(screen.getByText("Page 1 of 2 (18 total)")).toBeInTheDocument();
    expect(mockedApi.listPaginated).toHaveBeenCalledWith("admin", {
      page: 1,
      perPage: 15,
      filter: "all",
    });

    await user.click(screen.getByRole("tab", { name: "Unread" }));
    expect(mockedApi.listPaginated).toHaveBeenCalledWith("admin", {
      page: 1,
      perPage: 15,
      filter: "unread",
    });

    await user.click(screen.getByRole("button", { name: /mark all read/i }));
    expect(mockedApi.markAllAsRead).toHaveBeenCalledWith("admin");
  });
});
