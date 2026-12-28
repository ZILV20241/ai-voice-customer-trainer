from __future__ import annotations

import asyncio
import secrets
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Literal
from .field_cases import SOURCES, attach_post

import httpx
from aiortc import RTCSessionDescription
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from loguru import logger
from pydantic import BaseModel
from pipecat.transports.smallwebrtc.request_handler import (
    IceCandidate,
    SmallWebRTCPatchRequest,
    SmallWebRTCRequest,
    SmallWebRTCRequestHandler,
)
from pipecat.transports.smallwebrtc.connection import SmallWebRTCConnection

from .config import settings
from .auth import (
    hash_password,
    token_digest,
    validate_new_password,
    verify_password,
)
from .database import Database
from .evaluator import ReportEvaluator
from .scenarios import (
    DEFAULT_SCENARIO_ID,
    SCENARIOS, session_scenario,
    VOICE_PROFILES,
    list_public_scenarios,
    public_scenario,
    voice_profile,
)
from .voice_pipeline import VoiceSessionManager


db = Database(settings.data_dir / "trainer.db")
evaluator = ReportEvaluator(db, settings)
voice_sessions = VoiceSessionManager(db, settings)

# Pipecat 1.19 returns the SDP answer immediately after setLocalDescription.
# On public networks that snapshot can omit STUN candidates, so wait briefly
# for ICE gathering and replace the answer with the complete local description.
_original_create_answer = SmallWebRTCConnection._create_answer


async def _create_answer_with_public_candidates(
    self: SmallWebRTCConnection, sdp: str, type: str
) -> None:
    await _original_create_answer(self, sdp, type)
    deadline = asyncio.get_running_loop().time() + 15
    candidates = []
    while True:
        candidates = []
        ice_transports = getattr(
            self._pc, "_RTCPeerConnection__iceTransports", []
        )
        for ice_transport in ice_transports:
            gatherer = getattr(ice_transport, "iceGatherer", None)
            if gatherer is not None:
                candidates.extend(gatherer.getLocalCandidates())
        has_public_candidate = any(
            candidate.type in {"srflx", "relay"} for candidate in candidates
        )
        if (
            has_public_candidate
            or asyncio.get_running_loop().time() >= deadline
        ):
            break
        await asyncio.sleep(0.2)
    logger.warning(
        "服务端 ICE 候选：{}",
        [(candidate.type, candidate.ip, candidate.port) for candidate in candidates],
    )
    if self._pc.localDescription is not None:
        local = self._pc.localDescription
        candidate_lines: list[str] = []
        seen_candidates: set[str] = set()
        for candidate in candidates:
            line = (
                f"a=candidate:{candidate.foundation} {candidate.component} "
                f"{candidate.protocol} {candidate.priority} "
                f"{candidate.ip} {candidate.port} typ {candidate.type}"
            )
            if candidate.relatedAddress:
                line += (
                    f" raddr {candidate.relatedAddress} "
                    f"rport {candidate.relatedPort}"
                )
            if line not in seen_candidates:
                seen_candidates.add(line)
                candidate_lines.append(line + "\r\n")
        sdp_with_candidates = local.sdp
        if candidate_lines:
            lines = "".join(candidate_lines)
            if "a=end-of-candidates\r\n" in sdp_with_candidates:
                sdp_with_candidates = sdp_with_candidates.replace(
                    "a=end-of-candidates\r\n",
                    lines + "a=end-of-candidates\r\n",
                    1,
                )
            else:
                sdp_with_candidates += lines
        self._answer = RTCSessionDescription(
            sdp=sdp_with_candidates, type=local.type
        )


SmallWebRTCConnection._create_answer = _create_answer_with_public_candidates

webrtc_handler = SmallWebRTCRequestHandler(
    ice_servers=[
        "stun:stun.l.google.com:19302",
        "stun:stun.cloudflare.com:3478",
        "stun:stun.miwifi.com:3478",
        "stun:stun.qq.com:3478",
        "stun:stun.chat.bilibili.com:3478",
    ]
)
background_tasks: set[asyncio.Task] = set()


def keep_task(task: asyncio.Task) -> None:
    background_tasks.add(task)
    task.add_done_callback(background_tasks.discard)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    import os
    # On fresh installs only, honor an explicitly configured initial password.
    if os.getenv("INITIAL_PASSWORD") and os.environ["INITIAL_PASSWORD"] != "ChangeMe123" and not db.list_employees(include_admin=True):
        from .account_seed import seed_accounts
        seed_accounts(db, None)
    logger.info("石头售后 AI 对练系统启动")
    yield
    await voice_sessions.shutdown()


