import CommunityEmptyState from './CommunityEmptyState';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '../ui/shadcn';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import ButtonTip from '../ui/ButtonTip';
import Modal from '../ui/Modal';
import Tooltip from '../ui/Tooltip';
import PracticeCalendarGrid from '../MyScores/PracticeCalendarGrid';
import CommunityAvatar from './CommunityAvatar';
import {
  PRACTICE_CALENDAR_CELL_SIZE,
  useVisiblePracticeCalendarWeeks,
} from '../../hooks/useVisiblePracticeCalendarWeeks';
import {
  COMMUNITY_PRACTICE_AVATAR_LIMIT,
  communityPracticeCalendarText as copy,
  formatCommunityPracticeDaySummary,
  formatCommunityPracticeParticipantNickname,
  getCommunityPracticeDaySummaryParts,
} from '../../communityPracticeCalendarConfig';
import { communityText } from '../../communityScoresConfig';
import { PRACTICE_CALENDAR_WEEK_COUNT } from '../../services/practiceCalendar';
import {
  buildCommunityPracticeCalendar,
  communityPracticeWeeksHaveData,
  type CommunityPracticeCalendarData,
  type CommunityPracticeCalendarDay,
  type CommunityPracticeCalendarWeek,
  type CommunityPracticeParticipantAvatar,
  type CommunityPracticeParticipantNickname,
} from '../../services/communityPracticeCalendar';
import { useCommunityPracticeCalendar } from '../../hooks/useCommunityPracticeCalendar';
import { toPracticeDateKey } from '../../services/practiceDate';
import { LEVEL_CLASSES } from '../MyScores/practiceCalendarStyles';

const LEGEND_LEVELS = [0, 1, 2, 3, 4] as const;

interface CommunityPracticeParticipantProfileProps {
  readonly nickname: CommunityPracticeParticipantNickname | undefined;
  readonly avatarUrl: CommunityPracticeParticipantAvatar | undefined;
}

/** 摘要头像气泡里的参与者资料：较大头像与昵称。 */
export const CommunityPracticeParticipantProfile: React.FC<CommunityPracticeParticipantProfileProps> = ({
  nickname, avatarUrl,
}) => (
  <span
    data-community-practice-popover=""
    className="flex max-w-[220px] items-center gap-2 text-left text-ink"
  >
    <CommunityAvatar avatarUrl={avatarUrl} size="sm" decorative />
    <span
      data-community-practice-nickname=""
      className="min-w-0 break-words text-xs font-medium leading-4"
    >
      {formatCommunityPracticeParticipantNickname(nickname)}
    </span>
  </span>
);

interface CommunityPracticeParticipantAvatarsProps {
  readonly participants: number;
  readonly avatars: readonly CommunityPracticeParticipantAvatar[];
  readonly nicknames: readonly CommunityPracticeParticipantNickname[];
}

/** 摘要「n 人」后的参与者头像栈：最多 5 个，悬停/聚焦/点按气泡显示昵称与头像，超出用 +N 省略徽标。 */
const CommunityPracticeParticipantAvatars: React.FC<CommunityPracticeParticipantAvatarsProps> = ({
  participants, avatars, nicknames,
}) => {
  const shown = avatars.slice(0, COMMUNITY_PRACTICE_AVATAR_LIMIT);
  if (shown.length === 0) return null;
  const hiddenCount = Math.max(0, participants - shown.length);
  return (
    <span
      role="group"
      aria-label={copy.participantStackAriaLabel}
      className="ml-1 inline-flex shrink-0 items-center align-middle"
    >
      {shown.map((avatarUrl, index) => {
        const nickname = formatCommunityPracticeParticipantNickname(nicknames[index]);
        return (
          <Tooltip
            key={`${avatarUrl ?? 'placeholder'}-${index}`}
            placement="top"
            tone="light"
            trigger="click"
            interactive
            content={
              <CommunityPracticeParticipantProfile
                nickname={nicknames[index]}
                avatarUrl={avatarUrl}
              />
            }
          >
            <Button variant="unstyled" size={null}
              type="button"
              data-community-practice-avatar=""
              aria-label={copy.participantAvatarAriaLabel(nickname)}
              className={`inline-flex shrink-0 cursor-pointer rounded-full ring-2 ring-score-paper transition-transform hover:z-10 hover:-translate-y-0.5 focus-visible:z-10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus${index > 0 ? ' -ml-1' : ''}`}
            >
              <CommunityAvatar avatarUrl={avatarUrl} size="xs" decorative />
            </Button>
          </Tooltip>
        );
      })}
      {hiddenCount > 0 && (
        <span
          data-community-practice-avatar-more=""
          aria-hidden="true"
          className="-ml-1 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-selection px-1 text-[10px] leading-none text-secondary ring-2 ring-score-paper"
        >
          {copy.avatarMore(hiddenCount)}
        </span>
      )}
    </span>
  );
};

