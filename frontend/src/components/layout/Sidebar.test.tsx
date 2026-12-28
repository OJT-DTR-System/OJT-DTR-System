import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { ADMIN_NAV_ITEMS } from "@/components/layout/navItems";
import { Sidebar } from "@/components/layout/Sidebar";
import { scannerApi } from "@/lib/api/endpoints/scanner";

/* Renders Sidebar inside a memory router with admin route stubs */
function renderSidebar(initialPath = "/admin") {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Sidebar
        items={ADMIN_NAV_ITEMS}
        mobileOpen={false}
        onCloseMobile={vi.fn()}
      />
      <Routes>
        <Route path="/admin" element={<div>Dashboard View</div>} />
        <Route path="/admin/interns" element={<div>Interns View</div>} />
        <Route
          path="/admin/registrations"
          element={<div>Registrations View</div>}
        />
        <Route path="/admin/attendance" element={<div>Attendance View</div>} />
        <Route path="/admin/schedules" element={<div>Schedules View</div>} />
        <Route path="/admin/audit-logs" element={<div>Audit View</div>} />
        <Route path="/admin/scanner" element={<div>Scanner View</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("Sidebar", () => {
  it("renders top-level links and toggles grouped dropdown items", async () => {
    const user = userEvent.setup();
    renderSidebar("/admin");

    expect(screen.getByRole("link", { name: "Dashboard" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Audit Log" })).toBeInTheDocument();

    const internsTrigger = screen.getByRole("button", { name: "Interns" });
    expect(internsTrigger).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("link", { name: "Registrations" })).toBeNull();

    await user.click(internsTrigger);
    expect(internsTrigger).toHaveAttribute("aria-expanded", "true");
    const allInternsLink = screen.getByRole("link", { name: "All Interns" });
    const registrationsLink = screen.getByRole("link", {
      name: "Registrations",
    });
    expect(allInternsLink).toBeInTheDocument();
    expect(registrationsLink).toBeInTheDocument();
    expect(allInternsLink.querySelector("svg")).not.toBeNull();
    expect(registrationsLink.querySelector("svg")).not.toBeNull();

    await user.click(registrationsLink);
    expect(screen.getByText("Registrations View")).toBeInTheDocument();
  });

  it("auto-expands the group matching the active route", () => {
    renderSidebar("/admin/schedules");

    expect(screen.getByRole("button", { name: "Attendance" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(screen.getByRole("link", { name: "Schedules" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Interns" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });

  it("opens a flyout dropdown menu for groups when sidebar is collapsed", async () => {
    const user = userEvent.setup();
    renderSidebar("/admin");

    await user.click(screen.getByRole("button", { name: "Collapse sidebar" }));
    await user.click(screen.getByRole("button", { name: "Attendance" }));

    const schedulesItem = await screen.findByRole("menuitem", {
      name: "Schedules",
    });
    await user.click(schedulesItem);

    expect(screen.getByText("Schedules View")).toBeInTheDocument();
  });

  it("prefetches recent scanner scans when hovering the QR Scanner link", async () => {
    const user = userEvent.setup();
    const recentSpy = vi
      .spyOn(scannerApi, "adminRecent")
      .mockResolvedValueOnce([]);
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/admin"]}>
          <Sidebar
            items={ADMIN_NAV_ITEMS}
            mobileOpen={false}
            onCloseMobile={vi.fn()}
          />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await user.hover(screen.getByRole("link", { name: "QR Scanner" }));
    expect(recentSpy).toHaveBeenCalledTimes(1);
    recentSpy.mockRestore();
  });

  it("navigates to /admin/scanner when clicking the QR Scanner link", async () => {
    const user = userEvent.setup();

    renderSidebar("/admin");

    await user.click(screen.getByRole("link", { name: "QR Scanner" }));
    expect(screen.getByText("Scanner View")).toBeInTheDocument();
  });
});
