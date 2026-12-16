import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/app/providers/AuthProvider";
import { QueryProvider } from "@/app/providers/QueryProvider";
import { appRoutes } from "@/app/router";
import { clearAuthToken } from "@/lib/api/client";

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

const mockOfficesResponse = () =>
  new Response(
    JSON.stringify({
      data: [
        {
          id: 1,
          name: "Policy and Plans Division (PPD)",
          is_active: true,
        },
      ],
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );

describe("RegisterPage", () => {
  beforeEach(() => {
    clearAuthToken();
    vi.restoreAllMocks();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/offices")) {
        return mockOfficesResponse();
      }
      return new Response(JSON.stringify({}), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    });
  });

  afterEach(() => {
    clearAuthToken();
  });

  it("validates current registration step before advancing", async () => {
    const user = userEvent.setup();

    renderAppAt("/register");

    await user.click(screen.getByRole("button", { name: /continue/i }));

    expect(
      await screen.findByText("Profile photo is required."),
    ).toBeInTheDocument();
    expect(screen.getByText("First name is required.")).toBeInTheDocument();
    expect(screen.getByText("Last name is required.")).toBeInTheDocument();
    expect(screen.getByText("School is required.")).toBeInTheDocument();
    expect(screen.queryByLabelText(/email address/i)).not.toBeInTheDocument();
  });

  it("shows pending approval screen after intern registration succeeds", async () => {
    const user = userEvent.setup();

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/offices")) {
        return mockOfficesResponse();
      }
      if (url.includes("/auth/register")) {
        return new Response(
          JSON.stringify({
            message:
              "Registration submitted. Your account is pending administrator approval.",
            user: {
              id: 3,
              name: "Maria Clara",
              email: "maria@example.com",
              role: "intern",
              account_status: "pending",
              created_at: "2026-12-09T08:00:00+08:00",
            },
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({}), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    });

    renderAppAt("/register");

    // Step 1: Profile & Contact
    await user.upload(
      screen.getByLabelText(/profile photo/i),
      new File(["avatar-bytes"], "avatar.png", { type: "image/png" }),
    );
    await user.type(screen.getByLabelText(/first name/i), "Maria");
    await user.type(screen.getByLabelText(/last name/i), "Clara");
    await user.type(screen.getByLabelText(/school/i), "Xavier University");
    await user.click(
      screen.getByRole("option", {
        name: /Xavier University \(Ateneo de Cagayan\)/i,
      }),
    );
    await user.type(screen.getByLabelText(/course/i), "BSIT");
    await user.click(
      screen.getByRole("option", {
        name: "Bachelor of Science in Information Technology (BSIT)",
      }),
    );
    await user.selectOptions(
      await screen.findByLabelText(/office|division/i),
      "1",
    );
    await user.click(screen.getByRole("button", { name: /continue/i }));

    // Step 2: OJT & Account
    await user.type(
      await screen.findByLabelText(/ojt start date/i),
      "2026-01-12",
    );
    await user.type(
      screen.getByLabelText(/email address/i),
      "maria@example.com",
    );
    await user.type(screen.getByLabelText(/^password$/i), "secret1234");
    await user.type(screen.getByLabelText(/confirm password/i), "secret1234");

    await user.click(
      screen.getByRole("button", { name: /submit registration/i }),
    );

    expect(
      await screen.findByRole("heading", {
        name: "Your registration is pending approval.",
      }),
    ).toBeInTheDocument();
  });

  it("updates live password requirements before form submission", async () => {
    const user = userEvent.setup();

    renderAppAt("/register");

    await user.upload(
      screen.getByLabelText(/profile photo/i),
      new File(["avatar-bytes"], "avatar.png", { type: "image/png" }),
    );
    await user.type(screen.getByLabelText(/first name/i), "Maria");
    await user.type(screen.getByLabelText(/last name/i), "Clara");
    await user.type(screen.getByLabelText(/school/i), "Xavier University");
    await user.click(
      screen.getByRole("option", {
        name: /Xavier University \(Ateneo de Cagayan\)/i,
      }),
    );
    await user.type(screen.getByLabelText(/course/i), "BSIT");
    await user.click(
      screen.getByRole("option", {
        name: "Bachelor of Science in Information Technology (BSIT)",
      }),
    );
    await user.selectOptions(
      await screen.findByLabelText(/office|division/i),
      "1",
    );
    await user.click(screen.getByRole("button", { name: /continue/i }));

    const lengthItem = (
      await screen.findByText("At least 8 characters")
    ).closest("li");
    const matchItem = screen.getByText("Passwords match").closest("li");

    expect(lengthItem).toHaveAttribute("data-met", "false");
    expect(matchItem).toHaveAttribute("data-met", "false");

    await user.type(screen.getByLabelText(/^password$/i), "secret1234");
    expect(lengthItem).toHaveAttribute("data-met", "true");
    expect(matchItem).toHaveAttribute("data-met", "false");

    await user.type(screen.getByLabelText(/confirm password/i), "secret1234");
    expect(matchItem).toHaveAttribute("data-met", "true");
  });

  it("requires picking an option or Other instead of unselected search text", async () => {
    const user = userEvent.setup();

    renderAppAt("/register");

    await user.type(screen.getByLabelText(/first name/i), "Maria");
    await user.type(screen.getByLabelText(/last name/i), "Clara");
    await user.type(screen.getByLabelText(/school/i), "Random Unselected Text");
    await user.type(screen.getByLabelText(/course/i), "Random Course");
    await user.click(screen.getByRole("button", { name: /continue/i }));

    expect(await screen.findByText("School is required.")).toBeInTheDocument();
    expect(screen.getByText("Course is required.")).toBeInTheDocument();
    expect(screen.queryByLabelText(/email address/i)).not.toBeInTheDocument();
  });

  it("allows specifying a custom school and course via Other option", async () => {
    const user = userEvent.setup();

    renderAppAt("/register");

    await user.upload(
      screen.getByLabelText(/profile photo/i),
      new File(["avatar-bytes"], "avatar.png", { type: "image/png" }),
    );
    await user.type(screen.getByLabelText(/first name/i), "Maria");
    await user.type(screen.getByLabelText(/last name/i), "Clara");

    await user.click(screen.getByLabelText(/school/i));
    await user.click(
      screen.getByRole("option", { name: /other \(specify\)/i }),
    );
    await user.type(
      screen.getByLabelText(/school/i),
      "Bohol Island State University",
    );

    await user.click(screen.getByLabelText(/course/i));
    await user.click(
      screen.getByRole("option", { name: /other \(specify\)/i }),
    );
    await user.type(screen.getByLabelText(/course/i), "BS Data Science");
    await user.selectOptions(
      await screen.findByLabelText(/office|division/i),
      "1",
    );

    await user.click(screen.getByRole("button", { name: /continue/i }));

    expect(await screen.findByLabelText(/ojt start date/i)).toBeInTheDocument();
  });

  it("navigates back to login from top-left back button", async () => {
    const user = userEvent.setup();

    renderAppAt("/register");

    const backLink = screen.getByRole("link", { name: /back to sign in/i });
    expect(backLink).toHaveAttribute("href", "/login");

    await user.click(backLink);

    expect(
      await screen.findByRole("heading", { name: /sign in/i }),
    ).toBeInTheDocument();
  });

  it("defaults contact number to PH +63, formats with hyphens, and supports switching country", async () => {
    const user = userEvent.setup();

    renderAppAt("/register");

    const countryButton = screen.getByRole("button", { name: /country code/i });
    expect(countryButton).toHaveTextContent("PH");
    expect(countryButton).toHaveTextContent("+63");

    const phoneInput = screen.getByLabelText(/contact number/i);
    await user.type(phoneInput, "09171234567");
    expect(phoneInput).toHaveValue("917-123-4567");

    await user.click(countryButton);
    await user.click(screen.getByRole("option", { name: /singapore/i }));

    expect(countryButton).toHaveTextContent("SG");
    expect(countryButton).toHaveTextContent("+65");
    expect(phoneInput).toHaveValue("9171-2345");
  });
});
