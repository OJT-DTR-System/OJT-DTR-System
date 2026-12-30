import { Suspense } from "react";
import {
  createBrowserRouter,
  Navigate,
  Outlet,
  useNavigation,
  type RouteObject,
} from "react-router-dom";
import { useAuth } from "@/app/providers/AuthProvider";
import { StatusErrorPage } from "@/components/status_code_errors/StatusErrorPage";
import { AppShell } from "@/components/layout/AppShell";
import {
  ADMIN_NAV_ITEMS,
  INTERN_NAV_ITEMS,
} from "@/components/layout/navItems";
import { LoadingAnimation } from "@/components/Loader/LoadingAnimation";
import { isKioskLocked } from "@/lib/api/endpoints/scanner";
import { AdminDashboardPage } from "@/features/admin/dashboard/AdminDashboardPage";
import { AttendancePage } from "@/features/admin/attendance/AttendancePage";
import { AuditLogsPage } from "@/features/admin/audit/AuditLogsPage";
import { BackupsPage } from "@/features/admin/backups/BackupsPage";
import { HolidaysPage } from "@/features/admin/holidays/HolidaysPage";
import { IdTemplateEditorPage } from "@/features/admin/idcards/IdTemplateEditorPage";
import { InternDetailPage } from "@/features/admin/interns/InternDetailPage";
import { InternIdCardPage } from "@/features/admin/interns/InternIdCardPage";
import { InternsPage } from "@/features/admin/interns/InternsPage";
import { OfficesPage } from "@/features/admin/offices/OfficesPage";
import { RegistrationsPage } from "@/features/admin/registrations/RegistrationsPage";
import { ReportsPage } from "@/features/admin/reports/ReportsPage";
import { AdminScannerPage } from "@/features/admin/scanner/AdminScannerPage";
import { ScannerPage } from "@/features/admin/scanner/ScannerPage";
import { SchedulesPage } from "@/features/admin/schedules/SchedulesPage";
import { SettingsPage } from "@/features/admin/settings/SettingsPage";
import { ChangePasswordPage } from "@/features/auth/pages/ChangePasswordPage";
import { ForgotPasswordPage } from "@/features/auth/pages/ForgotPasswordPage";
import { LoginPage } from "@/features/auth/pages/LoginPage";
import { PendingApproval } from "@/features/auth/pages/PendingApproval";
import { RegisterPage } from "@/features/auth/pages/RegisterPage";
import { InternDashboardPage } from "@/features/intern/dashboard/InternDashboardPage";
import { InternDtrPage } from "@/features/intern/dtr/InternDtrPage";
import { InternProfilePage } from "@/features/intern/profile/InternProfilePage";
import { NotificationsPage } from "@/features/notifications/NotificationsPage";
import type { UserRole } from "@/types/auth";

function FullPageLoader() {
  return <LoadingAnimation fullScreen label="Loading session..." />;
}

function RootLayout() {
  const navigation = useNavigation();

  return (
    <Suspense fallback={<LoadingAnimation fullScreen label="Loading..." />}>
      {navigation.state !== "idle" && (
        <LoadingAnimation overlay label="Loading..." />
      )}
      <Outlet />
    </Suspense>
  );
}

function RoleRedirect() {
  const { user, isLoading } = useAuth();
  if (isLoading) return <FullPageLoader />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.must_change_password) {
    return <Navigate to="/change-password" replace />;
  }
  return <Navigate to={user.role === "admin" ? "/admin" : "/intern"} replace />;
}

function GuestRoute() {
  const { user, isLoading } = useAuth();
  if (isLoading) return <FullPageLoader />;
  if (user) {
    if (user.must_change_password) {
      return <Navigate to="/change-password" replace />;
    }
    return (
      <Navigate to={user.role === "admin" ? "/admin" : "/intern"} replace />
    );
  }
  return <Outlet />;
}