app = FastAPI(title="石头售后 AI 对练", version="2.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class CreateSessionRequest(BaseModel):
    rotate: bool = True
    mode: Literal["guide", "focus", "practice", "exam"] = "practice"
    scenario_id: str = DEFAULT_SCENARIO_ID
    voice_id: str = "female-natural"
    employee_name: str = "训练员工"


class OfferRequest(BaseModel):
    sdp: str
    type: str
    session_id: str
    pc_id: str | None = None
    restart_pc: bool | None = None


class CandidateItem(BaseModel):
    candidate: str
    sdp_mid: str
    sdp_mline_index: int


class CandidatePatchRequest(BaseModel):
    pc_id: str
    candidates: list[CandidateItem]


class FinishRequest(BaseModel):
    duration_seconds: int = 0


AUTH_COOKIE = "stone_trainer_auth"
AUTH_MAX_AGE_DAYS = 30


class LoginRequest(BaseModel):
    username: str
    password: str


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str


def public_employee(employee: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": employee["id"],
        "username": employee["username"],
        "display_name": employee["display_name"],
        "role": employee["role"],
        "must_change_password": bool(employee["must_change_password"]),
    }


def current_employee(request: Request) -> dict[str, Any]:
    token = request.cookies.get(AUTH_COOKIE, "")
    if not token:
        raise HTTPException(status_code=401, detail="请先登录训练账号")
    employee = db.get_auth_employee(token_digest(token))
    if not employee:
        raise HTTPException(status_code=401, detail="登录已过期，请重新登录")
    return employee


def require_admin(request: Request) -> dict[str, Any]:
    employee = current_employee(request)
    if employee["role"] != "admin":
        raise HTTPException(status_code=403, detail="仅管理员可以查看团队复盘")
    return employee


def set_auth_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        AUTH_COOKIE,
        token,
        httponly=True,
        samesite="lax",
        secure=settings.public_url.startswith("https://"),
        max_age=60 * 60 * 24 * AUTH_MAX_AGE_DAYS,
        path="/",
    )


@app.get("/api/health")
async def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "product": "石头售后 AI 对练",
        "version": "2.0.0",
        "voice_engine": "Pipecat",
    }


@app.get("/api/ready")
async def ready() -> dict[str, Any]:
    speech_ok = False
    try:
        async with httpx.AsyncClient(timeout=2) as client:
            response = await client.get(
                settings.speech_base_url.removesuffix("/v1") + "/health"
            )
            speech_ok = response.status_code == 200
    except Exception:
        speech_ok = False
    return {
        "speech": speech_ok,
        "grading": bool(settings.deepseek_api_key),
        "ready": speech_ok and bool(settings.deepseek_api_key),
    }


@app.post("/api/auth/login")
async def login(payload: LoginRequest, response: Response) -> dict[str, Any]:
    employee = db.get_employee_by_username(payload.username)
    if (
        not employee
        or not employee["is_active"]
        or not verify_password(payload.password, employee["password_hash"])
    ):
        raise HTTPException(status_code=401, detail="账号或密码不正确")

    db.purge_expired_auth_sessions()
    token = secrets.token_urlsafe(32)
    expires_at = (
        datetime.now(timezone.utc) + timedelta(days=AUTH_MAX_AGE_DAYS)
    ).isoformat()
    db.create_auth_session(token_digest(token), employee["id"], expires_at)
    db.mark_employee_login(employee["id"])
    set_auth_cookie(response, token)
    return {"employee": public_employee(employee)}


@app.get("/api/auth/me")
async def auth_me(request: Request) -> dict[str, Any]:
    token = request.cookies.get(AUTH_COOKIE, "")
    employee = db.get_auth_employee(token_digest(token)) if token else None
    return {"employee": public_employee(employee) if employee else None}


@app.post("/api/auth/logout")
async def logout(request: Request, response: Response) -> dict[str, bool]:
    token = request.cookies.get(AUTH_COOKIE, "")
    if token:
        db.delete_auth_session(token_digest(token))
    response.delete_cookie(AUTH_COOKIE, path="/")
    return {"ok": True}


