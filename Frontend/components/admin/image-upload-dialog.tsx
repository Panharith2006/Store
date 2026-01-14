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
import { Checkbox } from "@/components/ui/checkbox"

interface Product {
  id: string
  name: string
}

interface ProductImage {
  id: number
  image_url: string
  is_primary: boolean
  sort_order: number
}

interface ImageUploadDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  product: Product | null
  onSuccess: () => void
}

export function ImageUploadDialog({
  open,
  onOpenChange,
  product,
  onSuccess,
}: ImageUploadDialogProps) {
  const { token, isAdmin } = useAuth()
  const { toast } = useToast()
  const [images, setImages] = useState<ProductImage[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [uploadingFile, setUploadingFile] = useState<File | null>(null)
  const [isPrimary, setIsPrimary] = useState(false)
  const [sortOrder, setSortOrder] = useState(0)

  const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:8000/api"

  useEffect(() => {
    if (open && product) {
      fetchImages()
    }
  }, [open, product])

  const fetchImages = async () => {
    if (!token || !product) return

    setIsLoading(true)
    try {
      const res = await fetch(`${API_BASE}/products/products/${product.id}/`, {
        headers: { Authorization: `Token ${token}` },
      })

      if (res.ok) {
        const data = await res.json()
        // Convert images array to ProductImage format
        const imageList = (data.images || []).map((url: string, index: number) => ({
          id: index,
          image_url: url,
          is_primary: index === 0,
          sort_order: index,
        }))
        setImages(imageList)
      }
    } catch (error) {
      console.error("Failed to fetch images:", error)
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
      setUploadingFile(file)
    }
  }

  const handleUpload = async () => {
    if (!isAdmin) {
      toast({ title: 'Permission', description: 'You must be an admin to upload product images', variant: 'destructive' })
      return
    }
    if (!token || !product || !uploadingFile) return

    setIsLoading(true)
    try {
      // Upload directly to product upload action which creates ProductImage rows
      const formData = new FormData()
      formData.append("image", uploadingFile)
      // Try product-specific upload endpoint first
      let uploadRes = await fetch(`${API_BASE}/products/products/${product.id}/upload-image/`, {
        method: "POST",
        headers: token ? { Authorization: `Token ${token}` } : undefined,
        body: formData,
      })

      if (uploadRes.status === 404) {
        // Product-specific action not found (maybe wrong PK or routing). Fallback to generic upload endpoint
        try {
          const genericRes = await fetch(`${API_BASE}/products/upload-image/`, {
            method: 'POST',
            // generic upload is csrf_exempt on the backend; Authorization optional
            body: formData,
          })
          if (!genericRes.ok) {
            let errText = 'Failed to upload image (generic)'
            try { const err = await genericRes.json(); errText = err.error || errText } catch (e) {}
            toast({ title: 'Error', description: errText, variant: 'destructive' })
            return
          }
          const data = await genericRes.json()
          const url = data.url

          // Attach returned URL to product images by PATCHing the product images list
          const existingUrls = images.map((it) => it.image_url)
          const newUrls = existingUrls.concat([url])

          const patchRes = await fetch(`${API_BASE}/products/products/${product.id}/`, {
            method: 'PATCH',
            headers: {
              Authorization: `Token ${token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ images: newUrls }),
          })

          if (!patchRes.ok) {
            let errText = 'Uploaded but failed to attach image to product'
            try { const err = await patchRes.json(); errText = err.error || err.detail || errText } catch (e) {}
            toast({ title: 'Warning', description: errText })
          } else {
            toast({ title: 'Success', description: 'Image uploaded and attached to product' })
            setUploadingFile(null)
            setIsPrimary(false)
            setSortOrder(0)
            fetchImages()
            onSuccess()
            return
          }
        } catch (e) {
          toast({ title: 'Error', description: 'Network error during fallback upload', variant: 'destructive' })
          return
        }
      }

      // If product-specific returned non-OK and wasn't 404, show error
      if (!uploadRes.ok) {
        let errText = 'Failed to upload image'
        try {
          const error = await uploadRes.json()
          errText = error.error || errText
        } catch (e) {}
        toast({ title: 'Error', description: errText, variant: 'destructive' })
        return
      }

      // Success for product-specific path
      toast({ title: 'Success', description: 'Image uploaded successfully' })
      setUploadingFile(null)
      setIsPrimary(false)
      setSortOrder(0)
      fetchImages()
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

  const handleDelete = async (imageIndex: number) => {
    if (!token || !product) return

    if (!confirm("Are you sure you want to delete this image?")) return

    try {
      const imageUrl = images[imageIndex].image_url
      const res = await fetch(`${API_BASE}/products/products/${product.id}/delete-image/`, {
        method: "DELETE",
        headers: {
          Authorization: `Token ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ url: imageUrl }),
      })

      if (res.ok) {
        toast({ title: "Success", description: "Image deleted successfully" })
        fetchImages()
        onSuccess()
      } else {
        let errText = 'Failed to delete image'
        try {
          const data = await res.json()
          errText = data.error || errText
        } catch (e) {}
        toast({ title: 'Error', description: errText, variant: 'destructive' })
      }
    } catch (error) {
      toast({ title: "Error", description: "Network error", variant: "destructive" })
    }
  }

  const handleSetPrimary = async (imageIndex: number) => {
    if (!token || !product) return

    try {
      // Move the selected image to the first position
      const reorderedImages = [...images]
      const [selectedImage] = reorderedImages.splice(imageIndex, 1)
      reorderedImages.unshift(selectedImage)
      const imageUrls = reorderedImages.map(img => img.image_url)

      const res = await fetch(`${API_BASE}/products/products/${product.id}/`, {
        method: "PATCH",
        headers: {
          Authorization: `Token ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ images: imageUrls }),
      })

      if (res.ok) {
        toast({
          title: "Success",
          description: "Primary image updated",
        })
        fetchImages()
        onSuccess()
      } else {
        toast({
          title: "Error",
          description: "Failed to update primary image",
          variant: "destructive",
        })
      }
    } catch (error) {
      toast({
        title: "Error",
        description: "Network error",
        variant: "destructive",
      })
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[700px] max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Manage Images - {product?.name}</DialogTitle>
          <DialogDescription>
            Upload and manage product images. Mark one as primary to display it first.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          {/* Upload Section */}
          <Card>
            <CardContent className="pt-6">
              <div className="space-y-4">
                <div className="grid gap-2">
                  <Label htmlFor="image-upload">Upload Image</Label>
                  <Input
                    id="image-upload"
                    type="file"
                    accept="image/*"
                    onChange={handleFileChange}
                    disabled={isLoading}
                  />
                </div>

                {uploadingFile && (
                  <>
                    <div className="flex items-center space-x-2">
                      <Checkbox
                        id="is-primary"
                        checked={isPrimary}
                        onCheckedChange={(checked) => setIsPrimary(checked as boolean)}
                      />
                      <Label htmlFor="is-primary" className="text-sm font-normal">
                        Set as primary image
                      </Label>
                    </div>

                    <div className="grid gap-2">
                      <Label htmlFor="sort-order">Sort Order</Label>
                      <Input
                        id="sort-order"
                        type="number"
                        value={sortOrder}
                        onChange={(e) => setSortOrder(parseInt(e.target.value) || 0)}
                        min={0}
                      />
                    </div>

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
                  </>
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
                          alt="Product"
                          className="w-full h-full object-cover"
                        />
                        {index === 0 && (
                          <Badge className="absolute top-2 left-2">
                            <Star className="h-3 w-3 mr-1 fill-current" />
                            Primary
                          </Badge>
                        )}
                        <div className="absolute top-2 right-2 flex gap-1">
                          {index !== 0 && (
                            <Button
                              size="icon"
                              variant="secondary"
                              className="h-8 w-8"
                              onClick={() => handleSetPrimary(index)}
                            >
                              <Star className="h-4 w-4" />
                            </Button>
                          )}
                          <Button
                            size="icon"
                            variant="destructive"
                            className="h-8 w-8"
                            onClick={() => handleDelete(index)}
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
