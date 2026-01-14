"use client"

import { useState, useEffect } from "react"
import { useAuth } from "@/contexts/auth-context"
import { useToast } from "@/hooks/use-toast"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { Upload, X, Loader2, Star } from "lucide-react"

interface Variant {
  id: string
  sku: string
  storage: string
  color: string
  images?: Array<{ id: number; image_url: string; is_primary: boolean }>
}

interface VariantImageDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  variant: Variant | null
  onSuccess: () => void
}

export function VariantImageDialog({
  open,
  onOpenChange,
  variant,
  onSuccess,
}: VariantImageDialogProps) {
  const { token, isAdmin } = useAuth()
  const { toast } = useToast()
  const [images, setImages] = useState<Array<{ id: number; image_url: string; is_primary: boolean }>>([])
  const [isLoading, setIsLoading] = useState(false)
  const [uploadingFile, setUploadingFile] = useState<File | null>(null)

  const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:8000/api"

  useEffect(() => {
    if (open && variant) {
      fetchVariantDetails()
    }
  }, [open, variant])

  const fetchVariantDetails = async () => {
    if (!token || !variant) return

    setIsLoading(true)
    try {
      const res = await fetch(`${API_BASE}/products/variants/${variant.id}/`, {
        headers: { Authorization: `Token ${token}` },
      })

      if (res.ok) {
        const data = await res.json()
        // Convert images array to proper format
        const imageList = (data.images || []).map((url: string, index: number) => ({
          id: index,
          image_url: url,
          is_primary: index === 0,
        }))
        setImages(imageList)
      }
    } catch (error) {
      console.error("Failed to fetch variant details:", error)
    } finally {
      setIsLoading(false)
    }
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      if (!file.type.startsWith("image/")) {
        toast({
          title: "Invalid File",
          description: "Please select an image file",
          variant: "destructive",
        })
        return
      }
      if (file.size > 5 * 1024 * 1024) {
        toast({
          title: "File Too Large",
          description: "Maximum file size is 5MB",
          variant: "destructive",
        })
        return
      }
      setUploadingFile(file)
    }
  }

  const handleUpload = async () => {
    if (!isAdmin) {
      toast({ title: 'Permission', description: 'You must be an admin to upload variant images', variant: 'destructive' })
      return
    }
    if (!token || !variant || !uploadingFile) return

    setIsLoading(true)
    try {
      const formData = new FormData()
      formData.append("image", uploadingFile)

      const uploadRes = await fetch(`${API_BASE}/products/variants/${variant.id}/upload-image/`, {
        method: "POST",
        headers: token ? { Authorization: `Token ${token}` } : undefined,
        body: formData,
      })

      if (!uploadRes.ok) {
        const error = await uploadRes.json()
        toast({
          title: "Error",
          description: error.error || "Failed to upload image",
          variant: "destructive",
        })
        return
      }

      toast({
        title: "Success",
        description: "Image uploaded successfully",
      })
      setUploadingFile(null)
      fetchVariantDetails()
      onSuccess()
    } catch (error) {
      toast({
        title: "Error",
        description: "Network error",
        variant: "destructive",
      })
    } finally {
      setIsLoading(false)
    }
  }

  const handleDelete = async (imageUrl: string) => {
    if (!token || !variant) return

    if (!confirm("Are you sure you want to delete this image?")) return

    setIsLoading(true)
    try {
      const res = await fetch(`${API_BASE}/products/variants/${variant.id}/delete-image/`, {
        method: "DELETE",
        headers: {
          Authorization: `Token ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ url: imageUrl }),
      })

      if (res.ok) {
        toast({
          title: "Success",
          description: "Image deleted successfully",
        })
        fetchVariantDetails()
        onSuccess()
      } else {
        toast({
          title: "Error",
          description: "Failed to delete image",
          variant: "destructive",
        })
      }
    } catch (error) {
      toast({
        title: "Error",
        description: "Network error",
        variant: "destructive",
      })
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[700px] max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            Manage Variant Images - {variant?.sku}
          </DialogTitle>
          <DialogDescription>
            {variant?.storage && variant?.color
              ? `${variant.storage} - ${variant.color}`
              : variant?.storage || variant?.color || ""}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          {/* Upload Section */}
          <Card>
            <CardContent className="pt-6">
              <div className="space-y-4">
                <div className="grid gap-2">
                  <Label htmlFor="variant-image-upload">Upload Image</Label>
                  <Input
                    id="variant-image-upload"
                    type="file"
                    accept="image/*"
                    onChange={handleFileChange}
                    disabled={isLoading}
                  />
                  <p className="text-xs text-muted-foreground">
                    Max size: 5MB. Allowed: JPEG, PNG, WebP
                  </p>
                </div>

                {uploadingFile && (
                  <div className="flex gap-2">
                    <Button onClick={handleUpload} disabled={isLoading}>
                      {isLoading ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          Uploading...
                        </>
                      ) : (
                        <>
                          <Upload className="mr-2 h-4 w-4" />
                          Upload
                        </>
                      )}
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => setUploadingFile(null)}
                      disabled={isLoading}
                    >
                      Cancel
                    </Button>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Images Grid */}
          <div>
            <h3 className="text-sm font-medium mb-3">Images ({images.length})</h3>
            {isLoading && !uploadingFile ? (
              <div className="text-center py-8 text-muted-foreground">Loading images...</div>
            ) : images.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                No images yet. Upload one to get started.
              </div>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                {images.map((image, index) => (
                  <Card key={index} className="relative overflow-hidden">
                    <CardContent className="p-0">
                      <div className="aspect-square relative">
                        <img
                          src={image.image_url}
                          alt={`Variant image ${index + 1}`}
                          className="w-full h-full object-cover"
                        />
                        {index === 0 && (
                          <Badge className="absolute top-2 left-2">
                            <Star className="h-3 w-3 mr-1 fill-current" />
                            Primary
                          </Badge>
                        )}
                        <div className="absolute top-2 right-2">
                          <Button
                            size="icon"
                            variant="destructive"
                            className="h-8 w-8"
                            onClick={() => handleDelete(image.image_url)}
                            disabled={isLoading}
                          >
                            <X className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                      <div className="p-2 text-xs text-center text-muted-foreground">
                        Position: {index + 1}
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
