"use client";

import * as React from "react";
import {
  Bell,
  BookOpen,
  Coffee,
  LayoutDashboard,
  Moon,
  Printer,
  Settings,
  ShoppingBag,
  Store,
  Sun,
  Utensils,
} from "lucide-react";
import { toast } from "sonner";
import {
  DashboardShell,
  type SidebarNavItem,
} from "@/components/layout/dashboard-shell";
import { PageContainer } from "@/components/layout/page-container";
import { SectionHeading } from "@/components/layout/section-heading";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "@/components/layout/state-blocks";
import {
  AnnouncementCard,
  CategoryCard,
  EventCard,
  ServiceCard,
  ShopCard,
} from "@/components/shared/campus-cards";
import {
  LocationBlock,
  PriceDisplay,
  RatingDisplay,
} from "@/components/shared/display-blocks";
import {
  ItemAvailabilityBadge,
  LiveStatusIndicator,
  OpeningStatusBadge,
} from "@/components/shared/status-indicators";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Pagination } from "@/components/ui/pagination";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

const BRAND_SWATCHES = [
  { name: "Primary (Forest)", token: "--primary", swatchClass: "bg-primary text-primary-foreground" },
  { name: "Accent (Terracotta)", token: "--accent", swatchClass: "bg-accent text-accent-foreground" },
  { name: "Secondary (Sage Sand)", token: "--secondary", swatchClass: "bg-secondary text-secondary-foreground" },
  { name: "Background (Parchment)", token: "--background", swatchClass: "bg-background text-foreground border border-border" },
  { name: "Card Surface", token: "--card", swatchClass: "bg-card text-card-foreground border border-border" },
  { name: "Muted Surface", token: "--muted", swatchClass: "bg-muted text-muted-foreground border border-border" },
  { name: "Success", token: "--success", swatchClass: "bg-success text-success-foreground" },
  { name: "Warning", token: "--warning", swatchClass: "bg-warning text-warning-foreground" },
  { name: "Destructive", token: "--destructive", swatchClass: "bg-destructive text-destructive-foreground" },
  { name: "Info", token: "--info", swatchClass: "bg-info text-info-foreground" },
];

const DEMO_SIDEBAR_ITEMS: SidebarNavItem[] = [
  { label: "Overview", href: "#shell", icon: <LayoutDashboard />, active: true },
  { label: "Assigned Shops", href: "#shell", icon: <Store />, badge: "2" },
  { label: "Announcements", href: "#shell", icon: <Bell /> },
  { label: "Settings", href: "#shell", icon: <Settings /> },
];

