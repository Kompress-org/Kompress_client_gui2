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

export default function HomePage() {
  const ws = useWorkspace();
  const nav = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    api.listProfiles()
      .then((profiles) => { ws.setProfiles(profiles); if (profiles[0] && !ws.selectedProfile) ws.setSelectedProfile(profiles[0]); })
      .catch((e) => setError(String(e)))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Home</h1>
        <p className="text-sm text-muted-foreground">Choose a workspace to browse its tables.</p>
      </div>

      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}

      <Card>
        <CardHeader>
          <CardTitle>Workspace</CardTitle>
          <CardDescription>Profiles are isolated workspaces. Tables live inside a profile.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {loading ? <Skeleton className="h-9 w-full" /> : (
            <>
              <div className="space-y-2 max-w-sm">
                <Label>Profile</Label>
                <Select value={ws.selectedProfile} onValueChange={(v) => ws.setSelectedProfile(v)}>
                  <SelectTrigger><SelectValue placeholder="Choose a workspace" /></SelectTrigger>
                  <SelectContent>
                    {ws.profiles.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex gap-2">
                <Button disabled={!ws.selectedProfile} onClick={() => nav("/tables")}>Open Tables</Button>
                <Button variant="outline" onClick={async () => {
                  setLoading(true);
                  try { const p = await api.listProfiles(); ws.setProfiles(p); } catch (e:any){ setError(String(e)); } finally { setLoading(false); }
                }}>Refresh</Button>
              </div>
              {ws.profiles.length === 0 && !loading && <p className="text-sm text-muted-foreground">No workspaces available yet.</p>}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
