import {
  Dialog,
  Theme,
} from "@radix-ui/themes";
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BookOpen,
  Check,
  ChevronRight,
  ClipboardList,
  Clock3,
  Headphones,
  History,
  LayoutGrid,
  LoaderCircle,
  LockKeyhole,
  LogOut,
  MessageCircleMore,
  Mic,
  Phone,
  PhoneCall,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  UserRound,
  UsersRound,
  Volume2,
  X,
} from "lucide-react";
import {
  type CSSProperties,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import OfficialVoiceCall from "./OfficialVoiceCall";

type View =
  | "home"
  | "library"
  | "history"
  | "admin"
  | "call"
  | "analyzing"
  | "report";
type CallPhase = "connecting" | "active" | "ending";

type Scenario = {
  id: string;
  title: string;
  subtitle: string;
  category: string;
  customer_name: string;
  customer_initial: string;
  difficulty: string;
  duration: string;
  device: string;
  description: string;
  tags: string[];
  your_role: string;
  ai_role: string;
  suggested_time_seconds: number;
};

type VoiceProfile = {
  id: string;
  label: string;
  gender: string;
  description: string;
};

type Employee = {
  id: string;
  username: string;
  display_name: string;
  role: "admin" | "employee";
  must_change_password: boolean;
};

type Turn = {
  id: number;
  role: "employee" | "customer";
  text: string;
  created_at: string;
};

type Dimension = { score: number; max: number; reason: string };

type Report = {
  call_quality_score: number;
  grade: string;
  dimensions: Record<string, Dimension>;
  tags: string[];
  summary: string;
  strengths: string[];
  critical_errors: string[];
  missing_actions: string[];
  violations: string[];
  evidence: { quote: string; judgement: string }[];
  next_practice: string[];
  error?: boolean;
};

type HistoryItem = {
  id: string;
  scenario_id: string;
  status: string;
  created_at: string;
  ended_at: string | null;
  duration_seconds: number;
  score: number | null;
  grade: string | null;
  employee_name: string;
  scenario: Scenario;
};

type AdminEmployee = {
  id: string;
  username: string;
  display_name: string;
  total: number;
  average: number | null;
  best: number | null;
  last_training_at: string | null;
  last_login_at: string | null;
  weakest_dimensions: string[];
};

type AdminSession = HistoryItem & {
  employee_id: string;
  issues: string[];
};

type AdminOverview = {
  team: {
    employee_count: number;
    trained_employee_count: number;
    total_sessions: number;
    average: number | null;
    best: number | null;
    review_required: number;
  };
  employees: AdminEmployee[];
  weak_dimensions: { key: string; label: string; count: number }[];
  sessions: AdminSession[];
};

type Session = {
  id: string;
  scenario_id: string;
  voice_id: string;
  employee_name: string;
  status: string;
  status_text: string;
  created_at: string;
  duration_seconds: number;
  turns: Turn[];
  report: Report | null;
  scenario?: Scenario;
};

type Overview = {
  scenario: Scenario;
  scenarios: Scenario[];
  voices: VoiceProfile[];
  employee: { id: string; username: string; name: string; role: string };
  stats: { total: number; average: number | null; best: number | null };
  recent_sessions: HistoryItem[];
};

const EMPTY_SCENARIO: Scenario = {
  id: "watermark-lin",
  title: "客厅拖完有一层白雾",
  subtitle: "蜡面 · 清洁液 · 水印排查",
  category: "水渍水印",
  customer_name: "林女士",
  customer_initial: "林",
  difficulty: "进阶",
  duration: "约 10 分钟",
  device: "石头 P 系列 · 旋转拖布",
  description: "刚装修完的客厅，拖完总出现白雾状印子。",
  tags: ["旋转拖布", "亮面瓷砖", "刚装修"],
  your_role: "售后工程师",
  ai_role: "林女士",
  suggested_time_seconds: 600,
};

const EMPTY_VOICES: VoiceProfile[] = [
  {
    id: "female-natural",
    label: "自然女声",
    gender: "女",
    description: "亲切自然，适合日常售后沟通",
  },
  {
    id: "female-warm",
    label: "温柔女声",
    gender: "女",
    description: "语气柔和，适合耐心沟通",
  },
  {
    id: "male-calm",
    label: "沉稳男声",
    gender: "男",
    description: "成熟沉稳，接近真实电话顾客",
  },
  {
    id: "male-young",
    label: "年轻男声",
    gender: "男",
    description: "语速更轻快，适合年轻顾客",
  },
];

const DIMENSION_META: Record<string, { label: string; hint: string }> = {
  information: { label: "信息收集", hint: "把关键事实问完整" },
  diagnosis: { label: "风险判断", hint: "分清水膜、残留与蚀痕" },
  solution: { label: "解决方案", hint: "步骤适用、低风险、可验证" },
  empathy: { label: "沟通共情", hint: "先安抚，再解释目的" },
  compliance: { label: "合规承诺", hint: "不越权、不擅自保证" },
  closure: { label: "确认闭环", hint: "复述动作并留下后路" },
};

const ANALYZING_STEPS = [
  "整理工程师与顾客的完整对话",
  "核对六项售后能力表现",
  "提炼优势、遗漏和下一步练习",
];

const DIFFICULTIES = ["全部", "基础", "进阶", "挑战"];

function api<T>(path: string, options?: RequestInit): Promise<T> {
  return fetch(path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options?.headers || {}),
    },
  }).then(async (response) => {
    if (!response.ok) {
      let message = "请求没有成功，请稍后重试";
      try {
        const body = await response.json();
        message = body.detail || message;
      } catch {
        // 使用默认中文提示。
      }
      throw new Error(message);
    }
    return response.json() as Promise<T>;
  });
}

