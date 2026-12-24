import Link from "next/link";
import { ArrowLeft, Layers } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PUBLIC_ROUTES } from "@/config/routes";

interface RoutePlaceholderProps {
  badge?: string;
  title: string;
  description: string;
  contextNote?: string;
}

/**
 * Honest temporary destination page for planned routes that are not yet
 * implemented. Prevents broken 404 links without faking functionality.
 */
export function RoutePlaceholder({
  badge = "Planned Module",
  title,
  description,
  contextNote,
}: RoutePlaceholderProps) {
  return (
    <main>
      <PageContainer size="sm" spacing="lg">
        <Card>
          <CardHeader className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="info">
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                {badge}
              </Badge>
              <Badge variant="outline">Coming in a Later Step</Badge>
            </div>
            <CardTitle className="text-2xl">{title}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
              {description}
            </p>
            {contextNote ? (
              <div className="rounded-lg border border-border bg-muted/60 px-4 py-3 text-sm text-foreground">
                {contextNote}
              </div>
            ) : null}
            <div className="flex flex-wrap gap-3 pt-1">
              <Button asChild>
                <Link href={PUBLIC_ROUTES.HOME}>
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  Back to Homepage
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </PageContainer>
    </main>
  );
}
