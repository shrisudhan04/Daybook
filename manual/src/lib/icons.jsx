import {
  AlarmClock, BookOpen, CalendarDays, CheckSquare, Download, FileText, FolderOpen, Gauge, HelpCircle, History, KeyRound,
  Keyboard, LayoutGrid, LifeBuoy, Monitor, NotebookPen, PlayCircle, Rocket, Settings, Smartphone, Table2, Ticket,
  Images, Users, Wrench, RefreshCw, Globe, Sparkles,
} from 'lucide-react';

/** Content files name icons as words; this maps them to the icon set. */
export const ICONS = {
  alarm: AlarmClock, book: BookOpen, calendar: CalendarDays, tasks: CheckSquare, download: Download, file: FileText,
  folder: FolderOpen, dashboard: Gauge, help: HelpCircle, history: History, key: KeyRound, keyboard: Keyboard,
  modules: LayoutGrid, support: LifeBuoy, desktop: Monitor, notes: NotebookPen, video: PlayCircle, start: Rocket,
  settings: Settings, phone: Smartphone, table: Table2, ticket: Ticket, gallery: Images, meetings: Users, fix: Wrench,
  sync: RefreshCw, web: Globe, sparkles: Sparkles,
};

export const Icon = ({ name, size = 18, ...rest }) => {
  const C = ICONS[name] || BookOpen;
  return <C size={size} aria-hidden="true" {...rest} />;
};
