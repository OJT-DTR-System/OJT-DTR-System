import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { HolidaysPage } from '@/features/admin/holidays/HolidaysPage'
import { holidaysApi } from '@/lib/api/endpoints/holidays'
import type { Holiday, HolidayCandidate } from '@/types/holiday'

vi.mock('@/lib/api/endpoints/holidays', () => ({
  holidaysApi: {
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    listCandidates: vi.fn(),
    detect: vi.fn(),
    confirmCandidate: vi.fn(),
    dismissCandidate: vi.fn(),
  },
}))

const mockHoliday: Holiday = {
  id: 1,
  holiday_date: '2026-12-25',
  name: 'Christmas Day',
  type: 'regular',
  type_label: 'Regular Holiday',
  attendance_required: false,
  counts_toward_hours: false,
  notes: 'National holiday',
  created_at: '2026-12-01T08:00:00+08:00',
  updated_at: '2026-12-01T08:00:00+08:00',
}

const mockCandidate: HolidayCandidate = {
  id: 10,
  holiday_date: '2026-12-30',
  name: 'Rizal Day',
  suggested_type: 'regular',
  suggested_type_label: 'Regular Holiday',
  source: 'nager_date',
  source_ref: 'https://date.nager.at/api/v3/PublicHolidays/2026/PH',
  detected_at: '2026-12-01T02:00:00+08:00',
  status: 'pending',
  status_label: 'Pending',
  reviewed_at: null,
  holiday_id: null,
}

function renderHolidaysPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <HolidaysPage />
    </QueryClientProvider>,
  )
}

