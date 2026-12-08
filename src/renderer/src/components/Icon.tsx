// 图标适配层：全应用图标的唯一入口。底层使用 Phosphor（Regular 为主），
// 这里把旧 Lucide 的导出名映射过去，39 个使用文件不用改 import。
//
// 旧组件里的 strokeWidth prop 保留为兼容参数但不再生效：Phosphor 的粗细是
// weight 变体（regular / bold / ...），不是 stroke-width。需要更重的图标
// 用 weight="bold"，不要写 strokeWidth。
//
// 小尺寸自动加粗：Regular 的线条缩到 14px 以下会发虚（深色底上尤其明显），
// 所以不大于 SMALL_ICON_MAX 的图标默认取 bold，更大的保持 Regular——小图标
// 线粗一点、大图标线细一点，放在同一行反而等重。显式传 weight 的调用点优先。
import type { ReactElement } from 'react'
import {
  ArrowCounterClockwise as PhArrowCounterClockwise,
  ArrowElbowDownLeft as PhArrowElbowDownLeft,
  ArrowLineLeft as PhArrowLineLeft,
  ArrowLineRight as PhArrowLineRight,
  ArrowsClockwise as PhArrowsClockwise,
  ArrowsDownUp as PhArrowsDownUp,
  ArrowsInSimple as PhArrowsInSimple,
  ArrowsOutSimple as PhArrowsOutSimple,
  Bell as PhBell,
  BracketsCurly as PhBracketsCurly,
  Calendar as PhCalendar,
  CalendarBlank as PhCalendarBlank,
  CalendarDots as PhCalendarDots,
  CaretDown as PhCaretDown,
  CaretLeft as PhCaretLeft,
  CaretRight as PhCaretRight,
  ChartBar as PhChartBar,
  CheckCircle as PhCheckCircle,
  Circle as PhCircle,
  Clock as PhClock,
  Code as PhCode,
  Copy as PhCopy,
  Database as PhDatabase,
  DotsThree as PhDotsThree,
  FileText as PhFileText,
  Flag as PhFlag,
  Folder as PhFolder,
  FolderPlus as PhFolderPlus,
  Gear as PhGear,
  HardDrives as PhHardDrives,
  Highlighter as PhHighlighter,
  Infinity as PhInfinity,
  Info as PhInfo,
  Keyboard as PhKeyboard,
  Link as PhLink,
  List as PhList,
  ListChecks as PhListChecks,
  ListNumbers as PhListNumbers,
  MagnifyingGlass as PhMagnifyingGlass,
  Minus as PhMinus,
  Monitor as PhMonitor,
  Moon as PhMoon,
  Palette as PhPalette,
  Paperclip as PhPaperclip,
  PencilSimple as PhPencilSimple,
  PlugsConnected as PhPlugsConnected,
  Plus as PhPlus,
  Printer as PhPrinter,
  Quotes as PhQuotes,
  Repeat as PhRepeat,
  Rows as PhRows,
  SlidersHorizontal as PhSlidersHorizontal,
  SortAscending as PhSortAscending,
  SortDescending as PhSortDescending,
  SquaresFour as PhSquaresFour,
  Stack as PhStack,
  Sun as PhSun,
  Tag as PhTag,
  TextAa as PhTextAa,
  TextB as PhTextB,
  TextHTwo as PhTextHTwo,
  TextItalic as PhTextItalic,
  TextStrikethrough as PhTextStrikethrough,
  TextUnderline as PhTextUnderline,
  Trash as PhTrash,
  Warning as PhWarning,
  X as PhX,
  type Icon as PhosphorIcon,
  type IconProps,
  type IconWeight
} from '@phosphor-icons/react'

type LegacyIconProps = Omit<IconProps, 'ref' | 'weight'> & {
  weight?: IconWeight
  /** 旧 Lucide 调用点遗留的参数；Phosphor 用 weight 控制粗细。 */
  strokeWidth?: number
}

const SMALL_ICON_MAX = 14

// smallIcon：小尺寸下的替身。带内部细节的图标（日历里的日期数字）加粗后会
// 糊成一团，缩小时换成同库里没有细节的同义图标；显式传了 weight 就不替换。
function makeIcon(
  IconComponent: PhosphorIcon,
  defaultWeight: IconWeight = 'regular',
  smallIcon?: PhosphorIcon
) {
  return function LegacyIcon({
    strokeWidth: _strokeWidth,
    weight,
    className,
    size = 24,
    ...props
  }: LegacyIconProps): ReactElement {
    const small = typeof size === 'number' && size <= SMALL_ICON_MAX
    const Component = small && weight === undefined && smallIcon ? smallIcon : IconComponent
    return (
      <Component
        weight={weight ?? (small ? 'bold' : defaultWeight)}
        size={size}
        className={`phosphor-icon${className ? ` ${className}` : ''}`}
        {...props}
      />
    )
  }
}

