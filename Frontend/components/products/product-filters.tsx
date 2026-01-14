
"use client"

import React from "react"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Slider } from "@/components/ui/slider"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { X } from "lucide-react"

interface ProductFiltersProps {
	categories: { id: string; name: string }[]
	brands: { id: string; name: string }[]
	selectedCategory: string
	setSelectedCategory: (category: string) => void
	selectedBrand: string
	setSelectedBrand: (brand: string) => void
	priceRange: [number, number]
	setPriceRange: (range: number[]) => void
	sortBy: string
	setSortBy: (sort: string) => void
	onClearFilters: () => void
}

export function ProductFilters({
	categories,
	brands,
	selectedCategory,
	setSelectedCategory,
	selectedBrand,
	setSelectedBrand,
	priceRange,
	setPriceRange,
	sortBy,
	setSortBy,
	onClearFilters,
}: ProductFiltersProps) {
	const hasActiveFilters = Boolean(selectedCategory || selectedBrand || priceRange[0] > 0 || priceRange[1] < 10000)

	return (
		<div className="space-y-6">
			{hasActiveFilters && (
				<Button variant="ghost" size="sm" className="w-full justify-start text-muted-foreground" onClick={onClearFilters}>
					<X className="mr-2 h-4 w-4" />
					Clear all filters
				</Button>
			)}

			<Card>
				<CardHeader className="pb-3">
					<CardTitle className="text-base">Sort By</CardTitle>
				</CardHeader>
				<CardContent>
					<Select value={sortBy} onValueChange={setSortBy}>
						<SelectTrigger>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value="featured">Featured</SelectItem>
							<SelectItem value="price-low">Price: Low to High</SelectItem>
							<SelectItem value="price-high">Price: High to Low</SelectItem>
							<SelectItem value="name">Name: A to Z</SelectItem>
							<SelectItem value="newest">Newest First</SelectItem>
						</SelectContent>
					</Select>
				</CardContent>
			</Card>

			<Card>
				<CardHeader className="pb-3">
					<CardTitle className="text-base">Category</CardTitle>
				</CardHeader>
				<CardContent>
					<RadioGroup value={selectedCategory} onValueChange={setSelectedCategory}>
						<div className="flex items-center space-x-2">
							<RadioGroupItem value="" id="cat-all" />
							<Label htmlFor="cat-all" className="cursor-pointer font-normal">All Categories</Label>
						</div>
						{categories.map((cat) => (
							<div key={cat.id} className="flex items-center space-x-2">
								<RadioGroupItem value={cat.id} id={`cat-${cat.id}`} />
								<Label htmlFor={`cat-${cat.id}`} className="cursor-pointer font-normal">{cat.name}</Label>
							</div>
						))}
					</RadioGroup>
				</CardContent>
			</Card>

			<Card>
				<CardHeader className="pb-3">
					<CardTitle className="text-base">Brand</CardTitle>
				</CardHeader>
				<CardContent>
					<RadioGroup value={selectedBrand} onValueChange={setSelectedBrand}>
						<div className="flex items-center space-x-2">
							<RadioGroupItem value="" id="brand-all" />
							<Label htmlFor="brand-all" className="cursor-pointer font-normal">All Brands</Label>
						</div>
						{brands.map((brand) => (
							<div key={brand.id} className="flex items-center space-x-2">
								<RadioGroupItem value={brand.id} id={`brand-${brand.id}`} />
								<Label htmlFor={`brand-${brand.id}`} className="cursor-pointer font-normal">{brand.name}</Label>
							</div>
						))}
					</RadioGroup>
				</CardContent>
			</Card>

			<Card>
				<CardHeader className="pb-3">
					<CardTitle className="text-base">Price Range</CardTitle>
				</CardHeader>
				<CardContent className="space-y-4">
					<Slider
						min={0}
						max={10000}
						step={100}
						value={priceRange}
						onValueChange={setPriceRange}
						className="w-full"
					/>
					<div className="flex items-center justify-between text-sm text-muted-foreground">
						<span>${priceRange[0].toLocaleString()}</span>
						<span>${priceRange[1].toLocaleString()}</span>
					</div>
				</CardContent>
			</Card>
		</div>
	)
}

export default ProductFilters