@app.post("/api/auth/change-password")
async def change_password(
    payload: ChangePasswordRequest, request: Request
) -> dict[str, Any]:
    employee = current_employee(request)
    if not verify_password(payload.current_password, employee["password_hash"]):
        raise HTTPException(status_code=400, detail="当前密码不正确")
    try:
        validate_new_password(payload.new_password)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if verify_password(payload.new_password, employee["password_hash"]):
        raise HTTPException(status_code=400, detail="新密码不能与当前密码相同")
    db.set_employee_password(
        employee["id"],
        hash_password(payload.new_password),
        must_change_password=False,
    )
    employee["must_change_password"] = 0
    return {"employee": public_employee(employee)}


@app.get("/api/overview")
async def overview(
    request: Request,
) -> dict[str, Any]:
    employee = current_employee(request)
    history = db.list_sessions(limit=500, employee_id=employee["id"])
    completed = [item for item in history if item["score"] is not None and item["maximum"] == 100 and item["mode"] != "guide"]
    cleared = db.cleared(employee["id"])
    average = (
        round(sum(item["score"] for item in completed) / len(completed))
        if completed
        else None
    )
    best = max((item["score"] for item in completed), default=None)
    return {
        "scenario": public_scenario(),
        "cleared": cleared,
        "daily": db.daily_counts().get(employee["id"], 0),
        "tasks": db.tasks(employee["id"]),
        "scenarios": list_public_scenarios(),
        "voices": VOICE_PROFILES,
        "employee": {
            "id": employee["id"],
            "username": employee["username"],
            "name": employee["display_name"],
            "role": employee["role"],
        },
        "stats": {
            "total": len(completed),
            "average": average,
            "best": best,
        },
        "recent_sessions": [
            {**item, "scenario": session_scenario(item)}
            for item in history[:5]
        ],
    }


@app.get("/api/scenarios")
async def scenarios() -> list[dict[str, Any]]:
    return list_public_scenarios()


DIMENSION_LABELS = {
    "information": "信息收集",
    "diagnosis": "风险判断",
    "solution": "解决方案",
    "empathy": "沟通共情",
    "compliance": "合规承诺",
    "closure": "确认闭环",
}


def report_issue_points(report: dict[str, Any] | None) -> list[str]:
    if not isinstance(report, dict):
        return []
    points: list[str] = []
    for key, item in report.get("dimensions", {}).items():
        try:
            maximum = float(item.get("max", 0))
            score = float(item.get("score", 0))
        except (TypeError, ValueError):
            continue
        if maximum > 0 and score / maximum < 0.6:
            points.append(f"{DIMENSION_LABELS.get(key, key)}偏弱")
    for field in ("violations", "critical_errors", "missing_actions"):
        for value in report.get(field, []) or []:
            text = str(value).strip()
            if text and text not in points:
                points.append(text)
    return points[:6]