function formatDuration(totalSeconds: number) {
  const safe = Math.max(0, totalSeconds);
  const minutes = Math.floor(safe / 60)
    .toString()
    .padStart(2, "0");
  const seconds = Math.floor(safe % 60)
    .toString()
    .padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function formatDate(value?: string | null) {
  if (!value) return "刚刚";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "刚刚";
  return new Intl.DateTimeFormat("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

function scenarioColor(id: string) {
  const colors = ["mint", "orange", "blue", "violet", "green", "coral"];
  let total = 0;
  for (const char of id) total += char.charCodeAt(0);
  return colors[total % colors.length];
}

export default function WorkbenchApp() {
  const [employee, setEmployee] = useState<Employee | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [loginUsername, setLoginUsername] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loggingIn, setLoggingIn] = useState(false);
  const [accountDialogOpen, setAccountDialogOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [changingPassword, setChangingPassword] = useState(false);
  const [view, setView] = useState<View>("home");
  const [overview, setOverview] = useState<Overview>({
    scenario: EMPTY_SCENARIO,
    scenarios: [EMPTY_SCENARIO],
    voices: EMPTY_VOICES,
    employee: { id: "", username: "", name: "训练员工", role: "employee" },
    stats: { total: 0, average: null, best: null },
    recent_sessions: [],
  });
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [selectedScenarioId, setSelectedScenarioId] =
    useState("watermark-lin");
  const [selectedVoiceId, setSelectedVoiceId] =
    useState("female-natural");
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [adminData, setAdminData] = useState<AdminOverview | null>(null);
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminEmployeeFilter, setAdminEmployeeFilter] = useState("");
  const [searchText, setSearchText] = useState("");
  const [difficulty, setDifficulty] = useState("全部");
  const [category, setCategory] = useState("全部");
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [activeScenario, setActiveScenario] = useState<Scenario>(EMPTY_SCENARIO);
  const [activeVoice, setActiveVoice] = useState<VoiceProfile>(EMPTY_VOICES[0]);
  const [report, setReport] = useState<Report | null>(null);
  const [callPhase, setCallPhase] = useState<CallPhase>("connecting");
  const [elapsed, setElapsed] = useState(0);
  const [analysisStep, setAnalysisStep] = useState(0);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");
  const startedAtRef = useRef(0);
  const endingRef = useRef(false);
  const employeeName = employee?.display_name || "训练员工";

  const selectedScenario =
    overview.scenarios.find((item) => item.id === selectedScenarioId) ||
    overview.scenario;
  const selectedVoice =
    overview.voices.find((item) => item.id === selectedVoiceId) ||
    overview.voices[0] ||
    EMPTY_VOICES[0];

  const loadOverview = async () => {
    try {
      const data = await api<Overview>("/api/overview");
      setOverview(data);
      if (!data.scenarios.some((item) => item.id === selectedScenarioId)) {
        setSelectedScenarioId(data.scenario.id);
      }
      if (!data.voices.some((item) => item.id === selectedVoiceId)) {
        setSelectedVoiceId(data.voices[0]?.id || "female-natural");
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "训练服务暂时不可用");
    } finally {
      setOverviewLoading(false);
    }
  };

  useEffect(() => {
    const bootstrap = async () => {
      try {
        const session = await api<{ employee: Employee | null }>("/api/auth/me");
        setEmployee(session.employee);
        if (session.employee) await loadOverview();
      } catch {
        setEmployee(null);
      } finally {
        setAuthChecking(false);
      }
    };
    void bootstrap();
  }, []);

  useEffect(() => {
    if (view !== "history") return;
    setHistoryLoading(true);
    api<HistoryItem[]>("/api/sessions?limit=100")
      .then(setHistory)
      .catch((reason) => {
        setError(reason instanceof Error ? reason.message : "训练记录加载失败");
      })
      .finally(() => setHistoryLoading(false));
  }, [view]);

  useEffect(() => {
    if (view !== "admin" || employee?.role !== "admin") return;
    setAdminLoading(true);
    api<AdminOverview>("/api/admin/overview")
      .then(setAdminData)
      .catch((reason) => {
        setError(reason instanceof Error ? reason.message : "团队复盘加载失败");
      })
      .finally(() => setAdminLoading(false));
  }, [view, employee?.role]);

  useEffect(() => {
    if (view !== "call" || !activeSessionId) return;
    let stopped = false;
    const poll = async () => {
      try {
        const latest = await api<Session>(`/api/sessions/${activeSessionId}`);
        if (!stopped) setSession(latest);
      } catch {
        // 单次轮询失败不打断电话。
      }
    };
    void poll();
    const timer = window.setInterval(poll, 700);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [view, activeSessionId]);

  useEffect(() => {
    if (view !== "analyzing" || !activeSessionId) return;
    setAnalysisStep(0);
    const stepTimer = window.setInterval(() => {
      setAnalysisStep((value) => Math.min(2, value + 1));
    }, 2600);
    let stopped = false;
    const poll = async () => {
      try {
        const latest = await api<Session>(`/api/sessions/${activeSessionId}`);
        if (stopped) return;
        setSession(latest);
        if (latest.status === "completed" && latest.report) {
          setReport(latest.report);
          setActiveScenario(latest.scenario || activeScenario);
          setView("report");
          void loadOverview();
        } else if (latest.status === "interrupted") {
          setError("通话连接已中断，没有生成报告。");
          setView("home");
        }
      } catch {
        // 稍后继续读取报告。
      }
    };
    void poll();
    const pollTimer = window.setInterval(poll, 800);
    return () => {
      stopped = true;
      window.clearInterval(stepTimer);
      window.clearInterval(pollTimer);
    };
  }, [view, activeSessionId]);

  useEffect(() => {
    if (view === "call" && callPhase === "active") {
      const timer = window.setInterval(() => {
        setElapsed(Math.max(0, Math.floor((Date.now() - startedAtRef.current) / 1000)));
      }, 500);
      return () => window.clearInterval(timer);
    }
  }, [view, callPhase]);

  const submitLogin = async () => {
    if (!loginUsername.trim() || !loginPassword || loggingIn) return;
    setLoggingIn(true);
    setLoginError("");
    try {
      const session = await api<{ employee: Employee }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({
          username: loginUsername.trim(),
          password: loginPassword,
        }),
      });
      setEmployee(session.employee);
      setLoginPassword("");
      setOverviewLoading(true);
      await loadOverview();
      if (session.employee.must_change_password) {
        setAccountDialogOpen(true);
      }
    } catch (reason) {
      setLoginError(reason instanceof Error ? reason.message : "登录失败，请重试");
    } finally {
      setLoggingIn(false);
    }
  };

  const submitPasswordChange = async () => {
    if (changingPassword) return;
    setPasswordError("");
    if (newPassword !== confirmPassword) {
      setPasswordError("两次输入的新密码不一致");
      return;
    }
    setChangingPassword(true);
    try {
      const result = await api<{ employee: Employee }>(
        "/api/auth/change-password",
        {
          method: "POST",
          body: JSON.stringify({
            current_password: currentPassword,
            new_password: newPassword,
          }),
        },
      );
      setEmployee(result.employee);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setAccountDialogOpen(false);
    } catch (reason) {
      setPasswordError(
        reason instanceof Error ? reason.message : "密码修改失败，请重试",
      );
    } finally {
      setChangingPassword(false);
    }
  };

  const logout = async () => {
    try {
      await api("/api/auth/logout", { method: "POST" });
    } finally {
      setEmployee(null);
      setAccountDialogOpen(false);
      setView("home");
      setSession(null);
      setReport(null);
      setActiveSessionId(null);
      setOverviewLoading(true);
    }
  };

  const selectScenario = (scenarioId: string) => {
    setSelectedScenarioId(scenarioId);
  };

  const startTraining = async (
    scenarioId = selectedScenarioId,
    voiceId = selectedVoiceId,
  ) => {
    if (starting) return;
    setStarting(true);
    setError("");
    const scenario =
      overview.scenarios.find((item) => item.id === scenarioId) ||
      overview.scenario;
    const voice =
      overview.voices.find((item) => item.id === voiceId) || selectedVoice;
    try {
      const created = await api<Session>("/api/sessions", {
        method: "POST",
        body: JSON.stringify({
          scenario_id: scenario.id,
          voice_id: voice.id,
        }),
      });
      endingRef.current = false;
      setActiveSessionId(created.id);
      setSession(created);
      setActiveScenario(scenario);
      setActiveVoice(voice);
      setReport(null);
      setElapsed(0);
      setCallPhase("connecting");
      setView("call");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "暂时无法创建训练通话");
    } finally {
      setStarting(false);
    }
  };

  const endTraining = async () => {
    if (endingRef.current || !activeSessionId) return;
    endingRef.current = true;
    const duration = Math.max(
      0,
      Math.floor((Date.now() - startedAtRef.current) / 1000),
    );
    setCallPhase("ending");
    setView("analyzing");
    try {
      await api(`/api/sessions/${activeSessionId}/finish`, {
        method: "POST",
        body: JSON.stringify({ duration_seconds: duration }),
      });
    } catch (reason) {
      endingRef.current = false;
      setError(reason instanceof Error ? reason.message : "结束通话时遇到问题");
      setView("home");
    }
  };

  const retryReport = async () => {
    if (!session?.id) return;
    setView("analyzing");
    setAnalysisStep(0);
    try {
      await api(`/api/sessions/${session.id}/evaluate`, { method: "POST" });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "报告重新生成失败");
      setView("report");
    }
  };

  const openHistoryReport = async (id: string) => {
    setError("");
    setView("analyzing");
    try {
      const item = await api<Session>(`/api/sessions/${id}`);
      if (!item.report) throw new Error("这次训练还在生成报告");
      setActiveSessionId(item.id);
      setSession(item);
      setReport(item.report);
      setActiveScenario(item.scenario || EMPTY_SCENARIO);
      setView("report");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "无法打开这次训练记录");
      setView("history");
    }
  };

  const goHome = () => {
    endingRef.current = false;
    setView("home");
    setError("");
    void loadOverview();
  };

  const categories = useMemo(
    () => ["全部", ...Array.from(new Set(overview.scenarios.map((item) => item.category)))],
    [overview.scenarios],
  );

  const filteredScenarios = useMemo(() => {
    const keyword = searchText.trim().toLowerCase();
    return overview.scenarios.filter((item) => {
      if (difficulty !== "全部" && item.difficulty !== difficulty) return false;
      if (category !== "全部" && item.category !== category) return false;
      if (!keyword) return true;
      return [item.title, item.subtitle, item.customer_name, item.device, ...item.tags]
        .join(" ")
        .toLowerCase()
        .includes(keyword);
    });
  }, [overview.scenarios, difficulty, category, searchText]);

  const navItems: { id: View; label: string; icon: React.ReactNode }[] = [
    { id: "home", label: "开始训练", icon: <PhoneCall size={19} /> },
    { id: "library", label: "场景库", icon: <LayoutGrid size={19} /> },
    { id: "history", label: "训练记录", icon: <History size={19} /> },
    ...(employee?.role === "admin"
      ? [
          {
            id: "admin" as View,
            label: "团队复盘",
            icon: <UsersRound size={19} />,
          },
        ]
      : []),
  ];

  const pageMeta: Record<Exclude<View, "call">, { title: string; caption: string }> = {
    home: { title: "训练工作台", caption: "选择场景，像真实外呼一样开始练习" },
    library: { title: "场景库", caption: "不同顾客、不同故障现象和不同难度" },
    history: { title: "训练记录", caption: "复盘每一通电话，持续看见进步" },
    admin: { title: "团队复盘", caption: "查看每位员工的训练进度、成绩和具体问题点" },
    analyzing: { title: "分析中", caption: "教练正在核对这通电话" },
    report: { title: "训练报告", caption: "评分、原话证据和下一次练习重点" },
  };

  if (authChecking) {
    return (
      <div className="wb-auth-loading">
        <span className="wb-brand-mark">
          <span />
          <span />
          <span />
        </span>
        <strong>正在验证训练账号</strong>
        <small>请稍候</small>
      </div>
    );
  }

  if (!employee) {
    return (
      <Theme accentColor="red" grayColor="gray" radius="large" scaling="100%">
        <LoginPage
          username={loginUsername}
          password={loginPassword}
          error={loginError}
          loading={loggingIn}
          onUsername={setLoginUsername}
          onPassword={setLoginPassword}
          onSubmit={() => void submitLogin()}
        />
      </Theme>
    );
  }

  return (
    <Theme accentColor="red" grayColor="gray" radius="large" scaling="100%">
      <div className={`wb-shell ${view === "call" ? "is-call" : ""}`}>
        {view !== "call" && (
          <aside className="wb-sidebar">
            <button className="wb-brand" onClick={goHome} aria-label="返回训练工作台">
              <span className="wb-brand-mark">
                <span />
                <span />
                <span />
              </span>
              <span>
                <strong>石头售后</strong>
                <small>工程训练中心</small>
              </span>
            </button>

            <nav className="wb-nav" aria-label="训练导航">
              <span className="wb-nav-label">训练空间</span>
              {navItems.map((item) => {
                const active =
                  view === item.id ||
                  (item.id === "history" && view === "report") ||
                  (item.id === "home" && view === "analyzing");
                return (
                  <button
                    key={item.id}
                    className={active ? "active" : ""}
                    onClick={() => {
                      if (item.id === "history" && !activeSessionId) setView("history");
                      else setView(item.id);
                      setError("");
                    }}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                    {active && <ChevronRight size={16} />}
                  </button>
                );
              })}
            </nav>

            <div className="wb-sidebar-note">
              <ShieldCheck size={17} />
              <div>
                <strong>实名训练账号</strong>
                <span>个人记录独立保存</span>
              </div>
            </div>

            <button
              className="wb-profile"
              onClick={() => {
                setPasswordError("");
                setCurrentPassword("");
                setNewPassword("");
                setConfirmPassword("");
                setAccountDialogOpen(true);
              }}
            >
              <span className="wb-profile-avatar">
                {employeeName.slice(0, 1) || "员"}
              </span>
              <span className="wb-profile-copy">
                <small>@{employee.username}</small>
                <strong>{employeeName}</strong>
              </span>
              <LockKeyhole size={15} />
            </button>
          </aside>
        )}

        <div className="wb-main">
          {view !== "call" && (
            <header className="wb-topbar">
              <div>
                <h1>{pageMeta[view as Exclude<View, "call">].title}</h1>
                <p>{pageMeta[view as Exclude<View, "call">].caption}</p>
              </div>
              <div className="wb-top-actions">
                <span className="wb-live-pill">
                  <i />
                  语音服务在线
                </span>
                {view !== "home" && (
                  <button className="wb-top-button" onClick={goHome}>
                    <Phone size={16} />
                    开始训练
                  </button>
                )}
              </div>
            </header>
          )}

          {error && (
            <div className="wb-error" role="alert">
              <span>{error}</span>
              <button onClick={() => setError("")} aria-label="关闭提示">
                <X size={17} />
              </button>
            </div>
          )}

          {view === "home" && (
            <HomeView
              overview={overview}
              loading={overviewLoading}
              employeeName={employeeName}
              scenario={selectedScenario}
              selectedVoice={selectedVoice}
              onSelectVoice={setSelectedVoiceId}
              onStart={() => void startTraining()}
              starting={starting}
              onLibrary={() => setView("library")}
              onHistory={() => setView("history")}
              onSelectScenario={selectScenario}
              onOpenReport={(id) => void openHistoryReport(id)}
            />
          )}

          {view === "library" && (
            <LibraryView
              scenarios={filteredScenarios}
              total={overview.scenarios.length}
              searchText={searchText}
              onSearch={setSearchText}
              difficulty={difficulty}
              onDifficulty={setDifficulty}
              category={category}
              onCategory={setCategory}
              categories={categories}
              selectedScenarioId={selectedScenarioId}
              onChoose={(id) => {
                selectScenario(id);
                setView("home");
              }}
              onStart={(id) => void startTraining(id)}
              starting={starting}
            />
          )}

          {view === "history" && (
            <HistoryView
              items={history.length ? history : overview.recent_sessions}
              loading={historyLoading}
              stats={overview.stats}
              onOpen={(id) => void openHistoryReport(id)}
              onStart={() => {
                setView("home");
                void startTraining();
              }}
            />
          )}

          {view === "admin" && employee.role === "admin" && (
            <AdminView
              data={adminData}
              loading={adminLoading}
              employeeFilter={adminEmployeeFilter}
              onFilter={(employeeId) => setAdminEmployeeFilter(employeeId)}
              onOpen={(id) => void openHistoryReport(id)}
              onClearFilter={() => setAdminEmployeeFilter("")}
            />
          )}

          {view === "analyzing" && (
            <AnalysisView
              step={analysisStep}
              title={session?.status === "completed" ? "正在打开训练报告" : "正在整理你的训练报告"}
            />
          )}

          {view === "report" && report && (
            <div className="wb-report-host">
              <ReportView
                report={report}
                duration={session?.duration_seconds || elapsed}
                turns={session?.turns || []}
                scenario={activeScenario}
                employeeName={session?.employee_name}
                onHome={goHome}
                onHistory={() => setView("history")}
                onAgain={() => void startTraining(activeScenario.id, activeVoice.id)}
                onRetry={() => void retryReport()}
              />
            </div>
          )}
        </div>

        {view === "call" && activeSessionId && (
          <OfficialVoiceCall
            sessionId={activeSessionId}
            customerName={activeScenario.customer_name}
            scenarioTitle={activeScenario.title}
            voice={activeVoice}
            elapsed={formatDuration(elapsed)}
            statusText={
              callPhase === "connecting"
                ? "正在接通顾客"
                : callPhase === "ending"
                  ? "正在结束通话"
                  : session?.status_text || "正在听你说话"
            }
            onConnected={() => {
              startedAtRef.current = Date.now();
              setElapsed(0);
              setCallPhase("active");
            }}
            onEnded={() => void endTraining()}
            onError={(message) => {
              setError(message);
              setView("home");
              void loadOverview();
            }}
          />
        )}

        <Dialog.Root
          open={accountDialogOpen || employee.must_change_password}
          onOpenChange={(open) => {
            if (!employee.must_change_password) setAccountDialogOpen(open);
          }}
        >
          <Dialog.Content maxWidth="420px" className="wb-name-dialog">
            <Dialog.Title>
              {employee.must_change_password ? "首次登录请修改密码" : "账号与安全"}
            </Dialog.Title>
            <Dialog.Description size="2">
              {employee.must_change_password
                ? "当前是管理员发放的初始密码，修改后才能开始训练。"
                : "修改个人登录密码。新密码至少 8 位，并同时包含字母和数字。"}
            </Dialog.Description>
            <div className="wb-account-summary">
              <span>{employee.display_name.slice(0, 1)}</span>
              <div>
                <strong>{employee.display_name}</strong>
                <small>账号 {employee.username}</small>
              </div>
              <em>{employee.role === "admin" ? "管理员" : "员工"}</em>
            </div>
            <label className="wb-name-field">
              <span>当前密码</span>
              <input
                type="password"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                autoComplete="current-password"
                autoFocus
              />
            </label>
            <label className="wb-name-field">
              <span>新密码</span>
              <input
                type="password"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                autoComplete="new-password"
              />
            </label>
            <label className="wb-name-field">
              <span>再次输入新密码</span>
              <input
                type="password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") void submitPasswordChange();
                }}
                autoComplete="new-password"
              />
            </label>
            {passwordError && (
              <div className="wb-password-error" role="alert">
                {passwordError}
              </div>
            )}
            <div className="wb-dialog-actions">
              <button className="logout" onClick={() => void logout()}>
                <LogOut size={14} />
                退出登录
              </button>
              {!employee.must_change_password && (
                <button onClick={() => setAccountDialogOpen(false)}>取消</button>
              )}
              <button
                className="primary"
                onClick={() => void submitPasswordChange()}
                disabled={changingPassword}
              >
                {changingPassword ? "正在保存…" : "保存新密码"}
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Root>
      </div>
    </Theme>
  );
}

