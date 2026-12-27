import type { ReactNode } from 'react'
import { Icon, type IconName } from './Icon'

export function Screen({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <h1>{title}</h1>
      {children}
    </>
  )
}

export function Card({ title, icon, className, children }: { title: string; icon?: IconName; className?: string; children: ReactNode }) {
  return (
    <section className={className ? `card ${className}` : 'card'}>
      <h2>
        {icon && <Icon name={icon} />}
        {title}
      </h2>
      {children}
    </section>
  )
}