export interface CommunityPracticeCalendarViewProps {
  readonly status: 'loading' | 'ready' | 'error' | 'unavailable';
  readonly calendar: CommunityPracticeCalendarData | null;
  readonly visibleWeeks: readonly CommunityPracticeCalendarWeek[];
  readonly today: Date;
  readonly selectedDateKey: string;
  readonly activeDateKey: string;
  readonly containerRef?: React.Ref<HTMLDivElement>;
  readonly canPrevDay: boolean;
  readonly canNextDay: boolean;
  readonly isTodaySelected: boolean;
  readonly onRetry: () => void;
  readonly onSelectDate: (dateKey: string) => void;
  readonly onHoverDate: (dateKey: string | null) => void;
  readonly onPrevDay: () => void;
  readonly onNextDay: () => void;
  readonly onBackToToday: () => void;
  readonly onOpenAbout: () => void;
  readonly onGridKeyDown: (event: React.KeyboardEvent<HTMLDivElement>) => void;
}

/** 社区练习记录卡片纯展示层，个人练习记录不会混入此组件。 */
export const CommunityPracticeCalendarView: React.FC<CommunityPracticeCalendarViewProps> = ({
  status,
  calendar,
  visibleWeeks,
  today,
  selectedDateKey,
  activeDateKey,
  containerRef,
  canPrevDay,
  canNextDay,
  isTodaySelected,
  onRetry,
  onSelectDate,
  onHoverDate,
  onPrevDay,
  onNextDay,
  onBackToToday,
  onOpenAbout,
  onGridKeyDown,
}) => {
  const hasVisibleData = status === 'ready' && calendar !== null
    && communityPracticeWeeksHaveData(visibleWeeks);
  const isReady = status === 'ready' && calendar !== null;
  const showGrid = isReady && hasVisibleData;

  const activeDay = isReady ? calendar.byDateKey.get(activeDateKey) : undefined;
  const selectedDay = isReady ? calendar.byDateKey.get(selectedDateKey) : undefined;
  const activeSummary = activeDay ? getCommunityPracticeDaySummaryParts(activeDay, today) : null;
  const summaryText = activeDay ? formatCommunityPracticeDaySummary(activeDay, today) : '';
  const selectedSummaryText = selectedDay
    ? formatCommunityPracticeDaySummary(selectedDay, today)
    : copy.empty;

  const flatDays = useMemo(() => visibleWeeks.flatMap(week => week.days), [visibleWeeks]);
  const todayIndex = useMemo(() => {
    const index = flatDays.findIndex(day => day.isToday);
    return index >= 0 ? index : flatDays.length - 1;
  }, [flatDays]);
  const selectedIndex = useMemo(
    () => flatDays.findIndex(day => day.dateKey === selectedDateKey),
    [flatDays, selectedDateKey],
  );

  const noticeText = status === 'loading'
    ? copy.loading
    : status === 'unavailable'
      ? communityText.unavailable
      : status === 'error'
        ? copy.loadError
        : copy.empty;

  const readDateKey = (event: React.SyntheticEvent): string | null => {
    const target = event.target as HTMLElement | null;
    const element = target?.closest?.<HTMLElement>('[data-date-key]');
    return element?.dataset.dateKey ?? null;
  };

  const handleGridClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const dateKey = readDateKey(event);
    if (dateKey) onSelectDate(dateKey);
  };

  const handleGridPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse') return;
    const dateKey = readDateKey(event);
    if (dateKey) onHoverDate(dateKey);
  };

  const cellClassName = (day: CommunityPracticeCalendarDay) => [
    'practice-heatmap-cell ring-inset rounded-[2px] transition-shadow duration-150',
    day.isFuture ? 'invisible' : LEVEL_CLASSES[day.level],
    !day.isFuture && day.dateKey === activeDateKey ? 'ring-1 ring-link' : 'hover:ring-1 hover:ring-link',
  ].filter(Boolean).join(' ');

  return (
    <section
      aria-labelledby="community-practice-heading"
      className="rounded-xl border border-divider bg-score-paper px-4 py-4 sm:px-5"
    >
      <div className="mb-3 flex flex-col gap-1 min-[660px]:flex-row min-[660px]:items-baseline min-[660px]:justify-between min-[660px]:gap-3">
        <h2 id="community-practice-heading" className="text-sm font-semibold uppercase tracking-wider text-secondary">
          {copy.heading}
        </h2>
        {showGrid && (
          <div className="flex min-w-0 items-center gap-1 min-[660px]:justify-end">
            <Tooltip content={copy.prevDay} placement="top">
              <Button variant="unstyled" size={null}
                type="button"
                aria-label={copy.prevDay}
                disabled={!canPrevDay}
                onClick={onPrevDay}
                className="inline-flex size-5 shrink-0 items-center justify-center rounded text-secondary transition-colors enabled:hover:bg-selection enabled:hover:text-link disabled:cursor-not-allowed disabled:opacity-30"
              >
                <ChevronLeft size={14} aria-hidden />
              </Button>
            </Tooltip>
            <p aria-live="polite" className="min-w-[180px] text-xs text-secondary">
              {activeSummary && activeDay ? (
                <>
                  {`${activeSummary.label}\u3000${activeSummary.participants} 人`}
                  <CommunityPracticeParticipantAvatars
                    participants={activeSummary.participants}
                    avatars={activeDay.participantAvatars}
                    nicknames={activeDay.participantNicknames}
                  />
                  {` · ${activeSummary.practiceCount} 遍 · ${activeSummary.duration}`}
                </>
              ) : summaryText}
            </p>
            <Tooltip content={copy.nextDay} placement="top">
              <Button variant="unstyled" size={null}
                type="button"
                aria-label={copy.nextDay}
                disabled={!canNextDay}
                onClick={onNextDay}
                className="inline-flex size-5 shrink-0 items-center justify-center rounded text-secondary transition-colors enabled:hover:bg-selection enabled:hover:text-link disabled:cursor-not-allowed disabled:opacity-30"
              >
                <ChevronRight size={14} aria-hidden />
              </Button>
            </Tooltip>
          </div>
        )}
      </div>

      <div ref={containerRef} className="w-full min-w-0 overflow-hidden pb-1">
        {showGrid ? (
          <PracticeCalendarGrid
            weeks={visibleWeeks}
            getCellClassName={cellClassName}
            bodyProps={{
              role: 'slider',
              tabIndex: 0,
              'aria-label': copy.gridAriaLabel,
              'aria-valuemin': 0,
              'aria-valuemax': Math.max(0, todayIndex),
              'aria-valuenow': Math.max(0, selectedIndex),
              'aria-valuetext': selectedSummaryText,
              onKeyDown: onGridKeyDown,
              onClick: handleGridClick,
              onPointerMove: handleGridPointerMove,
              onPointerLeave: () => onHoverDate(null),
              className: 'practice-calendar-fit cursor-crosshair touch-pan-y rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus',
            }}
          />
        ) : (
          <div
            role={status === 'error' ? 'alert' : 'status'}
            className="flex min-h-[122px] flex-col items-center justify-center gap-2 text-center text-[13px] text-secondary"
          >
            {status === 'loading' ? (
              <div className="w-full space-y-2" aria-busy="true">
                <span className="sr-only">{noticeText}</span>
                <div className="community-skeleton-bar h-3 w-1/3 rounded" />
                <div className="community-skeleton-bar h-24 rounded-md" />
              </div>
            ) : (
              <CommunityEmptyState calendar message={noticeText} />
            )}
            {status === 'error' && (
              <ButtonTip
                type="button"
                variant="nude"
                size="sm"
                tipContent={copy.loadError}
                onClick={onRetry}
                className="text-link"
              >
                {copy.retry}
              </ButtonTip>
            )}
          </div>
        )}
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[10px] text-secondary">
        {showGrid ? (
          <div className="flex items-center gap-1" role="img" aria-label={copy.legendAriaLabel}>
            <span>{copy.legendPeople}</span>
            <span>{copy.legendLess}</span>
            {LEGEND_LEVELS.map(level => (
              <span
                key={level}
                className={`rounded-[2px] ${LEVEL_CLASSES[level]}`}
                style={{ width: PRACTICE_CALENDAR_CELL_SIZE, height: PRACTICE_CALENDAR_CELL_SIZE }}
              />
            ))}
            <span>{copy.legendMore}</span>
          </div>
        ) : <span />}

        <div className="ml-auto flex items-center gap-2">
          <span>{copy.scope}</span>
          {showGrid && !isTodaySelected && (
            <Button variant="unstyled" size={null}
              type="button"
              onClick={onBackToToday}
              className="rounded px-1 py-0.5 text-link transition-colors hover:text-link-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              {copy.backToToday}
            </Button>
          )}
          <Button variant="unstyled" size={null}
            type="button"
            onClick={onOpenAbout}
            className="rounded px-1 py-0.5 text-secondary transition-colors hover:text-link focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            {copy.about}
          </Button>
        </div>
      </div>
    </section>
  );
};

