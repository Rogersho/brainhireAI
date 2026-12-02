"use client";

import { useRef, useState, useEffect } from "react";
import { useAuth, isInternalRole } from "@/context/AuthContext";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Bot, Send, X, CalendarPlus, Loader2 } from "lucide-react";
import { toast } from "sonner";

interface LeaveAction {
  type: "request_leave";
  leaveTypeId: string;
  leaveTypeName: string;
  startDate: string;
  endDate: string;
  isHalfDay: boolean;
  reason: string;
}

interface ChatTurn {
  role: "user" | "assistant";
  content: string;
  action?: LeaveAction | null;
  actionState?: "pending" | "confirmed" | "dismissed";
}

/**
 * Floating HR assistant, mounted once in the shared workspace layout so it's
 * available on every internal page. Answers from real data the backend
 * injects server-side (leave balances, attendance, policies) — this component
 * never has access to or renders anything it wasn't told by the API. A leave
 * request it proposes is never submitted on its own: confirming it calls the
 * same `/leave/requests` endpoint the Leave page itself uses.
 */
export function AiAssistantWidget() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [turns, open]);

  if (!isInternalRole(user?.role)) return null;

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const message = input.trim();
    if (!message || sending) return;
    setInput("");
    const history = turns.slice(-8).map((t) => ({ role: t.role, content: t.content }));
    setTurns((prev) => [...prev, { role: "user", content: message }]);
    setSending(true);
    try {
      const res = await apiFetch<{ data: { reply: string; action: LeaveAction | null } }>(
        "/ai/assistant",
        { method: "POST", body: JSON.stringify({ message, history }) }
      );
      setTurns((prev) => [
        ...prev,
        {
          role: "assistant",
          content: res.data.reply,
          action: res.data.action,
          actionState: res.data.action ? "pending" : undefined,
        },
      ]);
    } catch (err: any) {
      setTurns((prev) => [
        ...prev,
        { role: "assistant", content: err.message || "Sorry, something went wrong. Please try again." },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleConfirmAction = async (index: number, action: LeaveAction) => {
    setConfirming(true);
    try {
      await apiFetch("/leave/requests", {
        method: "POST",
        body: JSON.stringify({
          leaveTypeId: action.leaveTypeId,
          startDate: action.startDate,
          endDate: action.endDate,
          isHalfDay: action.isHalfDay,
          reason: action.reason,
        }),
      });
      toast.success("Leave request submitted");
      setTurns((prev) =>
        prev.map((t, i) => (i === index ? { ...t, actionState: "confirmed" } : t))
      );
    } catch (err: any) {
      toast.error(err.message || "Failed to submit leave request");
    } finally {
      setConfirming(false);
    }
  };

  return (
    <div className="fixed bottom-5 right-5 z-50">
      {open && (
        <Card className="w-[22rem] h-[32rem] mb-3 flex flex-col shadow-xl border-border">
          <CardHeader className="pb-3 flex-row items-center justify-between border-b border-border">
            <CardTitle className="text-sm flex items-center gap-2">
              <Bot className="h-4 w-4" /> HR Assistant
            </CardTitle>
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setOpen(false)}>
              <X className="h-4 w-4" />
            </Button>
          </CardHeader>
          <CardContent ref={scrollRef} className="flex-1 overflow-y-auto p-3 space-y-3">
            {turns.length === 0 && (
              <p className="text-xs text-muted-foreground py-6 text-center">
                Ask about your leave balance, today&apos;s attendance, a company policy, or say
                something like &quot;book 2 days annual leave next Monday&quot;.
              </p>
            )}
            {turns.map((t, i) => (
              <div key={i} className={`flex ${t.role === "user" ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-[85%] rounded-lg px-3 py-2 text-xs leading-relaxed ${
                    t.role === "user"
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-foreground"
                  }`}
                >
                  <p className="whitespace-pre-wrap">{t.content}</p>
                  {t.action && t.actionState === "pending" && (
                    <div className="mt-2 rounded-md border border-border bg-background p-2.5 space-y-1.5">
                      <p className="font-medium flex items-center gap-1 text-foreground">
                        <CalendarPlus className="h-3.5 w-3.5" /> {t.action.leaveTypeName}
                      </p>
                      <p className="text-muted-foreground">
                        {t.action.startDate} – {t.action.endDate}
                        {t.action.isHalfDay ? " (half-day)" : ""}
                      </p>
                      <div className="flex gap-1.5 pt-1">
                        <Button
                          size="sm"
                          className="h-6 text-[11px] px-2"
                          disabled={confirming}
                          onClick={() => handleConfirmAction(i, t.action!)}
                        >
                          Confirm &amp; Submit
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-6 text-[11px] px-2"
                          onClick={() =>
                            setTurns((prev) =>
                              prev.map((pt, pi) => (pi === i ? { ...pt, actionState: "dismissed" } : pt))
                            )
                          }
                        >
                          Dismiss
                        </Button>
                      </div>
                    </div>
                  )}
                  {t.action && t.actionState === "confirmed" && (
                    <p className="mt-1.5 text-[11px] text-success font-medium">✓ Submitted</p>
                  )}
                </div>
              </div>
            ))}
            {sending && (
              <div className="flex justify-start">
                <div className="bg-muted rounded-lg px-3 py-2">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                </div>
              </div>
            )}
          </CardContent>
          <form onSubmit={handleSend} className="flex gap-2 p-3 border-t border-border">
            <Input
              placeholder="Ask the HR assistant..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={sending}
              className="h-9 text-sm"
            />
            <Button type="submit" size="icon" className="h-9 w-9" disabled={sending || !input.trim()}>
              <Send className="h-4 w-4" />
            </Button>
          </form>
        </Card>
      )}
      <Button
        size="icon"
        className="h-12 w-12 rounded-full shadow-lg"
        onClick={() => setOpen((v) => !v)}
      >
        <Bot className="h-5 w-5" />
      </Button>
    </div>
  );
}