function LoginPage({
  username,
  password,
  error,
  loading,
  onUsername,
  onPassword,
  onSubmit,
}: {
  username: string;
  password: string;
  error: string;
  loading: boolean;
  onUsername: (value: string) => void;
  onPassword: (value: string) => void;
  onSubmit: () => void;
}) {
  return (
    <main className="wb-login-page">
      <section className="wb-login-visual">
        <div className="wb-login-brand">
          <span className="wb-brand-mark">
            <span />
            <span />
            <span />
          </span>
          <div>
            <strong>石头售后</strong>
            <small>AI 服务训练中心</small>
          </div>
        </div>
        <div className="wb-login-message">
          <span>AFTER-SALES TRAINING</span>
          <h1>
            每一次回答，
            <br />
            都更专业，更有依据
          </h1>
          <p>用真实语音对练复盘服务过程，把标准变成每一位员工的能力。</p>
        </div>
        <div className="wb-login-features">
          <div>
            <Mic size={18} />
            <span>
              <strong>连续语音对话</strong>
              <small>与 AI 顾客自然沟通</small>
            </span>
          </div>
          <div>
            <BarChart3 size={18} />
            <span>
              <strong>六维能力评分</strong>
              <small>每次训练都有原话依据</small>
            </span>
          </div>
          <div>
            <BookOpen size={18} />
            <span>
              <strong>个人训练档案</strong>
              <small>持续追踪成长轨迹</small>
            </span>
          </div>
        </div>
        <small className="wb-login-copyright">内部培训系统 · 仅限公司局域网使用</small>
      </section>

      <section className="wb-login-panel">
        <form
          className="wb-login-card"
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit();
          }}
        >
          <span className="wb-login-kicker">EMPLOYEE SIGN IN</span>
          <h2>登录训练账号</h2>
          <p>使用管理员发放的英文账号和初始密码登录。</p>

          <label>
            <span>员工账号</span>
            <div>
              <UserRound size={18} />
              <input
                value={username}
                onChange={(event) => onUsername(event.target.value)}
                placeholder="请输入英文拼音账号"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                autoFocus
              />
            </div>
          </label>

          <label>
            <span>登录密码</span>
            <div>
              <LockKeyhole size={18} />
              <input
                type="password"
                value={password}
                onChange={(event) => onPassword(event.target.value)}
                placeholder="请输入密码"
                autoComplete="current-password"
              />
            </div>
          </label>

          {error && (
            <div className="wb-login-error" role="alert">
              {error}
            </div>
          )}

          <button
            className="wb-login-submit"
            type="submit"
            disabled={loading || !username.trim() || !password}
          >
            {loading ? (
              <>
                <LoaderCircle size={19} className="spin" />
                正在验证账号
              </>
            ) : (
              <>
                登录并进入训练
                <ArrowRight size={19} />
              </>
            )}
          </button>

          <div className="wb-login-note">
            <ShieldCheck size={16} />
            <span>
              首次登录会被要求修改初始密码。忘记密码请联系系统管理员重置。
            </span>
          </div>
        </form>
      </section>
    </main>
  );
}

