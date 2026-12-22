import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Button } from '../ui/shadcn';
import Tooltip from '../ui/Tooltip';
import {
  buildCommunityPracticeExport,
  serializeCommunityPracticeExport,
} from '../../practiceReport/communityExport.js';
import {
  addDaysToKey,
  formatWeekdayLabel,
  listCompletePeriods,
  previousCompletePeriod,
  type PracticeDatePeriod,
  type PracticePeriodKind,
} from '../../practiceReport/dates.js';
import {
  buildPracticePeriodReport,
  findLatestRecordedDate,
  formatPracticeDateLabel,
  formatRecordedPracticeDuration,
  normalizePracticeReportDays,
  type PracticeReportDay,
} from '../../practiceReport/practiceStats.js';
import { communityPracticeCalendarText as calendarCopy } from '../../communityPracticeCalendarConfig';
import { communityPracticeReportText as copy } from '../../communityPracticeReportConfig';
import { communityText } from '../../communityScoresConfig';
import type { CommunityPracticeCalendarData, CommunityPracticeCalendarDayRow } from '../../services/communityPracticeCalendar';
import type { CommunityPracticeCalendarStatus } from '../../hooks/useCommunityPracticeCalendar';
import { toPracticeDateKey } from '../../services/practiceDate';

export interface CommunityPracticeReportProps {
  readonly status: CommunityPracticeCalendarStatus;
  readonly rows: readonly CommunityPracticeCalendarDayRow[];
  readonly today: Date;
  readonly calendar: CommunityPracticeCalendarData | null;
}

function toPracticeReportDays(
  rows: readonly CommunityPracticeCalendarDayRow[],
): readonly PracticeReportDay[] {
  return rows.map(row => ({
    date: row.date,
    participants: row.participant_count,
    practiceCount: row.practice_count,
    durationSeconds: row.duration_seconds,
  }));
}

function createExportFileName(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `hh-jianpu-community-practice-${year}${month}${day}.json`;
}

interface PeriodBodyProps {
  readonly report: ReturnType<typeof buildPracticePeriodReport>;
  readonly expanded: boolean;
  readonly reference: Date;
}

const PeriodDetailList: React.FC<PeriodBodyProps> = ({ report, expanded, reference }) => {
  if (!expanded) return null;
  return (
    <div data-community-practice-daily="" className="mt-3 border-t border-divider pt-3">
      <h3 className="text-xs font-semibold text-ink">{copy.dailyHeading}</h3>
      <ul className="mt-2 space-y-1.5">
        {report.days.map((day) => {
          const dateLabel = formatPracticeDateLabel(day.date, reference.getFullYear());
          const weekday = formatWeekdayLabel(day.date);
          const detail = day.recorded
            ? `${copy.participants(day.participants)} · ${copy.practiceCount(day.practiceCount)} · ${
              day.durationSeconds > 0
                ? formatRecordedPracticeDuration(day.durationSeconds)
                : copy.durationMissing
            }`
            : copy.dailyNoRecord;
          return (
            <li
              key={day.date}
              aria-label={copy.dailyAriaLabel(`${dateLabel} ${weekday}`, detail)}
              className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 rounded-md bg-canvas px-2.5 py-1.5 text-xs"
            >
              <span className="font-medium text-ink">{dateLabel} {weekday}</span>
              <span className={day.recorded ? 'text-secondary' : 'text-secondary/70'}>{detail}</span>
            </li>
          );
        })}
      </ul>
      {report.milestone && (
        <p
          data-community-practice-milestone=""
          className="mt-3 rounded-md border border-link/20 bg-link-soft px-3 py-2 text-xs leading-5 text-link"
        >
          {report.milestone.text}
          <span className="ml-2 text-secondary">
            {copy.milestoneReached(report.milestone.achievedDate)}
          </span>
        </p>
      )}
    </div>
  );
};

/**
 * 社区练习周报 / 月报：
 * 复用社区日历已加载的公开日汇总，不额外请求；默认看上一个完整周。
 */
