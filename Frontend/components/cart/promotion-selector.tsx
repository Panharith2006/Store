/**
 * Promotion Display Component
 * Shows applicable promotions in cart and allows selection
 */

'use client';

import { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Label } from '@/components/ui/label';
import { Check, Gift, Percent, DollarSign } from 'lucide-react';
import { useAuth } from '@/contexts/auth-context';

interface Promotion {
  id: number;
  name: string;
  discount_type: 'percentage' | 'fixed';
  discount_value: number;
  is_bundle: boolean;
  is_single: boolean;
}

interface DiscountResult {
  promotion_id: number | null;
  promotion_name: string | null;
  discount: string;
  subtotal: string;
  final_total: string;
}

interface PromotionSelectorProps {
  onSelect?: (promotionId: number | null) => void;
}

export default function PromotionSelector({ onSelect }: PromotionSelectorProps) {
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [selectedPromotion, setSelectedPromotion] = useState<number | null>(null);
  const [discountResult, setDiscountResult] = useState<DiscountResult | null>(null);
  const [loading, setLoading] = useState(false);
  const { token } = useAuth();

  // Fetch applicable promotions on mount
  useEffect(() => {
    fetchPromotions();
  }, []);

  // Calculate discount when promotion is selected
  useEffect(() => {
    if (selectedPromotion !== null) {
      calculateDiscount(selectedPromotion);
    } else {
      calculateDiscount(); // Auto-apply best
    }
    // Notify parent component
    if (onSelect) {
      onSelect(selectedPromotion);
    }
  }, [selectedPromotion, onSelect]);

  const fetchPromotions = async () => {
    try {
      const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://127.0.0.1:8000/api';
      const response = await fetch(`${API_BASE}/cart/applicable-promotions/`, {
        headers: {
          ...(token ? { Authorization: `Token ${token}` } : {}),
        },
      });
      if (!response.ok) {
        const txt = await response.text().catch(() => '')
        console.error('Failed to fetch promotions', response.status, txt)
        return
      }
      const data = await response.json()
      setPromotions(data.promotions || [])

      // Auto-apply best promotion
      if (data.promotions && data.promotions.length > 0) {
        calculateDiscount()
      }
    } catch (error) {
      console.error('Failed to fetch promotions:', error);
    }
  };

  const calculateDiscount = async (promotionId?: number) => {
    setLoading(true);
    try {
      const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://127.0.0.1:8000/api';
      const response = await fetch(`${API_BASE}/cart/calculate-discount/`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Token ${token}` } : {}),
        },
        body: JSON.stringify({ 
          promotion_id: promotionId || null 
        })
      });
      if (!response.ok) {
        const txt = await response.text().catch(() => '')
        console.error('Failed to calculate discount', response.status, txt)
        setDiscountResult(null)
        return
      }
      const data = await response.json()
      setDiscountResult(data)
    } catch (error) {
      console.error('Failed to calculate discount:', error);
    } finally {
      setLoading(false);
    }
  };

  const formatPrice = (price: string | number) => {
    return `$${parseFloat(price.toString()).toFixed(2)}`;
  };

  const getDiscountDisplay = (promo: Promotion) => {
    if (promo.discount_type === 'percentage') {
      return `${promo.discount_value}% OFF`;
    }
    return `$${promo.discount_value} OFF`;
  };

  if (promotions.length === 0) {
    return null; // No promotions available
  }

  return (
    <Card className="mt-4">
      <CardHeader>
        {/* <CardTitle className="flex items-center gap-2">
          <Gift className="h-5 w-5 text-green-600" />
          Available Discounts
        </CardTitle> */}
      </CardHeader>
      <CardContent>
        <RadioGroup
          value={selectedPromotion?.toString() || 'auto'}
          onValueChange={(value) => 
            setSelectedPromotion(value === 'auto' ? null : parseInt(value))
          }
        >
          {/* Auto-apply best promotion option (disabled) */}
          {false && (
            <div className="flex items-center space-x-2 p-3 border rounded-lg hover:bg-gray-50">
              <RadioGroupItem value="auto" id="auto" />
              <Label htmlFor="auto" className="flex-1 cursor-pointer">
                <div className="font-medium">Best Available Discount</div>
                {/* <div className="text-sm text-gray-500">
                  Automatically apply the highest discount
                </div> */}
              </Label>
              {selectedPromotion === null && (
                <Check className="h-5 w-5 text-green-600" />
              )}
            </div>
          )}

          {/* Individual promotion options */}
          {promotions.map((promo) => null)}
        </RadioGroup>

        {/* Discount summary */}
        {discountResult && parseFloat(discountResult.discount) > 0 && (
          <div className="mt-4 p-4 bg-green-50 border border-green-200 rounded-lg">
            <div className="flex justify-between items-center mb-2">
              <span className="text-sm text-gray-600">Subtotal:</span>
              <span className="font-medium">
                {formatPrice(discountResult.subtotal)}
              </span>
            </div>
            <div className="flex justify-between items-center mb-2 text-green-600">
              <span className="text-sm font-medium">
                Discount Applied:
                {discountResult.promotion_name && (
                  <span className="ml-2 text-xs">
                    ({discountResult.promotion_name})
                  </span>
                )}
              </span>
              <span className="font-bold">
                -{formatPrice(discountResult.discount)}
              </span>
            </div>
            <div className="flex justify-between items-center pt-2 border-t border-green-300">
              <span className="font-semibold">Final Total:</span>
              <span className="text-lg font-bold text-green-700">
                {formatPrice(discountResult.final_total)}
              </span>
            </div>
          </div>
        )}

        {loading && (
          <div className="text-center text-sm text-gray-500 mt-4">
            Calculating discount...
          </div>
        )}
      </CardContent>
    </Card>
  );
}
