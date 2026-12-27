import { Icon, type IconName } from './Icon'

export type TabId = 'today' | 'program' | 'progress' | 'meals' | 'profile'

const TABS: { id: TabId; label: string; icon: IconName }[] = [
  { id: 'today', label: "Aujourd'hui", icon: 'navire' },
  { id: 'program', label: 'Programme', icon: 'carte' },
  { id: 'progress', label: 'Progression', icon: 'longuevue' },
  { id: 'meals', label: 'Repas', icon: 'repas' },
  { id: 'profile', label: 'Profil', icon: 'profil' },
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
          <Icon name={tab.icon} />
          {tab.label}
        </button>
      ))}
    </nav>
  )
}
