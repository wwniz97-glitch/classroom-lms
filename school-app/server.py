#!/usr/bin/env python3
"""Local Classroom API and static file server for the product prototype."""

from __future__ import annotations

import hashlib
import hmac
import base64
import json
import os
import re
import secrets
import sys
import time
import urllib.request
import urllib.parse
from datetime import date
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse


SMSC_LOGIN = os.environ.get("SMSC_LOGIN", "")
SMSC_PASSWORD = os.environ.get("SMSC_PASSWORD", "")

LIVEKIT_URL = os.environ.get("LIVEKIT_URL", "")
LIVEKIT_API_KEY = os.environ.get("LIVEKIT_API_KEY", "devkey")
LIVEKIT_API_SECRET = os.environ.get("LIVEKIT_API_SECRET", "secret123classroom_livekit_key_2024")


def _lk_b64(data: bytes | str) -> str:
    if isinstance(data, str):
        data = data.encode()
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def generate_livekit_token(identity: str, room_name: str) -> str:
    header = _lk_b64(json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")))
    now = int(time.time())
    payload = _lk_b64(json.dumps({
        "iss": LIVEKIT_API_KEY,
        "sub": identity,
        "iat": now,
        "nbf": now,
        "exp": now + 21600,
        "video": {"roomJoin": True, "room": room_name, "canPublish": True, "canSubscribe": True, "canPublishData": True},
    }, separators=(",", ":")))
    sig = _lk_b64(hmac.new(LIVEKIT_API_SECRET.encode(), f"{header}.{payload}".encode(), "sha256").digest())
    return f"{header}.{payload}.{sig}"


def send_sms(phone: str, code: str) -> bool:
    if not SMSC_LOGIN or not SMSC_PASSWORD:
        return False
    try:
        params = urllib.parse.urlencode({
            "login": SMSC_LOGIN,
            "psw": SMSC_PASSWORD,
            "phones": phone,
            "mes": code,
            "fmt": 3,
            "call": 1,
        })
        url = f"https://smsc.ru/sys/send.php?{params}"
        with urllib.request.urlopen(url, timeout=10) as resp:
            result = json.loads(resp.read().decode())
            return "error" not in result
    except Exception as exc:
        sys.stdout.write(f"[SMS] Ошибка отправки: {exc}\n")
        return False


PROJECT_ROOT = Path(__file__).resolve().parent.parent
STORE_PATH = Path(
    os.environ.get("CLASSROOM_STORE_PATH", Path(__file__).resolve().parent / "data" / "store.json")
)
HOST = os.environ.get("CLASSROOM_HOST", "127.0.0.1")
PORT = int(os.environ.get("CLASSROOM_PORT") or os.environ.get("PORT") or "8127")
TEACHER_EMAIL = "teacher@classroom.app"
STUDENT_EMAIL = "anna@classroom.app"
TEACHER_PHONE = os.environ.get("CLASSROOM_TEACHER_PHONE", "+79990000001")
STUDENT_PHONE = os.environ.get("CLASSROOM_STUDENT_PHONE", "+79990000002")
TEACHER_PASSWORD = os.environ.get("CLASSROOM_TEACHER_PASSWORD", "teacher123")
STUDENT_PASSWORD = os.environ.get("CLASSROOM_STUDENT_PASSWORD", "student123")
SESSIONS: dict[str, str] = {}
LOGIN_CODES: dict[str, dict] = {}
VIDEO_EVENTS: dict[str, list[dict]] = {}
ROOM_PRESENCE: dict[str, dict[str, dict]] = {}
ROOM_MESSAGES: dict[str, list[dict]] = {}
ROOM_STATES: dict[str, dict] = {}
VIDEO_SEQUENCE = 0


def normalize_phone(value: str) -> str:
    digits = re.sub(r"\D", "", value)
    if len(digits) == 11 and digits.startswith("8"):
        digits = "7" + digits[1:]
    return f"+{digits}" if 10 <= len(digits) <= 15 else ""


def valid_birth_date(value: str) -> str:
    try:
        birth_date = date.fromisoformat(value)
    except ValueError:
        return ""
    if date(1900, 1, 1) <= birth_date <= date.today():
        return value
    return ""


def time_label() -> str:
    return time.strftime("%H:%M")


def room_state(lesson_id: str) -> dict:
    return ROOM_STATES.setdefault(
        lesson_id,
        {
            "settings": {
                "admission": "approve",
                "muteStudentsOnJoin": True,
                "cameraOffOnJoin": True,
                "allowStudentMic": False,
                "allowStudentCamera": False,
            },
            "members": {},
            "blocked": {},
        },
    )


def password_record(password: str) -> dict[str, str]:
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt), 120_000).hex()
    return {"salt": salt, "digest": digest}


def password_valid(password: str, record: dict[str, str]) -> bool:
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode(), bytes.fromhex(record["salt"]), 120_000
    ).hex()
    return hmac.compare_digest(digest, record["digest"])


