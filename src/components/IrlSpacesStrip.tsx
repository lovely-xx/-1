import React, { useState } from 'react';
import {
  Folder,
  HeartPulse,
  Home,
  LayoutGrid,
  Phone,
  Plus,
  ShoppingBag,
  Sparkles,
  Trash2,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import { TaskFolder, TaskItem } from '../types';
import {
  createTaskFolder,
  deleteTaskFolder,
  seedStarterIrlSpaces,
} from '../services/workspaceDb';

export const IRL_SPACE_ICON_OPTIONS: Array<{ key: string; label: string }> = [
  { key: 'Home', label: 'Home' },
  { key: 'ShoppingBag', label: 'Errands' },
  { key: 'HeartPulse', label: 'Health' },
  { key: 'Phone', label: 'Calls' },
  { key: 'Wallet', label: 'Admin' },
  { key: 'Wrench', label: 'Upkeep' },
  { key: 'Sparkles', label: 'Personal' },
];

export const SpaceIcon: React.FC<{ iconName: string; className?: string; style?: React.CSSProperties }> = ({
  iconName,
  className = 'w-4 h-4',
  style,
}) => {
  switch (iconName) {
    case 'Home':
      return <Home className={className} style={style} />;
    case 'ShoppingBag':
      return <ShoppingBag className={className} style={style} />;
    case 'HeartPulse':
      return <HeartPulse className={className} style={style} />;
    case 'Phone':
      return <Phone className={className} style={style} />;
    case 'Wallet':
      return <Wallet className={className} style={style} />;
    case 'Wrench':
      return <Wrench className={className} style={style} />;
    case 'Sparkles':
      return <Sparkles className={className} style={style} />;
    default:
      return <Folder className={className} style={style} />;
  }
};

interface IrlSpacesStripProps {
  uid: string;
  spaces: TaskFolder[];
  irlTasks: TaskItem[];
  selectedSpaceId: string;
  onSelectSpace: (spaceId: string) => void;
}

export const IrlSpacesStrip: React.FC<IrlSpacesStripProps> = ({
  uid,
  spaces,
  irlTasks,
  selectedSpaceId,
  onSelectSpace,
}) => {
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [newIcon, setNewIcon] = useState('Home');
  const [seeding, setSeeding] = useState(false);

  const openIrlTasks = irlTasks.filter((t) => !t.completed);
  const totalOpenCount = openIrlTasks.length;
  const totalRoutineCount = openIrlTasks.filter((t) => t.recurrence && t.recurrence !== 'none').length;

  const handleCreateSpace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const id = await createTaskFolder(uid, newName, newIcon, spaces.length);
    setNewName('');
    setNewIcon('Home');
    setAdding(false);
    if (id) onSelectSpace(id);
  };

  const handleSeedStarters = async () => {
    if (seeding) return;
    setSeeding(true);
    try {
      await seedStarterIrlSpaces(uid, spaces);
    } finally {
      setSeeding(false);
    }
  };

  return (
    <section
      className="rounded-xl border p-3.5 space-y-3"
      style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xs font-semibold" style={{ color: 'var(--accent)' }}>
            IRL Spaces
          </h2>
          <p className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
            Organize chores, errands, calls, and routines by life area
          </p>
        </div>

        <div className="flex items-center gap-2">
          {spaces.length === 0 && (
            <button
              type="button"
              onClick={() => void handleSeedStarters()}
              disabled={seeding}
              className="px-2.5 py-1 rounded-lg border text-xs font-medium cursor-pointer disabled:opacity-50"
              style={{
                backgroundColor: 'var(--bg-tint)',
                borderColor: 'var(--border-strong)',
                color: 'var(--accent)',
              }}
            >
              {seeding ? 'Adding...' : 'Add Starter Spaces'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setAdding((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-medium cursor-pointer"
            style={{
              backgroundColor: adding ? 'var(--bg-tint)' : 'var(--bg-canvas)',
              borderColor: adding ? 'var(--border-strong)' : 'var(--border-hairline)',
              color: adding ? 'var(--accent)' : 'var(--ink-secondary)',
            }}
          >
            {adding ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            {adding ? 'Cancel' : 'New Space'}
          </button>
        </div>
      </div>

      {adding && (
        <form
          onSubmit={handleCreateSpace}
          className="p-2.5 rounded-lg border flex flex-wrap items-center gap-2"
          style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
        >
          <input
            type="text"
            autoFocus
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Space name (e.g. Home & Chores, Car & Paperwork)..."
            className="flex-1 min-w-[180px] px-2.5 py-1.5 text-xs rounded-lg border outline-none"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
          />
          <div className="flex items-center gap-1">
            {IRL_SPACE_ICON_OPTIONS.map((opt) => {
              const active = newIcon === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  title={opt.label}
                  onClick={() => setNewIcon(opt.key)}
                  className="p-1.5 rounded-lg border cursor-pointer"
                  style={{
                    backgroundColor: active ? 'var(--bg-tint)' : 'transparent',
                    borderColor: active ? 'var(--border-strong)' : 'var(--border-hairline)',
                    color: active ? 'var(--accent)' : 'var(--ink-muted)',
                  }}
                >
                  <SpaceIcon iconName={opt.key} className="w-3.5 h-3.5" />
                </button>
              );
            })}
          </div>
          <button
            type="submit"
            disabled={!newName.trim()}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-40"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }}
          >
            Create
          </button>
        </form>
      )}

      <div className="flex flex-wrap items-stretch gap-2">
        <button
          type="button"
          onClick={() => onSelectSpace('')}
          className="flex items-center gap-2.5 px-3 py-2 rounded-xl border text-left cursor-pointer transition-colors"
          style={{
            backgroundColor: selectedSpaceId === '' ? 'var(--bg-tint)' : 'var(--bg-canvas)',
            borderColor: selectedSpaceId === '' ? 'var(--border-strong)' : 'var(--border-hairline)',
          }}
        >
          <LayoutGrid
            className="w-4 h-4 shrink-0"
            style={{ color: selectedSpaceId === '' ? 'var(--accent)' : 'var(--ink-muted)' }}
          />
          <div className="min-w-0">
            <div className="text-xs font-semibold leading-tight">All Real Life</div>
            <div className="text-[11px] font-mono-tabular" style={{ color: 'var(--ink-muted)' }}>
              {totalOpenCount} open{totalRoutineCount > 0 ? ` · ${totalRoutineCount} recurring` : ''}
            </div>
          </div>
        </button>

        {spaces.map((space) => {
          const isSelected = selectedSpaceId === space.id;
          const spaceOpen = openIrlTasks.filter((t) => t.folderId === space.id);
          const routineCount = spaceOpen.filter((t) => t.recurrence && t.recurrence !== 'none').length;

          return (
            <div
              key={space.id}
              className="group relative flex items-center rounded-xl border transition-colors"
              style={{
                backgroundColor: isSelected ? 'var(--bg-tint)' : 'var(--bg-canvas)',
                borderColor: isSelected ? 'var(--border-strong)' : 'var(--border-hairline)',
              }}
            >
              <button
                type="button"
                onClick={() => onSelectSpace(isSelected ? '' : space.id)}
                className="flex items-center gap-2.5 pl-3 pr-7 py-2 text-left cursor-pointer"
              >
                <SpaceIcon
                  iconName={space.iconName}
                  className="w-4 h-4 shrink-0"
                  style={{ color: isSelected ? 'var(--accent)' : 'var(--ink-muted)' }}
                />
                <div className="min-w-0">
                  <div className="text-xs font-semibold leading-tight truncate max-w-[150px]">
                    {space.name}
                  </div>
                  <div className="text-[11px] font-mono-tabular" style={{ color: 'var(--ink-muted)' }}>
                    {spaceOpen.length} open{routineCount > 0 ? ` · ${routineCount} recurring` : ''}
                  </div>
                </div>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (selectedSpaceId === space.id) onSelectSpace('');
                  void deleteTaskFolder(uid, space.id);
                }}
                aria-label={`Delete ${space.name} space`}
                title={`Remove ${space.name}`}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 rounded opacity-0 group-hover:opacity-65 hover:!opacity-100 cursor-pointer"
                style={{ color: 'var(--ink-muted)' }}
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
};
