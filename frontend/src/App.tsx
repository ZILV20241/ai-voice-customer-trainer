import {
  ArrowLeft,
  BarChart3,
  BookOpen,
  Check,
  ChevronRight,
  Clock3,
  Headphones,
  History,
  LoaderCircle,
  MessageCircleMore,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  UserRound,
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
import { Theme } from "@radix-ui/themes";
import OfficialConsoleApp from "./OfficialConsoleApp";
import OfficialVoiceCall from "./OfficialVoiceCall";
import RadixHomePage from "./RadixHomePage";

type Phase =
  | "idle"
  | "connecting"
  | "active"
  | "ending"
  | "analyzing"
  | "report";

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

type Session = {
  id: string;
  scenario_id: string;
  status: string;
  status_text: string;
  created_at: string;
  duration_seconds: number;
  turns: Turn[];
  report: Report | null;
};

type Scenario = {
  id: string;
  title: string;
  subtitle: string;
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

type Overview = {
  scenario: Scenario;
  voices: VoiceProfile[];
  stats: { total: number; average: number | null; best: number | null };
};

type VoiceProfile = {
  id: string;
  label: string;
  gender: string;
  persona_name: string;
  description: string;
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
};

type CandidateItem = {
  candidate: string;
  sdp_mid: string;
  sdp_mline_index: number;
};

const DEFAULT_SCENARIO: Scenario = {
  id: "watermark-lin",
  title: "客厅拖完有一层白雾",
  subtitle: "水渍 · 水印专项",
  customer_name: "林女士",
  customer_initial: "林",
  difficulty: "进阶",
  duration: "约 10 分钟",
  device: "石头 P 系列 · 旋转拖布",
  description:
    "刚装修完的客厅，拖完总出现白雾状印子。她担心昂贵的地砖受损，需要你通过电话找出真正原因。",
  tags: ["旋转拖布", "亮面瓷砖", "刚装修"],
  your_role: "售后工程师",
  ai_role: "林女士",
  suggested_time_seconds: 600,
};

const DEFAULT_VOICES: VoiceProfile[] = [
  {
    id: "female-natural",
    label: "自然女声",
    gender: "女",
    persona_name: "林女士",
    description: "亲切自然，适合日常售后沟通",
  },
  {
    id: "female-warm",
    label: "温柔女声",
    gender: "女",
    persona_name: "林女士",
    description: "语速稍慢，更柔和",
  },
  {
    id: "male-calm",
    label: "沉稳男声",
    gender: "男",
    persona_name: "林先生",
    description: "成熟沉稳，像真实男顾客",
  },
  {
    id: "male-young",
    label: "年轻男声",
    gender: "男",
    persona_name: "林先生",
    description: "语速稍快，更年轻",
  },
];

const DIMENSION_META: Record<
  string,
  { label: string; hint: string }
> = {
  information: { label: "信息收集", hint: "把关键事实问完整" },
  diagnosis: { label: "风险判断", hint: "分清水膜、印记与腐蚀" },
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

function classNames(...values: (string | false | null | undefined)[]) {
  return values.filter(Boolean).join(" ");
}

async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options?.headers || {}),
    },
  });
  if (!response.ok) {
    let message = "请求没有成功，请稍后重试";
    try {
      const body = await response.json();
      message = body.detail || message;
    } catch {
      // 保留友好的默认提示。
    }
    throw new Error(message);
  }
  return response.json() as Promise<T>;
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

function isVirtualMicrophone(label: string) {
  return /立体声混音|stereo\s*mix|what\s*u\s*hear|wave\s*out|loopback|虚拟|virtual|cable\s*output|voicemeeter/i.test(
    label,
  );
}

function microphoneConstraints(deviceId?: string): MediaTrackConstraints {
  return {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
    channelCount: 1,
    ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
  };
}

function friendlyMicrophoneError(reason: unknown) {
  if (reason instanceof DOMException) {
    if (reason.name === "NotAllowedError" || reason.name === "SecurityError") {
      return "麦克风权限被关闭。请点击浏览器地址栏左侧的权限图标，允许此网站使用麦克风后重试。";
    }
    if (reason.name === "NotFoundError" || reason.name === "DevicesNotFoundError") {
      return "电脑上没有找到可用麦克风，请插好耳机或麦克风后重试。";
    }
    if (reason.name === "NotReadableError") {
      return "麦克风正被其他程序占用，请关闭会议或录音软件后重试。";
    }
  }
  return reason instanceof Error
    ? reason.message
    : "没有成功使用麦克风，请检查设备后重试";
}

