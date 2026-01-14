"use client"

import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { User, Smartphone, Calendar } from "lucide-react"
import { useAuth } from "@/contexts/auth-context"
import apiClient from "@/lib/api-client"

function formatPhoneForDisplay(raw?: string | null) {
  if (!raw) return ''
  const s = String(raw).trim()
  const digits = s.replace(/\D/g, '')
  if (!digits) return ''
  if (digits.length === 11 && digits.startsWith('1')) {
    const d = digits.slice(1)
    return `+1 (${d.slice(0,3)}) ${d.slice(3,6)}-${d.slice(6,10)}`
  }
  if (s.startsWith('+')) return '+' + digits
  return '+' + digits
}

export function PersonalInfo() {
  const { user, updateUser, token } = useAuth()
  const [mounted, setMounted] = useState(false)
  const [editing, setEditing] = useState(false)
  const [loading, setLoading] = useState(false)
  const [formData, setFormData] = useState({
    username: '',
    phone: '',
    dateOfBirth: '',
  })

  useEffect(() => {
    setMounted(true)
  }, [])

  // Initialize from context when available
  useEffect(() => {
    if (!user || editing) return
    setFormData({
      username: user.username || '',
      phone: formatPhoneForDisplay(user.phone_number || ''),
      dateOfBirth: user.date_of_birth || '',
    })
  }, [user, editing])

  // Always try to fetch latest profile (cookie-based) when not editing
  // Avoid fetching if we already have a user in context to prevent duplicate calls
  useEffect(() => {
    if (editing) return
    if (user) return
    const load = async () => {
      setLoading(true)
      try {
        const res = await apiClient.getProfile()
        if (!res.error && res.data) {
          const p: any = res.data
          setFormData({
            username: p.username || '',
            phone: formatPhoneForDisplay(p.phone_number || ''),
            dateOfBirth: p.date_of_birth || '',
          })
          // ensure auth context receives freshest data
          if (typeof updateUser === 'function') updateUser(p)
        }
      } catch (e) {
        console.error('[PersonalInfo] load profile failed', e)
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [editing, updateUser, user])

  const normalizePhoneToSend = (raw: string) => {
    const s = (raw || '').trim()
    const digits = s.replace(/\D/g, '')
    if (!digits) return null
    if (s.startsWith('+')) return '+' + digits
    if (digits.length === 10) return '+1' + digits
    return '+' + digits
  }

  const handleSave = async () => {
    setLoading(true)
    try {
      const payload: any = {
        phone_number: normalizePhoneToSend(formData.phone),
        date_of_birth: formData.dateOfBirth || null,
      }
      if ((formData.username || '').trim().length > 0) payload.username = formData.username.trim()

      // Ensure authenticated request when updating profile
      const res = await apiClient.updateProfile(token, payload)
      if (res.error) {
        console.error('[PersonalInfo] update error', res.error)
        setLoading(false)
        alert('Failed to save profile')
        return
      }

      // Fetch fresh profile to ensure all fields (and server-side normalization)
      try {
        const fresh = await apiClient.getProfile(token)
        if (!fresh.error && fresh.data) {
          const p: any = fresh.data
          setFormData({
            username: p.username || '',
            phone: formatPhoneForDisplay(p.phone_number || ''),
            dateOfBirth: p.date_of_birth || '',
          })
          if (typeof updateUser === 'function') updateUser(p)
          alert('Profile saved successfully')
        } else if (res.data) {
          // Fallback to returned data
          const p: any = res.data
          setFormData({
            username: p.username || '',
            phone: formatPhoneForDisplay(p.phone_number || ''),
            dateOfBirth: p.date_of_birth || '',
          })
          if (typeof updateUser === 'function') updateUser(p)
          alert('Profile saved successfully')
        }
      } catch (e) {
        console.error('[PersonalInfo] failed to re-fetch profile', e)
        alert('Profile saved successfully')
      }
      setEditing(false)
    } catch (e) {
      console.error('[PersonalInfo] save failed', e)
      alert('Failed to save profile')
    } finally {
      setLoading(false)
    }
  }

  if (!mounted) return null

  return (
    <Card className="border-border bg-card">
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle>Personal Information</CardTitle>
            <p className="text-sm text-muted-foreground mt-1">Manage your personal details</p>
          </div>
          {!editing && (
            <Button variant="outline" onClick={() => setEditing(true)}>Edit Profile</Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-6">
        {!editing ? (
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <User className="h-5 w-5 text-muted-foreground mt-0.5" />
              <div className="flex-1">
                <p className="text-sm font-medium text-muted-foreground">Username</p>
                <p className="text-base mt-1">{formData.username || 'Not set'}</p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Smartphone className="h-5 w-5 text-muted-foreground mt-0.5" />
              <div className="flex-1">
                <p className="text-sm font-medium text-muted-foreground">Phone Number</p>
                <p className="text-base mt-1">{formData.phone || 'Not set'}</p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Calendar className="h-5 w-5 text-muted-foreground mt-0.5" />
              <div className="flex-1">
                <p className="text-sm font-medium text-muted-foreground">Date of Birth</p>
                <p className="text-base mt-1">{formData.dateOfBirth || 'Not set'}</p>
              </div>
            </div>
          </div>
        ) : (
          <>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>Username</Label>
                <div className="relative">
                  <User className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                  <Input value={formData.username} onChange={(e) => setFormData({ ...formData, username: e.target.value })} className="pl-10" />
                </div>
              </div>

              <div className="space-y-2">
                <Label>Phone Number</Label>
                <div className="relative">
                  <Smartphone className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                  <Input value={formData.phone} onChange={(e) => setFormData({ ...formData, phone: e.target.value })} className="pl-10" placeholder="" />
                </div>
              </div>

              <div className="space-y-2">
                <Label>Date of Birth</Label>
                <div className="relative">
                  <Calendar className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                  <Input type="date" value={formData.dateOfBirth} onChange={(e) => setFormData({ ...formData, dateOfBirth: e.target.value })} className="pl-10" />
                </div>
              </div>
            </div>

            <div className="flex gap-3">
              <Button className="flex-1" onClick={handleSave} disabled={loading}>
                {loading ? 'Saving...' : 'Save Changes'}
              </Button>
              <Button variant="outline" className="flex-1" onClick={() => {
                setEditing(false)
                // Reset to original values
                if (user) {
                  setFormData({
                    username: user.username || '',
                    phone: formatPhoneForDisplay(user.phone_number || ''),
                    dateOfBirth: user.date_of_birth || '',
                  })
                }
              }}>Cancel</Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}
