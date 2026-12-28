import { QueryClientContext } from "@tanstack/react-query";
import { useContext, useEffect, useState } from "react";
import { ChevronDown, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import { NavLink, matchPath, useLocation, useNavigate } from "react-router-dom";
import dswdHorizontalLogo from "@/assets/dswd-ojt-dtr-horizontal-logo.svg";
import dswdSquareLogo from "@/assets/dswd-ojt-dtr-logo.svg";
import {
  isNavGroup,
  type NavGroupItem,
  type NavItem,
} from "@/components/layout/navItems";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { adminScannerRecentQueryOptions } from "@/lib/api/endpoints/scanner";
import { cn } from "@/lib/utils";
import { Tooltip } from "@/components/ui/tooltip";

interface SidebarProps {
  items: NavItem[];
  mobileOpen: boolean;
  onCloseMobile: () => void;
  defaultCollapsed?: boolean;
}

/* Checks whether any child route inside a nav group matches the current path */
function isGroupActive(group: NavGroupItem, pathname: string): boolean {
  return group.children.some((child) =>
    Boolean(matchPath({ path: child.to, end: child.end ?? false }, pathname)),
  );
}

/* Renders an expandable nav group in expanded sidebar or a flyout popover when collapsed */
function SidebarNavGroup({
  item,
  collapsed,
  isOpen,
  hasActiveChild,
  pathname,
  onToggle,
  onNavigate,
}: {
  item: NavGroupItem;
  collapsed: boolean;
  isOpen: boolean;
  hasActiveChild: boolean;
  pathname: string;
  onToggle: () => void;
  onNavigate?: () => void;
}) {
  const Icon = item.icon;
  const navigate = useNavigate();
  const activeChildIndex = item.children.findIndex((child) =>
    Boolean(matchPath({ path: child.to, end: child.end ?? false }, pathname)),
  );

  /* Collapsed desktop rail: open sub-items in a right-aligned flyout menu */
  if (collapsed) {
    return (
      <DropdownMenu>
        <Tooltip content={item.label} side="right" wrapperClassName="block w-full">
          <DropdownMenuTrigger
            aria-label={item.label}
            className={cn(
            "group flex w-full cursor-pointer items-center justify-center rounded-lg border py-1.5 text-[12px] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring/40",
            hasActiveChild
              ? "border-primary/15 bg-sidebar-accent font-semibold text-sidebar-accent-foreground"
              : "border-transparent font-medium text-sidebar-foreground hover:bg-slate-200/60 hover:text-foreground",
          )}
        >
          <Icon
            className={cn(
              "size-4 shrink-0 transition-colors duration-150",
              hasActiveChild
                ? "text-sidebar-accent-foreground"
                : "text-muted-foreground group-hover:text-foreground",
            )}
            strokeWidth={hasActiveChild ? 2.1 : 1.75}
            aria-hidden="true"
          />
          </DropdownMenuTrigger>
        </Tooltip>
        <DropdownMenuContent side="right" align="start" sideOffset={10}>
          <DropdownMenuGroup>
            <DropdownMenuLabel>{item.label}</DropdownMenuLabel>
            {item.children.map((child, idx) => {
              const ChildIcon = child.icon;
              const childActive = idx === activeChildIndex;
              return (
                <DropdownMenuItem
                  key={child.to}
                  onClick={() => {
                    navigate(child.to);
                    onNavigate?.();
                  }}
                  className={cn(
                    "cursor-pointer gap-2",
                    childActive && "bg-accent font-semibold text-primary",
                  )}
                >
                  <ChildIcon
                    className={cn(
                      "size-3.5 shrink-0",
                      childActive ? "text-primary" : "text-muted-foreground",
                    )}
                    strokeWidth={childActive ? 2.1 : 1.75}
                    aria-hidden="true"
                  />
                  <span>{child.label}</span>
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  /* Expanded desktop or mobile drawer: accordion toggle with nested sub-links */
  return (
    <div>
      <Tooltip content={item.label} side="right" wrapperClassName="block w-full">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={isOpen}
        className={cn(
          "group flex w-full cursor-pointer items-center gap-2.5 rounded-lg border px-2.5 py-1.5 text-[12px] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring/40",
          hasActiveChild
            ? "border-primary/15 bg-sidebar-accent/70 font-semibold text-sidebar-accent-foreground"
            : "border-transparent font-medium text-sidebar-foreground hover:bg-slate-200/60 hover:text-foreground",
        )}
      >
        <Icon
          className={cn(
            "size-4 shrink-0 transition-colors duration-150",
            hasActiveChild
              ? "text-sidebar-accent-foreground"
              : "text-muted-foreground group-hover:text-foreground",
          )}
          strokeWidth={hasActiveChild ? 2.1 : 1.75}
          aria-hidden="true"
        />
        <span className="flex-1 truncate text-left tracking-[-0.01em]">
          {item.label}
        </span>
        <ChevronDown
          className={cn(
            "size-3.5 shrink-0 text-muted-foreground transition-transform duration-150 group-hover:text-foreground",
            isOpen && "rotate-180",
            hasActiveChild && "text-sidebar-accent-foreground",
          )}
          aria-hidden="true"
        />
        </button>
      </Tooltip>

      {isOpen && (
        /* Tree-root connector list with curved neutral branch lines joining each child */
        <ul className="relative mt-1 space-y-0.5 pl-[30px]">
          {item.children.map((child, idx) => {
            const ChildIcon = child.icon;
            const isFirst = idx === 0;
            const isLast = idx === item.children.length - 1;

            return (
              <li key={child.to} className="relative">
                {/* Continuous vertical trunk running down to remaining siblings */}
                {!isLast && (
                  <span
                    aria-hidden="true"
                    className={cn(
                      "pointer-events-none absolute -left-3 -bottom-0.5 w-[1.5px] bg-slate-300",
                      isFirst ? "-top-1" : "-top-0.5",
                    )}
                  />
                )}

                {/* Curved L-branch elbow connecting the vertical trunk into this child item */}
                <span
                  aria-hidden="true"
                  className={cn(
                    "pointer-events-none absolute -left-3 w-3 rounded-bl-[7px] border-b-[1.5px] border-l-[1.5px] border-slate-300",
                    isFirst
                      ? "-top-1 h-[calc(50%+4px)]"
                      : "-top-0.5 h-[calc(50%+2px)]",
                  )}
                />

                <Tooltip
                  content={child.label}
                  side="right"
                  wrapperClassName="block w-full"
                >
                  <NavLink
                    to={child.to}
                    end={child.end}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      cn(
                        "group/sub flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-[12px] tracking-[-0.01em] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring/40",
                        isActive
                          ? "bg-sidebar-accent font-semibold text-sidebar-accent-foreground"
                          : "font-medium text-muted-foreground hover:bg-slate-200/60 hover:text-foreground",
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <ChildIcon
                          className={cn(
                            "size-3.5 shrink-0 transition-colors duration-150",
                            isActive
                              ? "text-sidebar-accent-foreground"
                              : "text-muted-foreground/80 group-hover/sub:text-foreground",
                          )}
                          strokeWidth={isActive ? 2.1 : 1.75}
                          aria-hidden="true"
                        />
                        <span className="truncate">{child.label}</span>
                      </>
                    )}
                  </NavLink>
                </Tooltip>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function SidebarContent({
  items,
  onNavigate,
  collapsed = false,
  onToggleCollapse,
}: {
  items: NavItem[];
  onNavigate?: () => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}) {
  const { pathname } = useLocation();
  const queryClient = useContext(QueryClientContext);
  const [openOverrides, setOpenOverrides] = useState<Record<string, boolean>>(
    {},
  );

  /* Prefetch recent scans on hover/focus so opening Admin QR Scanner renders instantly */
  const handlePrefetchRoute = (to: string) => {
    if (to === "/admin/scanner" && queryClient) {
      void queryClient.prefetchQuery(adminScannerRecentQueryOptions());
    }
  };

  /* Toggles a single nav group while preserving auto-open for active routes */
  const toggleGroup = (label: string, currentlyOpen: boolean) => {
    setOpenOverrides((prev) => ({ ...prev, [label]: !currentlyOpen }));
  };

  return (
    <div className="flex h-full flex-col bg-sidebar">
      <div
        className={cn(
          "flex min-h-14 items-center justify-center border-b border-sidebar-border/80 py-3.5",
          collapsed ? "px-2.5" : "px-5",
        )}
      >
        <img
          src={collapsed ? dswdSquareLogo : dswdHorizontalLogo}
          alt="DSWD"
          className={
            collapsed
              ? "size-9 object-contain"
              : "h-12 w-auto max-w-full object-contain"
          }
        />
      </div>

      <nav
        aria-label="Primary navigation"
        className="flex-1 overflow-y-auto bg-sidebar px-2.5 pt-7 pb-2.5 text-sidebar-foreground"
      >
        <div
          className={cn(
            "mb-4 flex items-center",
            collapsed ? "justify-center" : "justify-between px-1",
          )}
        >
          {!collapsed && (
            <div className="flex min-w-0 items-center gap-1.5">
              <p className="truncate text-[10px] font-semibold uppercase tracking-[0.08em] text-blue-800">
                Navigation Menu
              </p>
            </div>
          )}
          {onToggleCollapse && (
            <Tooltip content={collapsed ? "Expand sidebar" : "Collapse sidebar"} side="right">
              <button
                type="button"
                onClick={onToggleCollapse}
                aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                className="inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md border border-sidebar-border bg-white text-muted-foreground shadow-2xs transition-all duration-150 hover:scale-105 hover:border-primary/30 hover:bg-sidebar-accent hover:text-primary active:scale-95"
              >
                {collapsed ? (
                  <PanelLeftOpen className="size-3.5" aria-hidden="true" />
                ) : (
                  <PanelLeftClose className="size-3.5" aria-hidden="true" />
                )}
              </button>
            </Tooltip>
          )}
        </div>

        <div className="space-y-1">
          {items.map((item) => {
            if (isNavGroup(item)) {
              const hasActiveChild = isGroupActive(item, pathname);
              const isOpen = openOverrides[item.label] ?? hasActiveChild;

              return (
                <SidebarNavGroup
                  key={item.label}
                  item={item}
                  collapsed={collapsed}
                  isOpen={isOpen}
                  hasActiveChild={hasActiveChild}
                  pathname={pathname}
                  onToggle={() => toggleGroup(item.label, isOpen)}
                  onNavigate={onNavigate}
                />
              );
            }

            const Icon = item.icon;

            return (
              <Tooltip key={item.to} content={item.label} side="right" wrapperClassName="block w-full">
                <NavLink
                  to={item.to}
                  end={item.end}
                  onClick={onNavigate}
                  onMouseEnter={() => handlePrefetchRoute(item.to)}
                  onFocus={() => handlePrefetchRoute(item.to)}
                  aria-label={collapsed ? item.label : undefined}
                className={({ isActive }) =>
                  cn(
                    "group flex cursor-pointer items-center rounded-lg border py-1.5 text-[12px] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring/40",
                    collapsed ? "justify-center px-0" : "gap-2.5 px-2.5",
                    isActive
                      ? "border-primary/15 bg-sidebar-accent font-semibold text-sidebar-accent-foreground"
                      : "border-transparent font-medium text-sidebar-foreground hover:bg-slate-200/60 hover:text-foreground",
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      className={cn(
                        "size-4 shrink-0 transition-colors duration-150",
                        isActive
                          ? "text-sidebar-accent-foreground"
                          : "text-muted-foreground group-hover:text-foreground",
                      )}
                      strokeWidth={isActive ? 2.1 : 1.75}
                      aria-hidden="true"
                    />
                    {!collapsed && (
                      <span className="truncate tracking-[-0.01em]">
                        {item.label}
                      </span>
                    )}
                  </>
                )}
                </NavLink>
              </Tooltip>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

export function Sidebar({
  items,
  mobileOpen,
  onCloseMobile,
  defaultCollapsed = false,
}: SidebarProps) {
  const [collapsed, setCollapsed] = useState(defaultCollapsed);

  useEffect(() => {
    setCollapsed(defaultCollapsed);
  }, [defaultCollapsed]);

  return (
    <>
      <aside
        className={cn(
          "relative z-20 hidden shrink-0 border-r border-sidebar-border bg-sidebar transition-[width] duration-200 lg:block",
          collapsed ? "w-[58px]" : "w-52",
        )}
      >
        <div className="sticky top-0 h-screen">
          <SidebarContent
            items={items}
            collapsed={collapsed}
            onToggleCollapse={() => setCollapsed((prev) => !prev)}
          />
        </div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/35 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex w-56 max-w-[80vw] flex-col border-r-2 border-sidebar-border bg-sidebar shadow-xl">
            <Tooltip content="Close navigation" side="left">
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close navigation"
                className="absolute top-3.5 right-3 cursor-pointer rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="size-4" />
              </button>
            </Tooltip>
            <SidebarContent
              items={items}
              onNavigate={onCloseMobile}
            />
          </aside>
        </div>
      )}
    </>
  );
}
