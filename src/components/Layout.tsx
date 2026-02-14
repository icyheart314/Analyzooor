'use client'

import { Navigation } from '@pepo-fun/components'
import { ReactNode } from 'react'

interface LayoutProps {
  children: ReactNode
}

export function Layout({ children }: LayoutProps) {
  const sections = [
    {
      items: [
        { label: 'Token Flows', href: '/token-flows' },
        { label: 'Database', href: '/db' },
        { label: 'Raw Data', href: '/raw-data' },
        { label: 'Analytics', href: '/analytics' },
      ],
    },
  ]

  return (
    <div className="min-h-screen bg-gray-50">
      <Navigation
        logoUrl="/logo.png"
        logoAlt="Analyzooor"
        showLogo={false}
        sections={sections}
      />
      <main className="container mx-auto px-4 py-8">
        {children}
      </main>
    </div>
  )
}