@app.get("/api/admin/overview")
async def admin_overview(request: Request) -> dict[str, Any]:
    require_admin(request)
    employees = db.list_employees(include_admin=False)
    daily = db.daily_counts()
    employee_ids = {item["id"] for item in employees}
    sessions = [
        item
        for item in db.list_sessions(limit=2000)
        if item.get("employee_id") in employee_ids and item["score"] is not None and item["maximum"] == 100 and item["mode"] != "guide"
    ]
    scored_sessions = [item for item in sessions if item["score"] is not None]
    average = (
        round(sum(item["score"] for item in scored_sessions) / len(scored_sessions))
        if scored_sessions
        else None
    )
    best = max((item["score"] for item in scored_sessions), default=None)

    weak_counts: dict[str, int] = {key: 0 for key in DIMENSION_LABELS}
    session_rows: list[dict[str, Any]] = []
    employee_stats: dict[str, dict[str, Any]] = {}
    for original in sessions:
        report = original.get("report")
        item = {
            key: value for key, value in original.items() if key != "report"
        }
        issues = report_issue_points(report)
        if isinstance(report, dict):
            for key, value in report.get("dimensions", {}).items():
                if key not in weak_counts:
                    continue
                try:
                    if float(value.get("score", 0)) / float(value.get("max", 1)) < 0.6:
                        weak_counts[key] += 1
                except (TypeError, ValueError, ZeroDivisionError):
                    continue
        session_rows.append(
            {
                **item,
                "scenario": session_scenario(item),
                "issues": issues,
            }
        )

    for employee in employees:
        own = [item for item in sessions if item.get("employee_id") == employee["id"]]
        own_scored = [item for item in own if item["score"] is not None]
        own_weak: dict[str, int] = {}
        for item in own:
            report = item.get("report")
            if not isinstance(report, dict):
                continue
            for key, value in report.get("dimensions", {}).items():
                try:
                    weak = float(value["score"]) / float(value["max"]) < 0.6
                except (KeyError, TypeError, ValueError, ZeroDivisionError):
                    weak = False
                if weak:
                    own_weak[key] = own_weak.get(key, 0) + 1
        weakest = sorted(own_weak.items(), key=lambda pair: pair[1], reverse=True)[:2]
        last_training_at = max(
            (
                item.get("ended_at") or item.get("created_at")
                for item in own
                if item.get("ended_at") or item.get("created_at")
            ),
            default=None,
        )
        employee_stats[employee["id"]] = {
            "id": employee["id"],
            "username": employee["username"],
            "display_name": employee["display_name"],
            "total": len(own),
            "daily": daily.get(employee["id"], 0),
            "average": (
                round(sum(item["score"] for item in own_scored) / len(own_scored))
                if own_scored
                else None
            ),
            "best": max((item["score"] for item in own_scored), default=None),
            "last_training_at": last_training_at,
            "last_login_at": employee.get("last_login_at"),
            "weakest_dimensions": [
                DIMENSION_LABELS.get(key, key) for key, _count in weakest
            ],
        }

    return {
        "team": {
            "employee_count": len(employees),
            "trained_employee_count": sum(
                1 for item in employee_stats.values() if item["total"] > 0
            ),
            "total_sessions": len(sessions),
            "average": average,
            "best": best,
            "review_required": sum(
                1
                for item in session_rows
                if item["issues"] or (item["score"] is not None and item["score"] < 60)
            ),
        },
        "employees": list(employee_stats.values()),
        "tasks": db.tasks(),
        "weak_dimensions": [
            {
                "key": key,
                "label": DIMENSION_LABELS[key],
                "count": weak_counts[key],
            }
            for key in DIMENSION_LABELS
        ],
        "sessions": session_rows,
    }


@app.post("/api/sessions")
async def create_session(
    payload: CreateSessionRequest, request: Request, response: Response
) -> dict[str, Any]:
    if payload.mode == "exam":
        payload.scenario_id = secrets.choice([key for key, sc in SCENARIOS.items() if sc["difficulty"] == "进阶"])

    if payload.scenario_id not in SCENARIOS:
        raise HTTPException(status_code=404, detail="训练场景不存在")
    employee = current_employee(request)
    session_id = uuid.uuid4().hex
    variant = db.next_variant(employee["id"], payload.scenario_id)
    if payload.mode == "exam" or payload.rotate:
        start = 0 if SCENARIOS[payload.scenario_id]["customer_name"].endswith("女士") else 2
        payload.voice_id = VOICE_PROFILES[(start + (0,2,1,3)[variant % 4]) % 4]["id"]
    db.create_session(
        session_id,
        payload.scenario_id,
        voice_profile(payload.voice_id)["id"],
        employee["id"],
        employee["display_name"],
        mode=payload.mode, variant=variant,
    )
    created = db.get_session(session_id) or {}
    created["scenario"] = session_scenario(created)
    return created


@app.get("/api/sessions")
async def list_sessions(
    request: Request, response: Response, limit: int = 20
) -> list[dict[str, Any]]:
    employee = current_employee(request)
    items = db.list_sessions(
        max(1, min(limit, 100)), employee_id=employee["id"]
    )
    return [
        {**item, "scenario": session_scenario(item)}
        for item in items
    ]


@app.post("/api/sessions/{session_id}/request-post")
async def request_post(session_id: str, request: Request):
    employee = current_employee(request)
    session = db.get_session(session_id)
    if not session or session["employee_id"] != employee["id"] or session["scenario_id"] not in SOURCES:
        raise HTTPException(404, "此通话没有可用资料")
    if session["status"] != "active" or not session["turns"]:
        raise HTTPException(409, "请等顾客接通后再索取资料")
    db.request_post(session_id)
    return {"ok": True}


@app.get("/api/sessions/{session_id}")
async def get_session(
    session_id: str, request: Request, response: Response
) -> dict[str, Any]:
    session = db.get_session(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="训练记录不存在")
    employee = current_employee(request)
    if (
        session.get("employee_id") not in {employee["id"], "legacy"}
        and employee["role"] != "admin"
    ):
        raise HTTPException(status_code=404, detail="训练记录不存在")
    session["scenario"] = session_scenario(session)
    response.headers["Cache-Control"] = "private, no-store"
    attach_post(session, SCENARIOS[session["scenario_id"]])
    return session


