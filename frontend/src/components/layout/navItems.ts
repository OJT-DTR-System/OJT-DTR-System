import {
  Building2,
  CalendarClock,
  CalendarOff,
  CalendarRange,
  ClipboardCheck,
  ContactRound,
  DatabaseBackup,
  FileDown,
  IdCard,
  LayoutGrid,
  QrCode,
  ScanLine,
  ShieldCheck,
  UserPlus,
  UsersRound,
  type LucideIcon,
} from 'lucide-react'

export interface NavSubItem {
  label: string
  to: string
  icon: LucideIcon
  end?: boolean
}

export interface NavLinkItem {
  label: string
  to: string
  icon: LucideIcon
  end?: boolean
}

export interface NavGroupItem {
  label: string
  icon: LucideIcon
  children: NavSubItem[]
}

export type NavItem = NavLinkItem | NavGroupItem

/* Type guard distinguishing expandable nav groups from direct links */
export function isNavGroup(item: NavItem): item is NavGroupItem {
  return 'children' in item
}

/* Admin sidebar navigation grouped by domain to accommodate upcoming phases */
export const ADMIN_NAV_ITEMS: NavItem[] = [
  {
    label: 'Dashboard',
    to: '/admin',
    icon: LayoutGrid,
    end: true,
  },
  {
    label: 'QR Scanner',
    to: '/admin/scanner',
    icon: ScanLine,
  },
  {
    label: 'Interns',
    icon: UsersRound,
    children: [
      { label: 'All Interns', to: '/admin/interns', icon: ContactRound },
      { label: 'Registrations', to: '/admin/registrations', icon: UserPlus },
      { label: 'Offices', to: '/admin/offices', icon: Building2 },
      { label: 'ID Template', to: '/admin/id-template', icon: IdCard },
    ],
  },
  {
    label: 'Attendance',
    icon: CalendarClock,
    children: [
      {
        label: 'Daily Attendance',
        to: '/admin/attendance',
        icon: ClipboardCheck,
      },
      { label: 'Schedules', to: '/admin/schedules', icon: CalendarRange },
      { label: 'Holidays', to: '/admin/holidays', icon: CalendarOff },
    ],
  },
  {
    label: 'Reports',
    to: '/admin/reports',
    icon: FileDown,
  },
  {
    label: 'Audit Log',
    to: '/admin/audit-logs',
    icon: ShieldCheck,
  },
  {
    label: 'Backups',
    to: '/admin/backups',
    icon: DatabaseBackup,
  },
]

/* Intern sidebar navigation for read-only dashboard, profile, and QR pass */
export const INTERN_NAV_ITEMS: NavItem[] = [
  {
    label: 'Dashboard',
    to: '/intern',
    icon: LayoutGrid,
    end: true,
  },
  {
    label: 'My ID & QR',
    to: '/intern/profile',
    icon: QrCode,
  },
  {
    label: 'Daily Time Record',
    to: '/intern/dtr',
    icon: CalendarClock,
  },
]
