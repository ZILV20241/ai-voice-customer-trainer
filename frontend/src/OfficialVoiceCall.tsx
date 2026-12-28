import {
  BotAudioControl,
  Button,
  ControlBar,
  ControlBarDivider,
  Conversation,
  Panel,
  PanelContent,
  PanelHeader,
  PanelTitle,
  PipecatAppBase,
  TranscriptOverlay,
  UserAudioControl,
  VoiceVisualizer,
  usePipecatConnectionState,
} from "@pipecat-ai/voice-ui-kit";
import type { PipecatClient, TransportState } from "@pipecat-ai/client-js";
import { Headphones, Mic, PhoneOff, Radio, Volume2 } from "lucide-react";
import { useCallback, useMemo, useRef } from "react";

type VoiceProfile = {
  id: string;
  label: string;
  gender: string;
  description: string;
};

type Props = {
  sessionId: string;
  customerName: string;
  scenarioTitle?: string;
  voice: VoiceProfile;
  elapsed: string;
  statusText: string;
  onConnected: () => void;
  onEnded: () => void;
  onError: (message: string) => void;
};

const PUBLIC_ICE_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun.cloudflare.com:3478" },
  { urls: "stun:stun.miwifi.com:3478" },
  { urls: "stun:stun.qq.com:3478" },
  { urls: "stun:stun.chat.bilibili.com:3478" },
];

function ConnectedCall({
  customerName,
  scenarioTitle,
  voice,
  elapsed,
  statusText,
  handleDisconnect,
  error,
  onEnded,
}: Omit<Props, "sessionId" | "scenarioTitle" | "onConnected" | "onError"> & {
  scenarioTitle: string;
  handleDisconnect?: () => void | Promise<void>;
  error?: string | null;
}) {
  const connection = usePipecatConnectionState();

  const hangUp = async () => {
    try {
      await handleDisconnect?.();
    } finally {
      onEnded();
    }
  };

  return (
    <main className="vc-page">
      <header className="vc-header">
        <div className="vc-brand">
          <span className="wb-brand-mark">
            <span />
            <span />
            <span />
          </span>
          <div>
            <strong>石头售后 AI 对练</strong>
            <small>实时语音训练通话</small>
          </div>
        </div>
        <div className="vc-header-meta">
          <span className="vc-scenario-chip">{scenarioTitle}</span>
          <span className={`vc-status ${connection.isConnected ? "online" : ""}`}>
            <Radio size={13} />
            {connection.isConnected ? "通话中" : "正在接通"}
          </span>
          <strong className="vc-timer">{elapsed}</strong>
        </div>
      </header>

      {error && <div className="vc-error">{error}</div>}

      <div className="vc-workspace">
        <section className="vc-stage">
          <div className="vc-persona">
            <span className="vc-avatar">{customerName.slice(0, 1)}</span>
            <div>
              <small>
                AI 顾客 · {customerName} · {voice.label}
              </small>
              <h1>{statusText}</h1>
              <p>直接说话即可，顾客说完后自然接话，无需重复点击麦克风。</p>
            </div>
          </div>

          <div className="vc-visualizer">
            <span className="vc-wave-halo" />
            <VoiceVisualizer
              participantType="bot"
              barColor="#161616"
              peakLineColor="#ea0029"
              backgroundColor="transparent"
              barCount={44}
              barWidth={5}
              barGap={7}
              barMaxHeight={142}
              barOrigin="center"
              barLineCap="round"
            />
          </div>

          <div className="vc-live-caption">
            <TranscriptOverlay
              participant="remote"
              size="lg"
              fadeInDuration={220}
              fadeOutDuration={900}
            />
          </div>

          <div className="vc-continuous-hint">
            <Mic size={17} />
            <span>麦克风持续在线，无需按住说话</span>
            <i />
            <Headphones size={17} />
            <span>建议佩戴耳机</span>
          </div>
        </section>

        <Panel className="vc-transcript">
          <PanelHeader>
            <PanelTitle>实时对话</PanelTitle>
            <span>仅本次训练可见</span>
          </PanelHeader>
          <PanelContent>
            <Conversation
              assistantLabel={`${customerName} · AI 顾客`}
              clientLabel="你 · 售后工程师"
              systemLabel="训练系统"
              textRenderMode="captions"
              noTextInput
            />
          </PanelContent>
        </Panel>
      </div>

      <ControlBar className="vc-controls">
        <UserAudioControl />
        <ControlBarDivider />
        <BotAudioControl />
        <ControlBarDivider />
        <span className="vc-audio-hint">
          <Volume2 size={16} />
          顾客声音
        </span>
        <Button
          className="vc-hangup"
          variant="destructive"
          onClick={() => void hangUp()}
        >
          <PhoneOff size={18} />
          结束并查看报告
        </Button>
      </ControlBar>
    </main>
  );
}

export default function OfficialVoiceCall({
  sessionId,
  customerName,
  scenarioTitle = "AI 顾客模拟外呼",
  voice,
  elapsed,
  statusText,
  onConnected,
  onEnded,
  onError,
}: Props) {
  const connectedRef = useRef(false);
  const finishedRef = useRef(false);

  const configureClient = useCallback(
    (client: PipecatClient) => {
      client.on("transportStateChanged", (state: TransportState) => {
        if (state === "ready" || state === "connected") {
          if (!connectedRef.current) {
            connectedRef.current = true;
            onConnected();
          }
        } else if (state === "disconnected") {
          if (connectedRef.current && !finishedRef.current) {
            finishedRef.current = true;
            onEnded();
          }
        } else if (state === "error") {
          onError("语音连接失败，请检查麦克风后重新开始。");
        }
      });
    },
    [onConnected, onEnded, onError],
  );

  const endpoint = `${window.location.origin}/api/pipecat/offer?session_id=${encodeURIComponent(sessionId)}`;
  const connectParams = useMemo(
    () => ({
      connection_url: endpoint,
      iceConfig: { iceServers: PUBLIC_ICE_SERVERS },
    }),
    [endpoint],
  );
  const clientOptions = useMemo(
    () => ({ enableCam: false, enableMic: true }),
    [],
  );
  const themeOptions = useMemo(
    () => ({ defaultTheme: "light", disableStorage: true }),
    [],
  );

  return (
    <main className="vc-app">
      <PipecatAppBase
        transportType="smallwebrtc"
        connectOnMount
        initDevicesOnMount
        connectParams={connectParams}
        clientOptions={clientOptions}
        themeProps={themeOptions}
        onClient={configureClient}
      >
        {({ client, error, handleDisconnect }) =>
          client ? (
            <ConnectedCall
              customerName={customerName}
              scenarioTitle={scenarioTitle}
              voice={voice}
              elapsed={elapsed}
              statusText={statusText}
              handleDisconnect={handleDisconnect}
              error={error}
              onEnded={() => {
                if (!finishedRef.current) {
                  finishedRef.current = true;
                  onEnded();
                }
              }}
            />
          ) : (
            <div className="vc-loading">
              <span className="vc-loading-mark">
                <Mic size={24} />
              </span>
              <strong>正在接通 AI 顾客</strong>
              <span>请允许使用麦克风，马上开始训练。</span>
            </div>
          )
        }
      </PipecatAppBase>
    </main>
  );
}