// 任务对勾保留手绘描边：Phosphor 的 Check 是填充路径，无法复用原来的
// stroke-dasharray 入场动画；其余图标全部走 Phosphor。
export function Check({
  size = 24,
  strokeWidth,
  weight: _weight,
  className,
  style,
  ...props
}: LegacyIconProps): ReactElement {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth ?? 2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`phosphor-icon icon-check${className ? ` ${className}` : ''}`}
      style={style}
      {...props}
    >
      <path d="M4.5 12.5 9.5 17.5 19.5 6.5" />
    </svg>
  )
}

export const ArrowDownUp = makeIcon(PhSortDescending)
export const ArrowUpDown = makeIcon(PhSortAscending)
export const BarChart3 = makeIcon(PhChartBar)
export const Bell = makeIcon(PhBell)
export const Bold = makeIcon(PhTextB)
export const Braces = makeIcon(PhBracketsCurly)
export const Cable = makeIcon(PhPlugsConnected)
export const CalendarClock = makeIcon(PhCalendarDots, 'regular', PhCalendarBlank)
export const CalendarDays = makeIcon(PhCalendar, 'regular', PhCalendarBlank)
export const CheckCircle2 = makeIcon(PhCheckCircle)
export const ChevronDown = makeIcon(PhCaretDown, 'bold')
export const ChevronLeft = makeIcon(PhCaretLeft, 'bold')
export const ChevronRight = makeIcon(PhCaretRight, 'bold')
export const Circle = makeIcon(PhCircle)
export const Clock3 = makeIcon(PhClock)
export const Code2 = makeIcon(PhCode)
export const Copy = makeIcon(PhCopy)
export const CornerDownLeft = makeIcon(PhArrowElbowDownLeft)
export const Database = makeIcon(PhDatabase)
export const FileText = makeIcon(PhFileText)
export const Flag = makeIcon(PhFlag)
export const Folder = makeIcon(PhFolder)
export const FolderPlus = makeIcon(PhFolderPlus)
export const Grid2x2 = makeIcon(PhSquaresFour)
export const HardDrive = makeIcon(PhHardDrives)
export const Heading2 = makeIcon(PhTextHTwo)
export const Highlighter = makeIcon(PhHighlighter)
// 不叫 Infinity：那会遮蔽模块里的全局同名常量。
export const InfinityIcon = makeIcon(PhInfinity)
export const Info = makeIcon(PhInfo)
export const Italic = makeIcon(PhTextItalic)
export const Keyboard = makeIcon(PhKeyboard)
export const Layers = makeIcon(PhStack)
export const Link2 = makeIcon(PhLink)
export const List = makeIcon(PhList)
export const ListChecks = makeIcon(PhListChecks)
export const ListOrdered = makeIcon(PhListNumbers)
export const ListTodo = makeIcon(PhRows)
export const Maximize2 = makeIcon(PhArrowsOutSimple)
export const Minimize2 = makeIcon(PhArrowsInSimple)
export const Minus = makeIcon(PhMinus)
export const Monitor = makeIcon(PhMonitor)
export const Moon = makeIcon(PhMoon)
export const MoreHorizontal = makeIcon(PhDotsThree)
export const Palette = makeIcon(PhPalette)
export const PanelLeftClose = makeIcon(PhArrowLineLeft)
export const PanelLeftOpen = makeIcon(PhArrowLineRight)
export const Paperclip = makeIcon(PhPaperclip)
export const Pencil = makeIcon(PhPencilSimple)
export const Plus = makeIcon(PhPlus, 'bold')
export const Printer = makeIcon(PhPrinter)
export const RefreshCw = makeIcon(PhArrowsClockwise)
export const Repeat2 = makeIcon(PhRepeat)
export const RotateCcw = makeIcon(PhArrowCounterClockwise)
export const Search = makeIcon(PhMagnifyingGlass)
export const Settings2 = makeIcon(PhGear)
export const SlidersHorizontal = makeIcon(PhSlidersHorizontal)
export const Strikethrough = makeIcon(PhTextStrikethrough)
export const Sun = makeIcon(PhSun)
export const Tag = makeIcon(PhTag)
export const TextAa = makeIcon(PhTextAa)
export const TextQuote = makeIcon(PhQuotes)
export const Trash2 = makeIcon(PhTrash)
export const TriangleAlert = makeIcon(PhWarning)
export const Underline = makeIcon(PhTextUnderline)
export const X = makeIcon(PhX)