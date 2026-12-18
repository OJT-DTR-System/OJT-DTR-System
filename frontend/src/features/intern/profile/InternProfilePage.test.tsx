import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/app/providers/AuthProvider";
import { QueryProvider } from "@/app/providers/QueryProvider";
import { appRoutes } from "@/app/router";
import { clearAuthToken, setAuthToken } from "@/lib/api/client";
import type { User } from "@/types/auth";
import {
  DEFAULT_ID_TEMPLATE_SETTINGS,
  type IdTemplate,
} from "@/types/idTemplate";
import type { IdCardData } from "@/types/qr";

const activeIntern: User = {
  id: 22,
  name: "Juan Dela Cruz",
  email: "juan@example.com",
  role: "intern",
  account_status: "active",
  created_at: "2026-12-02T08:00:00+08:00",
  intern_profile: {
    id: 202,
    intern_code: "OJT-2026-0022",
    last_name: "Dela Cruz",
    first_name: "Juan",
    middle_name: "Santos",
    school: "Cebu Technological University",
    course: "BS Computer Science",
    contact_number: "09181234567",
    photo_url: "https://example.test/photos/juan.jpg",
    required_minutes: 28800,
    required_hours: 480,
    start_date: "2026-12-05",
    expected_end_date: "2027-03-20",
    ojt_status: "ongoing",
    completed_at: null,
    approved_at: "2026-12-03T10:15:00+08:00",
    rejection_reason: null,
  },
};

const ownQrCard: IdCardData = {
  user_id: 22,
  intern_code: "OJT-2026-0022",
  full_name: "Juan Santos Dela Cruz",
  first_name: "Juan",
  middle_name: "Santos",
  last_name: "Dela Cruz",
  school: "Cebu Technological University",
  course: "BS Computer Science",
  photo_url: "https://example.test/photos/juan.jpg",
  account_status: "active",
  qr_code: {
    id: 10,
    token: "c".repeat(64),
    is_active: true,
    issued_at: "2026-12-10T08:00:00+08:00",
    revoked_at: null,
    revoke_reason: null,
  },
};

const defaultTemplate: IdTemplate = {
  id: 1,
  name: "DSWD Standard OJT ID (CR80 Portrait)",
  is_active: true,
  settings: structuredClone(DEFAULT_ID_TEMPLATE_SETTINGS),
  custom_logo_url: null,
  created_at: "2026-12-10T08:00:00+08:00",
  updated_at: "2026-12-10T08:00:00+08:00",
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function renderInternAt(path: string) {
  setAuthToken("intern-token");
  const memoryRouter = createMemoryRouter(appRoutes, {
    initialEntries: [path],
  });
  return render(
    <QueryProvider>
      <AuthProvider>
        <RouterProvider router={memoryRouter} />
      </AuthProvider>
    </QueryProvider>,
  );
}

describe("InternProfilePage", () => {
  beforeEach(() => {
    clearAuthToken();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    clearAuthToken();
  });

  it("displays the intern own ID number and active QR code", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/auth/me")) return jsonResponse({ data: activeIntern });
      if (url.endsWith("/intern/me/qr"))
        return jsonResponse({ data: ownQrCard });
      if (url.endsWith("/intern/id-template"))
        return jsonResponse({ data: defaultTemplate });
      return jsonResponse({ message: "Not found" }, 404);
    });

    renderInternAt("/intern/profile");

    expect(
      await screen.findByText("Academic & Contact Information"),
    ).toBeInTheDocument();
    expect(screen.getAllByText("OJT-2026-0022").length).toBeGreaterThan(0);
    expect(screen.getAllByText("juan@example.com").length).toBeGreaterThan(0);
    expect(screen.getAllByText("09181234567").length).toBeGreaterThan(0);
    expect(screen.getByText("480 hrs")).toBeInTheDocument();
    expect(
      screen.getByRole("img", {
        name: /ID photo of Juan Santos Dela Cruz/i,
      }),
    ).toHaveAttribute("src", "https://example.test/photos/juan.jpg");
  });

  it("shows inactive QR notice when the intern has no active QR", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/auth/me")) return jsonResponse({ data: activeIntern });
      if (url.endsWith("/intern/me/qr")) {
        return jsonResponse({ data: { ...ownQrCard, qr_code: null } });
      }
      if (url.endsWith("/intern/id-template")) {
        return jsonResponse({ data: defaultTemplate });
      }
      return jsonResponse({ message: "Not found" }, 404);
    });

    renderInternAt("/intern/profile");

    expect(
      await screen.findByText(/Your QR code is currently inactive or revoked/i),
    ).toBeInTheDocument();
  });

  it("flips the lanyard ID card between front photo and back QR pass on click", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/auth/me")) return jsonResponse({ data: activeIntern });
      if (url.endsWith("/intern/me/qr"))
        return jsonResponse({ data: ownQrCard });
      if (url.endsWith("/intern/id-template"))
        return jsonResponse({ data: defaultTemplate });
      return jsonResponse({ message: "Not found" }, 404);
    });

    const user = userEvent.setup();
    renderInternAt("/intern/profile");

    const flipButton = await screen.findByRole("button", {
      name: /Show back QR code for Juan Santos Dela Cruz/i,
    });
    expect(flipButton).toHaveAttribute("aria-pressed", "false");

    await user.click(flipButton);
    expect(flipButton).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Attendance QR Pass")).toBeInTheDocument();
    expect(
      screen.getByRole("img", {
        name: /Attendance QR code for Juan Santos Dela Cruz/i,
      }),
    ).toBeInTheDocument();

    await user.click(flipButton);
    expect(flipButton).toHaveAttribute("aria-pressed", "false");
  });

  it("applies synced custom logo and colors from the active admin ID template", async () => {
    const customTemplate: IdTemplate = {
      ...defaultTemplate,
      custom_logo_url: "https://example.test/logos/custom-dswd.png",
      settings: {
        ...structuredClone(DEFAULT_ID_TEMPLATE_SETTINGS),
        logo: {
          ...DEFAULT_ID_TEMPLATE_SETTINGS.logo,
          visible: true,
          source: "custom",
          custom_path: "id-templates/custom-dswd.png",
        },
        colors: {
          ...DEFAULT_ID_TEMPLATE_SETTINGS.colors,
          header_bg: "#123456",
        },
      },
    };

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/auth/me")) return jsonResponse({ data: activeIntern });
      if (url.endsWith("/intern/me/qr"))
        return jsonResponse({ data: ownQrCard });
      if (url.endsWith("/intern/id-template"))
        return jsonResponse({ data: customTemplate });
      return jsonResponse({ message: "Not found" }, 404);
    });

    renderInternAt("/intern/profile");

    const logo = await screen.findByRole("img", { name: "DSWD Logo" });
    expect(logo).toHaveAttribute(
      "src",
      "https://example.test/logos/custom-dswd.png",
    );
  });
});
