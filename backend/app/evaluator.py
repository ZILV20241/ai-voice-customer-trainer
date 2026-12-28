from __future__ import annotations

import asyncio
import json
import re
from typing import Any

from loguru import logger
from openai import AsyncOpenAI

from .config import Settings
from .database import Database
from .prompts import EVALUATION_PROMPT
from .scenarios import role_scenario


DIMENSION_LIMITS = {
    "information": 25,
    "diagnosis": 15,
    "solution": 30,
    "empathy": 10,
    "compliance": 10,
    "closure": 10,
}

ACTION_CUE = re.compile(
    r"建议|可以先|请您先|你先|您可以|您可以先|暂时|暂停|停用|停止添加|关闭自动|"
    r"调小|降低水量|减少水量|小水量|清理|清洗|开启烘干|延长烘干|等待|等.{0,6}干|"
    r"风干|更换拖布|换一块|先扫后拖|清扫|精细擦|慢拖|再拖|对比|称重|验证|"
    r"升级|视频客服|人工跟进|联系售后|寄回|停机|断电|远离|停止|停下|检修|不要再|请勿|避免|暂停使用|转人工"
)
VERIFY_CUE = re.compile(
    r"风干|干纸巾|纸巾|对比|观察|验证|称重|分钟后|看.{0,8}(?:效果|印记|水渍|情况)|"
    r"试.{0,10}(?:看|观察)|有没有改善|是否改善|还出现"
)
CLOSURE_CUE = re.compile(
    r"(?:您|你).{0,12}(?:愿意|方便|可以吗|试一下|先试|操作一下|观察一下|执行|告诉我|联系我)|"
    r"(?:没改善|不改善|仍有|还是有|依旧).{0,18}(?:联系|反馈|视频客服|人工|工程师)|"
    r"再联系|视频客服|人工跟进|完成后再告诉我"
)


def normalize_report(data: dict[str, Any]) -> dict[str, Any]:
    dimensions: dict[str, dict[str, Any]] = {}
    for key, maximum in DIMENSION_LIMITS.items():
        raw = data.get("dimensions", {}).get(key, {})
        try:
            score = int(round(float(raw.get("score", 0))))
        except (TypeError, ValueError):
            score = 0
        dimensions[key] = {
            "score": max(0, min(maximum, score)),
            "max": maximum,
            "reason": str(raw.get("reason", "本维度缺少可核实的通话证据。")).strip(),
        }

    total = sum(item["score"] for item in dimensions.values())
    if total >= 90:
        grade = "优秀"
    elif total >= 75:
        grade = "合格"
    elif total >= 60:
        grade = "待加强"
    else:
        grade = "不合格"

    def as_list(key: str, fallback: list[str] | None = None) -> list[str]:
        value = data.get(key, [])
        if not isinstance(value, list):
            return fallback or []
        return [str(item).strip() for item in value if str(item).strip()]

    evidence: list[dict[str, str]] = []
    raw_evidence = data.get("evidence", [])
    if isinstance(raw_evidence, list):
        for item in raw_evidence[:8]:
            if isinstance(item, dict) and item.get("quote"):
                evidence.append(
                    {
                        "quote": str(item.get("quote", "")).strip(),
                        "judgement": str(item.get("judgement", "")).strip(),
                    }
                )

    next_practice = as_list("next_practice")
    if not next_practice:
        next_practice = ["确认现象和已尝试的办法", "判断风险并说明下一步", "约定验证方法和复联路径"]

    return {
        "call_quality_score": total,
        "grade": grade,
        "dimensions": dimensions,
        "tags": as_list("tags"),
        "summary": str(data.get("summary", "本次通话已完成分析。")).strip(),
        "strengths": as_list("strengths"),
        "critical_errors": as_list("critical_errors"),
        "missing_actions": as_list("missing_actions"),
        "violations": as_list("violations"),
        "evidence": evidence,
        "next_practice": next_practice[:3],
    }


def apply_observable_caps(
    data: dict[str, Any], employee_text: str
) -> dict[str, Any]:
    """在模型评分后再做一次可观察证据约束，避免把顾客的话算成工程师表现。"""
    dimensions = data.setdefault("dimensions", {})

    def set_cap(key: str, cap: int, reason: str | None = None) -> None:
        item = dimensions.setdefault(key, {"score": 0, "reason": ""})
        try:
            current = int(round(float(item.get("score", 0))))
        except (TypeError, ValueError):
            current = 0
        if current > cap:
            item["score"] = cap
            if reason:
                item["reason"] = reason

    if not ACTION_CUE.search(employee_text):
        set_cap(
            "solution",
            0,
            "通话中尚未听到工程师给出处理动作，不能因顾客提供信息而给解决方案分。",
        )
    elif not VERIFY_CUE.search(employee_text):
        set_cap(
            "solution",
            18,
            "已有处理动作，但尚未说明顾客如何验证效果，解决方案最多得 18 分。",
        )

    if not CLOSURE_CUE.search(employee_text):
        set_cap(
            "closure",
            1,
            "尚未复述下一步、确认顾客能否执行，或说明不改善时如何继续联系。",
        )

    # 顾客的内容不属于工程师的合规表现；合规分仍保留模型依据，但绝不超出满分。
    for key, maximum in DIMENSION_LIMITS.items():
        item = dimensions.setdefault(key, {"score": 0, "reason": ""})
        try:
            item["score"] = max(0, min(maximum, int(round(float(item["score"])))))
        except (KeyError, TypeError, ValueError):
            item["score"] = 0
    return data


