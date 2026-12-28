import type { PipecatClient, TransportState } from "@pipecat-ai/client-js";
import {
  Badge,
  Button as RadixButton,
  Dialog,
  Flex,
  Heading,
  Progress,
  Strong,
  Text,
  Theme,
} from "@radix-ui/themes";
import { ConsoleTemplate, PipecatLogo } from "@pipecat-ai/voice-ui-kit";
import { CheckCircle2, PhoneOff, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type Dimension = { score: number; max: number; reason: string };
type Report = {
  call_quality_score: number;
  grade: string;
  summary: string;
  dimensions: Record<string, Dimension>;
  strengths: string[];
  missing_actions: string[];
  next_practice: string[];
};

const TRANSLATIONS: Record<string, string> = {
  Connect: "开始模拟外呼",
  Disconnect: "结束并查看报告",
  "Bot audio": "顾客声音",
  "Bot Audio": "顾客声音",
  Conversation: "实时对话",
  CONVERSATION: "实时对话",
  Karaoke: "逐字字幕",
  "No audio": "等待顾客声音",
  "Connecting...": "正在接通…",
  "Initializing...": "正在初始化…",
  "Disconnecting...": "正在结束…",
  "BOT AUDIO": "顾客声音",
  Client: "连接",
  Agent: "AI 顾客",
  READY: "已就绪",
  "Type message...": "输入文字…",
  Events: "通话事件",
  Metrics: "训练指标",
};

function readSessionCookie() {
  const match = document.cookie.match(
    /(?:^|;\s*)stone_trainer_session=([^;]+)/,
  );
  return match ? decodeURIComponent(match[1]) : null;
}

async function requestJson(path: string, init?: RequestInit) {
  const response = await fetch(path, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
  });
  if (!response.ok) throw new Error("请求失败");
  return response.json();
}

