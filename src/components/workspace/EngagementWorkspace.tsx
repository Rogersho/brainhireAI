"use client";

import { useState } from "react";
import { DashboardLayout } from "@/components/DashboardLayout";
import { useAuth, isHrRole } from "@/context/AuthContext";
import { apiFetch } from "@/lib/api";
import { useCachedData } from "@/hooks/useCachedData";
import { ListSkeleton } from "@/components/PageSkeletons";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Heart, Plus, Sparkles, Trash2, CheckCircle, XCircle, Award } from "lucide-react";
import { toast } from "sonner";

const RECOGNITION_CATEGORIES = [
  "Teamwork",
  "Innovation",
  "Leadership",
  "Customer Focus",
  "Going Above and Beyond",
] as const;

export function EngagementWorkspace({ scope }: { scope: "org" | "self" }) {
  const { user } = useAuth();
  const hrAccess = scope === "org" && isHrRole(user?.role);

  const { data: surveysData, loading, refresh } = useCachedData(
    `engagement:surveys:${scope}`,
    async () => {
      const res = await apiFetch<{ data: any[] }>("/engagement/surveys");
      return res.data || [];
    }
  );
  const surveys = surveysData ?? [];
  const loadSurveys = () => refresh({ silent: true });

  const { data: recognitionsData, refresh: refreshRecognitions } = useCachedData(
    "engagement:recognitions",
    async () => {
      const res = await apiFetch<{ data: any[] }>("/engagement/recognitions");
      return res.data || [];
    }
  );
  const recognitions = recognitionsData ?? [];

  const { data: colleaguesData } = useCachedData(
    scope === "self" ? "employees:directory:self" : null,
    async () => {
      const res = await apiFetch<{ data: any[] }>("/employees");
      return res.data || [];
    },
    { enabled: scope === "self" }
  );
  const colleagues = colleaguesData ?? [];

  const [surveyOpen, setSurveyOpen] = useState(false);
  const [surveyForm, setSurveyForm] = useState<{
    title: string;
    description: string;
    questions: Array<{ prompt: string; questionType: "nps" | "rating" | "text" }>;
  }>({
    title: "",
    description: "",
    questions: [{ prompt: "How likely are you to recommend working here to a friend?", questionType: "nps" }],
  });

  const [takeSurvey, setTakeSurvey] = useState<any>(null);
  const [takeQuestions, setTakeQuestions] = useState<any[]>([]);
  const [answers, setAnswers] = useState<Record<string, { numericValue?: number; textValue?: string }>>({});
  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [submittingSurvey, setSubmittingSurvey] = useState(false);

  const [recognizeOpen, setRecognizeOpen] = useState(false);
  const [recognizeForm, setRecognizeForm] = useState({
    toEmployeeId: "",
    category: "Teamwork" as (typeof RECOGNITION_CATEGORIES)[number],
    message: "",
  });

  const handleCreateSurvey = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/engagement/surveys", {
        method: "POST",
        body: JSON.stringify(surveyForm),
      });
      toast.success("Survey created as a draft");
      setSurveyOpen(false);
      setSurveyForm({
        title: "",
        description: "",
        questions: [{ prompt: "", questionType: "rating" }],
      });
      await loadSurveys();
    } catch (err: any) {
      toast.error(err.message || "Failed to create survey");
    }
  };

  const handleSetStatus = async (id: string, status: "Active" | "Closed") => {
    try {
      await apiFetch(`/engagement/surveys/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      toast.success(status === "Active" ? "Survey activated" : "Survey closed");
      await loadSurveys();
    } catch (err: any) {
      toast.error(err.message || "Failed to update survey");
    }
  };

  const openTakeSurvey = async (survey: any) => {
    setTakeSurvey(survey);
    setAnswers({});
    setLoadingQuestions(true);
    try {
      const res = await apiFetch<{ data: any[] }>(`/engagement/surveys/${survey.id}/questions`);
      setTakeQuestions(res.data || []);
    } catch (err: any) {
      toast.error(err.message || "Failed to load survey questions");
      setTakeSurvey(null);
    } finally {
      setLoadingQuestions(false);
    }
  };

  const handleSubmitSurvey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!takeSurvey) return;
    setSubmittingSurvey(true);
    try {
      await apiFetch(`/engagement/surveys/${takeSurvey.id}/responses`, {
        method: "POST",
        body: JSON.stringify({
          answers: takeQuestions.map((q) => ({
            questionId: q.id,
            numericValue: answers[q.id]?.numericValue ?? null,
            textValue: answers[q.id]?.textValue ?? null,
          })),
        }),
      });
      toast.success("Thanks for your feedback!");
      setTakeSurvey(null);
      await loadSurveys();
    } catch (err: any) {
      toast.error(err.message || "Failed to submit response");
    } finally {
      setSubmittingSurvey(false);
    }
  };

  const handleGiveRecognition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recognizeForm.toEmployeeId) {
      toast.error("Pick a colleague to recognize");
      return;
    }
    try {
      await apiFetch("/engagement/recognitions", {
        method: "POST",
        body: JSON.stringify(recognizeForm),
      });
      toast.success("Recognition sent!");
      setRecognizeOpen(false);
      setRecognizeForm({ toEmployeeId: "", category: "Teamwork", message: "" });
      await refreshRecognitions({ silent: true });
    } catch (err: any) {
      toast.error(err.message || "Failed to send recognition");
    }
  };

  const addQuestionRow = () => {
    setSurveyForm((prev) => ({
      ...prev,
      questions: [...prev.questions, { prompt: "", questionType: "rating" }],
    }));
  };

  const updateQuestionRow = (idx: number, patch: Partial<{ prompt: string; questionType: "nps" | "rating" | "text" }>) => {
    setSurveyForm((prev) => ({
      ...prev,
      questions: prev.questions.map((q, i) => (i === idx ? { ...q, ...patch } : q)),
    }));
  };

  const removeQuestionRow = (idx: number) => {
    setSurveyForm((prev) => ({ ...prev, questions: prev.questions.filter((_, i) => i !== idx) }));
  };

  const activeToTake = scope === "self" ? surveys.filter((s: any) => !s.hasResponded) : [];
  const completedSurveys = scope === "self" ? surveys.filter((s: any) => s.hasResponded) : [];

  return (
    <DashboardLayout>
      <div className="space-y-6 max-w-6xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-heading text-2xl font-bold text-foreground">Engagement</h1>
            <p className="text-sm text-muted-foreground mt-1">
              Pulse surveys, eNPS tracking, and peer-to-peer recognition.
            </p>
          </div>
          <div className="flex gap-2">
            {scope === "self" && (
              <Button size="sm" variant="outline" onClick={() => setRecognizeOpen(true)}>
                <Award className="h-4 w-4 mr-1.5" /> Give Recognition
              </Button>
            )}
            {hrAccess && (
              <Button size="sm" onClick={() => setSurveyOpen(true)}>
                <Plus className="h-4 w-4 mr-1.5" /> New Survey
              </Button>
            )}
          </div>
        </div>

        {loading && !surveysData ? (
          <ListSkeleton rows={4} />
        ) : (
          <Tabs defaultValue="surveys">
            <TabsList>
              <TabsTrigger value="surveys">
                {hrAccess ? `Surveys (${surveys.length})` : `Pulse Surveys (${activeToTake.length})`}
              </TabsTrigger>
              <TabsTrigger value="recognition">Recognition ({recognitions.length})</TabsTrigger>
            </TabsList>

            <TabsContent value="surveys" className="mt-4 space-y-4">
              {hrAccess ? (
                surveys.length === 0 ? (
                  <Card className="border-dashed">
                    <CardContent className="py-12 text-center space-y-2">
                      <Heart className="h-8 w-8 text-muted-foreground mx-auto" />
                      <p className="text-sm font-medium">No pulse surveys yet</p>
                      <p className="text-xs text-muted-foreground">
                        Launch one to start tracking eNPS and team sentiment over time.
                      </p>
                    </CardContent>
                  </Card>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {surveys.map((s: any) => (
                      <Card key={s.id} className="border-border">
                        <CardHeader className="pb-2 flex flex-row items-start justify-between gap-2">
                          <div>
                            <CardTitle className="text-base">{s.title}</CardTitle>
                            <CardDescription className="text-xs">{s.description}</CardDescription>
                          </div>
                          <Badge variant={s.status === "Active" ? "default" : "secondary"}>
                            {s.status}
                          </Badge>
                        </CardHeader>
                        <CardContent className="space-y-3 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="text-muted-foreground">Responses</span>
                            <span className="font-medium">{s.responseCount}</span>
                          </div>
                          {s.enpsScore !== null && (
                            <div className="flex items-center justify-between">
                              <span className="text-muted-foreground">eNPS Score</span>
                              <Badge variant="outline" className="font-semibold">
                                {s.enpsScore > 0 ? `+${s.enpsScore}` : s.enpsScore}
                              </Badge>
                            </div>
                          )}
                          <div className="flex gap-2 pt-1">
                            {s.status === "Draft" && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs"
                                onClick={() => handleSetStatus(s.id, "Active")}
                              >
                                <CheckCircle className="h-3.5 w-3.5 mr-1" /> Activate
                              </Button>
                            )}
                            {s.status === "Active" && (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 text-xs text-destructive"
                                onClick={() => handleSetStatus(s.id, "Closed")}
                              >
                                <XCircle className="h-3.5 w-3.5 mr-1" /> Close
                              </Button>
                            )}
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                )
              ) : (
                <>
                  {activeToTake.length === 0 ? (
                    <Card className="border-dashed">
                      <CardContent className="py-10 text-center text-sm text-muted-foreground">
                        No pending pulse surveys right now — thanks for staying engaged!
                      </CardContent>
                    </Card>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {activeToTake.map((s: any) => (
                        <Card key={s.id} className="border-border">
                          <CardHeader className="pb-2">
                            <CardTitle className="text-base">{s.title}</CardTitle>
                            <CardDescription className="text-xs">{s.description}</CardDescription>
                          </CardHeader>
                          <CardContent>
                            <Button size="sm" onClick={() => openTakeSurvey(s)}>
                              Take Survey
                            </Button>
                          </CardContent>
                        </Card>
                      ))}
                    </div>
                  )}
                  {completedSurveys.length > 0 && (
                    <div className="pt-2">
                      <p className="text-xs font-medium text-muted-foreground mb-2">Completed</p>
                      <div className="flex flex-wrap gap-2">
                        {completedSurveys.map((s: any) => (
                          <Badge key={s.id} variant="secondary" className="text-xs">
                            {s.title}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </TabsContent>

            <TabsContent value="recognition" className="mt-4 space-y-3">
              {recognitions.length === 0 ? (
                <Card className="border-dashed">
                  <CardContent className="py-12 text-center text-sm text-muted-foreground">
                    No recognitions given yet.
                  </CardContent>
                </Card>
              ) : (
                recognitions.map((r: any) => (
                  <Card key={r.id} className="border-border">
                    <CardContent className="p-4 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm">
                          <span className="font-medium text-foreground">{r.fromName}</span>
                          <span className="text-muted-foreground"> recognized </span>
                          <span className="font-medium text-foreground">{r.toName}</span>
                        </p>
                        <Badge variant="outline" className="text-[10px] shrink-0">
                          {r.category}
                        </Badge>
                      </div>
                      <p className="text-sm text-muted-foreground">{r.message}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {new Date(r.createdAt).toLocaleDateString()}
                      </p>
                    </CardContent>
                  </Card>
                ))
              )}
            </TabsContent>
          </Tabs>
        )}

        {/* New Survey Dialog (HR) */}
        <Dialog open={surveyOpen} onOpenChange={setSurveyOpen}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>Create Pulse Survey</DialogTitle>
              <DialogDescription>Starts as a draft — activate it when ready to send.</DialogDescription>
            </DialogHeader>
            <form onSubmit={handleCreateSurvey} className="space-y-4 mt-2 max-h-[70vh] overflow-y-auto">
              <div className="space-y-1.5">
                <Label>Title *</Label>
                <Input
                  required
                  value={surveyForm.title}
                  onChange={(e) => setSurveyForm({ ...surveyForm, title: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Description</Label>
                <Textarea
                  rows={2}
                  value={surveyForm.description}
                  onChange={(e) => setSurveyForm({ ...surveyForm, description: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label>Questions</Label>
                {surveyForm.questions.map((q, idx) => (
                  <div key={idx} className="flex gap-2 items-start">
                    <Input
                      required
                      placeholder="Question prompt"
                      value={q.prompt}
                      onChange={(e) => updateQuestionRow(idx, { prompt: e.target.value })}
                    />
                    <Select
                      value={q.questionType}
                      onValueChange={(v: "nps" | "rating" | "text") => updateQuestionRow(idx, { questionType: v })}
                    >
                      <SelectTrigger className="w-28 shrink-0">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="nps">0-10 (NPS)</SelectItem>
                        <SelectItem value="rating">1-5 Rating</SelectItem>
                        <SelectItem value="text">Free text</SelectItem>
                      </SelectContent>
                    </Select>
                    {surveyForm.questions.length > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="shrink-0 text-muted-foreground hover:text-destructive"
                        onClick={() => removeQuestionRow(idx)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                ))}
                <Button type="button" variant="outline" size="sm" onClick={addQuestionRow}>
                  <Plus className="h-3.5 w-3.5 mr-1" /> Add Question
                </Button>
              </div>
              <Button type="submit" className="w-full">
                Save Survey
              </Button>
            </form>
          </DialogContent>
        </Dialog>

        {/* Take Survey Dialog (self) */}
        <Dialog open={Boolean(takeSurvey)} onOpenChange={() => setTakeSurvey(null)}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>{takeSurvey?.title}</DialogTitle>
              <DialogDescription>{takeSurvey?.description}</DialogDescription>
            </DialogHeader>
            {loadingQuestions ? (
              <ListSkeleton rows={3} />
            ) : (
              <form onSubmit={handleSubmitSurvey} className="space-y-5 mt-2">
                {takeQuestions.map((q) => (
                  <div key={q.id} className="space-y-2">
                    <Label>{q.prompt}</Label>
                    {q.questionType === "nps" && (
                      <div className="flex gap-1 flex-wrap">
                        {Array.from({ length: 11 }, (_, n) => n).map((n) => (
                          <Button
                            key={n}
                            type="button"
                            size="sm"
                            variant={answers[q.id]?.numericValue === n ? "default" : "outline"}
                            className="h-8 w-8 p-0 text-xs"
                            onClick={() => setAnswers((a) => ({ ...a, [q.id]: { numericValue: n } }))}
                          >
                            {n}
                          </Button>
                        ))}
                      </div>
                    )}
                    {q.questionType === "rating" && (
                      <div className="flex gap-1.5">
                        {[1, 2, 3, 4, 5].map((n) => (
                          <Button
                            key={n}
                            type="button"
                            size="sm"
                            variant={answers[q.id]?.numericValue === n ? "default" : "outline"}
                            className="h-9 w-9 p-0"
                            onClick={() => setAnswers((a) => ({ ...a, [q.id]: { numericValue: n } }))}
                          >
                            {n}
                          </Button>
                        ))}
                      </div>
                    )}
                    {q.questionType === "text" && (
                      <Textarea
                        rows={2}
                        value={answers[q.id]?.textValue || ""}
                        onChange={(e) =>
                          setAnswers((a) => ({ ...a, [q.id]: { textValue: e.target.value } }))
                        }
                      />
                    )}
                  </div>
                ))}
                <Button type="submit" className="w-full" disabled={submittingSurvey}>
                  {submittingSurvey ? "Submitting..." : "Submit Response"}
                </Button>
              </form>
            )}
          </DialogContent>
        </Dialog>

        {/* Give Recognition Dialog (self) */}
        <Dialog open={recognizeOpen} onOpenChange={setRecognizeOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Sparkles className="h-4 w-4" /> Give Recognition
              </DialogTitle>
            </DialogHeader>
            <form onSubmit={handleGiveRecognition} className="space-y-4 mt-2">
              <div className="space-y-1.5">
                <Label>Colleague *</Label>
                <Select
                  value={recognizeForm.toEmployeeId}
                  onValueChange={(v) => setRecognizeForm({ ...recognizeForm, toEmployeeId: v })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select a colleague" />
                  </SelectTrigger>
                  <SelectContent>
                    {colleagues.map((c: any) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.fullName} {c.jobTitle ? `· ${c.jobTitle}` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Category</Label>
                <Select
                  value={recognizeForm.category}
                  onValueChange={(v: (typeof RECOGNITION_CATEGORIES)[number]) =>
                    setRecognizeForm({ ...recognizeForm, category: v })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {RECOGNITION_CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Message *</Label>
                <Textarea
                  required
                  rows={3}
                  placeholder="Thanks for stepping up to cover the release last week!"
                  value={recognizeForm.message}
                  onChange={(e) => setRecognizeForm({ ...recognizeForm, message: e.target.value })}
                />
              </div>
              <Button type="submit" className="w-full">
                Send Recognition
              </Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>
    </DashboardLayout>
  );
}
