import { Menu } from "@base-ui/react/menu";
import { Popover } from "@base-ui/react/popover";
import {
  Bell,
  BellOff,
  ChevronDown,
  ChevronRight,
  LogOut,
  Menu as MenuIcon,
  Settings,
} from "lucide-react";
import { Fragment } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "@/app/providers/AuthProvider";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Tooltip } from "@/components/ui/tooltip";
import { AdminNotificationsPopover } from "@/features/admin/notifications/AdminNotificationsPopover";

interface HeaderProps {
  onOpenMobileMenu: () => void;
}

interface Crumb {
  label: string;
  to: string;
}

const SEGMENT_LABELS: Record<string, string> = {
  admin: "Admin",
  intern: "Intern",
  dtr: "Daily Time Record",
  registrations: "Registrations",
  interns: "Interns",
};

function formatSegment(segment: string, parent?: string): string {
  if (SEGMENT_LABELS[segment]) return SEGMENT_LABELS[segment];
  if (parent === "interns") return "Intern Profile";
  return segment
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function buildBreadcrumbs(pathname: string): Crumb[] {
  const segments = pathname.split("/").filter(Boolean);
  if (segments.length === 0) return [{ label: "Dashboard", to: "/" }];

  const crumbs: Crumb[] = segments.map((segment, index) => ({
    label: formatSegment(segment, segments[index - 1]),
    to: `/${segments.slice(0, index + 1).join("/")}`,
  }));

  if (
    segments.length === 1 &&
    (segments[0] === "admin" || segments[0] === "intern")
  ) {
    crumbs.push({ label: "Dashboard", to: `/${segments[0]}` });
  }

  return crumbs;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "AD";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function Header({ onOpenMobileMenu }: HeaderProps) {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const crumbs = buildBreadcrumbs(pathname);
  const isIntern = user?.role === "intern";
  const photoUrl = user?.intern_profile?.photo_url ?? null;
  const settingsPath = isIntern ? "/intern/profile" : "/admin/settings";
  const settingsLabel = isIntern ? "My Profile & ID" : "Settings";

  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-3 bg-card px-5 sm:px-8">
      <div className="flex min-w-0 items-center gap-2.5">
        <Tooltip content="Open navigation" side="bottom">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open navigation"
            className="inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
          >
            <MenuIcon className="size-4" aria-hidden="true" />
          </button>
        </Tooltip>

        <nav aria-label="Breadcrumb" className="min-w-0">
          <ol className="flex items-center gap-1.5 text-xs">
            {crumbs.map((crumb, index) => {
              const isLast = index === crumbs.length - 1;
              return (
                <Fragment key={`${crumb.to}-${crumb.label}`}>
                  {index > 0 && (
                    <li aria-hidden="true" className="text-muted-foreground/55">
                      <ChevronRight className="size-3.5" />
                    </li>
                  )}
                  <li className="min-w-0 truncate">
                    {isLast ? (
                      <span
                        aria-current="page"
                        className="font-semibold text-foreground"
                      >
                        {crumb.label}
                      </span>
                    ) : (
                      <Link
                        to={crumb.to}
                        className="font-medium text-muted-foreground transition-colors hover:text-primary"
                      >
                        {crumb.label}
                      </Link>
                    )}
                  </li>
                </Fragment>
              );
            })}
          </ol>
        </nav>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {user?.role === "admin" ? (
          <AdminNotificationsPopover />
        ) : (
          <Popover.Root>
            <Tooltip content="Notifications" side="bottom">
              <Popover.Trigger
                aria-label="Notifications"
                className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[popup-open]:bg-accent data-[popup-open]:text-accent-foreground"
              >
                <Bell className="size-[18px]" />
              </Popover.Trigger>
            </Tooltip>
            <Popover.Portal>
              <Popover.Positioner sideOffset={10} align="end" className="z-50">
                <Popover.Popup className="w-80 origin-top-right overflow-hidden rounded-xl border border-border bg-card shadow-lg ring-1 ring-black/5 outline-none transition-[opacity,transform] duration-200 ease-out data-[starting-style]:-translate-y-1.5 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 data-[ending-style]:-translate-y-1.5 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 motion-reduce:transition-none">
                  <div className="flex items-center justify-between border-b border-border/80 px-4 py-3">
                    <Popover.Title className="text-xs font-semibold text-foreground">
                      Notifications
                    </Popover.Title>
                    <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                      0 unread
                    </span>
                  </div>
                  <div className="flex flex-col items-center justify-center px-4 py-8 text-center">
                    <span
                      aria-hidden="true"
                      className="inline-flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground"
                    >
                      <BellOff className="size-4" />
                    </span>
                    <Popover.Description className="mt-2.5 text-xs font-medium text-foreground">
                      No new notifications.
                    </Popover.Description>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      You&apos;re all caught up for now.
                    </p>
                  </div>
                </Popover.Popup>
              </Popover.Positioner>
            </Popover.Portal>
          </Popover.Root>
        )}

        <span
          aria-hidden="true"
          className="hidden h-5 w-px bg-border/80 sm:block"
        />

        <Menu.Root>
          <Tooltip content="Account menu" side="bottom">
            <Menu.Trigger
              aria-label="Account menu"
              className="group inline-flex cursor-pointer items-center gap-2.5 rounded-xl px-2 py-1 text-left transition-colors duration-150 hover:bg-muted/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[popup-open]:bg-muted"
            >
            <Avatar className="size-8 ring-1 ring-primary/20 transition-shadow duration-150 group-hover:ring-primary/35">
              {photoUrl && (
                <AvatarImage src={photoUrl} alt={user?.name ?? ""} />
              )}
              <AvatarFallback className="tracking-tight">
                {getInitials(user?.name ?? "")}
              </AvatarFallback>
            </Avatar>
            {user && (
              <span className="hidden min-w-0 flex-col sm:flex">
                <span className="max-w-36 truncate text-xs font-semibold leading-tight text-foreground">
                  {user.name}
                </span>
                <span className="truncate text-[11px] leading-tight capitalize text-muted-foreground">
                  {user.role}
                </span>
              </span>
            )}
            <ChevronDown
              aria-hidden="true"
              className="hidden size-3.5 shrink-0 text-muted-foreground transition-transform duration-200 ease-out group-data-[popup-open]:rotate-180 motion-reduce:transition-none sm:block"
            />
            </Menu.Trigger>
          </Tooltip>
          <Menu.Portal>
            <Menu.Positioner sideOffset={10} align="end" className="z-50">
              <Menu.Popup className="w-64 origin-top-right overflow-hidden rounded-xl border border-border bg-card p-1.5 shadow-lg ring-1 ring-black/5 outline-none transition-[opacity,transform] duration-200 ease-out data-[starting-style]:-translate-y-1.5 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 data-[ending-style]:-translate-y-1.5 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 motion-reduce:transition-none">
                {user && (
                  <>
                    <div className="flex items-center gap-2.5 rounded-lg bg-muted/50 px-2.5 py-2.5">
                      <Avatar className="size-9 ring-1 ring-primary/20">
                        {photoUrl && (
                          <AvatarImage src={photoUrl} alt={user.name} />
                        )}
                        <AvatarFallback className="tracking-tight">
                          {getInitials(user.name)}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <p className="truncate text-xs font-semibold leading-tight text-foreground">
                            {user.name}
                          </p>
                          <span className="shrink-0 rounded-full bg-accent px-1.5 py-0.5 text-[10px] font-medium capitalize text-accent-foreground">
                            {user.role}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-[11px] leading-tight text-muted-foreground">
                          {user.email}
                        </p>
                      </div>
                    </div>
                    <Menu.Separator className="my-1.5 h-px bg-border/80" />
                  </>
                )}

                <Menu.Item
                  onClick={() => void navigate(settingsPath)}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-foreground transition-colors outline-none data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground"
                >
                  <Settings className="size-3.5 text-muted-foreground" aria-hidden="true" />
                  {settingsLabel}
                </Menu.Item>

                <Menu.Separator className="my-1.5 h-px bg-border/80" />

                <Menu.Item
                  onClick={() => void logout()}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-destructive transition-colors outline-none data-[highlighted]:bg-destructive/10"
                >
                  <LogOut className="size-3.5" />
                  Sign out
                </Menu.Item>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      </div>

      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px]"
        style={{
          background:
            "linear-gradient(90deg, var(--dswd-red), var(--dswd-yellow), var(--dswd-primary))",
        }}
      />
    </header>
  );
}