export const CommunityPracticeReport: React.FC<CommunityPracticeReportProps> = ({
  status,
  rows,
  today,
  calendar,
}) => {
  const [kind, setKind] = useState<PracticePeriodKind>('week');
  const [selectedStartKey, setSelectedStartKey] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const reportRef = useRef<HTMLDivElement>(null);

  const todayKey = toPracticeDateKey(today);
  const rangeStartKey = calendar?.weeks[0]?.days[0]?.dateKey ?? todayKey;
  const reportDays = useMemo(() => normalizePracticeReportDays(toPracticeReportDays(rows)), [rows]);
  const completePeriods = useMemo(
    () => (status === 'ready'
      ? listCompletePeriods(kind, rangeStartKey, todayKey)
      : []),
    [kind, rangeStartKey, status, todayKey],
  );
  const defaultPeriod = useMemo(
    () => previousCompletePeriod(kind, today),
    [kind, today],
  );
  const lastCompletePeriod = completePeriods[completePeriods.length - 1] ?? null;
  const selectedPeriod: PracticeDatePeriod | null = useMemo(() => {
    if (completePeriods.length === 0) return null;
    const matched = selectedStartKey
      ? completePeriods.find(period => period.startKey === selectedStartKey)
      : undefined;
    if (matched) return matched;
    return completePeriods.find(period => period.startKey === defaultPeriod.startKey)
      ?? lastCompletePeriod;
  }, [completePeriods, defaultPeriod.startKey, lastCompletePeriod, selectedStartKey]);

  const isLatestPeriod = selectedPeriod !== null
    && lastCompletePeriod !== null
    && selectedPeriod.startKey === lastCompletePeriod.startKey;
  const report = useMemo(() => {
    if (status !== 'ready' || !selectedPeriod) return null;
    return buildPracticePeriodReport(reportDays, selectedPeriod, {
      prefix: isLatestPeriod ? undefined : (kind === 'week' ? '这一周' : '这个月'),
      referenceYear: today.getFullYear(),
    });
  }, [isLatestPeriod, kind, reportDays, selectedPeriod, status, today]);

  const selectedIndex = selectedPeriod
    ? completePeriods.findIndex(period => period.startKey === selectedPeriod.startKey)
    : -1;
  const canPrevious = selectedIndex > 0;
  const canNext = selectedIndex >= 0 && selectedIndex < completePeriods.length - 1;

  const latestRecordedDate = useMemo(() => {
    if (!selectedPeriod || report?.recordedDays !== 0) return null;
    return findLatestRecordedDate(reportDays, addDaysToKey(selectedPeriod.startKey, -1));
  }, [report?.recordedDays, reportDays, selectedPeriod]);
  const latestRecordedPeriod = useMemo(() => {
    if (!latestRecordedDate) return null;
    return completePeriods.find(period => (
      period.startKey <= latestRecordedDate && latestRecordedDate <= period.endKey
    )) ?? null;
  }, [completePeriods, latestRecordedDate]);

  const handleKindChange = useCallback((nextKind: PracticePeriodKind) => {
    setKind(nextKind);
    setSelectedStartKey(null);
    setExpanded(false);
  }, []);

  const handleNavigate = useCallback((delta: number) => {
    if (selectedIndex < 0) return;
    const next = completePeriods[selectedIndex + delta];
    if (!next) return;
    setSelectedStartKey(next.startKey);
    setExpanded(false);
  }, [completePeriods, selectedIndex]);

  const handleJumpLatest = useCallback(() => {
    if (!latestRecordedPeriod) return;
    setSelectedStartKey(latestRecordedPeriod.startKey);
    setExpanded(false);
  }, [latestRecordedPeriod]);

  const handleToggleExpanded = useCallback(() => {
    setExpanded(previous => !previous);
  }, []);

  const handleExport = useCallback(() => {
    if (status !== 'ready' || !calendar) return;
    try {
      const now = new Date();
      const rangeStart = calendar.weeks[0]?.days[0]?.dateKey ?? rangeStartKey;
      const exportFile = buildCommunityPracticeExport(reportDays, rangeStart, todayKey, now);
      const text = serializeCommunityPracticeExport(exportFile);
      const blob = new Blob([text], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = createExportFileName(now);
      anchor.click();
      URL.revokeObjectURL(url);
      setExportNotice(copy.exported);
    } catch {
      setExportNotice(copy.exportError);
    }
  }, [calendar, rangeStartKey, reportDays, status, todayKey]);

  const noticeText = status === 'loading'
    ? calendarCopy.loading
    : status === 'unavailable'
      ? communityText.unavailable
      : status === 'error'
        ? calendarCopy.loadError
        : '';

  if (status !== 'ready') {
    return (
      <section
        aria-labelledby="community-practice-report-heading"
        className="mb-3 rounded-xl border border-divider bg-score-paper px-4 py-3 sm:px-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="community-practice-report-heading" className="text-sm font-semibold uppercase tracking-wider text-secondary">
            {copy.heading}
          </h2>
        </div>
        <p role={status === 'error' ? 'alert' : 'status'} className="mt-1 text-xs text-secondary">
          {noticeText}
        </p>
      </section>
    );
  }

  return (
    <section
      aria-labelledby="community-practice-report-heading"
      className="mb-3 rounded-xl border border-divider bg-score-paper px-4 py-3 sm:px-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 id="community-practice-report-heading" className="text-sm font-semibold uppercase tracking-wider text-secondary">
            {copy.heading}
          </h2>
          <div role="group" aria-label={copy.periodTabsAriaLabel} className="flex items-center gap-1">
            <Button
              variant="unstyled"
              size={null}
              type="button"
              aria-pressed={kind === 'week'}
              onClick={() => handleKindChange('week')}
              className={`rounded-md px-2 py-1 text-xs transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus ${
                kind === 'week' ? 'bg-link-soft font-semibold text-link' : 'text-secondary hover:bg-control hover:text-ink'
              }`}
            >
              {copy.weekTab}
            </Button>
            <Button
              variant="unstyled"
              size={null}
              type="button"
              aria-pressed={kind === 'month'}
              onClick={() => handleKindChange('month')}
              className={`rounded-md px-2 py-1 text-xs transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus ${
                kind === 'month' ? 'bg-link-soft font-semibold text-link' : 'text-secondary hover:bg-control hover:text-ink'
              }`}
            >
              {copy.monthTab}
            </Button>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <Tooltip content={copy.previousPeriod} placement="top">
            <Button
              variant="unstyled"
              size={null}
              type="button"
              aria-label={copy.previousPeriod}
              disabled={!canPrevious}
              onClick={() => handleNavigate(-1)}
              className="rounded px-1 text-base leading-none text-secondary transition-colors enabled:hover:bg-selection enabled:hover:text-link disabled:cursor-not-allowed disabled:opacity-30"
            >
              ‹
            </Button>
          </Tooltip>
          <Tooltip content={copy.nextPeriod} placement="top">
            <Button
              variant="unstyled"
              size={null}
              type="button"
              aria-label={copy.nextPeriod}
              disabled={!canNext}
              onClick={() => handleNavigate(1)}
              className="rounded px-1 text-base leading-none text-secondary transition-colors enabled:hover:bg-selection enabled:hover:text-link disabled:cursor-not-allowed disabled:opacity-30"
            >
              ›
            </Button>
          </Tooltip>
          <Tooltip content={copy.exportTip} placement="top">
            <Button
              variant="unstyled"
              size={null}
              type="button"
              onClick={handleExport}
              className="ml-1 rounded px-1.5 py-1 text-xs text-link transition-colors hover:text-link-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              {copy.exportButton}
            </Button>
          </Tooltip>
        </div>
      </div>

      {report && selectedPeriod ? (
        <div ref={reportRef} className="mt-2">
          <p data-community-practice-summary="" className="text-sm font-medium leading-6 text-ink">
            {report.summaryText}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-secondary">
            <span>{report.subline}</span>
            <Button
              variant="unstyled"
              size={null}
              type="button"
              aria-expanded={expanded}
              onClick={handleToggleExpanded}
              className="rounded px-1 py-0.5 text-link transition-colors hover:text-link-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              {expanded ? copy.hideDaily : copy.viewDaily}
            </Button>
          </div>
          {latestRecordedDate && (
            <p className="mt-2 text-xs text-secondary">
              {copy.latestRecordedPrefix}
              {formatPracticeDateLabel(latestRecordedDate, today.getFullYear())}
              {latestRecordedPeriod && (
                <Button
                  variant="unstyled"
                  size={null}
                  type="button"
                  onClick={handleJumpLatest}
                  className="ml-2 rounded px-1 py-0.5 text-link transition-colors hover:text-link-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                >
                  {copy.jumpLatest}
                </Button>
              )}
            </p>
          )}
          <PeriodDetailList report={report} expanded={expanded} reference={today} />
          {exportNotice && <p role="status" className="mt-2 text-xs text-secondary">{exportNotice}</p>}
        </div>
      ) : (
        <p className="mt-2 text-xs text-secondary">{copy.noCompletePeriod}</p>
      )}
    </section>
  );
};

export default CommunityPracticeReport;
