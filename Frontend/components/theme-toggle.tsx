"use client"

import { useState, useEffect } from "react"
import { useTheme } from "next-themes"
import { Button } from "@/components/ui/button"
import { Sun, Moon } from "lucide-react"

export default function ThemeToggle() {
  const { theme, setTheme, resolvedTheme } = useTheme()
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  // Avoid rendering until mounted to prevent hydration mismatch
  if (!mounted) return null

  const current = resolvedTheme || theme

  // Determine whether the effective theme is dark
  const isDark = current === "dark"

  // Toggle behavior:
  // - If user was following system (`theme === 'system'`), make an explicit
  //   choice opposite to the resolved (system) theme so the user's intent
  //   is persisted and not lost when system preference changes.
  // - Otherwise, simply toggle between light and dark.
  const toggle = () => {
    try {
      if (theme === "system") {
        setTheme(resolvedTheme === "dark" ? "light" : "dark")
      } else {
        setTheme(isDark ? "light" : "dark")
      }
    } catch (e) {
      // Fallback: set to light on error
      setTheme("light")
    }
  }

  const label = `Toggle color theme (current: ${isDark ? 'dark' : 'light'})`

  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={toggle}
      aria-label={label}
      title={label}
      aria-pressed={isDark}
    >
      {isDark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
    </Button>
  )
}