@app.post("/api/webrtc/offer")
async def webrtc_offer(payload: OfferRequest) -> dict[str, str]:
    if not db.session_exists(payload.session_id):
        raise HTTPException(status_code=404, detail="训练会话不存在")

    async def attach(connection):
        await voice_sessions.start_connection(connection, payload.session_id)
        db.mark_connected(payload.session_id)

        @connection.event_handler("closed")
        async def on_closed(closed_connection):
            keep_task(
                asyncio.create_task(
                    voice_sessions.connection_closed(closed_connection)
                )
            )

    answer = await webrtc_handler.handle_web_request(
        SmallWebRTCRequest(
            sdp=payload.sdp,
            type=payload.type,
            pc_id=payload.pc_id,
            restart_pc=payload.restart_pc,
            request_data={"session_id": payload.session_id},
        ),
        attach,
    )
    if not answer:
        raise HTTPException(status_code=500, detail="实时语音连接建立失败")
    logger.info("实时语音连接已建立 session={} pc={}", payload.session_id, answer["pc_id"])
    return answer


@app.api_route("/api/pipecat/offer", methods=["POST", "PATCH"])
async def pipecat_offer(
    request: Request,
    session_id: str | None = None,
    voice: str = "female-natural",
    scenario_id: str = DEFAULT_SCENARIO_ID,
) -> Any:
    """Pipecat 官方 Voice UI Kit / SmallWebRTC 客户端使用的同地址 offer + candidate 接口。"""
    if request.method == "PATCH":
        payload = CandidatePatchRequest.model_validate(await request.json())
        patch_request = SmallWebRTCPatchRequest(
            pc_id=payload.pc_id,
            candidates=[
                IceCandidate(
                    candidate=item.candidate,
                    sdp_mid=item.sdp_mid,
                    sdp_mline_index=item.sdp_mline_index,
                )
                for item in payload.candidates
            ],
        )
        await webrtc_handler.handle_patch_request(patch_request)
        return {"ok": True}

    session_was_created = False
    employee = current_employee(request)
    if not session_id:
        session_id = uuid.uuid4().hex
        profile = voice_profile(voice)
        if scenario_id not in SCENARIOS:
            scenario_id = DEFAULT_SCENARIO_ID
        db.create_session(
            session_id,
            scenario_id,
            profile["id"],
            employee["id"],
            employee["display_name"],
        )
        session_was_created = True
    else:
        stored = db.get_session(session_id)
        if not stored:
            raise HTTPException(status_code=404, detail="训练会话不存在")
        if (
            stored.get("employee_id") != employee["id"]
            and employee["role"] != "admin"
        ):
            raise HTTPException(status_code=403, detail="无权连接其他员工的训练会话")
    body = await request.json()

    async def attach(connection):
        await voice_sessions.start_connection(connection, session_id)
        db.mark_connected(session_id)

        @connection.event_handler("closed")
        async def on_closed(closed_connection):
            keep_task(
                asyncio.create_task(
                    voice_sessions.connection_closed(closed_connection)
                )
            )

    answer = await webrtc_handler.handle_web_request(
        SmallWebRTCRequest(
            sdp=body.get("sdp", ""),
            type=body.get("type", "offer"),
            pc_id=body.get("pc_id"),
            restart_pc=body.get("restart_pc"),
            request_data={"session_id": session_id},
        ),
        attach,
    )
    if not answer:
        raise HTTPException(status_code=500, detail="实时语音连接建立失败")
    if session_was_created:
        response = JSONResponse(answer)
        response.set_cookie(
            "stone_trainer_session",
            session_id,
            httponly=False,
            samesite="lax",
            secure=settings.public_url.startswith("https://"),
        )
        return response
    return answer


@app.patch("/api/webrtc/candidates")
async def webrtc_candidates(payload: CandidatePatchRequest) -> dict[str, bool]:
    request = SmallWebRTCPatchRequest(
        pc_id=payload.pc_id,
        candidates=[
            IceCandidate(
                candidate=item.candidate,
                sdp_mid=item.sdp_mid,
                sdp_mline_index=item.sdp_mline_index,
            )
            for item in payload.candidates
        ],
    )
    await webrtc_handler.handle_patch_request(request)
    return {"ok": True}


