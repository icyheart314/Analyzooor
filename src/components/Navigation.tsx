'use client'

import Image from 'next/image'
import Link from 'next/link'
import ThemeSwitcher from './ThemeSwitcher'

export default function Navigation() {
  return (
    <nav className="w-full bg-[var(--primary)] sticky top-0 z-50">
      <div className="max-w-7xl mx-auto px-6">
        <div className="flex justify-between items-center h-20">
          {/* Logo + Analyzooor SVG */}
          <Link href="/" className="flex items-center gap-3 hover:opacity-80 transition-opacity">
            <Image
              src="/images/analyzooor-text.svg"
              alt="Analyzooor"
              width={178}
              height={32}
            />
            <Image
              src="/images/pepo/P37.png"
              alt="Pepo Logo"
              width={70}
              height={70}
            />
          </Link>

          {/* Theme Toggle */}
          <ThemeSwitcher />
        </div>
      </div>
    </nav>
  )
}
