export type TabId = 'today' | 'program' | 'progress' | 'meals' | 'profile'

const TABS: { id: TabId; label: string; icon: string }[] = [
  { id: 'today', label: "Aujourd'hui", icon: 'M13 2 4 14h7l-1 8 9-12h-7z' },
  { id: 'program', label: 'Programme', icon: 'M5 5h14v15H5zM5 10h14M9 3v4M15 3v4' },
  { id: 'progress', label: 'Progression', icon: 'M4 19h16M5 15l5-5 3 3 6-7' },
  { id: 'meals', label: 'Repas', icon: 'M7 3v18M4 3v5a3 3 0 0 0 6 0V3M17 21V3c-2 1-3 4-3 9h3' },
  { id: 'profile', label: 'Profil', icon: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21c1-5 15-5 16 0' },
]

export function TabBar({ current, onSelect }: { current: TabId; onSelect: (tab: TabId) => void }) {
  return (
    <nav className="tabbar">
      {TABS.map((tab) => (
        <button
          key={tab.id}
          type="button"
          aria-current={tab.id === current ? 'page' : undefined}
          onClick={() => onSelect(tab.id)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d={tab.icon} />
          </svg>
          {tab.label}
        </button>
      ))}
    </nav>
  )
}