def initial_store() -> dict:
    return {
        "users": [
            {
                "id": "anna",
                "email": STUDENT_EMAIL,
                "phone": STUDENT_PHONE,
                "password": password_record(STUDENT_PASSWORD),
                "role": "student",
                "name": "Анна Кузнецова",
                "initials": "АК",
                "label": "Ученик",
            },
            {
                "id": "teacher",
                "email": TEACHER_EMAIL,
                "phone": TEACHER_PHONE,
                "password": password_record(TEACHER_PASSWORD),
                "role": "teacher",
                "name": "Мария Петрова",
                "initials": "МП",
                "label": "Преподаватель",
            },
        ],
        "lessons": [
            {
                "id": "speaking",
                "day": "mon",
                "time": "16:00",
                "end": "17:00",
                "title": "Разговорная практика",
                "subject": "Английский B1",
                "group": "B1-07",
                "live": True,
                "students": 5,
            },
            {
                "id": "grammar",
                "day": "mon",
                "time": "18:30",
                "end": "19:30",
                "title": "Настоящее продолженное время",
                "subject": "Английский B1",
                "group": "B1-07",
                "live": False,
                "students": 5,
            },
            {
                "id": "listening",
                "day": "wed",
                "time": "17:00",
                "end": "18:00",
                "title": "Практика аудирования",
                "subject": "Английский B1",
                "group": "B1-07",
                "live": False,
                "students": 5,
            },
        ],
        "students": [
            {"id": "anna", "name": "Анна Кузнецова"},
            {"id": "ilya", "name": "Илья Смирнов"},
            {"id": "daria", "name": "Дарья Ким"},
            {"id": "maxim", "name": "Максим Орлов"},
            {"id": "sofia", "name": "София Волкова"},
        ],
        "groups": [
            {
                "id": "b1-07",
                "title": "B1-07",
                "course": "Английский B1",
                "schedule": "Пн, Ср · 16:00",
                "studentIds": ["anna", "ilya", "daria", "maxim", "sofia"],
            },
            {
                "id": "a2-03",
                "title": "A2-03",
                "course": "Английский A2",
                "schedule": "Вт, Чт · 18:30",
                "studentIds": ["daria", "sofia"],
            },
        ],
        "attendance": {
            "anna": "present",
            "ilya": "late",
            "daria": "present",
            "maxim": "absent",
            "sofia": "present",
        },
        "grades": {"anna": "5", "ilya": "4", "daria": "5", "maxim": "", "sofia": "4"},
        "homework": [
            {
                "id": "hw-1",
                "group": "B1-07",
                "title": "Диалог в аэропорту",
                "lesson": "Разговорная практика",
                "due": "Сегодня, 20:00",
                "status": "new",
                "task": "Записать аудиодиалог на 2 минуты и использовать 8 новых фраз.",
            },
            {
                "id": "hw-2",
                "group": "B1-07",
                "title": "Present Simple / Continuous",
                "lesson": "Грамматика",
                "due": "27 мая, 18:00",
                "status": "submitted",
                "task": "Выполнить упражнения 1-12 и приложить фотографию тетради.",
            },
            {
                "id": "hw-3",
                "group": "B1-07",
                "title": "My weekend",
                "lesson": "Устная речь",
                "due": "22 мая",
                "status": "checked",
                "grade": "5",
                "task": "Подготовить устный рассказ.",
            },
        ],
        "submissions": {"anna": {"hw-2": True}},
        "materials": [],
        "materialProgress": {},
        "messages": [
            {
                "from": "Мария Петрова",
                "text": "Анна, отличное произношение в прошлой работе.",
                "time": "12:16",
                "unread": True,
            },
            {
                "from": "Classroom",
                "text": "Урок «Разговорная практика» начнется через 45 минут.",
                "time": "15:15",
                "unread": True,
            },
        ],
        "invitations": [],
        "files": {},
        "assessments": [],
        "assessmentResults": {},
    }


def load_store() -> dict:
    if not STORE_PATH.exists():
        STORE_PATH.parent.mkdir(exist_ok=True)
        save_store(initial_store())
    store = json.loads(STORE_PATH.read_text(encoding="utf-8"))
    store.setdefault("invitations", [])
    store.setdefault("files", {})
    store.setdefault("assessments", [])
    store.setdefault("assessmentResults", {})
    store.setdefault("materials", [])
    store.setdefault("materialProgress", {})
    replacements = {
        "Conversation practice": "Разговорная практика",
        "Present Continuous": "Настоящее продолженное время",
        "Listening workshop": "Практика аудирования",
        "Server-Sync-Lesson": "Синхронизация с сервером",
        "Grammar": "Грамматика",
        "Speaking": "Устная речь",
        "Present Simple / Continuous": "Настоящее простое и продолженное время",
        "My weekend": "Мои выходные",
    }
    changed = False
    for lesson in store["lessons"]:
        translated = replacements.get(lesson.get("title"))
        if translated:
            lesson["title"] = translated
            changed = True
    for task in store["homework"]:
        translated_title = replacements.get(task.get("title"))
        if translated_title:
            task["title"] = translated_title
            changed = True
        translated = replacements.get(task.get("lesson"))
        if translated:
            task["lesson"] = translated
            changed = True
    for message in store["messages"]:
        original = message.get("text", "")
        translated = original.replace(
            "Урок Conversation practice", "Урок «Разговорная практика»"
        )
        if translated != original:
            message["text"] = translated
            changed = True
    for assessment in store["assessments"]:
        if "timeLimit" not in assessment:
            assessment["timeLimit"] = 0
            changed = True
        for question in assessment.get("questions", []):
            if "type" not in question:
                question["type"] = "single"
                question["correct"] = [question.get("correct", 0)]
                changed = True
    for user in store["users"]:
        if user["id"] == "teacher" and TEACHER_PHONE:
            if user.get("phone") != TEACHER_PHONE:
                user["phone"] = TEACHER_PHONE
                changed = True
        if user["id"] == "anna" and STUDENT_PHONE:
            if user.get("phone") != STUDENT_PHONE:
                user["phone"] = STUDENT_PHONE
                changed = True
    if changed:
        save_store(store)
    return store


def save_store(store: dict) -> None:
    STORE_PATH.write_text(json.dumps(store, ensure_ascii=False, indent=2), encoding="utf-8")


def apply_test_credentials(store: dict) -> None:
    credentials = {
        TEACHER_EMAIL: TEACHER_PASSWORD,
        STUDENT_EMAIL: STUDENT_PASSWORD,
    }
    changed = False
    for user in store["users"]:
        password = credentials.get(user["email"])
        if password and not password_valid(password, user["password"]):
            user["password"] = password_record(password)
            changed = True
    if changed:
        save_store(store)


def public_user(user: dict) -> dict:
    return {
        key: user.get(key, "")
        for key in ("id", "phone", "role", "name", "birthDate", "initials", "label")
    }


class ClassroomHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(PROJECT_ROOT), **kwargs)

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        super().end_headers()

    def do_OPTIONS(self) -> None:
        self.send_response(HTTPStatus.NO_CONTENT)
        self.end_headers()

    def json_body(self) -> dict:
        length = int(self.headers.get("Content-Length", "0"))
        try:
            return json.loads(self.rfile.read(length) or b"{}")
        except json.JSONDecodeError:
            return {}

    def send_json(self, data: dict | list, status: HTTPStatus = HTTPStatus.OK) -> None:
        payload = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def send_file(self, file_record: dict) -> None:
        payload = base64.b64decode(file_record["data"])
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", file_record["type"])
        self.send_header(
            "Content-Disposition",
            f'attachment; filename="{file_record["name"].encode("ascii", "ignore").decode() or "file"}"',
        )
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def authenticated_user(self, store: dict) -> dict | None:
        auth = self.headers.get("Authorization", "")
        token = auth[7:] if auth.startswith("Bearer ") else ""
        user_id = SESSIONS.get(token)
        return next((user for user in store["users"] if user["id"] == user_id), None)

    def require_user(self, store: dict, role: str | None = None) -> dict | None:
        user = self.authenticated_user(store)
        if not user:
            self.send_json({"error": "Нужен вход в аккаунт."}, HTTPStatus.UNAUTHORIZED)
            return None
        if role and user["role"] != role:
            self.send_json({"error": "Недостаточно прав."}, HTTPStatus.FORBIDDEN)
            return None
        return user

    def lesson_access(self, store: dict, user: dict, lesson_id: str) -> dict | None:
        lesson = next((item for item in store["lessons"] if item["id"] == lesson_id), None)
        if lesson and (
            user["role"] == "teacher"
            or any(
                group["title"] == lesson["group"] and user["id"] in group["studentIds"]
                for group in store["groups"]
            )
        ):
            return lesson
        return None

    def assessments_payload(self, store: dict, user: dict, group_titles: set[str] | None = None) -> list[dict]:
        entries = store["assessments"]
        if group_titles is not None:
            entries = [item for item in entries if item.get("group") in group_titles]
        output = []
        for entry in entries:
            item = dict(entry)
            result = store["assessmentResults"].get(user["id"], {}).get(entry["id"])
            if user["role"] == "student" and not result:
                item["questions"] = [
                    {
                        key: question[key]
                        for key in ("text", "type", "options", "points")
                        if key in question
                    }
                    for question in entry["questions"]
                ]
            item["result"] = result
            output.append(item)
        return output

    def lessons_payload(self, lessons: list[dict]) -> list[dict]:
        return [
            {
                **lesson,
                "started": bool(ROOM_STATES.get(lesson["id"], {}).get("started")),
            }
            for lesson in lessons
        ]

    def state_payload(self, store: dict, user: dict) -> dict:
        if user["role"] == "student":
            group_ids = [
                group["id"] for group in store["groups"] if user["id"] in group["studentIds"]
            ]
            group_titles = {
                group["title"] for group in store["groups"] if group["id"] in group_ids
            }
            return {
                "profile": public_user(user),
                "lessons": self.lessons_payload([
                    lesson for lesson in store["lessons"] if lesson["group"] in group_titles
                ]),
                "students": [
                    student for student in store["students"] if student["id"] == user["id"]
                ],
                "groups": [group for group in store["groups"] if group["id"] in group_ids],
                "attendance": {user["id"]: store["attendance"].get(user["id"], "present")},
                "grades": {user["id"]: store["grades"].get(user["id"], "")},
                "homework": [
                    task for task in store["homework"]
                    if task.get("group", "B1-07") in group_titles
                ],
                "materials": [
                    item for item in store["materials"] if item.get("group") in group_titles
                ],
                "materialProgress": store["materialProgress"].get(user["id"], []),
                "submissions": store["submissions"].get(user["id"], {}),
                "messages": store["messages"],
                "assessments": self.assessments_payload(store, user, group_titles),
            }
        return {
            "profile": public_user(user),
            "lessons": self.lessons_payload(store["lessons"]),
            "students": store["students"],
            "groups": store["groups"],
            "attendance": store["attendance"],
            "grades": store["grades"],
            "homework": store["homework"],
            "materials": store["materials"],
            "materialProgress": store["materialProgress"],
            "submissions": store["submissions"].get(user["id"], {}),
            "allSubmissions": store["submissions"],
            "messages": store["messages"],
            "assessments": self.assessments_payload(store, user),
            "assessmentResults": store["assessmentResults"],
            "accounts": [public_user(account) for account in store["users"]],
        }

    def do_GET(self) -> None:
        request_url = urlparse(self.path)
        path = unquote(request_url.path)
        if path == "/" or path == "":
            self.send_response(HTTPStatus.FOUND)
            self.send_header("Location", "/school-app/")
            self.end_headers()
            return
        if path.startswith("/school-app/data/") or path.endswith(".py"):
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        if not path.startswith("/api/"):
            super().do_GET()
            return
        store = load_store()
        if path.startswith("/api/invitations/"):
            invite_token = path.split("/")[3]
            invitation = next(
                (item for item in store["invitations"] if item["token"] == invite_token), None
            )
            if not invitation or invitation.get("accepted"):
                self.send_json({"error": "Приглашение недействительно."}, HTTPStatus.NOT_FOUND)
                return
            group = next(
                (item for item in store["groups"] if item["id"] == invitation["groupId"]), None
            )
            self.send_json(
                {
                    "token": invitation["token"],
                    "phone": invitation.get("phone", ""),
                    "group": {"id": group["id"], "title": group["title"], "course": group["course"]},
                }
            )
            return
        user = self.require_user(store)
        if not user:
            return
        if path == "/api/me":
            self.send_json({"profile": public_user(user)})
        elif path == "/api/state":
            self.send_json(self.state_payload(store, user))
        elif path.startswith("/api/files/"):
            file_id = path.split("/")[3]
            file_record = store["files"].get(file_id)
            if not file_record:
                self.send_json({"error": "Файл не найден."}, HTTPStatus.NOT_FOUND)
                return
            self.send_file(file_record)
        elif path == "/api/video/room":
            params = parse_qs(request_url.query)
            lesson_id = params.get("lessonId", [""])[0]
            if not self.lesson_access(store, user, lesson_id):
                self.send_json({"error": "Урок не найден."}, HTTPStatus.NOT_FOUND)
                return
            room = room_state(lesson_id)
            threshold = time.time() - 20
            participants = [
                entry for entry in room["members"].values()
                if entry["seenAt"] >= threshold
            ]
            self.send_json({
                "participants": participants,
                "messages": ROOM_MESSAGES.get(lesson_id, [])[-40:],
                "settings": room["settings"],
                "self": room["members"].get(user["id"]),
            })
        elif path == "/api/livekit/token":
            if not LIVEKIT_URL:
                self.send_json({"error": "LiveKit не настроен."}, HTTPStatus.SERVICE_UNAVAILABLE)
                return
            params = parse_qs(request_url.query)
            lesson_id = params.get("lessonId", [""])[0]
            if not lesson_id:
                self.send_json({"error": "lessonId обязателен."}, HTTPStatus.BAD_REQUEST)
                return
            identity = user["phone"]
            token = generate_livekit_token(identity, f"lesson-{lesson_id}")
            self.send_json({"url": LIVEKIT_URL, "token": token})
        elif path == "/api/video/signals":
            params = parse_qs(request_url.query)
            lesson_id = params.get("lessonId", [""])[0]
            after = int(params.get("after", ["0"])[0])
            if not self.lesson_access(store, user, lesson_id):
                self.send_json({"error": "Урок не найден."}, HTTPStatus.NOT_FOUND)
                return
            events = [
                event for event in VIDEO_EVENTS.get(lesson_id, [])
                if event["sequence"] > after and event["from"] != user["id"]
            ]
            self.send_json({"events": events})
        else:
            self.send_json({"error": "Маршрут не найден."}, HTTPStatus.NOT_FOUND)

    def do_POST(self) -> None:
        path = urlparse(self.path).path
        store = load_store()
        body = self.json_body()
        if path == "/api/auth/request-code":
            phone = normalize_phone(str(body.get("phone", "")))
            purpose = str(body.get("purpose", "login"))
            if not phone:
                self.send_json({"error": "Введите корректный номер телефона."}, HTTPStatus.BAD_REQUEST)
                return
            invitation = None
            if purpose == "register":
                invitation = next(
                    (item for item in store["invitations"] if item["token"] == str(body.get("inviteToken", ""))),
                    None,
                )
                if not invitation or invitation.get("accepted"):
                    self.send_json({"error": "Приглашение недействительно."}, HTTPStatus.BAD_REQUEST)
                    return
                if invitation.get("phone") and invitation["phone"] != phone:
                    self.send_json({"error": "Введите телефон, приглашенный преподавателем."}, HTTPStatus.FORBIDDEN)
                    return
            elif purpose == "signup":
                if any(item.get("phone") == phone for item in store["users"]):
                    self.send_json({"error": "Аккаунт с этим телефоном уже существует. Войдите в кабинет."}, HTTPStatus.CONFLICT)
                    return
            elif purpose == "login" and not any(item.get("phone") == phone for item in store["users"]):
                self.send_json({"error": "Аккаунт с этим телефоном не найден."}, HTTPStatus.NOT_FOUND)
                return
            elif purpose not in {"login", "register", "signup"}:
                self.send_json({"error": "Неизвестный способ входа."}, HTTPStatus.BAD_REQUEST)
                return
            code = f"{secrets.randbelow(1_000_000):06d}"
            LOGIN_CODES[phone] = {
                "code": code,
                "expires": time.time() + 300,
                "purpose": purpose,
                "inviteToken": str(body.get("inviteToken", "")),
            }
            response = {"ok": True, "expiresIn": 300}
            sms_mode = os.environ.get("CLASSROOM_SMS_MODE", "demo")
            if sms_mode == "demo":
                response["demoCode"] = code
            else:
                text = f"Classroom: ваш код подтверждения {code}"
                if not send_sms(phone, text):
                    self.send_json({"error": "Не удалось отправить SMS. Попробуйте позже."}, HTTPStatus.SERVICE_UNAVAILABLE)
                    return
            self.send_json(response)
            return
        if path == "/api/auth/verify-code":
            phone = normalize_phone(str(body.get("phone", "")))
            record = LOGIN_CODES.get(phone)
            if (
                not record
                or record["expires"] < time.time()
                or not hmac.compare_digest(record["code"], str(body.get("code", "")))
            ):
                self.send_json({"error": "Неверный или истекший код."}, HTTPStatus.UNAUTHORIZED)
                return
            user = next((item for item in store["users"] if item.get("phone") == phone), None)
            if not user:
                full_name = str(body.get("name", "")).strip()
                birth_date = valid_birth_date(str(body.get("birthDate", "")))
                if len(full_name.split()) < 2 or not birth_date:
                    self.send_json({"error": "Введите ФИО и корректную дату рождения."}, HTTPStatus.BAD_REQUEST)
                    return
                invitation = None
                if record["purpose"] == "register":
                    invitation = next(
                        (item for item in store["invitations"] if item["token"] == record["inviteToken"]),
                        None,
                    )
                    if not invitation or invitation.get("accepted"):
                        self.send_json({"error": "Приглашение недействительно."}, HTTPStatus.BAD_REQUEST)
                        return
                elif record["purpose"] != "signup":
                    self.send_json({"error": "Аккаунт с этим телефоном не найден."}, HTTPStatus.NOT_FOUND)
                    return
                new_password = str(body.get("password", "")).strip()
                if len(new_password) < 6:
                    self.send_json({"error": "Придумайте пароль не менее 6 символов."}, HTTPStatus.BAD_REQUEST)
                    return
                initials = "".join(part[:1].upper() for part in full_name.split()[:2]) or "ST"
                student_id = f"student-{secrets.token_hex(5)}"
                user = {
                    "id": student_id,
                    "phone": phone,
                    "email": "",
                    "password": password_record(new_password),
                    "role": "student",
                    "name": full_name,
                    "birthDate": birth_date,
                    "initials": initials,
                    "label": "Ученик",
                }
                store["users"].append(user)
                store["students"].append({"id": student_id, "name": full_name, "phone": phone, "birthDate": birth_date})
                store["attendance"][student_id] = "present"
                store["grades"][student_id] = ""
                store["submissions"][student_id] = {}
                save_store(store)
            if record["purpose"] == "register":
                invitation = next(
                    (item for item in store["invitations"] if item["token"] == record["inviteToken"]),
                    None,
                )
                if not invitation or invitation.get("accepted"):
                    self.send_json({"error": "Приглашение недействительно."}, HTTPStatus.BAD_REQUEST)
                    return
                group = next(
                    (item for item in store["groups"] if item["id"] == invitation["groupId"]), None
                )
                if user["id"] not in group["studentIds"]:
                    group["studentIds"].append(user["id"])
                invitation["accepted"] = True
                save_store(store)
            LOGIN_CODES.pop(phone, None)
            token = secrets.token_urlsafe(32)
            SESSIONS[token] = user["id"]
            self.send_json({"token": token, "profile": public_user(user)})
            return
        if path == "/api/auth/login-phone":
            phone = normalize_phone(str(body.get("phone", "")))
            password = str(body.get("password", ""))
            user = next((item for item in store["users"] if item.get("phone") == phone), None)
            if not user or not password_valid(password, user["password"]):
                self.send_json({"error": "Неверный телефон или пароль."}, HTTPStatus.UNAUTHORIZED)
                return
            token = secrets.token_urlsafe(32)
            SESSIONS[token] = user["id"]
            self.send_json({"token": token, "profile": public_user(user)})
            return
        if path == "/api/auth/login":
            email = str(body.get("email", "")).strip().lower()
            user = next((item for item in store["users"] if item["email"] == email), None)
            if not user or not password_valid(str(body.get("password", "")), user["password"]):
                self.send_json({"error": "Неверный email или пароль."}, HTTPStatus.UNAUTHORIZED)
                return
            token = secrets.token_urlsafe(32)
            SESSIONS[token] = user["id"]
            self.send_json({"token": token, "profile": public_user(user)})
            return
        if path == "/api/auth/register":
            invite_token = str(body.get("inviteToken", ""))
            invitation = next(
                (item for item in store["invitations"] if item["token"] == invite_token), None
            )
            if not invitation or invitation.get("accepted"):
                self.send_json({"error": "Приглашение недействительно."}, HTTPStatus.BAD_REQUEST)
                return
            email = str(body.get("email", "")).strip().lower()
            full_name = str(body.get("name", "")).strip()
            password = str(body.get("password", ""))
            if not full_name or "@" not in email or len(password) < 6:
                self.send_json({"error": "Проверьте имя, email и пароль."}, HTTPStatus.BAD_REQUEST)
                return
            if any(item["email"] == email for item in store["users"]):
                self.send_json({"error": "Пользователь с таким email уже есть."}, HTTPStatus.CONFLICT)
                return
            initials = "".join(part[:1].upper() for part in full_name.split()[:2]) or "ST"
            student_id = f"student-{secrets.token_hex(5)}"
            user = {
                "id": student_id,
                "email": email,
                "password": password_record(password),
                "role": "student",
                "name": full_name,
                "initials": initials,
                "label": "Ученик",
            }
            store["users"].append(user)
            store["students"].append({"id": student_id, "name": full_name})
            group = next(
                (item for item in store["groups"] if item["id"] == invitation["groupId"]), None
            )
            group["studentIds"].append(student_id)
            store["attendance"][student_id] = "present"
            store["grades"][student_id] = ""
            store["submissions"][student_id] = {}
            invitation["accepted"] = True
            save_store(store)
            token = secrets.token_urlsafe(32)
            SESSIONS[token] = user["id"]
            self.send_json({"token": token, "profile": public_user(user)}, HTTPStatus.CREATED)
            return
        user = self.require_user(store)
        if not user:
            return
        if path == "/api/auth/logout":
            auth = self.headers.get("Authorization", "")
            SESSIONS.pop(auth[7:] if auth.startswith("Bearer ") else "", None)
            self.send_json({"ok": True})
            return
        if path == "/api/video/reset":
            if not self.require_user(store, "teacher"):
                return
            lesson_id = str(body.get("lessonId", ""))
            VIDEO_EVENTS[lesson_id] = []
            ROOM_MESSAGES[lesson_id] = []
            ROOM_STATES.pop(lesson_id, None)
            room_state(lesson_id)["started"] = True
            self.send_json({"ok": True})
            return
        if path == "/api/video/presence":
            lesson_id = str(body.get("lessonId", ""))
            if not self.lesson_access(store, user, lesson_id):
                self.send_json({"error": "Урок не найден."}, HTTPStatus.NOT_FOUND)
                return
            room = room_state(lesson_id)
            if user["role"] == "student" and not room.get("started"):
                self.send_json(
                    {"error": "Урок еще не начат преподавателем."},
                    HTTPStatus.CONFLICT,
                )
                return
            if user["id"] in room["blocked"]:
                self.send_json({"error": "Преподаватель закрыл доступ к этому уроку."}, HTTPStatus.FORBIDDEN)
                return
            if body.get("action") == "leave":
                room["members"].pop(user["id"], None)
            else:
                member = room["members"].setdefault(
                    user["id"],
                    {
                        "id": user["id"],
                        "name": user["name"],
                        "initials": user["initials"],
                        "role": user["role"],
                        "admitted": user["role"] == "teacher" or room["settings"]["admission"] == "open",
                        "canMic": user["role"] == "teacher" or room["settings"]["allowStudentMic"],
                        "canCamera": user["role"] == "teacher" or room["settings"]["allowStudentCamera"],
                        "muted": user["role"] == "student" and room["settings"]["muteStudentsOnJoin"],
                        "cameraOff": user["role"] == "student" and room["settings"]["cameraOffOnJoin"],
                        "handRaised": False,
                        "micRequested": False,
                        "removed": False,
                    },
                )
                member["seenAt"] = time.time()
                reported_muted = bool(body.get("muted", member["muted"]))
                reported_camera_off = bool(body.get("cameraOff", member["cameraOff"]))
                member["muted"] = (
                    True if user["role"] == "student" and not member["canMic"] else reported_muted
                )
                member["cameraOff"] = (
                    True
                    if user["role"] == "student" and not member["canCamera"]
                    else reported_camera_off
                )
                if user["role"] == "student" and member["admitted"]:
                    store["attendance"][user["id"]] = "present"
                    save_store(store)
            self.send_json({"ok": True})
            return
        if path == "/api/video/settings":
            if not self.require_user(store, "teacher"):
                return
            lesson_id = str(body.get("lessonId", ""))
            if not self.lesson_access(store, user, lesson_id):
                self.send_json({"error": "Урок не найден."}, HTTPStatus.NOT_FOUND)
                return
            room = room_state(lesson_id)
            settings = room["settings"]
            for key in ("muteStudentsOnJoin", "cameraOffOnJoin", "allowStudentMic", "allowStudentCamera"):
                if key in body:
                    settings[key] = bool(body[key])
            if body.get("admission") in ("open", "approve"):
                settings["admission"] = body["admission"]
            for member in room["members"].values():
                if member["role"] != "student":
                    continue
                if settings["admission"] == "open":
                    member["admitted"] = True
                if not settings["allowStudentMic"]:
                    member["canMic"] = False
                    member["muted"] = True
                if not settings["allowStudentCamera"]:
                    member["canCamera"] = False
                    member["cameraOff"] = True
            self.send_json({"settings": settings})
            return
        if path == "/api/video/control":
            lesson_id = str(body.get("lessonId", ""))
            if not self.lesson_access(store, user, lesson_id):
                self.send_json({"error": "Урок не найден."}, HTTPStatus.NOT_FOUND)
                return
            room = room_state(lesson_id)
            action = str(body.get("action", ""))
            if user["role"] == "student":
                member = room["members"].get(user["id"])
                if not member or action not in ("requestMic", "raiseHand"):
                    self.send_json({"error": "Действие недоступно."}, HTTPStatus.FORBIDDEN)
                    return
                if action == "requestMic":
                    member["micRequested"] = True
                else:
                    member["handRaised"] = not member["handRaised"]
                self.send_json({"ok": True})
                return
            target_id = str(body.get("memberId", ""))
            targets = (
                [member for member in room["members"].values() if member["role"] == "student"]
                if action in ("muteAll", "cameraOffAll")
                else [room["members"].get(target_id)]
            )
            for member in [item for item in targets if item]:
                if action == "admit":
                    member["admitted"] = True
                elif action in ("mute", "muteAll"):
                    member["muted"] = True
                    member["canMic"] = False
                elif action == "allowMic":
                    member["canMic"] = True
                    member["micRequested"] = False
                elif action in ("cameraOff", "cameraOffAll"):
                    member["cameraOff"] = True
                    member["canCamera"] = False
                elif action == "allowCamera":
                    member["canCamera"] = True
                elif action in ("remove", "block"):
                    member["removed"] = True
                    member["muted"] = True
                    member["cameraOff"] = True
                    if action == "block":
                        room["blocked"][member["id"]] = True
            self.send_json({"ok": True})
            return
        if path == "/api/video/messages":
            lesson_id = str(body.get("lessonId", ""))
            if not self.lesson_access(store, user, lesson_id):
                self.send_json({"error": "Урок не найден."}, HTTPStatus.NOT_FOUND)
                return
            text = str(body.get("text", "")).strip()[:500]
            if not text:
                self.send_json({"error": "Введите сообщение."}, HTTPStatus.BAD_REQUEST)
                return
            message = {
                "id": secrets.token_hex(6),
                "from": user["name"],
                "userId": user["id"],
                "text": text,
                "time": time_label(),
            }
            ROOM_MESSAGES.setdefault(lesson_id, []).append(message)
            self.send_json(message, HTTPStatus.CREATED)
            return
        if path == "/api/video/signals":
            global VIDEO_SEQUENCE
            lesson_id = str(body.get("lessonId", ""))
            if not self.lesson_access(store, user, lesson_id):
                self.send_json({"error": "Урок не найден."}, HTTPStatus.NOT_FOUND)
                return
            VIDEO_SEQUENCE += 1
            event = {
                "sequence": VIDEO_SEQUENCE,
                "from": user["id"],
                "role": user["role"],
                "payload": body.get("payload", {}),
            }
            VIDEO_EVENTS.setdefault(lesson_id, []).append(event)
            self.send_json({"sequence": VIDEO_SEQUENCE}, HTTPStatus.CREATED)
            return
        if path == "/api/invitations":
            if not self.require_user(store, "teacher"):
                return
            group_id = str(body.get("groupId", ""))
            if not any(item["id"] == group_id for item in store["groups"]):
                self.send_json({"error": "Группа не найдена."}, HTTPStatus.BAD_REQUEST)
                return
            invitation = {
                "token": secrets.token_urlsafe(18),
                "groupId": group_id,
                "phone": normalize_phone(str(body.get("phone", ""))),
                "accepted": False,
            }
            if not invitation["phone"]:
                self.send_json({"error": "Введите номер телефона ученика или родителя."}, HTTPStatus.BAD_REQUEST)
                return
            store["invitations"].append(invitation)
            save_store(store)
            self.send_json(invitation, HTTPStatus.CREATED)
            return
        if path == "/api/lessons":
            if not self.require_user(store, "teacher"):
                return
            group = next((item for item in store["groups"] if item["title"] == body.get("group")), None)
            if not group:
                self.send_json({"error": "Группа не найдена."}, HTTPStatus.BAD_REQUEST)
                return
            lesson = {
                "id": f"lesson-{secrets.token_hex(5)}",
                "day": body.get("day"),
                "time": body.get("time"),
                "end": body.get("end"),
                "title": body.get("title"),
                "subject": group["course"],
                "group": group["title"],
                "live": False,
                "students": len(group["studentIds"]),
            }
            store["lessons"].append(lesson)
            save_store(store)
            self.send_json(lesson, HTTPStatus.CREATED)
            return
        if path == "/api/groups":
            if not self.require_user(store, "teacher"):
                return
            group = {
                "id": f"group-{secrets.token_hex(5)}",
                "title": body.get("title"),
                "course": body.get("course"),
                "schedule": body.get("schedule"),
                "studentIds": [],
            }
            store["groups"].append(group)
            save_store(store)
            self.send_json(group, HTTPStatus.CREATED)
            return
        if path == "/api/homework":
            if not self.require_user(store, "teacher"):
                return
            group_title = str(body.get("group", ""))
            if not any(group["title"] == group_title for group in store["groups"]):
                self.send_json({"error": "Группа не найдена."}, HTTPStatus.BAD_REQUEST)
                return
            task = {
                "id": f"hw-{secrets.token_hex(5)}",
                "group": group_title,
                "title": body.get("title"),
                "lesson": "Разговорная практика",
                "due": body.get("due"),
                "status": "new",
                "task": body.get("task"),
            }
            store["homework"].insert(0, task)
            save_store(store)
            self.send_json(task, HTTPStatus.CREATED)
            return
        if path == "/api/materials":
            if not self.require_user(store, "teacher"):
                return
            group_title = str(body.get("group", "")).strip()
            kind = str(body.get("kind", "link")).strip()
            title = str(body.get("title", "")).strip()
            description = str(body.get("description", "")).strip()[:1000]
            url = str(body.get("url", "")).strip()
            if (
                not title
                or kind not in {"video", "audio", "file", "link"}
                or not any(group["title"] == group_title for group in store["groups"])
            ):
                self.send_json({"error": "Заполните название, формат и группу материала."}, HTTPStatus.BAD_REQUEST)
                return
            attachment_record = None
            attachment = body.get("attachment")
            if attachment:
                name = Path(str(attachment.get("name", ""))).name
                content_type = str(attachment.get("type", ""))
                encoded = str(attachment.get("data", ""))
                allowed = (
                    content_type.startswith(("video/", "audio/"))
                    or content_type in {
                        "application/pdf",
                        "application/msword",
                        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                        "image/png",
                        "image/jpeg",
                    }
                    or name.lower().endswith((".mp4", ".mov", ".mp3", ".wav", ".pdf", ".doc", ".docx", ".png", ".jpg", ".jpeg"))
                )
                if not allowed or len(encoded) > 18_000_000:
                    self.send_json({"error": "Допустимы видео, аудио, PDF, Word и изображения до 12 МБ."}, HTTPStatus.BAD_REQUEST)
                    return
                file_id = secrets.token_urlsafe(12)
                store["files"][file_id] = {"name": name, "type": content_type, "data": encoded}
                attachment_record = {"id": file_id, "name": name, "type": content_type}
            if not attachment_record and (not url.startswith("https://") and not url.startswith("http://")):
                self.send_json({"error": "Загрузите файл или добавьте корректную ссылку."}, HTTPStatus.BAD_REQUEST)
                return
            material = {
                "id": f"material-{secrets.token_hex(5)}",
                "group": group_title,
                "title": title,
                "kind": kind,
                "description": description,
                "url": url if not attachment_record else "",
                "file": attachment_record,
                "author": user["name"],
            }
            store["materials"].insert(0, material)
            save_store(store)
            self.send_json(material, HTTPStatus.CREATED)
            return
        if path.startswith("/api/materials/") and path.endswith("/complete"):
            if user["role"] != "student":
                self.send_json({"error": "Отметка доступна ученику."}, HTTPStatus.FORBIDDEN)
                return
            material_id = path.split("/")[3]
            material = next((item for item in store["materials"] if item["id"] == material_id), None)
            group_titles = {
                group["title"] for group in store["groups"] if user["id"] in group["studentIds"]
            }
            if not material or material["group"] not in group_titles:
                self.send_json({"error": "Материал недоступен."}, HTTPStatus.NOT_FOUND)
                return
            viewed = store["materialProgress"].setdefault(user["id"], [])
            if material_id not in viewed:
                viewed.append(material_id)
            save_store(store)
            self.send_json({"ok": True, "materialId": material_id})
            return
        if path == "/api/messages":
            text = str(body.get("text", "")).strip()[:1000]
            if not text:
                self.send_json({"error": "Введите вопрос или сообщение."}, HTTPStatus.BAD_REQUEST)
                return
            message = {
                "from": user["name"],
                "userId": user["id"],
                "text": text,
                "time": time_label(),
                "unread": user["role"] == "student",
                "kind": "question" if user["role"] == "student" else "reply",
            }
            store["messages"].insert(0, message)
            save_store(store)
            self.send_json(message, HTTPStatus.CREATED)
            return
        if path == "/api/assessments":
            if not self.require_user(store, "teacher"):
                return
            group_title = str(body.get("group", ""))
            questions = body.get("questions", [])
            if not any(group["title"] == group_title for group in store["groups"]) or not questions:
                self.send_json({"error": "Выберите группу и добавьте вопросы."}, HTTPStatus.BAD_REQUEST)
                return
            normalized_questions = []
            for question in questions[:40]:
                question_type = str(question.get("type", "single"))
                if question_type not in {"single", "multiple", "text", "file"}:
                    self.send_json({"error": "Неизвестный тип вопроса."}, HTTPStatus.BAD_REQUEST)
                    return
                normalized = {
                    "text": str(question["text"]).strip(),
                    "type": question_type,
                    "points": max(1, int(question.get("points", 1))),
                }
                if not normalized["text"]:
                    self.send_json({"error": "Укажите формулировку каждого вопроса."}, HTTPStatus.BAD_REQUEST)
                    return
                if question_type in {"single", "multiple"}:
                    options = [str(option).strip() for option in question.get("options", [])][:4]
                    correct = [int(option) for option in question.get("correct", []) if int(option) in range(4)]
                    if len(options) != 4 or not all(options) or not correct or (question_type == "single" and len(correct) != 1):
                        self.send_json({"error": "Заполните четыре варианта и отметьте правильные ответы."}, HTTPStatus.BAD_REQUEST)
                        return
                    normalized["options"] = options
                    normalized["correct"] = sorted(set(correct))
                elif question_type == "text":
                    correct_text = str(question.get("correctText", "")).strip()
                    if not correct_text:
                        self.send_json({"error": "Для текстового вопроса укажите правильный ответ."}, HTTPStatus.BAD_REQUEST)
                        return
                    normalized["correctText"] = correct_text
                    normalized["options"] = []
                else:
                    normalized["options"] = []
                normalized_questions.append(normalized)
            assessment = {
                "id": f"test-{secrets.token_hex(5)}",
                "kind": "exam" if body.get("kind") == "exam" else "quiz",
                "title": str(body.get("title", "")).strip(),
                "group": group_title,
                "questions": normalized_questions,
                "timeLimit": max(0, int(body.get("timeLimit", 0))),
                "totalPoints": sum(item["points"] for item in normalized_questions),
            }
            store["assessments"].insert(0, assessment)
            save_store(store)
            self.send_json(assessment, HTTPStatus.CREATED)
            return
        if path.startswith("/api/assessments/") and path.endswith("/submit"):
            if user["role"] != "student":
                self.send_json({"error": "Только ученик может пройти работу."}, HTTPStatus.FORBIDDEN)
                return
            assessment_id = path.split("/")[3]
            assessment = next((item for item in store["assessments"] if item["id"] == assessment_id), None)
            answers = body.get("answers", [])
            if not assessment:
                self.send_json({"error": "Работа не найдена."}, HTTPStatus.NOT_FOUND)
                return
            score = 0
            stored_answers = []
            pending_review = False
            for index, question in enumerate(assessment["questions"]):
                answer = answers[index] if index < len(answers) else None
                question_type = question.get("type", "single")
                if question_type == "single":
                    value = int(answer) if answer is not None else -1
                    stored_answers.append(value)
                    if [value] == question["correct"]:
                        score += question["points"]
                elif question_type == "multiple":
                    selected = sorted(set(int(value) for value in (answer or []) if int(value) in range(4)))
                    stored_answers.append(selected)
                    if selected == question["correct"]:
                        score += question["points"]
                elif question_type == "text":
                    text_answer = str(answer or "").strip()
                    stored_answers.append(text_answer)
                    if text_answer.casefold() == question["correctText"].casefold():
                        score += question["points"]
                else:
                    pending_review = True
                    file_record = None
                    if isinstance(answer, dict):
                        name = Path(str(answer.get("name", ""))).name
                        content_type = str(answer.get("type", ""))
                        encoded = str(answer.get("data", ""))
                        allowed = (
                            content_type in {
                                "application/pdf",
                                "application/msword",
                                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                                "image/png",
                                "image/jpeg",
                            }
                            or name.lower().endswith((".pdf", ".doc", ".docx", ".png", ".jpg", ".jpeg"))
                        )
                        if allowed and encoded and len(encoded) <= 7_000_000:
                            file_id = secrets.token_urlsafe(12)
                            store["files"][file_id] = {"name": name, "type": content_type, "data": encoded}
                            file_record = {"id": file_id, "name": name, "type": content_type}
                    if not file_record:
                        self.send_json(
                            {"error": "Для этого вопроса загрузите PDF, Word, PNG или JPG."},
                            HTTPStatus.BAD_REQUEST,
                        )
                        return
                    stored_answers.append({"file": file_record})
            result = {
                "score": score,
                "autoScore": score,
                "total": assessment["totalPoints"],
                "answers": stored_answers,
                "pendingReview": pending_review,
                "comment": "",
            }
            store["assessmentResults"].setdefault(user["id"], {})[assessment_id] = result
            save_store(store)
            self.send_json(result)
            return
        if path.startswith("/api/assessments/") and path.endswith("/review"):
            if user["role"] != "teacher":
                self.send_json({"error": "Только преподаватель может проверить работу."}, HTTPStatus.FORBIDDEN)
                return
            assessment_id = path.split("/")[3]
            assessment = next((item for item in store["assessments"] if item["id"] == assessment_id), None)
            student_id = str(body.get("studentId", ""))
            result = store["assessmentResults"].get(student_id, {}).get(assessment_id)
            if not assessment or not result:
                self.send_json({"error": "Сданная работа не найдена."}, HTTPStatus.NOT_FOUND)
                return
            try:
                score = int(body.get("score", result.get("score", 0)))
            except (TypeError, ValueError):
                self.send_json({"error": "Укажите итоговый балл."}, HTTPStatus.BAD_REQUEST)
                return
            if score < 0 or score > assessment["totalPoints"]:
                self.send_json({"error": "Балл должен быть в пределах максимума работы."}, HTTPStatus.BAD_REQUEST)
                return
            result.update({
                "score": score,
                "pendingReview": False,
                "comment": str(body.get("comment", "")).strip()[:1000],
                "reviewedAt": time_label(),
                "reviewedBy": user["name"],
            })
            save_store(store)
            self.send_json(result)
            return
        if path.startswith("/api/homework/") and path.endswith("/submit"):
            if user["role"] != "student":
                self.send_json({"error": "Только ученик может сдать задание."}, HTTPStatus.FORBIDDEN)
                return
            task_id = path.split("/")[3]
            submission = {"submitted": True, "note": str(body.get("note", "")).strip()[:1000]}
            attachment = body.get("attachment")
            if attachment:
                name = Path(str(attachment.get("name", ""))).name
                content_type = str(attachment.get("type", ""))
                encoded = str(attachment.get("data", ""))
                allowed = (
                    content_type in {
                        "application/pdf",
                        "application/msword",
                        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                        "image/png",
                        "image/jpeg",
                    }
                    or name.lower().endswith((".pdf", ".doc", ".docx", ".png", ".jpg", ".jpeg"))
                )
                if not allowed or len(encoded) > 7_000_000:
                    self.send_json({"error": "Допустимы PDF, Word, PNG или JPG до 5 МБ."}, HTTPStatus.BAD_REQUEST)
                    return
                file_id = secrets.token_urlsafe(12)
                store["files"][file_id] = {"name": name, "type": content_type, "data": encoded}
                submission["file"] = {"id": file_id, "name": name, "type": content_type}
            store["submissions"].setdefault(user["id"], {})[task_id] = submission
            save_store(store)
            self.send_json({"ok": True})
            return
        if path.startswith("/api/groups/") and path.endswith("/students"):
            if not self.require_user(store, "teacher"):
                return
            group_id = path.split("/")[3]
            group = next((item for item in store["groups"] if item["id"] == group_id), None)
            if not group:
                self.send_json({"error": "Группа не найдена."}, HTTPStatus.NOT_FOUND)
                return
            student = {"id": f"student-{secrets.token_hex(5)}", "name": body.get("name")}
            store["students"].append(student)
            group["studentIds"].append(student["id"])
            store["attendance"][student["id"]] = "present"
            store["grades"][student["id"]] = ""
            save_store(store)
            self.send_json(student, HTTPStatus.CREATED)
            return
        if path.startswith("/api/groups/") and path.endswith("/add-by-phone"):
            if not self.require_user(store, "teacher"):
                return
            group_id = path.split("/")[3]
            group = next((item for item in store["groups"] if item["id"] == group_id), None)
            if not group:
                self.send_json({"error": "Группа не найдена."}, HTTPStatus.NOT_FOUND)
                return
            phone = normalize_phone(str(body.get("phone", "")))
            if not phone:
                self.send_json({"error": "Введите корректный номер телефона."}, HTTPStatus.BAD_REQUEST)
                return
            existing_user = next((item for item in store["users"] if item.get("phone") == phone), None)
            if not existing_user:
                self.send_json({"error": "Ученик с таким номером не зарегистрирован."}, HTTPStatus.NOT_FOUND)
                return
            if existing_user["id"] in group["studentIds"]:
                self.send_json({"error": "Этот ученик уже в группе."}, HTTPStatus.CONFLICT)
                return
            group["studentIds"].append(existing_user["id"])
            if not any(s["id"] == existing_user["id"] for s in store["students"]):
                store["students"].append({"id": existing_user["id"], "name": existing_user["name"], "phone": phone})
            store["attendance"].setdefault(existing_user["id"], "present")
            store["grades"].setdefault(existing_user["id"], "")
            store["submissions"].setdefault(existing_user["id"], {})
            save_store(store)
            self.send_json({"id": existing_user["id"], "name": existing_user["name"], "phone": phone}, HTTPStatus.CREATED)
            return
        self.send_json({"error": "Маршрут не найден."}, HTTPStatus.NOT_FOUND)

    def do_PATCH(self) -> None:
        path = urlparse(self.path).path
        store = load_store()
        if not self.require_user(store, "teacher"):
            return
        body = self.json_body()
        if path.startswith("/api/students/") and path.endswith("/record"):
            student_id = path.split("/")[3]
            if "attendance" in body:
                store["attendance"][student_id] = body["attendance"]
            if "grade" in body:
                store["grades"][student_id] = body["grade"]
            save_store(store)
            self.send_json({"ok": True})
            return
        self.send_json({"error": "Маршрут не найден."}, HTTPStatus.NOT_FOUND)

    def log_message(self, fmt: str, *args) -> None:
        sys.stdout.write(f"[Classroom] {fmt % args}\n")


if __name__ == "__main__":
    apply_test_credentials(load_store())
    print(f"Classroom running at http://{HOST}:{PORT}/school-app/")
    ThreadingHTTPServer((HOST, PORT), ClassroomHandler).serve_forever()