export function DesignSystemShowcase() {
  const [darkMode, setDarkMode] = React.useState(false);
  const [currentPage, setCurrentPage] = React.useState(2);
  const [liveToggle, setLiveToggle] = React.useState(true);

  const toggleTheme = () => {
    setDarkMode((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle("dark", next);
      return next;
    });
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Shared Public Header Foundation */}
      <SiteHeader
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={toggleTheme}
              aria-label="Toggle light and dark theme preview"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              <span>{darkMode ? "Light" : "Dark"}</span>
            </Button>
            <Button size="sm">Sign in</Button>
          </>
        }
      />

      <PageContainer spacing="md" className="space-y-14">
        {/* Banner */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="accent">Step 2 · Development Preview</Badge>
            <LiveStatusIndicator label="Token System Active" updatedAt="Demo data only" />
          </div>
          <SectionHeading
            as="h1"
            eyebrow="NITR Campus Connect Design System"
            title="Visual Foundation & Reusable Component Library"
            description="Every swatch, form control, card, and layout shell on this page uses the production design tokens in src/styles/tokens.css and reusable components under src/components/. All entries below are clearly labelled demonstration data."
          />
          <Breadcrumb>
            <BreadcrumbList>
              <BreadcrumbItem>
                <span>NITR Campus Connect</span>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <BreadcrumbPage>Design System Preview</BreadcrumbPage>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
        </section>

        <Separator />

        {/* 1. Colour System */}
        <section className="space-y-6">
          <SectionHeading
            eyebrow="01 · Colour System"
            title="Campus Palette & Semantic Tokens"
            description="Deep forest green, warm parchment, charcoal ink, and laterite terracotta accents with full dark-mode token parity."
          />
          <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
            {BRAND_SWATCHES.map((item) => (
              <div
                key={item.token}
                className="overflow-hidden rounded-lg border border-border bg-card shadow-xs"
              >
                <div className={`flex h-16 items-end p-3 text-xs font-semibold ${item.swatchClass}`}>
                  Aa
                </div>
                <div className="p-3">
                  <p className="text-xs font-semibold text-foreground">{item.name}</p>
                  <p className="font-mono text-[11px] text-muted-foreground">{item.token}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 2. Typography */}
        <section className="space-y-6">
          <SectionHeading
            eyebrow="02 · Typography"
            title="Type Scale & Hierarchy"
            description="Plus Jakarta Sans for headings, Inter for readable UI body copy, and JetBrains Mono for tabular prices and hours."
          />
          <Card>
            <CardContent className="divide-y divide-border p-6">
              <div className="py-3 first:pt-0">
                <p className="text-xs font-mono text-muted-foreground">Display / Page Title (h1)</p>
                <p className="mt-1 font-heading text-3xl font-bold tracking-tight">
                  Discover every shop, canteen, and service across NIT Rourkela
                </p>
              </div>
              <div className="py-3">
                <p className="text-xs font-mono text-muted-foreground">Section Heading (h2)</p>
                <p className="mt-1 font-heading text-2xl font-bold tracking-tight">
                  Open Now Around Hexagon &amp; Back Post
                </p>
              </div>
              <div className="py-3">
                <p className="text-xs font-mono text-muted-foreground">Card Title (h3)</p>
                <p className="mt-1 font-heading text-base font-semibold">
                  Demo Café &amp; Night Canteen
                </p>
              </div>
              <div className="py-3">
                <p className="text-xs font-mono text-muted-foreground">Body &amp; Muted Description</p>
                <p className="mt-1 text-sm leading-relaxed text-foreground">
                  Official menus, verified timings, and live availability updates maintained directly by campus shopkeepers.
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Last verified by campus admin · 08:30 AM – 11:00 PM daily
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-6 pt-3">
                <div>
                  <p className="text-xs font-mono text-muted-foreground">Price Display</p>
                  <PriceDisplay amount={65} originalAmount={80} unit="plate" size="lg" />
                </div>
                <div>
                  <p className="text-xs font-mono text-muted-foreground">Rating Display</p>
                  <RatingDisplay rating={4.6} reviewCount={128} />
                </div>
                <div>
                  <p className="text-xs font-mono text-muted-foreground">Avatar</p>
                  <Avatar className="mt-1 h-9 w-9">
                    <AvatarFallback>NR</AvatarFallback>
                  </Avatar>
                </div>
              </div>
            </CardContent>
          </Card>
        </section>

        {/* 3. Buttons & Badges */}
        <section className="space-y-6">
          <SectionHeading
            eyebrow="03 · Actions & Status"
            title="Buttons, Badges & Campus Status Indicators"
            description="Status is always communicated with both semantic colour and icon/text labels for accessibility."
          />
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Button Variants &amp; Sizes</CardTitle>
                <CardDescription>Touch-friendly defaults with visible focus states.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  <Button>Primary</Button>
                  <Button variant="accent">Accent</Button>
                  <Button variant="secondary">Secondary</Button>
                  <Button variant="outline">Outline</Button>
                  <Button variant="ghost">Ghost</Button>
                  <Button variant="destructive">Destructive</Button>
                  <Button variant="link">Link</Button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm">Small</Button>
                  <Button size="default">Default</Button>
                  <Button size="lg">Large</Button>
                  <Button disabled>Disabled</Button>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Status &amp; Availability Indicators</CardTitle>
                <CardDescription>Accessible icons paired with semantic status tokens.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  <OpeningStatusBadge status="open" />
                  <OpeningStatusBadge status="closed" />
                  <OpeningStatusBadge status="temporarily_unavailable" />
                  <LiveStatusIndicator label="Live Updates" updatedAt="2m ago" />
                </div>
                <div className="flex flex-wrap gap-2">
                  <ItemAvailabilityBadge state="available" />
                  <ItemAvailabilityBadge state="low_stock" />
                  <ItemAvailabilityBadge state="out_of_stock" />
                  <ItemAvailabilityBadge state="new" />
                  <ItemAvailabilityBadge state="featured" />
                </div>
                <div className="flex flex-wrap gap-2">
                  <Badge>Default</Badge>
                  <Badge variant="secondary">Secondary</Badge>
                  <Badge variant="success">Verified</Badge>
                  <Badge variant="warning">Pending</Badge>
                  <Badge variant="destructive">Flagged</Badge>
                  <Badge variant="info">Notice</Badge>
                </div>
              </CardContent>
            </Card>
          </div>
        </section>

        {/* 4. Forms & Interactive Controls */}
        <section className="space-y-6">
          <SectionHeading
            eyebrow="04 · Forms & Interactive Primitives"
            title="Inputs, Selection Controls, Overlays & Notifications"
          />
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Form Controls (Demo)</CardTitle>
                <CardDescription>Consistent labels, borders, and focus rings.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="demo-shop-name">Shop or service name</Label>
                  <Input id="demo-shop-name" placeholder="e.g. Hexagon Stationery & Print" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="demo-category">Category</Label>
                  <Select defaultValue="eateries">
                    <SelectTrigger id="demo-category">
                      <SelectValue placeholder="Choose category" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="eateries">Eateries &amp; Canteens</SelectItem>
                      <SelectItem value="stationery">Stationery &amp; Print</SelectItem>
                      <SelectItem value="services">Campus Services</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="demo-notes">Short description</Label>
                  <Textarea
                    id="demo-notes"
                    placeholder="Describe hours, specialties, or landmark directions..."
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                  <div className="flex items-center gap-2">
                    <Checkbox id="demo-open-only" defaultChecked />
                    <Label htmlFor="demo-open-only">Show open shops only</Label>
                  </div>
                  <div className="flex items-center gap-2">
                    <Switch
                      id="demo-live"
                      checked={liveToggle}
                      onCheckedChange={setLiveToggle}
                    />
                    <Label htmlFor="demo-live">Live status</Label>
                  </div>
                </div>
                <RadioGroup defaultValue="all" className="flex flex-wrap gap-5 pt-1">
                  <div className="flex items-center gap-2">
                    <RadioGroupItem value="all" id="r-all" />
                    <Label htmlFor="r-all">All campus</Label>
                  </div>
                  <div className="flex items-center gap-2">
                    <RadioGroupItem value="halls" id="r-halls" />
                    <Label htmlFor="r-halls">Hall area</Label>
                  </div>
                  <div className="flex items-center gap-2">
                    <RadioGroupItem value="academic" id="r-academic" />
                    <Label htmlFor="r-academic">Academic zone</Label>
                  </div>
                </RadioGroup>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Tabs, Dialogs, Dropdowns &amp; Toasts</CardTitle>
                <CardDescription>Keyboard-accessible Radix UI interactions.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <Tabs defaultValue="hours">
                  <TabsList className="w-full sm:w-auto">
                    <TabsTrigger value="hours">Timings</TabsTrigger>
                    <TabsTrigger value="location">Location</TabsTrigger>
                    <TabsTrigger value="notes">Notes</TabsTrigger>
                  </TabsList>
                  <TabsContent value="hours" className="rounded-lg border border-border bg-muted/40 p-4 text-sm">
                    Mon–Sat: <span className="font-mono">08:00 – 22:30</span> · Sun:{" "}
                    <span className="font-mono">09:30 – 21:00</span> (Demo)
                  </TabsContent>
                  <TabsContent value="location" className="rounded-lg border border-border bg-muted/40 p-4">
                    <LocationBlock
                      landmark="Near SAC / Hexagon Complex (Demo)"
                      area="Central Academic & Student Activity Zone"
                      note="3 min walk from Main Building"
                    />
                  </TabsContent>
                  <TabsContent value="notes" className="rounded-lg border border-border bg-muted/40 p-4 text-sm text-muted-foreground">
                    UPI and cash accepted. Official shop details are verified separately from student reviews.
                  </TabsContent>
                </Tabs>

                <div className="flex flex-wrap gap-2">
                  <Dialog>
                    <DialogTrigger asChild>
                      <Button variant="outline">Open Dialog</Button>
                    </DialogTrigger>
                    <DialogContent>
                      <DialogHeader>
                        <DialogTitle>Report outdated shop hours (Demo)</DialogTitle>
                        <DialogDescription>
                          Dialogs use accessible focus trapping, Esc dismissal, and clear action hierarchy.
                        </DialogDescription>
                      </DialogHeader>
                      <DialogFooter>
                        <Button variant="outline">Cancel</Button>
                        <Button>Submit</Button>
                      </DialogFooter>
                    </DialogContent>
                  </Dialog>

                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="outline">Dropdown Menu</Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start">
                      <DropdownMenuLabel>Quick Actions</DropdownMenuLabel>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem>View on Campus Map</DropdownMenuItem>
                      <DropdownMenuItem>Copy Shop Link</DropdownMenuItem>
                      <DropdownMenuItem>Report an Issue</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>

                  <Popover>
                    <PopoverTrigger asChild>
                      <Button variant="outline">Popover</Button>
                    </PopoverTrigger>
                    <PopoverContent>
                      <p className="text-sm font-medium">Campus Legend (Demo)</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Green badges indicate shopkeeper-verified open status in real time.
                      </p>
                    </PopoverContent>
                  </Popover>

                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button variant="secondary">Hover Tooltip</Button>
                    </TooltipTrigger>
                    <TooltipContent>Accessible keyboard &amp; pointer tooltip</TooltipContent>
                  </Tooltip>

                  <Button
                    variant="accent"
                    onClick={() =>
                      toast.success("Status updated (Demo)", {
                        description: "Shop availability changes broadcast via Realtime in production.",
                      })
                    }
                  >
                    Trigger Toast
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </section>

        {/* 5. Campus-Specific Reusable Component Patterns */}
        <section className="space-y-6">
          <SectionHeading
            eyebrow="05 · Campus Component Patterns"
            title="Shop, Category, Event, Announcement & Service Cards"
            description="Clearly labelled demonstration data showing distinct visual hierarchy per content type."
          />

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <CategoryCard
              title="Food & Canteens"
              countLabel="18 places"
              description="Demo · Meals, snacks, night canteens"
              icon={<Utensils className="h-5 w-5" />}
            />
            <CategoryCard
              title="Cafés & Beverages"
              countLabel="7 places"
              description="Demo · Coffee, shakes, tea stalls"
              icon={<Coffee className="h-5 w-5" />}
            />
            <CategoryCard
              title="Print & Stationery"
              countLabel="6 places"
              description="Demo · Xerox, binding, lab records"
              icon={<Printer className="h-5 w-5" />}
            />
            <CategoryCard
              title="Daily Essentials"
              countLabel="9 places"
              description="Demo · Groceries, cycle repair, laundry"
              icon={<ShoppingBag className="h-5 w-5" />}
            />
          </div>

          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            <ShopCard
              name="Hexagon Tea & Snacks (Demo)"
              category="Café"
              location="Hexagon Complex, Central Campus"
              hours="07:30 AM – 10:30 PM"
              status="open"
              rating={4.7}
              reviewCount={94}
              startingPrice={20}
              tag="featured"
              description="Quick breakfast, hot chai, sandwiches, and evening snacks between classes."
            />
            <ShopCard
              name="Back Post Print Studio (Demo)"
              category="Stationery"
              location="Near Back Post Gate"
              hours="09:00 AM – 08:30 PM"
              status="temporarily_unavailable"
              rating={4.4}
              reviewCount={51}
              startingPrice={2}
              tag="new"
              description="Color printing, thesis spiral binding, and lab manual supplies."
            />
            <ShopCard
              name="Hall 5 Night Canteen (Demo)"
              category="Night Canteen"
              location="VS Hall Courtyard"
              hours="09:00 PM – 02:00 AM"
              status="closed"
              rating={4.5}
              reviewCount={163}
              startingPrice={40}
              description="Late-night rolls, maggi, parathas, and hot beverages during exam weeks."
            />
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <div className="space-y-4">
              <AnnouncementCard
                title="Extended Library & Central Canteen Hours During End-Semesters (Demo)"
                summary="Official campus notice: selected eateries and study spaces will operate on extended schedules through exam week."
                source="Campus Administration"
                scope="official"
                publishedAt="Today, 10:15 AM"
              />
              <AnnouncementCard
                title="Fresh South Indian Breakfast Counter Open Until 11 AM (Demo)"
                summary="Shopkeeper update: masala dosa and filter coffee are available at the morning counter."
                source="Hexagon Tea & Snacks"
                scope="shop"
                publishedAt="Today, 08:05 AM"
              />
            </div>

            <div className="space-y-4">
              <EventCard
                title="Open-Source Campus Hackathon Briefing (Demo)"
                month="DEC"
                day="22"
                time="05:30 PM – 07:30 PM"
                venue="LA-104, Lecture Hall Complex"
                organizer="Technical Society · SAC"
                category="Tech Event"
              />
              <ServiceCard
                name="Biju Patnaik Central Library Desk (Demo)"
                category="Campus Facility"
                location="Academic Core, Ground Floor"
                hours="08:00 AM – 11:30 PM"
                status="open"
                description="Book circulation, reading rooms, and institutional repository access for students and faculty."
                icon={<BookOpen className="h-5 w-5" />}
              />
            </div>
          </div>
        </section>

        {/* 6. Data Table, Pagination & Portal Shell Foundation */}
        <section className="space-y-6">
          <SectionHeading
            eyebrow="06 · Data & Portal Foundations"
            title="Table, Pagination & Reusable Dashboard Shell"
          />
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Shop (Demo)</TableHead>
                <TableHead>Zone</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Avg. Price</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell className="font-medium">Hexagon Tea &amp; Snacks</TableCell>
                <TableCell className="text-muted-foreground">Central Campus</TableCell>
                <TableCell><OpeningStatusBadge status="open" /></TableCell>
                <TableCell className="text-right"><PriceDisplay amount={45} size="sm" /></TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">Back Post Print Studio</TableCell>
                <TableCell className="text-muted-foreground">Back Post</TableCell>
                <TableCell><OpeningStatusBadge status="temporarily_unavailable" /></TableCell>
                <TableCell className="text-right"><PriceDisplay amount={15} size="sm" /></TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">Hall 5 Night Canteen</TableCell>
                <TableCell className="text-muted-foreground">Residential Zone</TableCell>
                <TableCell><OpeningStatusBadge status="closed" /></TableCell>
                <TableCell className="text-right"><PriceDisplay amount={70} size="sm" /></TableCell>
              </TableRow>
            </TableBody>
          </Table>
          <Pagination
            currentPage={currentPage}
            totalPages={4}
            onPageChange={setCurrentPage}
          />

          <div id="shell" className="overflow-hidden rounded-xl border border-border shadow-xs">
            <DashboardShell
              className="min-h-[340px]"
              portalTitle="Shopkeeper Portal (Shell Preview)"
              portalSubtitle="Reusable sidebar + mobile drawer foundation"
              navItems={DEMO_SIDEBAR_ITEMS}
              headerActions={<Badge variant="secondary">Demo Shell</Badge>}
            >
              <Card>
                <CardHeader>
                  <CardTitle>Portal Content Region</CardTitle>
                  <CardDescription>
                    Both the Shopkeeper Portal and Admin Dashboard will mount inside this reusable responsive shell.
                  </CardDescription>
                </CardHeader>
                <CardFooter>
                  <LiveStatusIndicator label="Realtime Ready" />
                </CardFooter>
              </Card>
            </DashboardShell>
          </div>
        </section>

        {/* 7. Loading, Empty & Error States */}
        <section className="space-y-6">
          <SectionHeading
            eyebrow="07 · System States"
            title="Loading, Empty & Error States"
          />
          <LoadingState cards={3} />
          <div className="grid gap-5 md:grid-cols-2">
            <EmptyState
              title="No matching shops found"
              description="Try clearing your category filter or searching for another campus landmark."
              action={<Button variant="outline" size="sm">Reset filters</Button>}
            />
            <ErrorState
              title="Unable to refresh live status"
              description="Please check your connection and try again."
              action={<Button variant="outline" size="sm">Retry</Button>}
            />
          </div>
        </section>
      </PageContainer>

      <SiteFooter />
    </div>
  );
}
