import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Header } from "@/components/layout/Header";

const mockLogout = vi.fn().mockResolvedValue(undefined);
const mockUseAuth = vi.fn();

const defaultUser = {
  id: 1,
  name: "Juan Dela Cruz",
  email: "juan@dswd.gov.ph",
  role: "admin",
  account_status: "active",
};

vi.mock("@/app/providers/AuthProvider", () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock("@/lib/api/endpoints/notifications", () => ({
  notificationsApi: {
    list: vi.fn().mockResolvedValue({ unread_count: 0, data: [] }),
    markAsRead: vi.fn().mockResolvedValue({}),
    markAllAsRead: vi.fn().mockResolvedValue({ marked_count: 0, unread_count: 0 }),
  },
}));

function renderHeader() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={["/admin"]}>
        <Header onOpenMobileMenu={vi.fn()} />
        <Routes>
          <Route path="/admin" element={<div>Admin Home</div>} />
          <Route path="/admin/settings" element={<div>Settings Route</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("Header", () => {
  beforeEach(() => {
    mockLogout.mockClear();
    mockUseAuth.mockReturnValue({
      user: defaultUser,
      logout: mockLogout,
    });
  });

  it("shows notification bell and avatar trigger with name and role by default", () => {
    renderHeader();

    expect(
      screen.getByRole("button", { name: "Notifications" }),
    ).toBeInTheDocument();
    const accountTrigger = screen.getByRole("button", { name: "Account menu" });
    expect(accountTrigger).toHaveTextContent("JC");
    expect(accountTrigger).toHaveTextContent("Juan Dela Cruz");
    expect(accountTrigger).toHaveTextContent("admin");
    expect(screen.queryByText("juan@dswd.gov.ph")).not.toBeInTheDocument();
    expect(screen.queryByText("Sign out")).not.toBeInTheDocument();
  });

  it("opens notifications popover on bell click", async () => {
    const user = userEvent.setup();
    renderHeader();

    await user.click(screen.getByRole("button", { name: "Notifications" }));

    expect(screen.getByText("Notifications")).toBeInTheDocument();
    expect(screen.getByText("No new notifications.")).toBeInTheDocument();
  });

  it("opens avatar dropdown with profile, settings, and sign out", async () => {
    const user = userEvent.setup();
    renderHeader();

    await user.click(screen.getByRole("button", { name: "Account menu" }));

    expect(await screen.findByText("juan@dswd.gov.ph")).toBeInTheDocument();
    expect(screen.getByText("Settings")).toBeInTheDocument();

    await user.click(screen.getByRole("menuitem", { name: /sign out/i }));
    expect(mockLogout).toHaveBeenCalledTimes(1);
  });

  it("navigates to /admin/settings when Settings is clicked", async () => {
    const user = userEvent.setup();
    renderHeader();

    await user.click(screen.getByRole("button", { name: "Account menu" }));
    await user.click(await screen.findByRole("menuitem", { name: /settings/i }));

    expect(screen.getByText("Settings Route")).toBeInTheDocument();
  });

  it("renders intern profile photo in trigger and dropdown when photo_url exists", async () => {
    const originalImage = window.Image;
    class LoadedImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      complete = true;
      naturalWidth = 100;
      private _src = "";
      get src() {
        return this._src;
      }
      set src(value: string) {
        this._src = value;
        queueMicrotask(() => this.onload?.());
      }
      addEventListener(event: string, cb: () => void) {
        if (event === "load") this.onload = cb;
        if (event === "error") this.onerror = cb;
      }
      removeEventListener() {}
    }
    vi.stubGlobal("Image", LoadedImage);

    try {
      const user = userEvent.setup();
      mockUseAuth.mockReturnValue({
        user: {
          id: 2,
          name: "Jan Paul Michael Maninang Dela Cera",
          email: "jan@example.com",
          role: "intern",
          account_status: "active",
          intern_profile: {
            photo_url: "https://example.test/photos/jan.jpg",
          },
        },
        logout: mockLogout,
      });

      renderHeader();

      const triggerImg = await screen.findByRole("img", {
        name: "Jan Paul Michael Maninang Dela Cera",
      });
      expect(triggerImg).toHaveAttribute(
        "src",
        "https://example.test/photos/jan.jpg",
      );

      await user.click(screen.getByRole("button", { name: "Account menu" }));
      await waitFor(() => {
        const images = screen.getAllByRole("img", {
          name: "Jan Paul Michael Maninang Dela Cera",
        });
        expect(images).toHaveLength(2);
        expect(images[1]).toHaveAttribute(
          "src",
          "https://example.test/photos/jan.jpg",
        );
      });
    } finally {
      vi.stubGlobal("Image", originalImage);
    }
  });
});
