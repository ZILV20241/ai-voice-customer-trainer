import {
  Avatar,
  Badge,
  Box,
  Button,
  Card,
  Container,
  Flex,
  Grid,
  Heading,
  Separator,
  Strong,
  Text,
} from "@radix-ui/themes";
import {
  BarChart3,
  Check,
  ChevronRight,
  Clock3,
  Headphones,
  History,
  MessageCircleMore,
  Mic,
  Phone,
  ShieldCheck,
  Sparkles,
  UserRound,
  Volume2,
  AudioWaveform,
} from "lucide-react";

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
  suggested_time_seconds: number;
};

type VoiceProfile = {
  id: string;
  label: string;
  gender: string;
  persona_name: string;
  description: string;
};

type Props = {
  scenario: Scenario;
  voices: VoiceProfile[];
  selectedVoice: VoiceProfile;
  stats: { total: number; average: number | null; best: number | null };
  customerName: string;
  error: string;
  onDismissError: () => void;
  onSelectVoice: (id: string) => void;
  onStart: () => void;
  onHistory: () => void;
};

export default function RadixHomePage({
  scenario,
  voices,
  selectedVoice,
  stats,
  customerName,
  error,
  onDismissError,
  onSelectVoice,
  onStart,
  onHistory,
}: Props) {
  return (
    <main className="os-home">
      <Container size="4" px="5">
        <section className="os-hero">
          <Box className="os-hero-copy">
            <Badge color="tomato" variant="soft" radius="full" size="2">
              <Sparkles size={13} />
              石头售后 · 工程师训练中心
            </Badge>
            <Heading as="h1" size={{ initial: "8", md: "9" }} weight="bold">
              让每一通售后电话，
              <br />
              都更专业、更有温度。
            </Heading>
            <Text as="p" size="4" color="gray">
              AI 扮演真实顾客，你扮演售后工程师。像打电话一样连续沟通，挂断后立即获得有原话依据的训练报告。
            </Text>
            <Flex gap="3" mt="6" wrap="wrap">
              <Badge size="2" variant="surface" color="gray" radius="full">
                <ShieldCheck size={14} />
                仅局域网内部使用
              </Badge>
              <Badge size="2" variant="surface" color="gray" radius="full">
                <Phone size={14} />
                连续语音通话
              </Badge>
              <Badge size="2" variant="surface" color="gray" radius="full">
                <MessageCircleMore size={14} />
                全中文实时字幕
              </Badge>
            </Flex>
          </Box>

          <Grid columns="3" gap="3" className="os-stat-grid">
            <Card className="os-stat-card">
              <Text size="1" color="gray">已完成训练</Text>
              <Heading size="7">{stats.total}</Heading>
              <Text size="1" color="gray">次模拟外呼</Text>
            </Card>
            <Card className="os-stat-card">
              <Text size="1" color="gray">平均得分</Text>
              <Heading size="7">{stats.average ?? "—"}</Heading>
              <Text size="1" color="gray">六维综合评分</Text>
            </Card>
            <Card className="os-stat-card">
              <Text size="1" color="gray">最高得分</Text>
              <Heading size="7">{stats.best ?? "—"}</Heading>
              <Text size="1" color="gray">个人最佳表现</Text>
            </Card>
          </Grid>
        </section>

        {error && (
          <Card className="os-error-card" role="alert">
            <Text color="red">{error}</Text>
            <Button variant="ghost" color="red" size="1" onClick={onDismissError}>
              关闭
            </Button>
          </Card>
        )}

        <Grid
          columns={{ initial: "1", lg: "minmax(0, 1.45fr) minmax(360px, 0.75fr)" }}
          gap="5"
          className="os-practice-grid"
        >
          <Card size="3" className="os-scenario-card">
            <Flex justify="between" align="center" gap="3">
              <Badge color="tomato" variant="soft" radius="full" size="2">
                <Sparkles size={13} />
                今日推荐场景
              </Badge>
              <Flex gap="2">
                <Badge color="gray" variant="soft">{scenario.difficulty}</Badge>
                <Badge color="gray" variant="soft">{scenario.duration}</Badge>
              </Flex>
            </Flex>

            <Flex align="center" gap="4" mt="6">
              <Avatar
                size="6"
                radius="large"
                fallback={scenario.customer_initial}
                color="grass"
                className="os-customer-avatar"
              />
              <Box>
                <Text size="2" color="gray">
                  {customerName} · {scenario.device}
                </Text>
                <Heading as="h2" size="7" mt="1">
                  {scenario.title}
                </Heading>
              </Box>
            </Flex>

            <Text as="p" size="3" color="gray" mt="5" className="os-scenario-desc">
              {scenario.description}
            </Text>

            <Flex gap="2" mt="5" wrap="wrap">
              {scenario.tags.map((tag) => (
                <Badge key={tag} variant="outline" color="gray" size="2">
                  {tag}
                </Badge>
              ))}
            </Flex>

            <Separator size="4" my="6" />

            <Flex align="center" justify="between" gap="4" className="os-role-row">
              <Flex align="center" gap="3">
                <Box className="os-role-icon role-employee">
                  <Headphones size={20} />
                </Box>
                <Box>
                  <Text size="1" color="gray">你的身份</Text>
                  <Strong className="os-role-name">{scenario.your_role}</Strong>
                </Box>
              </Flex>
              <Box className="os-role-line">
                <span />
                <MessageCircleMore size={17} />
                <span />
              </Box>
              <Flex align="center" gap="3">
                <Box className="os-role-icon role-customer">
                  <UserRound size={20} />
                </Box>
                <Box>
                  <Text size="1" color="gray">AI 扮演</Text>
                  <Strong className="os-role-name">{customerName}</Strong>
                </Box>
              </Flex>
            </Flex>
          </Card>

          <Card size="3" className="os-call-card">
            <Box className="os-call-visual">
              <span className="os-call-ring ring-1" />
              <span className="os-call-ring ring-2" />
              <span className="os-call-ring ring-3" />
              <Box className="os-call-orb">
                <AudioWaveform size={34} />
              </Box>
            </Box>

            <Box className="os-call-copy">
              <Badge color="lime" variant="soft" radius="full">
                <span className="os-online-dot" />
                顾客角色已就绪
              </Badge>
              <Heading as="h2" size="6" mt="3">
                选择声音，直接开始外呼
              </Heading>
              <Text as="p" size="2">
                麦克风持续在线。顾客说完后直接接话，不需要反复点击。
              </Text>
            </Box>

            <Box className="os-voice-picker">
              <Flex justify="between" align="center" mb="2">
                <Text size="1" weight="medium">顾客声音</Text>
                <Text size="1">{selectedVoice.description}</Text>
              </Flex>
              <Grid columns="2" gap="2">
                {voices.map((voice) => {
                  const selected = voice.id === selectedVoice.id;
                  return (
                    <Button
                      key={voice.id}
                      type="button"
                      color={selected ? "lime" : "gray"}
                      variant={selected ? "solid" : "soft"}
                      highContrast={selected}
                      radius="large"
                      className="os-voice-button"
                      onClick={() => onSelectVoice(voice.id)}
                    >
                      <span className="os-voice-gender">{voice.gender}</span>
                      {voice.label}
                      {selected && <Check size={14} />}
                    </Button>
                  );
                })}
              </Grid>
            </Box>

            <Button
              size="4"
              color="tomato"
              variant="solid"
              radius="large"
              className="os-start-button"
              onClick={onStart}
            >
              <Phone size={20} fill="currentColor" />
              <span>
                <Strong>开始模拟外呼</Strong>
                <small>AI 顾客已在线</small>
              </span>
              <ChevronRight size={20} />
            </Button>

            <Flex align="center" justify="center" gap="2" mt="3" className="os-call-note">
              <Volume2 size={14} />
              <Text size="1">建议佩戴耳机 · 环境声不会截断 AI 回答</Text>
            </Flex>
          </Card>
        </Grid>

        <section className="os-how">
          <Flex justify="between" align="end" gap="4" mb="4" wrap="wrap">
            <Box>
              <Text size="1" weight="bold" color="tomato">只需要三步</Text>
              <Heading as="h2" size="6" mt="1">
                像真实外呼一样完成训练
              </Heading>
            </Box>
            <Button variant="soft" color="gray" radius="large" onClick={onHistory}>
              <History size={16} />
              查看训练记录
            </Button>
          </Flex>

          <Grid columns={{ initial: "1", md: "3" }} gap="4">
            {[
              {
                n: "01",
                icon: <Phone size={21} />,
                title: "拨打顾客",
                text: "AI 顾客先说出问题和担忧，你以工程师身份接待。",
              },
              {
                n: "02",
                icon: <Mic size={21} />,
                title: "连续询问",
                text: "顾客说完直接追问地面、清洁液、出水量和拖布状态。",
              },
              {
                n: "03",
                icon: <BarChart3 size={21} />,
                title: "查看报告",
                text: "自动生成六维评分、原话证据和下一次练习重点。",
              },
            ].map((step) => (
              <Card key={step.n} className="os-step-card">
                <Flex justify="between" align="start">
                  <Box className="os-step-icon">{step.icon}</Box>
                  <Text className="os-step-number">{step.n}</Text>
                </Flex>
                <Heading as="h3" size="3" mt="5">{step.title}</Heading>
                <Text as="p" size="2" color="gray" mt="2">{step.text}</Text>
              </Card>
            ))}
          </Grid>
        </section>
      </Container>
    </main>
  );
}
