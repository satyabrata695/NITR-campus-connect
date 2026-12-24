"use client";

import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import {
  SHOP_AVAILABILITY_OPTIONS,
  SHOP_LOCATION_OPTIONS,
  SHOP_PRICE_RANGE_OPTIONS,
  SHOP_TYPE_OPTIONS,
} from "../data/sample-shops";
import type {
  DirectoryFilterState,
  PriceRange,
  ShopAvailability,
  ShopLocationZone,
  ShopType,
} from "../types/shop";

interface ShopFilterControlsProps {
  filters: DirectoryFilterState;
  activeCount: number;
  onUpdate: (patch: Partial<DirectoryFilterState>) => void;
  onResetAll: () => void;
  idPrefix: string;
}

export function ShopFilterControls({
  filters,
  activeCount,
  onUpdate,
  onResetAll,
  idPrefix,
}: ShopFilterControlsProps) {
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h2 className="font-heading text-sm font-bold text-foreground">
          Filters
          {activeCount > 0 ? (
            <span className="ml-1.5 rounded-full bg-primary px-2 py-0.5 text-[11px] font-semibold text-primary-foreground tabular-nums">
              {activeCount}
            </span>
          ) : null}
        </h2>
        {activeCount > 0 ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onResetAll}
            className="h-8 px-2 text-xs text-muted-foreground hover:text-foreground"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset
          </Button>
        ) : null}
      </div>

      {/* Availability Filter */}
      <div className="space-y-2.5">
        <div>
          <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Availability
          </Label>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            Illustrative sample status
          </p>
        </div>
        <RadioGroup
          value={filters.status}
          onValueChange={(value) =>
            onUpdate({ status: value as ShopAvailability | "all" })
          }
          className="gap-2"
        >
          <div className="flex items-center gap-2">
            <RadioGroupItem value="all" id={`${idPrefix}-status-all`} />
            <Label
              htmlFor={`${idPrefix}-status-all`}
              className="cursor-pointer font-normal"
            >
              Any status
            </Label>
          </div>
          {SHOP_AVAILABILITY_OPTIONS.map((option) => (
            <div key={option.value} className="flex items-center gap-2">
              <RadioGroupItem
                value={option.value}
                id={`${idPrefix}-status-${option.value}`}
              />
              <Label
                htmlFor={`${idPrefix}-status-${option.value}`}
                className="cursor-pointer font-normal"
              >
                {option.label}
              </Label>
            </div>
          ))}
        </RadioGroup>
      </div>

      <Separator />

      {/* Price Range Filter */}
      <div className="space-y-2">
        <Label
          htmlFor={`${idPrefix}-price`}
          className="text-xs font-semibold uppercase tracking-wider text-muted-foreground"
        >
          Price Range
        </Label>
        <Select
          value={filters.price}
          onValueChange={(value) =>
            onUpdate({ price: value as PriceRange | "all" })
          }
        >
          <SelectTrigger id={`${idPrefix}-price`}>
            <SelectValue placeholder="All price ranges" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All price ranges</SelectItem>
            {SHOP_PRICE_RANGE_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Location Zone Filter */}
      <div className="space-y-2">
        <Label
          htmlFor={`${idPrefix}-location`}
          className="text-xs font-semibold uppercase tracking-wider text-muted-foreground"
        >
          Campus Location
        </Label>
        <Select
          value={filters.location}
          onValueChange={(value) =>
            onUpdate({ location: value as ShopLocationZone | "all" })
          }
        >
          <SelectTrigger id={`${idPrefix}-location`}>
            <SelectValue placeholder="All campus zones" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All campus zones</SelectItem>
            {SHOP_LOCATION_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Shop Type Filter */}
      <div className="space-y-2">
        <Label
          htmlFor={`${idPrefix}-type`}
          className="text-xs font-semibold uppercase tracking-wider text-muted-foreground"
        >
          Shop Type
        </Label>
        <Select
          value={filters.type}
          onValueChange={(value) =>
            onUpdate({ type: value as ShopType | "all" })
          }
        >
          <SelectTrigger id={`${idPrefix}-type`}>
            <SelectValue placeholder="All shop types" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All shop types</SelectItem>
            {SHOP_TYPE_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