function HomeView({
  overview,
  loading,
  employeeName,
  scenario,
  selectedVoice,
  onSelectVoice,
  onStart,
  starting,
  onLibrary,
  onHistory,
  onSelectScenario,
  onOpenReport,
}: {
  overview: Overview;
  loading: boolean;
  employeeName: string;
  scenario: Scenario;
  selectedVoice: VoiceProfile;
  onSelectVoice: (id: string) => void;
  onStart: () => void;
  starting: boolean;
  onLibrary: () => void;
  onHistory: () => void;
  onSelectScenario: (id: string) => void;
  onOpenReport: (id: string) => void;
}) {
  const latest = overview.recent_sessions[0];
  return (
    <main className="wb-page wb-home">
      <section className="wb-welcome">
        <div>
          <span className="wb-kicker">
            <Sparkles size={14} />
            工程师训练工作台
          </span>
          <h2>
            {employeeName}，
            <br />
            今天再练一通真实售后电话。
          </h2>
          <p>
            系统自动保存个人训练记录。这里只保留对练需要的内容：场景、顾客声音、实时通话和复盘报告。
          </p>
        </div>
        <div className="wb-stats">
          <article>
            <small>已完成训练</small>
            <strong>{loading ? "…" : overview.stats.total}</strong>
            <span>次模拟外呼</span>
          </article>
          <article>
            <small>平均得分</small>
            <strong>{loading ? "…" : overview.stats.average ?? "—"}</strong>
            <span>六维综合评分</span>
          </article>
          <article>
            <small>个人最高</small>
            <strong>{loading ? "…" : overview.stats.best ?? "—"}</strong>
            <span>历史最佳表现</span>
          </article>
        </div>
      </section>

      <section className="wb-home-grid">
        <article className="wb-practice-card">
          <div className="wb-card-topline">
            <span className="wb-soft-badge">
              <Sparkles size={13} />
              今日推荐场景
            </span>
            <div>
              <span>{scenario.difficulty}</span>
              <span>{scenario.duration}</span>
            </div>
          </div>

          <div className="wb-scenario-title">
            <span className={`wb-avatar tone-${scenarioColor(scenario.id)}`}>
              {scenario.customer_initial}
            </span>
            <div>
              <small>
                AI 顾客 {scenario.customer_name} · {scenario.device}
              </small>
              <h3>{scenario.title}</h3>
              <p>{scenario.subtitle}</p>
            </div>
          </div>

          <p className="wb-scenario-copy">{scenario.description}</p>
          <div className="wb-tags">
            {scenario.tags.map((tag) => (
              <span key={tag}>{tag}</span>
            ))}
          </div>

          <div className="wb-role-pair">
            <div>
              <span className="employee">
                <Headphones size={19} />
              </span>
              <p>
                <small>你的身份</small>
                <strong>{scenario.your_role}</strong>
              </p>
            </div>
            <span className="line">
              <i />
              <MessageCircleMore size={16} />
              <i />
            </span>
            <div>
              <span className="customer">
                <UserRound size={19} />
              </span>
              <p>
                <small>AI 扮演</small>
                <strong>{scenario.customer_name}</strong>
              </p>
            </div>
          </div>
        </article>

        <aside className="wb-call-launcher">
          <div className="wb-launcher-head">
            <span className="wb-online-dot" />
            <div>
              <small>顾客角色已就绪</small>
              <h3>选一个声音，直接外呼</h3>
            </div>
          </div>
          <p>四个音色均来自阿里云百炼，选择后会真正用于本次通话。</p>

          <div className="wb-voice-list">
            {overview.voices.map((voice) => {
              const selected = selectedVoice.id === voice.id;
              return (
                <button
                  key={voice.id}
                  className={selected ? "selected" : ""}
                  onClick={() => onSelectVoice(voice.id)}
                  title={voice.description}
                >
                  <span>{voice.gender}</span>
                  <div>
                    <strong>{voice.label}</strong>
                    <small>{voice.description}</small>
                  </div>
                  {selected && <Check size={16} />}
                </button>
              );
            })}
          </div>

          <button
            className="wb-start-call"
            onClick={onStart}
            disabled={starting}
          >
            {starting ? <LoaderCircle className="spin" size={22} /> : <Phone size={22} fill="currentColor" />}
            <span>
              <strong>{starting ? "正在准备顾客…" : "开始模拟外呼"}</strong>
              <small>{scenario.customer_name} · {selectedVoice.label}</small>
            </span>
            <ArrowRight size={20} />
          </button>
          <div className="wb-headset-note">
            <Volume2 size={14} />
            建议戴耳机，环境声不会截断 AI 顾客回答
          </div>
        </aside>
      </section>

      <section className="wb-section">
        <div className="wb-section-head">
          <div>
            <small>更多实战场景</small>
            <h3>不同顾客、不同问题，不再只练一种情况</h3>
          </div>
          <button onClick={onLibrary}>
            查看全部 {overview.scenarios.length} 个场景
            <ChevronRight size={17} />
          </button>
        </div>
        <div className="wb-preview-grid">
          {overview.scenarios.slice(0, 4).map((item) => (
            <button
              key={item.id}
              className={`wb-preview-card ${item.id === scenario.id ? "selected" : ""}`}
              onClick={() => onSelectScenario(item.id)}
            >
              <span className={`wb-mini-avatar tone-${scenarioColor(item.id)}`}>
                {item.customer_initial}
              </span>
              <div>
                <small>{item.category} · {item.difficulty}</small>
                <strong>{item.title}</strong>
                <span>{item.customer_name} · {item.device}</span>
              </div>
              <ChevronRight size={17} />
            </button>
          ))}
        </div>
      </section>

      <section className="wb-section wb-latest-section">
        <div className="wb-section-head">
          <div>
            <small>最近训练</small>
            <h3>继续复盘，比盲目多练更有效</h3>
          </div>
          <button onClick={onHistory}>
            全部训练记录
            <ChevronRight size={17} />
          </button>
        </div>
        {latest ? (
          <button
            className="wb-latest-card"
            onClick={() => void onOpenReport(latest.id)}
          >
            <span className="wb-latest-score">{latest.score ?? "…"}</span>
            <span className="wb-latest-main">
              <strong>{latest.scenario.title}</strong>
              <small>
                {latest.scenario.customer_name} · {formatDate(latest.ended_at || latest.created_at)} · {formatDuration(latest.duration_seconds)}
              </small>
            </span>
            <span>{latest.grade || "分析中"}</span>
            <ChevronRight size={18} />
          </button>
        ) : (
          <div className="wb-empty">
            <BarChart3 size={23} />
            <div>
              <strong>还没有训练报告</strong>
              <span>完成第一次模拟外呼后，个人成绩和复盘证据会出现在这里。</span>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}

function LibraryView({
  scenarios,
  total,
  searchText,
  onSearch,
  difficulty,
  onDifficulty,
  category,
  onCategory,
  categories,
  selectedScenarioId,
  onChoose,
  onStart,
  starting,
}: {
  scenarios: Scenario[];
  total: number;
  searchText: string;
  onSearch: (value: string) => void;
  difficulty: string;
  onDifficulty: (value: string) => void;
  category: string;
  onCategory: (value: string) => void;
  categories: string[];
  selectedScenarioId: string;
  onChoose: (id: string) => void;
  onStart: (id: string) => void;
  starting: boolean;
}) {
  return (
    <main className="wb-page">
      <section className="wb-library-summary">
        <div>
          <strong>{total}</strong>
          <span>个顾客场景</span>
        </div>
        <p>
          场景覆盖水渍、油污、清洁剂残留、施工粉尘、拖布烘干、基站异味和大理石腐蚀。后续增加顾客时继续放进同一个场景库。
        </p>
      </section>

      <section className="wb-filters">
        <label className="wb-search">
          <Search size={18} />
          <input
            value={searchText}
            onChange={(event) => onSearch(event.target.value)}
            placeholder="搜索顾客、现象、机型或标签"
          />
        </label>
        <div className="wb-segment">
          {DIFFICULTIES.map((item) => (
            <button
              key={item}
              className={difficulty === item ? "active" : ""}
              onClick={() => onDifficulty(item)}
            >
              {item}
            </button>
          ))}
        </div>
      </section>

      <div className="wb-category-row">
        {categories.map((item) => (
          <button
            key={item}
            className={category === item ? "active" : ""}
            onClick={() => onCategory(item)}
          >
            {item}
          </button>
        ))}
      </div>

      {scenarios.length ? (
        <section className="wb-library-grid">
          {scenarios.map((item) => (
            <article
              key={item.id}
              className={`wb-library-card ${selectedScenarioId === item.id ? "selected" : ""}`}
            >
              <div className="wb-library-top">
                <span className={`wb-avatar tone-${scenarioColor(item.id)}`}>
                  {item.customer_initial}
                </span>
                <div>
                  <small>{item.customer_name} · {item.difficulty}</small>
                  <h3>{item.title}</h3>
                  <span>{item.subtitle}</span>
                </div>
              </div>
              <p>{item.description}</p>
              <div className="wb-device-line">
                <Headphones size={15} />
                {item.device}
                <Clock3 size={14} />
                {item.duration}
              </div>
              <div className="wb-tags compact">
                {item.tags.slice(0, 4).map((tag) => (
                  <span key={tag}>{tag}</span>
                ))}
              </div>
              <div className="wb-library-actions">
                <button onClick={() => onChoose(item.id)}>
                  {selectedScenarioId === item.id ? "已选中" : "查看详情"}
                </button>
                <button
                  className="primary"
                  onClick={() => onStart(item.id)}
                  disabled={starting}
                >
                  <Phone size={16} />
                  直接对练
                </button>
              </div>
            </article>
          ))}
        </section>
      ) : (
        <div className="wb-empty large">
          <Search size={24} />
          <div>
            <strong>没有找到符合条件的场景</strong>
            <span>换一个关键词，或清除难度与分类筛选。</span>
          </div>
        </div>
      )}
    </main>
  );
}

function HistoryView({
  items,
  loading,
  stats,
  onOpen,
  onStart,
}: {
  items: HistoryItem[];
  loading: boolean;
  stats: { total: number; average: number | null; best: number | null };
  onOpen: (id: string) => void;
  onStart: () => void;
}) {
  return (
    <main className="wb-page">
      <section className="wb-history-stats">
        <article>
          <small>累计训练</small>
          <strong>{stats.total}</strong>
          <span>通电话</span>
        </article>
        <article>
          <small>平均成绩</small>
          <strong>{stats.average ?? "—"}</strong>
          <span>六维综合分</span>
        </article>
        <article>
          <small>个人最佳</small>
          <strong>{stats.best ?? "—"}</strong>
          <span>历史最高分</span>
        </article>
        <button onClick={onStart}>
          <Phone size={19} />
          <span>
            <strong>再练一通</strong>
            <small>使用当前推荐场景</small>
          </span>
          <ArrowRight size={18} />
        </button>
      </section>

      <section className="wb-history-panel">
        <div className="wb-history-head">
          <span>训练时间</span>
          <span>顾客与场景</span>
          <span>时长</span>
          <span>成绩</span>
          <span />
        </div>
        {loading ? (
          <div className="wb-empty large">
            <LoaderCircle className="spin" size={23} />
            <div>
              <strong>正在读取训练记录</strong>
              <span>请稍等。</span>
            </div>
          </div>
        ) : items.length ? (
          <div className="wb-history-list">
            {items.map((item) => {
              const scenario = item.scenario || EMPTY_SCENARIO;
              const ready = item.status === "completed" && item.score !== null;
              return (
                <button
                  key={item.id}
                  disabled={!ready}
                  onClick={() => onOpen(item.id)}
                >
                  <span className="wb-history-date">
                    <strong>{formatDate(item.ended_at || item.created_at).split(" ")[0]}</strong>
                    <small>{formatDate(item.ended_at || item.created_at).split(" ").slice(1).join(" ")}</small>
                  </span>
                  <span className="wb-history-scenario">
                    <i className={`wb-mini-avatar tone-${scenarioColor(scenario.id)}`}>
                      {scenario.customer_initial}
                    </i>
                    <span>
                      <strong>{scenario.title}</strong>
                      <small>{scenario.customer_name} · {scenario.subtitle}</small>
                    </span>
                  </span>
                  <span className="wb-history-duration">
                    {formatDuration(item.duration_seconds)}
                  </span>
                  <span className="wb-history-score">
                    <strong>{item.score ?? "…"}</strong>
                    <small>{item.grade || "分析中"}</small>
                  </span>
                  <ChevronRight size={18} />
                </button>
              );
            })}
          </div>
        ) : (
          <div className="wb-empty large">
            <History size={25} />
            <div>
              <strong>还没有个人训练记录</strong>
              <span>完成一通模拟外呼后，报告会自动保存在这里。</span>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}

function AdminView({
  data,
  loading,
  employeeFilter,
  onFilter,
  onClearFilter,
  onOpen,
}: {
  data: AdminOverview | null;
  loading: boolean;
  employeeFilter: string;
  onFilter: (employeeId: string) => void;
  onClearFilter: () => void;
  onOpen: (id: string) => void;
}) {
  if (loading && !data) {
    return (
      <main className="wb-page">
        <div className="wb-empty large">
          <LoaderCircle className="spin" size={25} />
          <div>
            <strong>正在汇总团队训练数据</strong>
            <span>请稍候。</span>
          </div>
        </div>
      </main>
    );
  }
  if (!data) {
    return (
      <main className="wb-page">
        <div className="wb-empty large">
          <BarChart3 size={25} />
          <div>
            <strong>暂无团队数据</strong>
            <span>员工开始训练后，这里会自动显示成绩和问题点。</span>
          </div>
        </div>
      </main>
    );
  }

  const filteredSessions = employeeFilter
    ? data.sessions.filter((item) => item.employee_id === employeeFilter)
    : data.sessions;
  const filteredEmployee = data.employees.find(
    (item) => item.id === employeeFilter,
  );
  const maxWeakCount = Math.max(
    1,
    ...data.weak_dimensions.map((item) => item.count),
  );

  return (
    <main className="wb-page wb-admin-page">
      <section className="wb-admin-stats">
        <article>
          <small>员工账号</small>
          <strong>{data.team.employee_count}</strong>
          <span>人</span>
        </article>
        <article>
          <small>已开始训练</small>
          <strong>{data.team.trained_employee_count}</strong>
          <span>人</span>
        </article>
        <article>
          <small>团队训练总量</small>
          <strong>{data.team.total_sessions}</strong>
          <span>通</span>
        </article>
        <article>
          <small>团队平均分</small>
          <strong>{data.team.average ?? "—"}</strong>
          <span>六维综合分</span>
        </article>
        <article className="attention">
          <small>建议主管复盘</small>
          <strong>{data.team.review_required}</strong>
          <span>通电话</span>
        </article>
      </section>

      <section className="wb-admin-review-grid">
        <article className="wb-admin-employees">
          <div className="wb-admin-card-head">
            <div>
              <small>员工训练台账</small>
              <h2>每位员工的进度和表现</h2>
            </div>
            <span>点击“查看记录”筛选该员工</span>
          </div>
          <div className="wb-admin-table">
            <div className="wb-admin-row head">
              <span>员工</span>
              <span>训练</span>
              <span>平均分</span>
              <span>最高分</span>
              <span>最近训练</span>
              <span>主要薄弱项</span>
              <span />
            </div>
            {data.employees.map((item) => (
              <div
                className={`wb-admin-row ${employeeFilter === item.id ? "selected" : ""}`}
                key={item.id}
              >
                <span className="wb-admin-person">
                  <i>{item.display_name.slice(0, 1)}</i>
                  <b>
                    <strong>{item.display_name}</strong>
                    <small>@{item.username}</small>
                  </b>
                </span>
                <span>{item.total} 通</span>
                <span className="score">{item.average ?? "—"}</span>
                <span>{item.best ?? "—"}</span>
                <span>
                  {item.last_training_at
                    ? formatDate(item.last_training_at)
                    : "尚未训练"}
                </span>
                <span className="weak">
                  {item.weakest_dimensions.length
                    ? item.weakest_dimensions.join("、")
                    : item.total
                      ? "暂无明显薄弱项"
                      : "—"}
                </span>
                <button onClick={() => onFilter(item.id)}>查看记录</button>
              </div>
            ))}
          </div>
        </article>

        <aside className="wb-admin-issues">
          <div className="wb-admin-card-head">
            <div>
              <small>团队共性问题</small>
              <h2>哪些能力最需要补训</h2>
            </div>
          </div>
          <div className="wb-weak-list">
            {data.weak_dimensions.map((item) => (
              <div key={item.key}>
                <span>
                  <strong>{item.label}</strong>
                  <small>{item.count} 通低于合格线</small>
                </span>
                <i>
                  <b
                    style={{
                      width: `${item.count ? Math.max(8, (item.count / maxWeakCount) * 100) : 0}%`,
                    }}
                  />
                </i>
              </div>
            ))}
          </div>
          <p>
            问题点来自每通报告的薄弱维度、遗漏动作、合规提醒和重大错误。
          </p>
        </aside>
      </section>

      <section className="wb-admin-sessions">
        <div className="wb-admin-sessions-head">
          <div>
            <small>逐通复盘</small>
            <h2>
              {filteredEmployee
                ? `${filteredEmployee.display_name}的训练记录`
                : "最近员工训练与问题点"}
            </h2>
          </div>
          {employeeFilter && (
            <button onClick={onClearFilter}>
              <X size={14} />
              显示全部员工
            </button>
          )}
        </div>

        {filteredSessions.length ? (
          <div className="wb-admin-session-list">
            {filteredSessions.map((item) => (
              <button key={item.id} onClick={() => onOpen(item.id)}>
                <span className="wb-admin-session-person">
                  <i>{item.employee_name.slice(0, 1)}</i>
                  <b>
                    <strong>{item.employee_name}</strong>
                    <small>{formatDate(item.ended_at || item.created_at)}</small>
                  </b>
                </span>
                <span className="wb-admin-session-scenario">
                  <strong>{item.scenario.title}</strong>
                  <small>
                    {item.scenario.customer_name} · {formatDuration(item.duration_seconds)}
                  </small>
                </span>
                <span className="wb-admin-session-issues">
                  {item.issues.length ? (
                    item.issues.slice(0, 3).map((issue) => (
                      <em key={issue}>{issue}</em>
                    ))
                  ) : (
                    <em className="clear">未发现明显风险点</em>
                  )}
                </span>
                <span className="wb-admin-session-score">
                  <strong>{item.score ?? "…"}</strong>
                  <small>{item.grade || "分析中"}</small>
                </span>
                <ChevronRight size={18} />
              </button>
            ))}
          </div>
        ) : (
          <div className="wb-empty large">
            <ClipboardList size={25} />
            <div>
              <strong>
                {filteredEmployee
                  ? `${filteredEmployee.display_name}还没有训练记录`
                  : "员工还没有开始训练"}
              </strong>
              <span>完成一通模拟外呼后，成绩和问题点会自动汇总到这里。</span>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}

function AnalysisView({ step, title }: { step: number; title: string }) {
  return (
    <main className="analysis-page wb-analysis">
      <div className="analysis-card">
        <div className="analysis-mark">
          <span className="analysis-ring a1" />
          <span className="analysis-ring a2" />
          <div>
            <Sparkles size={29} />
          </div>
        </div>
        <span className="eyebrow centered">本通电话已结束</span>
        <h1>{title}</h1>
        <p className="analysis-lead">教练正在逐句核对你的表达，马上就好。</p>
        <div className="analysis-steps">
          {ANALYZING_STEPS.map((label, index) => (
            <div
              className={`analysis-step ${index <= step ? "active" : ""} ${index < step ? "done" : ""}`}
              key={label}
            >
              <span>
                {index < step ? (
                  <Check size={17} />
                ) : index === step ? (
                  <LoaderCircle size={17} className="spin" />
                ) : (
                  index + 1
                )}
              </span>
              <p>{label}</p>
            </div>
          ))}
        </div>
        <div className="analysis-note">
          <BookOpen size={17} />
          报告会保存在当前员工的“训练记录”里
        </div>
      </div>
    </main>
  );
}

function ReportView({
  report,
  duration,
  turns,
  scenario,
  employeeName,
  onHome,
  onHistory,
  onAgain,
  onRetry,
}: {
  report: Report;
  duration: number;
  turns: Turn[];
  scenario: Scenario;
  employeeName?: string;
  onHome: () => void;
  onHistory: () => void;
  onAgain: () => void;
  onRetry: () => void;
}) {
  const scoreStyle = {
    "--score": `${Math.max(0, Math.min(100, report.call_quality_score)) * 3.6}deg`,
  } as CSSProperties;
  return (
    <main className="report-page wb-report-page">
      <div className="report-top">
        <button className="text-button" onClick={onHome}>
          <ArrowLeft size={18} />
          返回训练工作台
        </button>
        <span className="report-date">
          {employeeName ? `${employeeName} · ` : ""}
          {scenario.customer_name} · {scenario.title} · {formatDuration(duration)}
        </span>
      </div>

      {report.error && (
        <div className="error-banner report-error">
          <span>{report.summary}</span>
          <button onClick={onRetry}>
            <RotateCcw size={16} />
            重新生成
          </button>
        </div>
      )}

      <section className="report-hero">
        <div className="score-ring" style={scoreStyle}>
          <div>
            <strong>{report.call_quality_score}</strong>
            <span>综合得分</span>
          </div>
        </div>
        <div className="report-hero-copy">
          <span className="eyebrow">
            <span>本次训练报告</span>
            <i />
            <span>{report.grade}</span>
          </span>
          <h1>
            {report.call_quality_score >= 90
              ? "这通电话，可以成为团队范本。"
              : report.call_quality_score >= 75
                ? "关键动作基本到位，再练一处就更稳。"
                : report.call_quality_score >= 60
                  ? "已经找到方向，再把关键问题问透。"
                  : "先把诊断顺序走完整，下一次会很不一样。"}
          </h1>
          <p>{report.summary}</p>
          <div className="report-tags">
            {report.tags.map((tag) => (
              <span key={tag}>{tag}</span>
            ))}
          </div>
        </div>
      </section>

      <section className="report-section">
        <div className="report-section-head">
          <div>
            <span>能力拆解</span>
            <h2>六个维度，看清这次表现</h2>
          </div>
          <p>评分只依据这通电话里真实说过的话。</p>
        </div>
        <div className="dimension-grid">
          {Object.entries(report.dimensions).map(([key, value]) => {
            const meta = DIMENSION_META[key] || { label: key, hint: "" };
            const percentage = Math.round((value.score / value.max) * 100);
            return (
              <article className="dimension-card" key={key}>
                <div className="dimension-head">
                  <div>
                    <strong>{meta.label}</strong>
                    <small>{meta.hint}</small>
                  </div>
                  <span>
                    <b>{value.score}</b> / {value.max}
                  </span>
                </div>
                <div className="dimension-bar">
                  <span style={{ width: `${percentage}%` }} />
                </div>
                <p>{value.reason}</p>
              </article>
            );
          })}
        </div>
      </section>

      <section className="report-two-column">
        <article className="coach-card strengths-card">
          <div className="coach-card-head">
            <span>
              <Sparkles size={19} />
            </span>
            <div>
              <small>继续保持</small>
              <h3>这通电话里的亮点</h3>
            </div>
          </div>
          {report.strengths.length ? (
            <ul>
              {report.strengths.map((item) => (
                <li key={item}>
                  <Check size={16} />
                  {item}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted-copy">完整问诊并给出验证后，这里会列出带证据的亮点。</p>
          )}
        </article>
        <article className="coach-card improvement-card">
          <div className="coach-card-head">
            <span>
              <RotateCcw size={19} />
            </span>
            <div>
              <small>下次优先练</small>
              <h3>最值得改的三件事</h3>
            </div>
          </div>
          <ol>
            {report.next_practice.map((item, index) => (
              <li key={item}>
                <span>{index + 1}</span>
                <p>{item}</p>
              </li>
            ))}
          </ol>
        </article>
      </section>

      {(report.missing_actions.length > 0 || report.violations.length > 0) && (
        <section className="report-section">
          <div className="report-section-head">
            <div>
              <span>关键提醒</span>
              <h2>遗漏与风险</h2>
            </div>
          </div>
          <div className="warning-grid">
            {report.missing_actions.length > 0 && (
              <article>
                <h3>本次遗漏的动作</h3>
                {report.missing_actions.map((item) => (
                  <p key={item}>
                    <span />
                    {item}
                  </p>
                ))}
              </article>
            )}
            {report.violations.length > 0 && (
              <article className="violation">
                <h3>合规与高风险提醒</h3>
                {report.violations.map((item) => (
                  <p key={item}>
                    <span />
                    {item}
                  </p>
                ))}
              </article>
            )}
          </div>
        </section>
      )}

      {report.evidence.length > 0 && (
        <section className="report-section evidence-section">
          <div className="report-section-head">
            <div>
              <span>原话证据</span>
              <h2>为什么这样评</h2>
            </div>
          </div>
          <div className="evidence-list">
            {report.evidence.map((item, index) => (
              <article key={`${item.quote}-${index}`}>
                <span>“</span>
                <blockquote>{item.quote}</blockquote>
                <p>{item.judgement}</p>
              </article>
            ))}
          </div>
        </section>
      )}

      {turns.length > 0 && (
        <details className="transcript-details">
          <summary>
            <span>
              <MessageCircleMore size={18} />
              查看本次完整对话
            </span>
            <small>{turns.length} 句 · 点击展开</small>
          </summary>
          <div>
            {turns.map((turn) => (
              <p key={turn.id} className={turn.role}>
                <strong>{turn.role === "employee" ? "工程师" : scenario.customer_name}</strong>
                {turn.text}
              </p>
            ))}
          </div>
        </details>
      )}

      <div className="report-actions">
        <button className="secondary-action" onClick={onHistory}>
          <History size={18} />
          查看训练记录
        </button>
        <button className="primary-action" onClick={onAgain}>
          <RotateCcw size={18} />
          再练一次
        </button>
      </div>
    </main>
  );
}