class ReportEvaluator:
    def __init__(self, db: Database, config: Settings):
        self.db = db
        self.config = config
        self._client = AsyncOpenAI(
            api_key=config.deepseek_api_key or "not-configured",
            base_url=config.deepseek_base_url,
            timeout=90,
            max_retries=2,
        )

    async def evaluate(self, session_id: str) -> None:
        session = self.db.get_session(session_id)
        if not session:
            return
        turns = session["turns"]
        if len([turn for turn in turns if turn["role"] == "employee"]) == 0:
            report = self._empty_call_report()
            report.update(unscored=True, grade="未计分")
            self.db.complete_report(session_id, report)
            return

        scenario = role_scenario(session["scenario_id"], session.get("variant"), session["voice_id"])
        transcript = "\n".join(
            f"{'工程师' if turn['role'] == 'employee' else '顾客'}：{turn['text']}"
            for turn in turns
        )
        employee_text = "\n".join(
            turn["text"] for turn in turns if turn["role"] == "employee"
        )
        user_prompt = (
            f"训练场景：{scenario['title']}（{scenario['device']}）\n"
            f"顾客：{scenario['customer_name']}\n"
            f"本场景专项标准：{scenario['evaluation_brief']}\n"
            "请依据售后通用流程和本场景专项标准评分，不要强行套用无关场景的答案。\n"
            "请严格依据以下完整通话记录评分，只返回 JSON：\n\n"
            + transcript
        )

        if session["mode"] == "focus":
            user_prompt += "\n本次为专项短练。仅就追问、已有资料核实和风险识别提供反馈，不要求完成整通电话。"
        if not self.config.deepseek_api_key:
            report = self._error_report("服务端尚未配置评分模型，请联系管理员。")
            self.db.complete_report(session_id, report)
            return

        try:
            response = await self._client.chat.completions.create(
                model=self.config.deepseek_model,
                messages=[
                    {"role": "system", "content": EVALUATION_PROMPT},
                    {"role": "user", "content": user_prompt},
                ],
                temperature=0.1,
                max_tokens=1800,
                response_format={"type": "json_object"},
            )
            content = response.choices[0].message.content or "{}"
            content = re.sub(r"^```(?:json)?\s*|\s*```$", "", content.strip())
            parsed = json.loads(content)
            dimensions = parsed.get("dimensions", {})
            if not all(isinstance(dimensions.get(k), dict) and
                       type(dimensions[k].get("score")) in (int, float) for k in DIMENSION_LIMITS):
                raise ValueError("Incomplete evaluation")
            parsed = apply_observable_caps(parsed, employee_text)
            report = normalize_report(parsed)
            report["rewrite"] = str(parsed.get("rewrite") or "")[:200]
            report["evidence"] = [e for e in report["evidence"] if e["quote"].strip("“”") in employee_text]
            if session["mode"] == "focus":
                report.update(unscored=True, grade="专项反馈")
        except Exception:
            logger.exception("生成训练报告失败")
            report = self._error_report("本次报告暂时没有生成成功，可以点击“重新生成报告”。")
        self.db.complete_report(session_id, report)

    @staticmethod
    def _empty_call_report() -> dict[str, Any]:
        return normalize_report(
            {
                "dimensions": {
                    key: {"score": 0, "reason": "尚未收集到工程师的有效通话内容。"}
                    for key in DIMENSION_LIMITS
                },
                "summary": "这次通话还没有形成工程师发言，先开始一次真正的对练吧。",
                "tags": ["未形成有效通话"],
                "strengths": [],
                "critical_errors": [],
                "missing_actions": ["完整了解顾客问题并给出可执行的验证步骤"],
                "violations": [],
                "evidence": [],
                "next_practice": [
                    "先问候并确认顾客身份",
                    "询问发生问题的地面与具体现象",
                    "给出一个低风险、可验证的处理动作",
                ],
            }
        )

    @staticmethod
    def _error_report(message: str) -> dict[str, Any]:
        report = normalize_report(
            {
                "dimensions": {
                    key: {"score": 0, "reason": "报告生成服务未能完成分析。"}
                    for key in DIMENSION_LIMITS
                },
                "summary": message,
                "tags": ["报告待重新生成"],
            }
        )
        report["error"] = True
        return report