export default function OfficialConsoleApp() {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const connectedAtRef = useRef(0);
  const connectedRef = useRef(false);
  const finishingRef = useRef(false);
  const autoStartedRef = useRef(false);
  const [report, setReport] = useState<Report | null>(null);
  const [analyzing, setAnalyzing] = useState(false);

  // ConnectButton 是官方组件的英文默认文案，只在 DOM 层替换文字，不修改组件结构。
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const translate = () => {
      const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode();
      while (node) {
        const key = node.textContent?.trim() || "";
        if (TRANSLATIONS[key]) node.textContent = TRANSLATIONS[key];
        node = walker.nextNode();
      }
      // 员工训练不需要开发者事件日志，保留上游组件结构但隐藏该面板。
      host
        .querySelectorAll<HTMLElement>('[data-slot="panel-title"]')
        .forEach((title) => {
          if (["Events", "通话事件"].includes(title.textContent?.trim() || "")) {
            const panel = title.closest<HTMLElement>(
              '[data-slot="resizable-panel"]',
            );
            if (panel) panel.style.display = "none";
            const handle = panel?.nextElementSibling as HTMLElement | null;
            if (handle?.getAttribute("data-slot")?.includes("resizable-handle")) {
              handle.style.display = "none";
            }
          }
        });
    };
    translate();
    const observer = new MutationObserver(translate);
    observer.observe(host, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, []);

  const finishCall = useCallback(async () => {
    if (finishingRef.current) return;
    finishingRef.current = true;
    const id = readSessionCookie();
    if (!id) return;
    const duration = Math.max(
      0,
      Math.floor((Date.now() - connectedAtRef.current) / 1000),
    );
    setAnalyzing(true);
    try {
      await requestJson(`/api/sessions/${id}/finish`, {
        method: "POST",
        body: JSON.stringify({ duration_seconds: duration }),
      });
      for (let attempt = 0; attempt < 90; attempt++) {
        await new Promise((resolve) => window.setTimeout(resolve, 1000));
        const session = await requestJson(`/api/sessions/${id}`);
        if (session.status === "completed" && session.report) {
          setReport(session.report);
          setAnalyzing(false);
          return;
        }
      }
    } finally {
      setAnalyzing(false);
    }
  }, []);

  const configureClient = useCallback(
    (client: PipecatClient) => {
      client.on("transportStateChanged", (state: TransportState) => {
        if (state === "ready" || state === "connected") {
          if (!connectedRef.current) {
            connectedRef.current = true;
            connectedAtRef.current = Date.now();
          }
        } else if (state === "disconnected" && connectedRef.current) {
          connectedRef.current = false;
          void finishCall();
        }
      });
      if (!autoStartedRef.current) {
        autoStartedRef.current = true;
        let attempts = 0;
        const tryConnect = () => {
          if (["initialized", "disconnected"].includes(client.state)) {
            void client.connect({
              connection_url: `${window.location.origin}/api/pipecat/offer?voice=female-natural`,
            });
            return;
          }
          attempts += 1;
          if (attempts < 30) window.setTimeout(tryConnect, 250);
        };
        window.setTimeout(tryConnect, 650);
      }
    },
    [finishCall],
  );

  const connectParams = useMemo(
    () => ({
      connection_url: `${window.location.origin}/api/pipecat/offer?voice=female-natural`,
    }),
    [],
  );
  const clientOptions = useMemo(
    () => ({ enableCam: false, enableMic: true }),
    [],
  );

  return (
    <div className="official-console-page" ref={hostRef}>
      <ConsoleTemplate
        transportType="smallwebrtc"
        connectParams={connectParams}
        clientOptions={clientOptions}
        initDevicesOnMount
        onClient={configureClient}
        theme="dark"
        titleText="石头售后 AI 对练 · Pipecat 官方开源语音控制台"
        assistantLabelText="AI 顾客 · 林女士"
        userLabelText="你 · 售后工程师"
        systemLabelText="训练系统"
        logoComponent={
          <div className="console-brand">
            <PipecatLogo />
            <span>石头售后</span>
          </div>
        }
        noBotVideo
        noUserVideo
        noScreenControl
        noDTMF
        noTextInput
        noMetrics
        noSessionInfo
        noStatusInfo
        noThemeSwitch
        collapseMediaPanel
        collapseInfoPanel
      />

      {analyzing && (
        <div className="console-analyzing">
          <span className="console-spinner" />
          <Strong>正在生成训练报告…</Strong>
        </div>
      )}

      <Theme accentColor="tomato" grayColor="sand" radius="large" scaling="100%">
        <Dialog.Root open={Boolean(report)}>
          <Dialog.Content maxWidth="680px" className="console-report-dialog">
            <Dialog.Title>
              <Flex align="center" gap="2">
                <CheckCircle2 size={20} />
                本次训练报告
              </Flex>
            </Dialog.Title>
            {report && (
              <>
                <Flex align="end" gap="3" mt="4">
                  <Heading size="9">{report.call_quality_score}</Heading>
                  <Badge size="2" color="tomato" variant="soft">
                    {report.grade}
                  </Badge>
                </Flex>
                <Progress
                  value={report.call_quality_score}
                  color="tomato"
                  size="3"
                  mt="3"
                />
                <Text as="p" size="3" color="gray" mt="4">
                  {report.summary}
                </Text>
                <div className="console-report-dimensions">
                  {Object.entries(report.dimensions).map(([key, item]) => (
                    <div key={key}>
                      <Flex justify="between">
                        <Strong>{key}</Strong>
                        <Text>{item.score} / {item.max}</Text>
                      </Flex>
                      <Progress
                        value={(item.score / item.max) * 100}
                        color="tomato"
                        size="1"
                        mt="2"
                      />
                    </div>
                  ))}
                </div>
                <Flex gap="2" mt="5" wrap="wrap">
                  {report.next_practice.slice(0, 3).map((item) => (
                    <Badge key={item} color="gray" variant="soft">
                      {item}
                    </Badge>
                  ))}
                </Flex>
                <Flex justify="end" mt="6">
                  <RadixButton onClick={() => window.location.reload()}>
                    <RotateCcw size={15} />
                    再练一次
                  </RadixButton>
                </Flex>
              </>
            )}
          </Dialog.Content>
        </Dialog.Root>
      </Theme>
    </div>
  );
}