async def _finish_and_evaluate(session_id: str) -> None:
    try:
        await voice_sessions.stop_session(session_id)
        await evaluator.evaluate(session_id)
    except Exception:
        logger.exception("结束训练会话失败 session={}", session_id)
        db.complete_report(
            session_id,
            evaluator._error_report("本次报告暂时没有生成成功，可以点击“重新生成报告”。"),
        )


@app.post("/api/sessions/{session_id}/finish")
async def finish_session(
    session_id: str, payload: FinishRequest, request: Request
) -> dict[str, Any]:
    session = db.get_session(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="训练记录不存在")
    employee = current_employee(request)
    if (
        session.get("employee_id") != employee["id"]
        and employee["role"] != "admin"
    ):
        raise HTTPException(status_code=404, detail="训练记录不存在")
    duration = max(0, payload.duration_seconds)
    if session["status"] in ("completed","analyzing"):
        return session
    db.begin_analysis(session_id, duration)
    keep_task(asyncio.create_task(_finish_and_evaluate(session_id)))
    return db.get_session(session_id) or {}


@app.post("/api/sessions/{session_id}/evaluate")
async def retry_evaluation(session_id: str, request: Request) -> dict[str, Any]:
    session = db.get_session(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="训练记录不存在")
    employee = current_employee(request)
    if (
        session.get("employee_id") != employee["id"]
        and employee["role"] != "admin"
    ):
        raise HTTPException(status_code=404, detail="训练记录不存在")
    if session["status"] != "completed" or not (session.get("report") or {}).get("error"):
        raise HTTPException(409, "已生成的报告将保留，不能重复评分")
    if not session["turns"]:
        raise HTTPException(status_code=400, detail="本次通话没有可分析的内容")
    db.begin_analysis(session_id, session["duration_seconds"])
    keep_task(asyncio.create_task(evaluator.evaluate(session_id)))
    return {"status": "analyzing"}


class TaskInput(BaseModel):
    employee_id: str
    scenario_id: str
    target: int
    due: str


@app.post("/api/admin/tasks")
async def assign_task(payload: TaskInput, request: Request):
    admin = require_admin(request)
    try:
        date = datetime.strptime(payload.due, "%Y-%m-%d").date()
    except ValueError:
        raise HTTPException(422, "请填写有效截止日期")
    if (payload.scenario_id not in SCENARIOS or not 1 <= payload.target <= 60
            or date < datetime.now(timezone(timedelta(hours=8))).date()
            or payload.employee_id not in {e["id"] for e in db.list_employees()}):
        raise HTTPException(422, "请检查员工、场景、次数和截止日期")
    db.assign(payload.employee_id, payload.scenario_id, payload.target, date.isoformat(), admin["id"])
    return {"tasks": db.tasks()}


class ReviewInput(BaseModel):
    note: str


@app.post("/api/admin/review/{session_id}")
async def review(session_id: str, payload: ReviewInput, request: Request):
    admin = require_admin(request)
    session = db.get_session(session_id)
    if not session or session["status"] != "completed" or not 1 <= len(payload.note.strip()) <= 500:
        raise HTTPException(422, "请为已完成的训练填写 1 到 500 字的复核意见")
    db.review(session_id, admin["id"], payload.note.strip())
    return {"ok": True}


FRONTEND_DIST = settings.project_dir / "frontend" / "dist"
if (FRONTEND_DIST / "assets").exists():
    app.mount(
        "/assets",
        StaticFiles(directory=FRONTEND_DIST / "assets"),
        name="assets",
    )


@app.get("/{full_path:path}")
async def serve_frontend(full_path: str) -> FileResponse:
    if full_path.startswith("api/"):
        raise HTTPException(status_code=404, detail="接口不存在")
    if FRONTEND_DIST.exists():
        requested = (FRONTEND_DIST / full_path).resolve()
        if (
            full_path
            and requested.is_relative_to(FRONTEND_DIST.resolve())
            and requested.is_file()
        ):
            return FileResponse(requested)
        index = FRONTEND_DIST / "index.html"
        if index.exists():
            return FileResponse(index)
    raise HTTPException(status_code=503, detail="前端界面尚未构建")


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "app.main:app",
        host=settings.host,
        port=settings.port,
        reload=False,
        log_level="info",
    )
