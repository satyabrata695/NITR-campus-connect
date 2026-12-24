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
  PUBLIC_PRICE_OPTIONS,
  PUBLIC_SHOP_TYPE_OPTIONS,
  PUBLIC_STATUS_FILTER_OPTIONS,
} from "../lib/public-filters";
import type {
  DbPriceRange,
  DbShopType,
  PublicCampusZone,
  PublicDirectoryFilters,
  PublicStatusFilter,
} from "../types/public-shop";

interface PublicFilterControlsProps {
  filters: PublicDirectoryFilters;
  zones: PublicCampusZone[];
  activeCount: number;
  onUpdate: (patch: Partial<PublicDirectoryFilters>) => void;
  onResetAll: () => void;
  idPrefix: string;
}

export function PublicFilterControls({
  filters,
  zones,
  activeCount,
  onUpdate,
  onResetAll,
  idPrefix,
}: PublicFilterControlsProps) {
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
            Opening Status
          </Label>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            Uses confirmed updates, special hours, then weekly schedule (IST)
          </p>
        </div>
        <RadioGroup
          value={filters.status}
          onValueChange={(value) =>
            onUpdate({ status: value as PublicStatusFilter, page: 1 })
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
          {PUBLIC_STATUS_FILTER_OPTIONS.map((option) => (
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
            onUpdate({ price: value as DbPriceRange | "all", page: 1 })
          }
        >
          <SelectTrigger id={`${idPrefix}-price`}>
            <SelectValue placeholder="All price ranges" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All price ranges</SelectItem>
            {PUBLIC_PRICE_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Campus Zone Filter */}
      <div className="space-y-2">
        <Label
          htmlFor={`${idPrefix}-location`}
          className="text-xs font-semibold uppercase tracking-wider text-muted-foreground"
        >
          Campus Location
        </Label>
        <Select
          value={filters.location}
          disabled={zones.length === 0}
          onValueChange={(value) => onUpdate({ location: value, page: 1 })}
        >
          <SelectTrigger id={`${idPrefix}-location`}>
            <SelectValue
              placeholder={
                zones.length === 0 ? "No zones added yet" : "All campus zones"
              }
            />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All campus zones</SelectItem>
            {zones.map((zone) => (
              <SelectItem key={zone.id} value={zone.slug}>
                {zone.name}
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
            onUpdate({ type: value as DbShopType | "all", page: 1 })
          }
        >
          <SelectTrigger id={`${idPrefix}-type`}>
            <SelectValue placeholder="All shop types" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All shop types</SelectItem>
            {PUBLIC_SHOP_TYPE_OPTIONS.map((option) => (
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
