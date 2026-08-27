import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "@/api/tauri";
import { useWorkspace } from "@/stores/app";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Database, RefreshCw, Table2, ArrowRight, Layers } from "lucide-react";

export default function HomePage() {
  const ws = useWorkspace();
  const nav = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function loadProfiles() {
    setLoading(true);
    setError("");
    try {
      const profiles: string[] = await api.listProfiles();
      ws.setProfiles(profiles);
      if (profiles[0] && !ws.selectedProfile) ws.setSelectedProfile(profiles[0]);
    } catch (e: any) {
      setError(String(e?.message ?? e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadProfiles();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const empty = !loading && ws.profiles.length === 0;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2"><Layers className="h-6 w-6 text-primary" /> Home</h1>
        <p className="text-sm text-muted-foreground">Choose a workspace to browse its tables. Profiles are isolated — tables live inside a profile.</p>
      </div>

      {error && <Alert variant="destructive"><AlertDescription className="whitespace-pre-wrap">{error}</AlertDescription></Alert>}

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <CardTitle className="flex items-center gap-2"><Database className="h-5 w-5 text-primary" /> Workspace</CardTitle>
            {!loading && ws.profiles.length > 0 && <Badge variant="secondary">{ws.profiles.length} profile(s)</Badge>}
          </div>
          <CardDescription>Profiles are isolated workspaces. Tables live inside a profile. Switch profiles to see their catalogs.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {loading ? (
            <div className="space-y-3 max-w-sm">
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-10 w-full" />
              <div className="flex gap-2"><Skeleton className="h-9 w-28" /><Skeleton className="h-9 w-24" /></div>
            </div>
          ) : empty ? (
            <div className="rounded-lg border border-dashed bg-muted/20 p-8 text-center space-y-3">
              <Table2 className="mx-auto h-10 w-10 text-muted-foreground" />
              <div>
                <p className="text-sm font-semibold">No workspaces available yet</p>
                <p className="text-xs text-muted-foreground mt-1">Create a profile and its first table in Design or Create table. Shared tables are visible from every profile.</p>
              </div>
              <div className="flex justify-center gap-2">
                <Button size="sm" variant="outline" onClick={loadProfiles}><RefreshCw className="mr-2 h-4 w-4" /> Refresh</Button>
                <Button size="sm" onClick={() => nav("/create-table")}>Create table <ArrowRight className="ml-2 h-4 w-4" /></Button>
              </div>
            </div>
          ) : (
            <>
              <div className="space-y-2 max-w-sm">
                <Label>Profile</Label>
                <Select value={ws.selectedProfile} onValueChange={(v) => ws.setSelectedProfile(v)}>
                  <SelectTrigger><SelectValue placeholder="Choose a workspace" /></SelectTrigger>
                  <SelectContent>
                    {ws.profiles.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}
                  </SelectContent>
                </Select>
                {ws.selectedProfile && <p className="text-xs text-muted-foreground">Selected: <span className="font-medium text-foreground">{ws.selectedProfile}</span></p>}
              </div>
              <div className="flex gap-2">
                <Button disabled={!ws.selectedProfile} onClick={() => nav("/tables")}>Open Tables <ArrowRight className="ml-2 h-4 w-4" /></Button>
                <Button variant="outline" onClick={loadProfiles}><RefreshCw className="mr-2 h-4 w-4" /> Refresh</Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {!empty && !loading && ws.selectedProfile && (
        <Card className="bg-muted/20">
          <CardContent className="py-3 flex items-center gap-2 text-sm">
            <Table2 className="h-4 w-4 text-muted-foreground" />
            <span>Next: browse <span className="font-medium">{ws.selectedProfile}</span> on Tables, then open a record.</span>
            <Button size="sm" variant="ghost" className="ml-auto" onClick={() => nav("/tables")}>Go to Tables <ArrowRight className="ml-1 h-3 w-3" /></Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
