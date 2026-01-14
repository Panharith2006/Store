"use client"

import type React from "react"

import { useState, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"


interface Address {
  id: string
  street: string
  city: string
  country?: string
  isDefault: boolean
}

interface AddressDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  address: Address | null
  onSave: (address: Address) => void
}

export function AddressDialog({ open, onOpenChange, address, onSave }: AddressDialogProps) {
  const [formData, setFormData] = useState({
    street: "",
    city: "",
    country: "",
    isDefault: false,
  })

  useEffect(() => {
    if (address) {
      setFormData({
        street: address.street,
        city: address.city,
        country: address.country || '',
        isDefault: address.isDefault,
      })
    } else {
      setFormData({
        street: "",
        city: "",
        country: '',
        isDefault: false,
      })
    }
  }, [address])

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    onSave({
      id: address?.id || Date.now().toString(),
      ...formData,
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-card text-card-foreground sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{address ? "Edit Address" : "Add New Address"}</DialogTitle>
          <DialogDescription>
            {address ? "Update your address details" : "Add a new delivery address"}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Address type removed per UI decision; backend does not persist type */}

          <div className="space-y-2">
            <Label htmlFor="street">Street Address</Label>
            <Input
              id="street"
              value={formData.street}
              onChange={(e) => setFormData({ ...formData, street: e.target.value })}
              placeholder="123 Main Street"
              required
              className="bg-background"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="city">City</Label>
            <Input
              id="city"
              value={formData.city}
              onChange={(e) => setFormData({ ...formData, city: e.target.value })}
              placeholder="Phnom Penh"
              required
              className="bg-background"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="country">Country (ISO2)</Label>
            <Input
              id="country"
              value={formData.country}
              onChange={(e) => setFormData({ ...formData, country: e.target.value.slice(0,2).toUpperCase() })}
              placeholder="KH"
              maxLength={2}
              className="bg-background"
            />
          </div>

          <div className="flex gap-3">
            <Button type="submit" className="flex-1">
              Save Address
            </Button>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} className="flex-1">
              Cancel
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