function waitForConnection(pc: RTCPeerConnection, timeoutMs = 18000) {
  if (
    pc.connectionState === "connected" ||
    pc.iceConnectionState === "connected" ||
    pc.iceConnectionState === "completed"
  ) {
    return Promise.resolve();
  }
  return new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error("语音连接超时，请检查电脑声音和网络后重试"));
    }, timeoutMs);
    const onState = () => {
      if (
        pc.connectionState === "connected" ||
        pc.iceConnectionState === "connected" ||
        pc.iceConnectionState === "completed"
      ) {
        cleanup();
        resolve();
      } else if (
        pc.connectionState === "failed" ||
        pc.iceConnectionState === "failed"
      ) {
        cleanup();
        reject(new Error("实时语音连接失败，请确认后端服务正在运行"));
      }
    };
    const cleanup = () => {
      window.clearTimeout(timer);
      pc.removeEventListener("connectionstatechange", onState);
      pc.removeEventListener("iceconnectionstatechange", onState);
    };
    pc.addEventListener("connectionstatechange", onState);
    pc.addEventListener("iceconnectionstatechange", onState);
  });
}

function App() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [overview, setOverview] = useState<Overview>({
    scenario: DEFAULT_SCENARIO,
    voices: DEFAULT_VOICES,
    stats: { total: 0, average: null, best: null },
  });
  const [selectedVoiceId, setSelectedVoiceId] =
    useState<string>("female-natural");
  const [useOfficialUi] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const [elapsed, setElapsed] = useState(0);
  const [muted, setMuted] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [audioNeedsTap, setAudioNeedsTap] = useState(false);
  const [analysisStep, setAnalysisStep] = useState(0);
  const [microphoneLabel, setMicrophoneLabel] = useState("");
  const [microphoneLevel, setMicrophoneLevel] = useState(0);
  const [microphoneSilent, setMicrophoneSilent] = useState(false);
  const [microphoneDevices, setMicrophoneDevices] = useState<MediaDeviceInfo[]>(
    [],
  );
  const [switchingMicrophone, setSwitchingMicrophone] = useState(false);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const pcIdRef = useRef<string | null>(null);
  const candidateQueueRef = useRef<CandidateItem[]>([]);
  const startedAtRef = useRef<number>(0);
  const sessionIdRef = useRef<string | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);
  const lastMicrophoneSoundRef = useRef<number>(0);
  const microphoneMonitorRef = useRef<{
    context: AudioContext;
    source: MediaStreamAudioSourceNode;
    timer: number;
  } | null>(null);

  const scenario = overview.scenario;
  const turns = session?.turns || [];
  const activeStatus = session?.status_text || "顾客正在接通";
  const selectedVoice =
    overview.voices.find((voice) => voice.id === selectedVoiceId) ||
    overview.voices[0] ||
    DEFAULT_VOICES[0];
  const customerName = selectedVoice.persona_name;

  const loadOverview = async () => {
    try {
      const data = await api<Overview>("/api/overview");
      setOverview(data);
    } catch {
      // 页面保留内置场景，稍后开始通话时再提示服务状态。
    }
  };

  useEffect(() => {
    void loadOverview();
  }, []);

  useEffect(() => {
    if (phase !== "active") return;
    const timer = window.setInterval(() => {
      setElapsed(
        Math.max(0, Math.floor((Date.now() - startedAtRef.current) / 1000)),
      );
    }, 500);
    return () => window.clearInterval(timer);
  }, [phase]);

  useEffect(() => {
    if (phase !== "analyzing") return;
    setAnalysisStep(0);
    const timer = window.setInterval(() => {
      setAnalysisStep((value) => Math.min(2, value + 1));
    }, 2800);
    return () => window.clearInterval(timer);
  }, [phase]);

  useEffect(() => {
    const id = sessionIdRef.current;
    if (!id || !["connecting", "active", "ending", "analyzing"].includes(phase)) {
      return;
    }
    let stopped = false;
    const poll = async () => {
      try {
        const latest = await api<Session>(`/api/sessions/${id}`);
        if (stopped) return;
        setSession(latest);
        if (latest.status === "completed" && latest.report) {
          setReport(latest.report);
          setPhase("report");
          void loadOverview();
        } else if (latest.status === "analyzing" && phase !== "ending") {
          setPhase("analyzing");
        }
      } catch {
        // 单次轮询失败不打断正在进行的通话。
      }
    };
    void poll();
    const timer = window.setInterval(poll, 700);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [phase]);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [turns.length]);

  useEffect(() => {
    if (phase !== "active" || muted) {
      setMicrophoneSilent(false);
      return;
    }
    const armedAt = Date.now() + 1800;
    const timer = window.setInterval(() => {
      const now = Date.now();
      const lastSound = Math.max(armedAt, lastMicrophoneSoundRef.current);
      setMicrophoneSilent(now > armedAt && now - lastSound > 8500);
    }, 450);
    return () => window.clearInterval(timer);
  }, [phase, muted]);

  const stopMicrophoneMonitor = () => {
    const monitor = microphoneMonitorRef.current;
    if (!monitor) return;
    window.clearInterval(monitor.timer);
    monitor.source.disconnect();
    void monitor.context.close();
    microphoneMonitorRef.current = null;
  };

  const startMicrophoneMonitor = (stream: MediaStream) => {
    stopMicrophoneMonitor();
    const context = new AudioContext();
    const source = context.createMediaStreamSource(stream);
    const analyser = context.createAnalyser();
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = 0.55;
    source.connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);
    lastMicrophoneSoundRef.current = Date.now();
    const timer = window.setInterval(() => {
      analyser.getByteTimeDomainData(samples);
      let sum = 0;
      for (const sample of samples) {
        const normalized = (sample - 128) / 128;
        sum += normalized * normalized;
      }
      const rms = Math.sqrt(sum / samples.length);
      setMicrophoneLevel(Math.min(100, Math.round(rms * 420)));
      if (rms > 0.018) {
        lastMicrophoneSoundRef.current = Date.now();
        setMicrophoneSilent(false);
      }
    }, 110);
    microphoneMonitorRef.current = { context, source, timer };
  };

  const openPreferredMicrophone = async () => {
    let stream = await navigator.mediaDevices.getUserMedia({
      audio: microphoneConstraints(),
      video: false,
    });
    let devices = (
      await navigator.mediaDevices.enumerateDevices()
    ).filter((device) => device.kind === "audioinput");
    const firstLabel = stream.getAudioTracks()[0]?.label || "系统默认麦克风";

    // 有些 Windows 电脑把“立体声混音”设为默认输入，它只能录到电脑声音，
    // 录不到人说话。检测到这类虚拟输入时，自动切到真实的 USB/耳机麦克风。
    if (isVirtualMicrophone(firstLabel) || devices.length > 1) {
      const realDevices = devices.filter(
        (device) => !isVirtualMicrophone(device.label),
      );
      const preferred =
        realDevices.find((device) =>
          /usb|headset|headphone|earphone|麦克风|耳机|microphone/i.test(
            device.label,
          ),
        ) || realDevices[0];
      if (
        preferred?.deviceId &&
        (isVirtualMicrophone(firstLabel) ||
          !/usb|headset|headphone|earphone|麦克风|耳机|microphone/i.test(
            firstLabel,
          ))
      ) {
        stream.getTracks().forEach((track) => track.stop());
        stream = await navigator.mediaDevices.getUserMedia({
          audio: microphoneConstraints(preferred.deviceId),
          video: false,
        });
        devices = (
          await navigator.mediaDevices.enumerateDevices()
        ).filter((device) => device.kind === "audioinput");
      }
    }

    return {
      stream,
      label: stream.getAudioTracks()[0]?.label || "系统默认麦克风",
      devices,
    };
  };

  const cleanupCall = () => {
    stopMicrophoneMonitor();
    localStreamRef.current?.getTracks().forEach((track) => track.stop());
    localStreamRef.current = null;
    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.srcObject = null;
    }
    pcIdRef.current = null;
    candidateQueueRef.current = [];
    setMuted(false);
    setAudioNeedsTap(false);
    setMicrophoneLabel("");
    setMicrophoneLevel(0);
    setMicrophoneSilent(false);
    setSwitchingMicrophone(false);
  };

  useEffect(() => {
    return () => cleanupCall();
  }, []);

  const sendCandidates = async (pcId: string, items: CandidateItem[]) => {
    if (!items.length) return;
    try {
      await api("/api/webrtc/candidates", {
        method: "PATCH",
        body: JSON.stringify({ pc_id: pcId, candidates: items }),
      });
    } catch {
      // 已经随 SDP 发送的候选仍可完成连接。
    }
  };

  const startCall = async () => {
    window.location.assign("/console");
  };

  const endCall = async () => {
    const id = sessionIdRef.current;
    if (!id) return;
    const duration = Math.max(
      0,
      Math.floor((Date.now() - startedAtRef.current) / 1000),
    );
    setPhase("ending");
    try {
      await api(`/api/sessions/${id}/finish`, {
        method: "POST",
        body: JSON.stringify({ duration_seconds: duration }),
      });
      cleanupCall();
      setPhase("analyzing");
    } catch (reason) {
      cleanupCall();
      setPhase("idle");
      setError(
        reason instanceof Error ? reason.message : "结束通话时遇到问题，请重试",
      );
    }
  };

  const handleOfficialConnected = () => {
    startedAtRef.current = Date.now();
    setElapsed(0);
    setPhase("active");
  };

  const handleOfficialError = (message: string) => {
    cleanupCall();
    sessionIdRef.current = null;
    setPhase("idle");
    setError(message);
  };

  const toggleMute = () => {
    const track = localStreamRef.current?.getAudioTracks()[0];
    if (!track) return;
    const canOpen = phase === "active" && activeStatus === "正在听你说话";
    if (track.enabled === false && !canOpen) return;
    track.enabled = !track.enabled;
    setMuted(!track.enabled);
    if (track.enabled) {
      lastMicrophoneSoundRef.current = Date.now();
      setMicrophoneSilent(false);
    }
  };

  useEffect(() => {
    if (
      phase === "active" &&
      !muted &&
      ["正在理解你的问题", "顾客正在说话"].includes(activeStatus)
    ) {
      const track = localStreamRef.current?.getAudioTracks()[0];
      if (track) track.enabled = false;
      setMuted(true);
      setMicrophoneSilent(false);
    }
  }, [phase, muted, activeStatus]);

  useEffect(() => {
    if (phase !== "active") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== "Space" || event.repeat) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      event.preventDefault();
      toggleMute();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [phase, muted, activeStatus]);

  const switchMicrophone = async (deviceId: string) => {
    if (switchingMicrophone || !pcRef.current) return;
    setSwitchingMicrophone(true);
    try {
      const nextStream = await navigator.mediaDevices.getUserMedia({
        audio: microphoneConstraints(deviceId),
        video: false,
      });
      const nextTrack = nextStream.getAudioTracks()[0];
      const sender = pcRef.current
        .getSenders()
        .find((item) => item.track?.kind === "audio");
      if (!nextTrack || !sender) {
        nextStream.getTracks().forEach((track) => track.stop());
        throw new Error("暂时无法切换麦克风，请重新开始本次训练");
      }
      await sender.replaceTrack(nextTrack);
      localStreamRef.current?.getTracks().forEach((track) => track.stop());
      localStreamRef.current = nextStream;
      setMicrophoneLabel(nextTrack.label || "已切换麦克风");
      setMuted(false);
      setMicrophoneSilent(false);
      lastMicrophoneSoundRef.current = Date.now();
      startMicrophoneMonitor(nextStream);
    } catch (reason) {
      setError(friendlyMicrophoneError(reason));
    } finally {
      setSwitchingMicrophone(false);
    }
  };

  const resetToHome = () => {
    cleanupCall();
    sessionIdRef.current = null;
    setSession(null);
    setReport(null);
    setError("");
    setElapsed(0);
    setPhase("idle");
    void loadOverview();
  };

  const openHistory = async () => {
    setHistoryOpen(true);
    setHistoryLoading(true);
    try {
      setHistory(await api<HistoryItem[]>("/api/sessions?limit=20"));
    } catch {
      setHistory([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  const openHistoryReport = async (id: string) => {
    setHistoryOpen(false);
    setPhase("analyzing");
    try {
      const item = await api<Session>(`/api/sessions/${id}`);
      if (item.report) {
        setReport(item.report);
        setSession(item);
        sessionIdRef.current = item.id;
        setPhase("report");
      } else {
        setPhase("idle");
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "无法打开这次训练记录");
      setPhase("idle");
    }
  };

  const noTurnsYet = turns.length === 0;
  // 通话路由使用 Pipecat 官方完整开源语音控制台。
  if (window.location.pathname === "/console") {
    return <OfficialConsoleApp />;
  }

  return (
    <div className="app-shell">
      <audio ref={audioRef} autoPlay playsInline className="remote-audio" />

      <header className="topbar">
        <button className="brand" onClick={resetToHome} aria-label="回到训练首页">
          <span className="brand-mark">
            <span />
            <span />
            <span />
          </span>
          <span className="brand-copy">
            <strong>石头售后</strong>
            <small>AI 对练</small>
          </span>
        </button>
        <div className="topbar-actions">
          <span className="local-badge">
            <span className="status-dot" />
            局域网内部训练
          </span>
          <button className="ghost-button" onClick={openHistory}>
            <History size={17} />
            训练记录
          </button>
        </div>
      </header>

      {phase === "idle" && (
        <Theme
          accentColor="tomato"
          grayColor="sand"
          radius="large"
          scaling="100%"
        >
          <RadixHomePage
            scenario={scenario}
            voices={overview.voices}
            selectedVoice={selectedVoice}
            stats={overview.stats}
            customerName={customerName}
            error={error}
            onDismissError={() => setError("")}
            onSelectVoice={setSelectedVoiceId}
            onStart={() => void startCall()}
            onHistory={openHistory}
          />
        </Theme>
      )}

      {phase === "idle" && !useOfficialUi && (
        <main className="home-page">
          <section className="hero-heading">
            <div>
              <p className="eyebrow">
                <span>工程师训练中心</span>
                <i />
                <span>{scenario.subtitle}</span>
              </p>
              <h1>
                把每一次沟通，
                <br />
                练成<span>靠谱的解决方案。</span>
              </h1>
            </div>
            <div className="headline-stats" aria-label="训练统计">
              <div>
                <span>已完成</span>
                <strong>{overview.stats.total}</strong>
                <small>次对练</small>
              </div>
              <div>
                <span>平均分</span>
                <strong>{overview.stats.average ?? "—"}</strong>
                <small>分</small>
              </div>
              <div>
                <span>最高分</span>
                <strong>{overview.stats.best ?? "—"}</strong>
                <small>分</small>
              </div>
            </div>
          </section>

          {error && (
            <div className="error-banner" role="alert">
              <span>{error}</span>
              <button onClick={() => setError("")} aria-label="关闭提示">
                <X size={17} />
              </button>
            </div>
          )}

          <section className="practice-grid">
            <article className="scenario-card">
              <div className="scenario-card-top">
                <div className="recommend-tag">
                  <Sparkles size={15} />
                  今日推荐场景
                </div>
                <div className="level-pills">
                  <span>{scenario.difficulty}</span>
                  <span>{scenario.duration}</span>
                </div>
              </div>

              <div className="scenario-title-row">
                <div className="customer-avatar">
                  {scenario.customer_initial}
                  <span />
                </div>
                <div>
                  <p>{customerName} · {scenario.device}</p>
                  <h2>{scenario.title}</h2>
                </div>
              </div>

              <p className="scenario-description">{scenario.description}</p>

              <div className="tag-row">
                {scenario.tags.map((tag) => (
                  <span key={tag}>{tag}</span>
                ))}
              </div>

              <div className="role-strip">
                <div>
                  <span className="role-icon employee-role">
                    <Headphones size={19} />
                  </span>
                  <p>
                    <small>你的身份</small>
                    <strong>{scenario.your_role}</strong>
                  </p>
                </div>
                <div className="role-connector">
                  <span />
                  <MessageCircleMore size={17} />
                  <span />
                </div>
                <div>
                  <span className="role-icon customer-role">
                    <UserRound size={19} />
                  </span>
                  <p>
                    <small>AI 扮演</small>
                    <strong>{customerName}</strong>
                  </p>
                </div>
              </div>
            </article>

            <article className="call-card">
              <div className="call-card-glow" />
              <div className="orb-wrap">
                <span className="orb-ring ring-one" />
                <span className="orb-ring ring-two" />
                <span className="orb-ring ring-three" />
                <div className="call-orb">
                  <Phone size={34} fill="currentColor" strokeWidth={1.8} />
                </div>
              </div>
              <div className="call-card-copy">
                <span className="ready-label">
                  <ShieldCheck size={15} />
                  角色已就绪
                </span>
                <h2>准备好了，就直接打给顾客</h2>
                <p>现在是持续在线通话，顾客说完直接接话，不需要反复点麦克风。</p>
              </div>
              <div className="voice-profile-picker" aria-label="选择顾客声音">
                <span>顾客声音</span>
                <div>
                  {overview.voices.map((voice) => (
                    <button
                      key={voice.id}
                      className={classNames(
                        selectedVoice.id === voice.id && "selected",
                      )}
                      onClick={() => setSelectedVoiceId(voice.id)}
                      title={voice.description}
                    >
                      <b>{voice.gender}</b>
                      {voice.label}
                    </button>
                  ))}
                </div>
              </div>
              <button
                className="start-button"
                onClick={() => void startCall()}
              >
                <span className="start-button-icon">
                  <Phone size={21} fill="currentColor" />
                </span>
                <span>
                  <strong>开始模拟外呼</strong>
                  <small>AI 顾客已在线</small>
                </span>
                <ChevronRight size={21} />
              </button>
              <div className="call-card-note">
                <Volume2 size={15} />
                麦克风持续在线 · 建议佩戴耳机
              </div>
            </article>
          </section>

          <section className="how-it-works">
            <div className="section-heading">
              <div>
                <span>只需要三步</span>
                <h3>像真实外呼一样完成一次训练</h3>
              </div>
              <p>系统会记录整通对话，并在挂断后给出有依据的教练点评。</p>
            </div>
            <div className="steps-row">
              <div className="step-item">
                <span className="step-number">01</span>
                <div className="step-icon"><Phone size={21} /></div>
                <h4>开始通话</h4>
                <p>AI 顾客先说明问题，你以工程师身份接待。</p>
              </div>
              <div className="step-divider"><ChevronRight size={18} /></div>
              <div className="step-item">
                <span className="step-number">02</span>
                <div className="step-icon"><Mic size={21} /></div>
                <h4>自然询问</h4>
                <p>顾客说完直接接话，连续追问地面、清洁液与出水量。</p>
              </div>
              <div className="step-divider"><ChevronRight size={18} /></div>
              <div className="step-item">
                <span className="step-number">03</span>
                <div className="step-icon"><BarChart3 size={21} /></div>
                <h4>查看报告</h4>
                <p>挂断后自动生成六维评分、原话证据和改进建议。</p>
              </div>
            </div>
          </section>
        </main>
      )}

      {(phase === "connecting" || phase === "active" || phase === "ending") &&
        sessionIdRef.current && (
          <OfficialVoiceCall
            sessionId={sessionIdRef.current!}
            customerName={customerName}
            voice={selectedVoice}
            elapsed={formatDuration(elapsed)}
            statusText={
              phase === "connecting"
                ? "正在接通顾客"
                : phase === "ending"
                  ? "正在结束通话"
                  : activeStatus
            }
            onConnected={handleOfficialConnected}
            onEnded={() => void endCall()}
            onError={handleOfficialError}
          />
        )}

      {(phase === "connecting" || phase === "active" || phase === "ending") &&
        !useOfficialUi && (
        <main className="call-page">
          <section className="call-stage">
            <div className="call-stage-head">
              <div>
                <span className="call-state-pill">
                  <span className="red-dot" />
                  {phase === "connecting" ? "正在接通" : "通话中"}
                </span>
                <h1>{scenario.customer_name} · {scenario.title}</h1>
              </div>
              <div className="call-timer">
                <Clock3 size={18} />
                <span>{formatDuration(elapsed)}</span>
              </div>
            </div>

            <div className="voice-stage">
              <div className={classNames("voice-orb", phase === "connecting" && "connecting")}>
                <span className="voice-ring r1" />
                <span className="voice-ring r2" />
                <span className="voice-ring r3" />
                <div className="voice-avatar">{scenario.customer_initial}</div>
                <div className="equalizer" aria-hidden="true">
                  {Array.from({ length: 13 }).map((_, index) => (
                    <span key={index} style={{ "--i": index } as CSSProperties} />
                  ))}
                </div>
              </div>
              <div className="voice-status">
                <span className="role-badge customer">
                  <UserRound size={15} />
                  AI 扮演 · {scenario.customer_name}
                </span>
                <h2>
                  {phase === "connecting"
                    ? "正在为你接通顾客…"
                    : phase === "ending"
                      ? "正在结束本次通话…"
                      : activeStatus}
                </h2>
                <p>
                  {phase === "active"
                    ? muted
                      ? activeStatus === "正在听你说话"
                        ? "点底部“开始说话”再开口；说完点“说完了”。"
                        : "先听顾客说完，底部的说话按钮会自动就绪。"
                      : "正在收音，说完请点“说完了”。"
                    : "请允许使用麦克风，并等待语音连接建立。"}
                </p>
                {phase === "active" && (
                  <div
                    className={classNames(
                      "mic-signal",
                      muted && "standby",
                      microphoneLevel >= 4 && !muted && "hearing",
                    )}
                  >
                    <Mic size={14} />
                    <span>
                      {muted
                        ? activeStatus === "正在听你说话"
                          ? "麦克风待命，可以开始说话"
                          : "麦克风待命"
                        : microphoneLevel >= 4
                          ? "已收到你的声音"
                          : "正在收音"}
                    </span>
                    <i>
                      <b
                        style={{
                          width: `${muted ? 0 : Math.max(4, microphoneLevel)}%`,
                        }}
                      />
                    </i>
                    <small title={microphoneLabel}>
                      输入：{microphoneLabel || "正在识别麦克风"}
                    </small>
                  </div>
                )}
              </div>
            </div>

            {audioNeedsTap && phase === "active" && (
              <button
                className="audio-retry"
                onClick={() => void audioRef.current?.play()}
              >
                <Volume2 size={17} />
                没有听到顾客声音？点这里开启声音
              </button>
            )}

            {microphoneSilent && !muted && phase === "active" && (
              <div className="microphone-alert" role="alert">
                <div className="microphone-alert-copy">
                  <span><MicOff size={18} /></span>
                  <div>
                    <strong>系统还没有听到你的声音</strong>
                    <small>
                      当前输入：{microphoneLabel || "系统默认麦克风"}。请点击下面的真实麦克风切换。
                    </small>
                  </div>
                </div>
                <div className="microphone-options">
                  {microphoneDevices
                    .filter((device) => !isVirtualMicrophone(device.label))
                    .slice(0, 4)
                    .map((device, index) => (
                      <button
                        key={device.deviceId || `${device.label}-${index}`}
                        onClick={() => void switchMicrophone(device.deviceId)}
                        disabled={
                          switchingMicrophone ||
                          device.label === microphoneLabel
                        }
                      >
                        {switchingMicrophone ? (
                          <LoaderCircle size={14} className="spin" />
                        ) : (
                          <Mic size={14} />
                        )}
                        {device.label || `麦克风 ${index + 1}`}
                        {device.label === microphoneLabel && <em>当前</em>}
                      </button>
                    ))}
                </div>
              </div>
            )}

            <div className="live-transcript">
              <div className="transcript-head">
                <div>
                  <MessageCircleMore size={18} />
                  <strong>实时对话</strong>
                </div>
                <span>仅本次训练可见</span>
              </div>
              <div className="transcript-scroll">
                {noTurnsYet && (
                  <div className="transcript-empty">
                    <span><LoaderCircle size={20} className="spin" /></span>
                    <p>
                      {phase === "connecting"
                        ? "语音接通后，顾客会先说明问题"
                        : "顾客正在准备第一句话…"}
                    </p>
                  </div>
                )}
                {turns.map((turn) => (
                  <div
                    key={turn.id}
                    className={classNames(
                      "transcript-line",
                      turn.role === "employee" ? "employee" : "customer",
                    )}
                  >
                    <span className="speaker">
                      {turn.role === "employee" ? (
                        <Headphones size={16} />
                      ) : (
                        <UserRound size={16} />
                      )}
                    </span>
                    <div>
                      <small>
                        {turn.role === "employee"
                          ? "你 · 售后工程师"
                          : `${scenario.customer_name} · AI 顾客`}
                      </small>
                      <p>{turn.text}</p>
                    </div>
                  </div>
                ))}
                <div ref={transcriptEndRef} />
              </div>
            </div>

            <div className="call-controls">
              <button
                className={classNames("round-control mute-control", !muted && "active")}
                onClick={toggleMute}
                disabled={
                  phase !== "active" ||
                  switchingMicrophone ||
                  (muted && activeStatus !== "正在听你说话")
                }
                aria-label={muted ? "开始说话" : "说完了"}
                title={muted ? "点击或按空格开始说话" : "点击或按空格结束本轮说话"}
              >
                {muted ? <Mic size={23} /> : <MicOff size={23} />}
                <span>
                  {muted
                    ? phase === "active" && activeStatus === "正在听你说话"
                      ? "开始说话"
                      : "等待顾客"
                    : "说完了"}
                </span>
              </button>
              <button
                className="hangup-button"
                onClick={() => void endCall()}
                disabled={phase === "ending"}
              >
                {phase === "ending" ? (
                  <LoaderCircle size={25} className="spin" />
                ) : (
                  <PhoneOff size={24} />
                )}
              </button>
              <div className="control-caption">结束并查看报告</div>
            </div>
          </section>

          <aside className="call-guide">
            <span className="guide-eyebrow">本次训练提示</span>
            <h3>先了解，再判断</h3>
            <p>不要急着认定机器故障。把地面情况和使用习惯问完整，方案才有依据。</p>
            <div className="guide-list">
              <div><span>1</span>听清顾客最担心什么</div>
              <div><span>2</span>一次只追问一到两个关键事实</div>
              <div><span>3</span>方案要说明目的和验证标准</div>
            </div>
            <div className="guide-bottom">
              <ShieldCheck size={17} />
              不越权承诺 · 不中途指责顾客
            </div>
          </aside>
        </main>
      )}

      {phase === "analyzing" && (
        <main className="analysis-page">
          <div className="analysis-card">
            <div className="analysis-mark">
              <span className="analysis-ring a1" />
              <span className="analysis-ring a2" />
              <div><Sparkles size={29} /></div>
            </div>
            <span className="eyebrow centered">本次通话已结束</span>
            <h1>正在整理你的训练报告</h1>
            <p className="analysis-lead">
              教练正在逐句核对你的表达，很快就好。
            </p>
            <div className="analysis-steps">
              {ANALYZING_STEPS.map((label, index) => (
                <div
                  className={classNames(
                    "analysis-step",
                    index <= analysisStep && "active",
                    index < analysisStep && "done",
                  )}
                  key={label}
                >
                  <span>
                    {index < analysisStep ? (
                      <Check size={17} />
                    ) : index === analysisStep ? (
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
              报告会保留在“训练记录”里，方便下次对照复盘
            </div>
          </div>
        </main>
      )}

      {phase === "report" && report && (
        <ReportView
          report={report!}
          duration={session?.duration_seconds || elapsed}
          turns={turns}
          onRestart={resetToHome}
          onHistory={openHistory}
        />
      )}

      {historyOpen && (
        <div className="drawer-backdrop" onMouseDown={() => setHistoryOpen(false)}>
          <aside
            className="history-drawer"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="drawer-head">
              <div>
                <span>个人成长</span>
                <h2>训练记录</h2>
              </div>
              <button onClick={() => setHistoryOpen(false)} aria-label="关闭训练记录">
                <X size={21} />
              </button>
            </div>
            {historyLoading ? (
              <div className="history-empty">
                <LoaderCircle className="spin" size={25} />
                <p>正在读取训练记录…</p>
              </div>
            ) : history.length === 0 ? (
              <div className="history-empty">
                <span><BarChart3 size={27} /></span>
                <h3>还没有训练报告</h3>
                <p>完成第一次模拟外呼后，成长记录会出现在这里。</p>
                <button onClick={() => setHistoryOpen(false)}>开始第一次训练</button>
              </div>
            ) : (
              <div className="history-list">
                {history.map((item) => (
                  <button
                    key={item.id}
                    className="history-row"
                    onClick={() => void openHistoryReport(item.id)}
                    disabled={item.status === "analyzing"}
                  >
                    <span
                      className={classNames(
                        "history-score",
                        item.score !== null && item.score >= 75 && "good",
                      )}
                    >
                      {item.status === "analyzing" ? "…" : item.score ?? "—"}
                    </span>
                    <span className="history-main">
                      <strong>林女士 · 水渍水印专项</strong>
                      <small>
                        {formatDate(item.ended_at || item.created_at)} ·{" "}
                        {formatDuration(item.duration_seconds)}
                      </small>
                    </span>
                    <span className="history-grade">
                      {item.grade || (item.status === "analyzing" ? "分析中" : "已完成")}
                    </span>
                    <ChevronRight size={18} />
                  </button>
                ))}
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}

function ReportView({
  report,
  duration,
  turns,
  onRestart,
  onHistory,
}: {
  report: Report;
  duration: number;
  turns: Turn[];
  onRestart: () => void;
  onHistory: () => void;
}) {
  const scoreStyle = {
    "--score": `${Math.max(0, Math.min(100, report.call_quality_score)) * 3.6}deg`,
  } as CSSProperties;

  return (
    <main className="report-page">
      <div className="report-top">
        <button className="text-button" onClick={onRestart}>
          <ArrowLeft size={18} />
          返回训练首页
        </button>
        <span className="report-date">林女士 · 水渍水印专项 · {formatDuration(duration)}</span>
      </div>

      {report.error && (
        <div className="error-banner report-error">
          <span>{report.summary}</span>
          <button onClick={() => window.location.reload()}>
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
            <span><Sparkles size={19} /></span>
            <div>
              <small>继续保持</small>
              <h3>这通电话里的亮点</h3>
            </div>
          </div>
          {report.strengths.length ? (
            <ul>
              {report.strengths.map((item) => (
                <li key={item}><Check size={16} />{item}</li>
              ))}
            </ul>
          ) : (
            <p className="muted-copy">完成完整问诊和验证后，这里会列出带证据的亮点。</p>
          )}
        </article>
        <article className="coach-card improvement-card">
          <div className="coach-card-head">
            <span><RotateCcw size={19} /></span>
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
                  <p key={item}><span />{item}</p>
                ))}
              </article>
            )}
            {report.violations.length > 0 && (
              <article className="violation">
                <h3>合规与高风险提醒</h3>
                {report.violations.map((item) => (
                  <p key={item}><span />{item}</p>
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
            <span><MessageCircleMore size={18} />查看本次完整对话</span>
            <small>{turns.length} 句 · 点击展开</small>
          </summary>
          <div>
            {turns.map((turn) => (
              <p key={turn.id} className={turn.role}>
                <strong>{turn.role === "employee" ? "工程师" : "顾客"}</strong>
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
        <button className="primary-action" onClick={onRestart}>
          <RotateCcw size={18} />
          再练一次
        </button>
      </div>
    </main>
  );
}

export default App;
