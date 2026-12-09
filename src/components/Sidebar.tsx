import React, { useRef, useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Compass,
  Film,
  HeartHandshake,
  Home,
  LogOut,
  MoonStar,
  Palette,
  Smile,
  Timer,
  X,
} from 'lucide-react';
import { NavView, ThemePreference } from '../types';

interface SidebarProps {
  displayName: string;
  email: string;
  activeView: NavView;
  theme: ThemePreference;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onNavigate: (view: NavView) => void;
  onChangeTheme: (theme: ThemePreference) => void;
  onSignOut: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  displayName,
  email,
  activeView,
  theme,
  mobileOpen,
  onCloseMobile,
  onNavigate,
  onChangeTheme,
  onSignOut,
}) => {
  // Default collapsed icon-only rail so maximum screen space is preserved; drag or click to pull out names
  const [expanded, setExpanded] = useState(false);
  const [dragWidth, setDragWidth] = useState<number | null>(null);
  const dragStartRef = useRef<{ startX: number; baseWidth: number } | null>(null);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const baseWidth = expanded ? 256 : 64;
    dragStartRef.current = { startX: e.clientX, baseWidth };
    setDragWidth(baseWidth);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    const next = Math.max(64, Math.min(272, dragStartRef.current.baseWidth + (e.clientX - dragStartRef.current.startX)));
    setDragWidth(next);
  };

  const handlePointerUp = () => {
    if (!dragStartRef.current) return;
    const finalW = dragWidth ?? (expanded ? 256 : 64);
    setExpanded(finalW > 140);
    setDragWidth(null);
    dragStartRef.current = null;
  };

  const showLabels = mobileOpen || expanded || (dragWidth !== null && dragWidth > 140);

  const NavItem = ({
    view,
    label,
    icon,
  }: {
    view: NavView;
    label: string;
    icon: React.ReactNode;
  }) => {
    const isActive = activeView === view;
    return (
      <button
        type="button"
        title={label}
        onClick={() => {
          onNavigate(view);
          onCloseMobile();
        }}
        className={`w-full flex items-center ${
          showLabels ? 'justify-start px-3 gap-3' : 'justify-center px-0'
        } py-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap`}
        style={{
          backgroundColor: isActive ? 'var(--bg-tint)' : 'transparent',
          color: isActive ? 'var(--accent)' : 'var(--ink-primary)',
        }}
      >
        <span className="shrink-0">{icon}</span>
        {showLabels && <span className="truncate">{label}</span>}
      </button>
    );
  };

  const renderNavBody = () => (
    <div
      className="h-full flex flex-col justify-between border-r p-2.5 select-none relative transition-[width] duration-150"
      style={{
        width: mobileOpen ? 256 : dragWidth ?? (expanded ? 256 : 64),
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-hairline)',
      }}
    >
      <div className="space-y-4 overflow-y-auto overflow-x-hidden">
        {/* Top Row: Brand or Expand/Collapse Toggle */}
        <div className={`flex items-center ${showLabels ? 'justify-between px-1.5' : 'justify-center'} pt-1`}>
          {showLabels && (
            <button
              type="button"
              onClick={() => {
                onNavigate('home');
                onCloseMobile();
              }}
              className="font-serif-editorial text-base font-semibold tracking-tight cursor-pointer"
              style={{ color: 'var(--accent)' }}
            >
              Mizan
            </button>
          )}
          {!mobileOpen ? (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              title={expanded ? 'Collapse menu to icons' : 'Drag or click to expand menu'}
              className="p-2 rounded-lg border cursor-pointer"
              style={{
                borderColor: 'var(--border-hairline)',
                color: 'var(--accent)',
                backgroundColor: 'var(--bg-subtle)',
              }}
            >
              {expanded ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </button>
          ) : (
            <button type="button" onClick={onCloseMobile} className="p-1.5 rounded-lg cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Core Pages: Home -> Tasks (3-Col Board) -> Completed -> Duties & Accountability -> Mood & Habits */}
        <div className="space-y-1">
          <NavItem view="home" label="Home" icon={<Home className="w-4 h-4" />} />
          <NavItem view="tasks-board" label="Tasks" icon={<Columns3 className="w-4 h-4" />} />
          <NavItem view="tasks-completed" label="Completed Tasks" icon={<CheckCircle2 className="w-4 h-4" />} />
          <NavItem view="duties" label="Duties & Accountability" icon={<HeartHandshake className="w-4 h-4" />} />
          <NavItem view="journal" label="Mood & Habits" icon={<Smile className="w-4 h-4" />} />
        </div>

        <div className="h-px mx-2" style={{ backgroundColor: 'var(--border-hairline)' }} />

        {/* Focus, Study & Life */}
        <div className="space-y-1">
          <NavItem view="timer" label="Focus Timer" icon={<Timer className="w-4 h-4" />} />
          <NavItem view="study" label="Study Curricula" icon={<BookOpen className="w-4 h-4" />} />
          <NavItem view="calendar" label="Calendar & Wisdom" icon={<CalendarDays className="w-4 h-4" />} />
          <NavItem view="life-plans" label="Life Plans" icon={<Compass className="w-4 h-4" />} />
          <NavItem view="life-media" label="Books, Movies & Series" icon={<Film className="w-4 h-4" />} />
        </div>
      </div>

      {/* Bottom: Theme Toggle & Sign Out */}
      <div className="pt-3 border-t space-y-2.5" style={{ borderColor: 'var(--border-hairline)' }}>
        {showLabels ? (
          <div
            className="flex items-center gap-1 p-1 rounded-lg border"
            style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
          >
            <Palette className="w-3.5 h-3.5 mx-1 shrink-0" style={{ color: 'var(--accent)' }} />
            <button
              type="button"
              onClick={() => onChangeTheme('purple-black')}
              className="flex-1 py-1 text-[11px] font-semibold rounded cursor-pointer"
              style={
                theme === 'purple-black'
                  ? { backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }
                  : { color: 'var(--ink-secondary)' }
              }
            >
              Purple
            </button>
            <button
              type="button"
              onClick={() => onChangeTheme('blue-black')}
              className="flex-1 py-1 text-[11px] font-semibold rounded cursor-pointer"
              style={
                theme === 'blue-black'
                  ? { backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }
                  : { color: 'var(--ink-secondary)' }
              }
            >
              Blue
            </button>
          </div>
        ) : (
          <button
            type="button"
            title={`Switch accent (${theme === 'purple-black' ? 'Pastel Purple' : 'Pastel Blue'})`}
            onClick={() => onChangeTheme(theme === 'purple-black' ? 'blue-black' : 'purple-black')}
            className="w-full flex items-center justify-center py-2 rounded-lg border cursor-pointer"
            style={{ borderColor: 'var(--border-hairline)', color: 'var(--accent)' }}
          >
            <Palette className="w-4 h-4" />
          </button>
        )}

        <div className={`flex items-center ${showLabels ? 'justify-between px-1' : 'justify-center'} gap-2`}>
          {showLabels && (
            <div className="min-w-0">
              <div className="text-xs font-medium truncate">{displayName}</div>
              <div className="text-[11px] truncate" style={{ color: 'var(--ink-muted)' }}>
                {email}
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={onSignOut}
            title="Sign out"
            className="p-2 rounded-lg border cursor-pointer shrink-0"
            style={{ borderColor: 'var(--border-hairline)', color: 'var(--ink-secondary)' }}
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Right-Edge Drag Handle for Dragging Menu Out/In */}
      {!mobileOpen && (
        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          title="Drag horizontally to expand or collapse sidebar"
          className="hidden md:flex items-center justify-center w-2.5 cursor-ew-resize absolute top-0 bottom-0 -right-1.5 z-20 group"
        >
          <div
            className="w-0.5 h-12 rounded-full opacity-30 group-hover:opacity-100 transition-opacity"
            style={{ backgroundColor: 'var(--accent)' }}
          />
        </div>
      )}
    </div>
  );

  return (
    <>
      <aside className="hidden md:block h-screen sticky top-0 shrink-0 z-30">{renderNavBody()}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div className="relative z-10 h-full">{renderNavBody()}</div>
          <div className="flex-1 bg-black/60" onClick={onCloseMobile} />
        </div>
      )}
    </>
  );
};

// Keep MoonStar referenced cleanly
export type { MoonStar };
