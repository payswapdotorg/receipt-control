"use client";

/**
 * Finance dashboard (temporary scaffold - replaced by the Worker 3 implementation).
 * Props contract is final: `user` session and optional `detailId` from QR scan
 * (?expense=EXP-...). Roles: supervisor, finance, accountant, admin.
 */
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import type { SessionUser } from "@/lib/types";

export default function FinanceApp({ user, detailId }: { user: SessionUser; detailId: string | null }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Finance dashboard</CardTitle>
        <Badge variant="outline">build in progress</Badge>
      </CardHeader>
      <CardContent className="text-sm text-zinc-500">
        Signed in as <span className="font-medium text-zinc-700">{user.name}</span> ({user.role})
        {detailId ? <> &middot; QR scan target: <code>{detailId}</code></> : null}
      </CardContent>
    </Card>
  );
}