export interface CommunityPracticeAboutDialogProps {
  readonly open: boolean;
  readonly onClose: () => void;
}

/** 社区练习记录统计说明弹窗。 */
export const CommunityPracticeAboutDialog: React.FC<CommunityPracticeAboutDialogProps> = ({
  open, onClose,
}) => {
  return (
    <Modal open={open} onClose={onClose} labelledBy="community-practice-about-title" className="max-w-md">
      <div className="space-y-3 p-5 text-sm">
        <h2 id="community-practice-about-title" className="text-base font-semibold text-ink">
          {copy.aboutTitle}
        </h2>
        {copy.aboutParagraphs.map((paragraph, index) => (
          <p key={index} className="text-xs leading-6 text-secondary">{paragraph}</p>
        ))}
        <div className="flex justify-end pt-1">
          <ButtonTip type="button" variant="primary" tipContent={copy.aboutClose} onClick={onClose}>
            {copy.aboutClose}
          </ButtonTip>
        </div>
      </div>
    </Modal>
  );
};

interface CommunityPracticeCalendarProps {
  readonly refreshKey?: number;
}

/** 社区练习记录容器：仅负责读取公开汇总并维护日期选择状态。 */
const CommunityPracticeCalendar: React.FC<CommunityPracticeCalendarProps> = ({ refreshKey = 0 }) => {
  const { status, rows, today, retry } = useCommunityPracticeCalendar(refreshKey);
  const calendar = useMemo(
    () => (status === 'ready' ? buildCommunityPracticeCalendar(rows, today) : null),
    [rows, status, today],
  );
  const { containerRef, visibleWeekCount } = useVisiblePracticeCalendarWeeks(PRACTICE_CALENDAR_WEEK_COUNT);
  const visibleWeeks = useMemo(() => {
    if (!calendar) return [];
    return calendar.weeks.slice(-Math.min(visibleWeekCount, calendar.weeks.length));
  }, [calendar, visibleWeekCount]);

  const todayKey = toPracticeDateKey(today);
  const [pickedDateKey, setPickedDateKey] = useState<string | null>(null);
  const [hoveredDateKey, setHoveredDateKey] = useState<string | null>(null);
  const [aboutOpen, setAboutOpen] = useState(false);

  const orderedDays = useMemo(() => visibleWeeks.flatMap(week => week.days), [visibleWeeks]);
  const todayIndex = useMemo(() => {
    const index = orderedDays.findIndex(day => day.isToday);
    return index >= 0 ? index : orderedDays.length - 1;
  }, [orderedDays]);

  useEffect(() => {
    if (!pickedDateKey) return;
    const stillVisible = orderedDays.some(day => day.dateKey === pickedDateKey && !day.isFuture);
    if (!stillVisible) setPickedDateKey(null);
  }, [orderedDays, pickedDateKey]);

  const selectedDateKey = useMemo(() => {
    if (pickedDateKey && orderedDays.some(day => day.dateKey === pickedDateKey && !day.isFuture)) {
      return pickedDateKey;
    }
    return todayKey;
  }, [orderedDays, pickedDateKey, todayKey]);

  const activeDateKey = hoveredDateKey && orderedDays.some(
    day => day.dateKey === hoveredDateKey && !day.isFuture,
  ) ? hoveredDateKey : selectedDateKey;

  const handleSelectDate = useCallback((dateKey: string) => {
    setPickedDateKey(dateKey === todayKey ? null : dateKey);
    setHoveredDateKey(null);
  }, [todayKey]);

  const handleHoverDate = useCallback((dateKey: string | null) => {
    setHoveredDateKey(dateKey);
  }, []);

  const handleBackToToday = useCallback(() => {
    handleSelectDate(todayKey);
  }, [handleSelectDate, todayKey]);

  const handleShiftDay = useCallback((delta: number) => {
    if (orderedDays.length === 0) return;
    const index = orderedDays.findIndex(day => day.dateKey === selectedDateKey);
    const base = index >= 0 ? index : todayIndex;
    const nextIndex = Math.max(0, Math.min(todayIndex, base + delta));
    const nextDay = orderedDays[nextIndex];
    if (nextDay) handleSelectDate(nextDay.dateKey);
  }, [handleSelectDate, orderedDays, selectedDateKey, todayIndex]);

  const handleGridKeyDown = useCallback((event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    if (orderedDays.length === 0) return;
    const index = orderedDays.findIndex(day => day.dateKey === selectedDateKey);
    const base = index >= 0 ? index : todayIndex;
    let nextIndex = base;
    if (event.key === 'ArrowUp') nextIndex = base - 1;
    else if (event.key === 'ArrowDown') nextIndex = base + 1;
    else if (event.key === 'ArrowLeft') nextIndex = base - 7;
    else if (event.key === 'ArrowRight') nextIndex = base + 7;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = todayIndex;
    event.preventDefault();
    const clamped = Math.max(0, Math.min(todayIndex, nextIndex));
    const nextDay = orderedDays[clamped];
    if (nextDay) handleSelectDate(nextDay.dateKey);
  }, [handleSelectDate, orderedDays, selectedDateKey, todayIndex]);

  const selectedIndex = orderedDays.findIndex(day => day.dateKey === selectedDateKey);
  const canPrevDay = selectedIndex > 0;
  const canNextDay = selectedIndex >= 0 && selectedIndex < todayIndex;

  return (
    <>
      <CommunityPracticeCalendarView
        status={status}
        calendar={calendar}
        visibleWeeks={visibleWeeks}
        today={today}
        selectedDateKey={selectedDateKey}
        activeDateKey={activeDateKey}
        containerRef={containerRef}
        canPrevDay={canPrevDay}
        canNextDay={canNextDay}
        isTodaySelected={selectedDateKey === todayKey}
        onRetry={retry}
        onSelectDate={handleSelectDate}
        onHoverDate={handleHoverDate}
        onPrevDay={() => handleShiftDay(-1)}
        onNextDay={() => handleShiftDay(1)}
        onBackToToday={handleBackToToday}
        onOpenAbout={() => setAboutOpen(true)}
        onGridKeyDown={handleGridKeyDown}
      />
      <CommunityPracticeAboutDialog open={aboutOpen} onClose={() => setAboutOpen(false)} />
    </>
  );
};

export default CommunityPracticeCalendar;