/* Route guard strictly for authenticated users who must replace an admin-issued temporary password */
function PasswordChangeRoute() {
  const { user, isLoading } = useAuth();
  if (isLoading) return <FullPageLoader />;
  if (!user || user.account_status !== "active") {
    return <Navigate to="/login" replace />;
  }
  if (!user.must_change_password) {
    return (
      <Navigate to={user.role === "admin" ? "/admin" : "/intern"} replace />
    );
  }
  return <Outlet />;
}

function ProtectedRoute({ allowedRole }: { allowedRole: UserRole }) {
  const { user, isLoading } = useAuth();
  if (isLoading) return <FullPageLoader />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.account_status !== "active") return <Navigate to="/login" replace />;
  if (user.must_change_password) {
    return <Navigate to="/change-password" replace />;
  }
  if (user.role !== allowedRole) {
    return (
      <Navigate to={user.role === "admin" ? "/admin" : "/intern"} replace />
    );
  }
  return <Outlet />;
}

/* Lock kiosk browser to /scanner and block navigation to /admin, /intern, or /login with 403 Forbidden */
function KioskLockGuard() {
  if (isKioskLocked()) {
    return <StatusErrorPage status={403} />;
  }

  return <Outlet />;
}

export const appRoutes: RouteObject[] = [
  {
    element: <RootLayout />,
    children: [
      {
        path: "/scanner/:code",
        element: <ScannerPage />,
      },
      {
        path: "/scanner",
        element: <ProtectedRoute allowedRole="admin" />,
        children: [{ index: true, element: <ScannerPage /> }],
      },
      {
        element: <KioskLockGuard />,
        children: [
          { path: "/", element: <RoleRedirect /> },
          {
            element: <GuestRoute />,
            children: [
              { path: "/login", element: <LoginPage /> },
              { path: "/register", element: <RegisterPage /> },
              { path: "/forgot-password", element: <ForgotPasswordPage /> },
              { path: "/pending-approval", element: <PendingApproval /> },
            ],
          },
          {
            element: <PasswordChangeRoute />,
            children: [
              { path: "/change-password", element: <ChangePasswordPage /> },
            ],
          },
          {
            path: "/admin",
            element: <ProtectedRoute allowedRole="admin" />,
            children: [
              { path: "id-template", element: <IdTemplateEditorPage /> },
              {
                element: <AppShell navItems={ADMIN_NAV_ITEMS} />,
                children: [
                  { index: true, element: <AdminDashboardPage /> },
                  { path: "scanner", element: <AdminScannerPage /> },
                  { path: "registrations", element: <RegistrationsPage /> },
                  { path: "interns", element: <InternsPage /> },
                  { path: "interns/:id", element: <InternDetailPage /> },
                  { path: "interns/:id/id-card", element: <InternIdCardPage /> },
                  { path: "offices", element: <OfficesPage /> },
                  { path: "attendance", element: <AttendancePage /> },
                  { path: "schedules", element: <SchedulesPage /> },
                  { path: "holidays", element: <HolidaysPage /> },
                  { path: "reports", element: <ReportsPage /> },
                  { path: "audit-logs", element: <AuditLogsPage /> },
                  { path: "backups", element: <BackupsPage /> },
                  { path: "settings", element: <SettingsPage /> },
                  { path: "notifications", element: <NotificationsPage /> },
                ],
              },
            ],
          },
          {
            path: "/intern",
            element: <ProtectedRoute allowedRole="intern" />,
            children: [
              {
                element: <AppShell navItems={INTERN_NAV_ITEMS} />,
                children: [
                  { index: true, element: <InternDashboardPage /> },
                  { path: "dtr", element: <InternDtrPage /> },
                  { path: "profile", element: <InternProfilePage /> },
                  { path: "notifications", element: <NotificationsPage /> },
                ],
              },
            ],
          },
        ],
      },
      { path: "*", element: <StatusErrorPage status={404} /> },
    ],
  },
];

export const router = createBrowserRouter(appRoutes);