describe('HolidaysPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(holidaysApi.list).mockResolvedValue([mockHoliday])
    vi.mocked(holidaysApi.listCandidates).mockResolvedValue([mockCandidate])
  })

  it('renders calendar tab by default and switches between pending and confirmed tabs', async () => {
    const user = userEvent.setup()
    renderHolidaysPage()

    const calendarTab = screen.getByRole('tab', { name: /^calendar$/i })
    const pendingTab = screen.getByRole('tab', { name: /pending holidays/i })
    const confirmedTab = screen.getByRole('tab', { name: /confirmed holidays/i })

    expect(calendarTab).toHaveAttribute('aria-selected', 'true')
    expect((await screen.findAllByText('Christmas Day')).length).toBeGreaterThanOrEqual(1)
    expect((await screen.findAllByText('Rizal Day')).length).toBeGreaterThanOrEqual(1)
    expect(
      await screen.findByTitle(/Rizal Day — Regular Holiday \(Pending confirmation\)/i),
    ).toBeInTheDocument()
    expect(screen.queryByText('Pending Holiday Candidates')).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/filter by holiday type/i)).not.toBeInTheDocument()

    await user.click(pendingTab)
    expect(pendingTab).toHaveAttribute('aria-selected', 'true')
    expect(await screen.findByText('Pending Holiday Candidates')).toBeInTheDocument()
    expect(screen.getByText('Rizal Day')).toBeInTheDocument()

    await user.click(confirmedTab)
    expect(confirmedTab).toHaveAttribute('aria-selected', 'true')
    expect(await screen.findByLabelText(/filter by holiday type/i)).toBeInTheDocument()
    expect(screen.getByText('Christmas Day')).toBeInTheDocument()
  })

  it('triggers Nager.Date holiday detection and shows feedback banner', async () => {
    const user = userEvent.setup()
    vi.mocked(holidaysApi.detect).mockResolvedValue({
      years: [2026, 2027],
      fetched: 12,
      inserted: 3,
      skipped: 9,
      errors: [],
      status: 'ok',
    })

    renderHolidaysPage()
    await screen.findAllByText('Christmas Day')

    await user.click(screen.getByRole('button', { name: /check for holidays/i }))

    expect(holidaysApi.detect).toHaveBeenCalledTimes(1)
    expect(
      await screen.findByText(/found 3 new philippine holiday candidates/i),
    ).toBeInTheDocument()
  })

  it('opens add holiday dialog and submits a new holiday', async () => {
    const user = userEvent.setup()
    vi.mocked(holidaysApi.create).mockResolvedValue({
      ...mockHoliday,
      id: 2,
      holiday_date: '2026-12-18',
      name: 'Office Suspension',
      type: 'office_suspension',
      type_label: 'Office Suspension',
    })

    renderHolidaysPage()
    await screen.findAllByText('Christmas Day')

    await user.click(screen.getByRole('button', { name: /add holiday/i }))
    await user.type(screen.getByLabelText(/holiday name/i), 'Office Suspension')
    await user.selectOptions(screen.getByLabelText(/^holiday type$/i), 'office_suspension')

    const dialogSubmit = screen
      .getAllByRole('button', { name: /add holiday/i })
      .find((btn) => btn.getAttribute('type') === 'submit')
    expect(dialogSubmit).toBeDefined()
    await user.click(dialogSubmit!)

    await waitFor(() => {
      expect(holidaysApi.create).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Office Suspension',
          type: 'office_suspension',
          attendance_required: false,
          counts_toward_hours: false,
        }),
      )
    })
  })

  it('confirms and dismisses pending candidates from the pending holidays tab', async () => {
    const user = userEvent.setup()
    vi.mocked(holidaysApi.confirmCandidate).mockResolvedValue({
      ...mockHoliday,
      id: 3,
      holiday_date: '2026-12-30',
      name: 'Rizal Day',
    })
    vi.mocked(holidaysApi.dismissCandidate).mockResolvedValue({
      ...mockCandidate,
      status: 'dismissed',
      status_label: 'Dismissed',
    })

    renderHolidaysPage()
    await user.click(screen.getByRole('tab', { name: /pending holidays/i }))
    await screen.findByText('Rizal Day')

    await user.click(screen.getByRole('button', { name: /^confirm$/i }))
    await waitFor(() => {
      expect(holidaysApi.confirmCandidate).toHaveBeenCalledWith(10, {})
    })

    await user.click(screen.getByRole('button', { name: /^dismiss$/i }))
    await waitFor(() => {
      expect(holidaysApi.dismissCandidate).toHaveBeenCalledWith(10)
    })
  })

  it('requires a reason before removing a confirmed holiday from the confirmed holidays tab', async () => {
    const user = userEvent.setup()
    vi.mocked(holidaysApi.remove).mockResolvedValue({ message: 'Holiday removed.' })

    renderHolidaysPage()
    await user.click(screen.getByRole('tab', { name: /confirmed holidays/i }))
    await screen.findByText('Christmas Day')

    await user.click(screen.getByRole('button', { name: /remove christmas day/i }))
    await user.type(
      screen.getByLabelText(/reason for removal/i),
      'Duplicate holiday entry removed',
    )
    await user.click(screen.getByRole('button', { name: /^remove holiday$/i }))

    await waitFor(() => {
      expect(holidaysApi.remove).toHaveBeenCalledWith(1, 'Duplicate holiday entry removed')
    })
  })

  it('displays confirmed and pending holidays directly on calendar day cells with accurate colors and tooltips', async () => {
    renderHolidaysPage()

    const confirmedEvent = await screen.findByTitle(
      /Christmas Day — Regular Holiday \(Confirmed\)/i,
    )
    expect(confirmedEvent).toBeInTheDocument()
    const confirmedHost = confirmedEvent.closest('[style*="--fc-event-color"]')
    expect(confirmedHost).toHaveStyle({ '--fc-event-color': '#CE1126' })

    const pendingEvent = await screen.findByTitle(
      /Rizal Day — Regular Holiday \(Pending confirmation\)/i,
    )
    expect(pendingEvent).toBeInTheDocument()
    const pendingHost = pendingEvent.closest('[style*="--fc-event-color"]')
    expect(pendingHost).toHaveStyle({ '--fc-event-color': '#F59E0B' })

    const referenceEvent = await screen.findByTitle(
      /Christmas Eve — Special Non-Working \(PH reference · click to add\)/i,
    )
    expect(referenceEvent).toBeInTheDocument()
    expect(screen.queryByTitle(/Christmas Day — Regular Holiday \(PH reference/i)).not.toBeInTheDocument()
    expect(screen.queryByTitle(/Rizal Day — Regular Holiday \(PH reference/i)).not.toBeInTheDocument()
  })

  it('shows upcoming holidays for the viewed month in the calendar side panel and prefills reference holidays on click', async () => {
    const user = userEvent.setup()
    renderHolidaysPage()

    const sidePanel = await screen.findByRole('complementary', {
      name: /upcoming holidays in december 2026/i,
    })
    expect(sidePanel).toBeInTheDocument()
    expect(sidePanel).toHaveTextContent('Christmas Eve')
    expect(sidePanel).toHaveTextContent('Christmas Day')
    expect(sidePanel).toHaveTextContent('Rizal Day')
    expect(sidePanel).toHaveTextContent('Last Day of the Year')

    const christmasEveButton = Array.from(sidePanel.querySelectorAll('button')).find((btn) =>
      btn.textContent?.includes('Christmas Eve'),
    )
    expect(christmasEveButton).toBeDefined()
    await user.click(christmasEveButton!)

    expect(screen.getByLabelText(/holiday name/i)).toHaveValue('Christmas Eve')
    expect(screen.getByLabelText(/^date$/i)).toHaveValue('2026-12-24')
    expect(screen.getByLabelText(/^holiday type$/i)).toHaveValue('special_non_working')
  })

  it('allows admin to disable a confirmed holiday from the confirmed holidays tab', async () => {
    const user = userEvent.setup()
    vi.mocked(holidaysApi.update).mockResolvedValue({
      ...mockHoliday,
      is_active: false,
    })

    renderHolidaysPage()
    await user.click(screen.getByRole('tab', { name: /confirmed holidays/i }))
    await screen.findByText('Christmas Day')

    await user.click(screen.getByRole('button', { name: /disable christmas day/i }))

    await waitFor(() => {
      expect(holidaysApi.update).toHaveBeenCalledWith(
        1,
        expect.objectContaining({
          name: 'Christmas Day',
          is_active: false,
        }),
      )
    })
  })
})
