import hmac
import logging
from asyncio import sleep
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from functools import partial
from typing import List, Optional, TypedDict

import swisseph as swe
from fastapi import FastAPI, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse, Response
from flatlib import const
from google import genai
from google.genai import errors, types
from pydantic import BaseModel, Field

if __package__:
    from . import config
    from .prompts import PROMPT_LIBRARY, SAFETY_INSTRUCTION, format_thai_prompt_date
else:
    import config
    from prompts import PROMPT_LIBRARY, SAFETY_INSTRUCTION, format_thai_prompt_date


logger = logging.getLogger(__name__)


class HealthCheckAccessFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        args = record.args
        if not isinstance(args, tuple) or len(args) != 5:
            return True

        _, method, request_target, _, status = args
        return not (
            method == "GET"
            and isinstance(request_target, str)
            and request_target.partition("?")[0] == "/health"
            and status == 200
        )


logging.getLogger("uvicorn.access").addFilter(HealthCheckAccessFilter())


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    if not config.PYTHON_API_SHARED_SECRET:
        logger.warning("PYTHON_API_SHARED_SECRET is not configured. Requests will be rejected.")

    app.state.gemini_client = None
    if not config.GEMINI_API_KEY:
        yield
        return

    with genai.Client(
        api_key=config.GEMINI_API_KEY,
        vertexai=False,
        http_options=types.HttpOptions(
            api_version="v1beta",
            retry_options=types.HttpRetryOptions(attempts=1),
        ),
    ) as client:
        app.state.gemini_client = client
        yield


app = FastAPI(
    title="MuteGPT AI Brain",
    lifespan=lifespan,
    docs_url="/docs" if config.SHOW_API_DOCS else None,
    redoc_url="/redoc" if config.SHOW_API_DOCS else None,
    openapi_url="/openapi.json" if config.SHOW_API_DOCS else None,
    swagger_ui_oauth2_redirect_url="/docs/oauth2-redirect" if config.SHOW_API_DOCS else None,
)
PUBLIC_GET_PATHS = {
    "/health", app.docs_url, app.redoc_url, app.openapi_url, app.swagger_ui_oauth2_redirect_url
}


@app.middleware("http")
async def require_gateway_secret(
    request: Request, call_next: Callable[[Request], Awaitable[Response]]
) -> Response:
    if not config.PYTHON_API_SHARED_SECRET:
        return JSONResponse(status_code=503, content={"detail": "Service unavailable"})

    if request.method == "GET" and request.url.path in PUBLIC_GET_PATHS:
        return await call_next(request)

    provided_secret = request.headers.get("X-Python-API-Secret", "").encode("utf-8")
    if not hmac.compare_digest(provided_secret, config.PYTHON_API_SHARED_SECRET):
        return JSONResponse(status_code=403, content={"detail": "Forbidden"})

    return await call_next(request)


@app.get("/health", include_in_schema=False)
async def health_check() -> dict[str, str]:
    return {"status": "ok", "commit": config.DEPLOYED_COMMIT}

async def generate_reading_text(system_instruction: str, prompt: str) -> str:
    client = app.state.gemini_client
    if client is None:
        raise RuntimeError("GEMINI_API_KEY is not configured")

    generate_content = partial(
        client.models.generate_content,
        model=config.GEMINI_MODEL,
        contents=prompt,
        config=types.GenerateContentConfig(system_instruction=system_instruction + SAFETY_INSTRUCTION),
    )
    try:
        response = await run_in_threadpool(generate_content)
    except errors.APIError as error:
        if error.code != 503:
            raise
        await sleep(2)
        response = await run_in_threadpool(generate_content)

    if response.text is None:
        raise RuntimeError("Gemini did not return a text reading")
    return response.text


class ChatRequest(BaseModel):
    name: str = "ลูกดวง"
    full_name: Optional[str] = None
    nickname: Optional[str] = None
    birthdate: str
    birthtime: str = ""
    fan_birthdate: Optional[str] = None
    status: str = "SINGLE"
    question: str
    category: str = "LOVE"

class NumerologyRequest(BaseModel):
    name: str = "ผู้ใช้"
    full_name: Optional[str] = None
    nickname: Optional[str] = None
    birthdate: str = ""
    category: str = "general"
    category_label: str = "ทั่วไป"
    number_input: str
    question: str = ""
    mode: str = "NUMEROLOGY"

class ColorRequest(BaseModel):
    name: str = "ผู้ใช้"
    full_name: Optional[str] = None
    nickname: Optional[str] = None
    birthdate: str = ""
    category: str = "general"
    category_label: str = "วิเคราะห์สีทั่วไป"
    question: str
    mode: str = "LUCKY_COLOR"

class ThaiAstrologyRequest(BaseModel):
    name: str = "ผู้ใช้"
    full_name: Optional[str] = None
    nickname: Optional[str] = None
    birthdate: str
    birthtime: str = ""
    birthtime_unknown: bool = False
    birth_location: str = "กรุงเทพมหานคร"
    birth_lat: Optional[str] = None
    birth_lon: Optional[str] = None
    current_date: str = ""
    current_time: str = ""
    current_location: str = "กรุงเทพมหานคร"
    current_lat: Optional[str] = None
    current_lon: Optional[str] = None
    question: str
    mode: str = "THAI_ASTROLOGY"

class TarotCard(BaseModel):
    name: str
    type: str = ""
    meaning: str = ""
    position: Optional[str] = None

class TarotRequest(BaseModel):
    name: str = "ผู้ใช้"
    full_name: Optional[str] = None
    nickname: Optional[str] = None
    birthdate: str = ""
    category: str = "daily"
    category_label: str = "ดวงรายวัน"
    subcategory: str = ""
    subcategory_label: str = ""
    spread_type: str = "fan1"
    question: str
    cards: List[TarotCard] = Field(default_factory=list)
    mode: str = "TAROT_READING"

class RootNumber(TypedDict):
    digits: list[int]
    steps: list[int]
    root: int


class SiderealChart(TypedDict):
    jd: float
    asc_lon: float
    mc_lon: float
    planets: list[str]
    houses: list[str]


def calculate_root_number(value: str) -> RootNumber | None:
    digits = [int(ch) for ch in value if ch.isdigit()]
    if not digits:
        return None

    total = sum(digits)
    steps = [total]
    while total > 9:
        total = sum(int(ch) for ch in str(total))
        steps.append(total)

    return {
        "digits": digits,
        "steps": steps,
        "root": total,
    }

def get_display_name(name: str, full_name: Optional[str] = None, nickname: Optional[str] = None) -> str:
    return nickname or full_name or name

def get_name_context(name: str, full_name: Optional[str] = None, nickname: Optional[str] = None) -> str:
    return f"- ชื่อเต็ม: {full_name or 'ไม่ระบุ'}\n- ชื่อเล่น: {nickname or 'ไม่ระบุ'}\n- ชื่อที่ใช้เรียกในคำตอบ: {get_display_name(name, full_name, nickname)}"

SIGN_TH = {
    "Aries": "เมษ",
    "Taurus": "พฤษภ",
    "Gemini": "เมถุน",
    "Cancer": "กรกฎ",
    "Leo": "สิงห์",
    "Virgo": "กันย์",
    "Libra": "ตุลย์",
    "Scorpio": "พิจิก",
    "Sagittarius": "ธนู",
    "Capricorn": "มังกร",
    "Aquarius": "กุมภ์",
    "Pisces": "มีน",
}

SIGN_ORDER = [
    "Aries",
    "Taurus",
    "Gemini",
    "Cancer",
    "Leo",
    "Virgo",
    "Libra",
    "Scorpio",
    "Sagittarius",
    "Capricorn",
    "Aquarius",
    "Pisces",
]

SWE_PLANETS = [
    (swe.SUN, const.SUN),
    (swe.MOON, const.MOON),
    (swe.MARS, const.MARS),
    (swe.MERCURY, const.MERCURY),
    (swe.JUPITER, const.JUPITER),
    (swe.VENUS, const.VENUS),
    (swe.SATURN, const.SATURN),
]

PLANET_TH = {
    const.SUN: "อาทิตย์ (๑)",
    const.MOON: "จันทร์ (๒)",
    const.MARS: "อังคาร (๓)",
    const.MERCURY: "พุธ (๔)",
    const.JUPITER: "พฤหัส (๕)",
    const.VENUS: "ศุกร์ (๖)",
    const.SATURN: "เสาร์ (๗)",
}

SIGN_RULERS_TH = {
    "Aries": "อังคาร (๓)",
    "Taurus": "ศุกร์ (๖)",
    "Gemini": "พุธ (๔)",
    "Cancer": "จันทร์ (๒)",
    "Leo": "อาทิตย์ (๑)",
    "Virgo": "พุธ (๔)",
    "Libra": "ศุกร์ (๖)",
    "Scorpio": "อังคาร (๓)",
    "Sagittarius": "พฤหัส (๕)",
    "Capricorn": "เสาร์ (๗)",
    "Aquarius": "เสาร์ (๗)",
    "Pisces": "พฤหัส (๕)",
}

HOUSE_TH = {
    1: "ตนุ/ตัวตน",
    2: "กดุมภะ/การเงิน",
    3: "สหัชชะ/การสื่อสาร",
    4: "พันธุ/บ้านครอบครัว",
    5: "ปุตตะ/ความคิดสร้างสรรค์",
    6: "อริ/งานหนักสุขภาพ",
    7: "ปัตนิ/คู่ครองหุ้นส่วน",
    8: "มรณะ/การเปลี่ยนแปลง",
    9: "ศุภะ/ความรู้ไกล",
    10: "กัมมะ/การงาน",
    11: "ลาภะ/เครือข่ายโอกาส",
    12: "วินาศ/เบื้องหลัง",
}

def sign_th(sign: str) -> str:
    return SIGN_TH.get(sign, sign or "ไม่ระบุ")

def parse_float(value: str | float | None) -> float | None:
    try:
        if value in (None, ""):
            return None
        return float(value)
    except (TypeError, ValueError):
        return None

def parse_chart_datetime(date_str: str, time_str: str) -> datetime | None:
    if not date_str:
        return None
    normalized_date = date_str.replace("/", "-")
    normalized_time = normalize_chart_time(time_str)
    try:
        local_dt = datetime.strptime(f"{normalized_date} {normalized_time}", "%Y-%m-%d %H:%M")
    except ValueError:
        return None

    # User inputs are stored as Thailand local time. Swiss Ephemeris expects UT.
    return local_dt.replace(tzinfo=config.THAILAND_TIMEZONE).astimezone(timezone.utc)

def julian_day_ut(date_str: str, time_str: str) -> float | None:
    dt = parse_chart_datetime(date_str, time_str)
    if dt is None:
        return None
    hour = dt.hour + (dt.minute / 60) + (dt.second / 3600)
    return swe.julday(dt.year, dt.month, dt.day, hour, swe.GREG_CAL)

def lon_to_sign(lon: float) -> tuple[str, float]:
    normalized = lon % 360
    sign_index = int(normalized // 30)
    sign = SIGN_ORDER[sign_index]
    signlon = normalized % 30
    return sign, signlon

def sidereal_position_text(lon: float) -> str:
    sign, signlon = lon_to_sign(lon)
    return f"{sign_th(sign)} {signlon:.2f}°"

def get_swe_planet_positions(jd: float, sidereal: bool = False) -> list[str]:
    flags = swe.FLG_SWIEPH | swe.FLG_SPEED
    if sidereal:
        swe.set_sid_mode(swe.SIDM_LAHIRI)
        flags |= swe.FLG_SIDEREAL

    rows = []
    for swe_id, flatlib_id in SWE_PLANETS:
        values, _ = swe.calc_ut(jd, swe_id, flags)
        rows.append(f"{PLANET_TH.get(flatlib_id, flatlib_id)} อยู่ราศี{sidereal_position_text(values[0])}")
    return rows

def get_whole_sign_houses(asc_lon: float) -> list[str]:
    asc_sign, _ = lon_to_sign(asc_lon)
    asc_index = SIGN_ORDER.index(asc_sign)
    houses = []
    for house_no in range(1, 13):
        sign = SIGN_ORDER[(asc_index + house_no - 1) % 12]
        ruler = SIGN_RULERS_TH.get(sign, "ไม่ระบุ")
        houses.append(f"ภพ {house_no} {HOUSE_TH.get(house_no, '')}: ราศี{sign_th(sign)} เจ้าเรือน {ruler}")
    return houses

def build_sidereal_chart_data(
    date_str: str, time_str: str, lat: str | float | None, lon: str | float | None
) -> SiderealChart | None:
    lat_value = parse_float(lat)
    lon_value = parse_float(lon)
    jd = julian_day_ut(date_str, time_str)
    if jd is None or lat_value is None or lon_value is None:
        return None

    swe.set_sid_mode(swe.SIDM_LAHIRI)
    _, ascmc = swe.houses_ex(jd, lat_value, lon_value, b"W", swe.FLG_SIDEREAL)
    asc_lon = ascmc[0]
    mc_lon = ascmc[1]
    return {
        "jd": jd,
        "asc_lon": asc_lon,
        "mc_lon": mc_lon,
        "planets": get_swe_planet_positions(jd, sidereal=True),
        "houses": get_whole_sign_houses(asc_lon),
    }

def normalize_chart_time(time_str: str) -> str:
    if not time_str:
        return "12:00"
    parts = time_str.split(":")
    if len(parts) >= 2:
        return f"{parts[0].zfill(2)}:{parts[1].zfill(2)}"
    return time_str

def get_natal_chart_context(req: ThaiAstrologyRequest) -> str:
    try:
        if req.birthtime_unknown or not req.birthtime:
            return "ผู้ใช้ไม่ได้ระบุเวลาเกิด จึงไม่คำนวณลัคนา ภพ หรือดาวเจ้าเรือนจากเวลาเกิด ให้ตีความจากวันเกิด สถานที่เกิด และดาวจรเท่าที่มี พร้อมระบุข้อจำกัดอย่างสั้น ๆ"

        chart_data = build_sidereal_chart_data(req.birthdate, req.birthtime, req.birth_lat, req.birth_lon)
        if chart_data is None:
            return "ยังคำนวณพื้นดวงจริงไม่ได้ เพราะวัน/เวลา/พิกัดเกิดไม่ครบ ให้ตีความจากข้อมูลเกิดที่มีและระบุข้อจำกัดอย่างสั้น ๆ"

        planet_rows = chart_data["planets"]
        house_rows = chart_data["houses"]

        sections = [
            f"ระบบคำนวณพื้นดวงแบบนิรายนะ Lahiri โดยใช้เวลาไทย UTC+7 และพิกัดเกิด",
            f"ลัคนาคำนวณจากเวลาและพิกัดเกิด: ราศี{sidereal_position_text(chart_data['asc_lon'])}",
            f"MC/จุดกัมมะโดยประมาณ: ราศี{sidereal_position_text(chart_data['mc_lon'])}",
            "ดาวเดิม: " + "; ".join(planet_rows),
        ]
        if house_rows:
            sections.append("ภพและดาวเจ้าเรือนโดยประมาณ: " + "; ".join(house_rows))
        else:
            sections.append("ระบบยังคำนวณภพไม่ได้ในรอบนี้ ให้ใช้ลัคนาและดาวเดิมเป็นหลัก")

        return "\n".join(sections)
    except Exception:
        logger.exception("Natal chart calculation failed")
        return "คำนวณพื้นดวงจริงไม่สำเร็จในรอบนี้ ให้ตีความจากข้อมูลเกิด/ดาวจรเท่าที่มี และห้ามอ้างลัคนา ภพ หรือเจ้าเรือนแบบฟันธง"

def get_current_transits(
    date_str: str | None = None,
    time_str: str | None = None,
    sidereal: bool = False,
) -> str:
    """คำนวณตำแหน่งดาวจรด้วย Swiss Ephemeris"""
    try:
        now = datetime.now(config.THAILAND_TIMEZONE)
        chart_date = date_str or now.strftime("%Y-%m-%d")
        chart_time = time_str or now.strftime("%H:%M")
        jd = julian_day_ut(chart_date, chart_time)
        if jd is None:
            return "ไม่สามารถคำนวณดาวจรได้ เพราะวันที่หรือเวลาไม่ถูกต้อง"

        return "; ".join(get_swe_planet_positions(jd, sidereal=sidereal))
    except Exception:
        logger.exception("Transit calculation failed")
        return "ไม่สามารถดึงข้อมูลดวงดาวแบบ Real-time ได้ในขณะนี้"

def get_thai_zodiac(date_str: str) -> str:
    try:
        dt = datetime.strptime(date_str, "%Y-%m-%d")
        day, month = dt.day, dt.month
        if (month == 4 and day >= 13) or (month == 5 and day <= 13): return "เมษ"
        elif (month == 5 and day >= 14) or (month == 6 and day <= 14): return "พฤษภ"
        elif (month == 6 and day >= 15) or (month == 7 and day <= 15): return "เมถุน"
        elif (month == 7 and day >= 16) or (month == 8 and day <= 16): return "กรกฎ"
        elif (month == 8 and day >= 17) or (month == 9 and day <= 16): return "สิงห์"
        elif (month == 9 and day >= 17) or (month == 10 and day <= 16): return "กันย์"
        elif (month == 10 and day >= 17) or (month == 11 and day <= 15): return "ตุลย์"
        elif (month == 11 and day >= 16) or (month == 12 and day <= 15): return "พิจิก"
        elif (month == 12 and day >= 16) or (month == 1 and day <= 14): return "ธนู"
        elif (month == 1 and day >= 15) or (month == 2 and day <= 12): return "มังกร"
        elif (month == 2 and day >= 13) or (month == 3 and day <= 13): return "กุมภ์"
        else: return "มีน"
    except (TypeError, ValueError):
        return "ไม่ระบุ"

def reading_http_error(reading: str, error: Exception) -> HTTPException:
    logger.exception("%s request failed", reading)
    if isinstance(error, errors.APIError) and error.code == 503:
        return HTTPException(status_code=503, detail="The reading service is temporarily unavailable.")

    if isinstance(error, errors.APIError) and error.code == 429:
        return HTTPException(
            status_code=429,
            detail="Gemini API quota exceeded. Please wait and try again later, or check the Gemini API plan and billing settings.",
        )

    return HTTPException(status_code=500, detail="Unable to process the reading. Please try again later.")


@app.post("/api/v1/horoscope", response_model=None)
async def get_horoscope(req: ChatRequest) -> dict[str, object]:
    try:
        display_name = get_display_name(req.name, req.full_name, req.nickname)
        name_context = get_name_context(req.name, req.full_name, req.nickname)
        zodiac = get_thai_zodiac(req.birthdate)
        partner_context = "- ข้อมูลอีกฝ่าย: ไม่มี"
        if req.fan_birthdate:
            partner_zodiac = get_thai_zodiac(req.fan_birthdate)
            partner_context = f"- ข้อมูลอีกฝ่าย: วันเกิด {req.fan_birthdate}, ราศี {partner_zodiac}"
        
        # ข้อมูลวันเวลาปัจจุบัน
        now = datetime.now(config.THAILAND_TIMEZONE)
        current_date_str = format_thai_prompt_date(now.date())
        
        # คำนวณตำแหน่งดาวจรทั่วไปสำหรับหมวดดูดวงหลัก
        current_planets_data = get_current_transits()
        
        prompt_config = PROMPT_LIBRARY.get(req.category, PROMPT_LIBRARY["GENERAL"])
        birthtime_text = req.birthtime or "ไม่ระบุเวลาเกิด"
        
        system_instruction = prompt_config["system"].format(
            name=display_name,
            name_context=name_context,
            zodiac=zodiac,
            birthdate=req.birthdate,
            birthtime=birthtime_text,
            partner_context=partner_context,
            status=req.status,
            current_date=current_date_str,
            current_planets_data=current_planets_data
        )
        
        prompt = f"ลูกดวงถามว่า: {req.question}"
        prediction = await generate_reading_text(system_instruction, prompt)
        
        return {
            "zodiac": zodiac,
            "prediction": prediction,
            "status": "success",
            "transits": current_planets_data # ส่งกลับไปให้หน้าบ้านเผื่ออยากแสดงผล
        }
    except Exception as e:
        raise reading_http_error("Horoscope", e) from e

@app.post("/api/v1/numerology", response_model=None)
async def get_numerology(req: NumerologyRequest) -> dict[str, object]:
    try:
        display_name = get_display_name(req.name, req.full_name, req.nickname)
        name_context = get_name_context(req.name, req.full_name, req.nickname)
        root_data = calculate_root_number(req.number_input)
        if root_data is None:
            raise HTTPException(status_code=400, detail="Please provide at least one digit for numerology analysis.")

        now = datetime.now(config.THAILAND_TIMEZONE)
        current_date_str = format_thai_prompt_date(now.date())
        steps_text = " -> ".join(str(step) for step in root_data["steps"])

        prompt_key = "NUMBER_OVERVIEW" if req.mode == "NUMBER_OVERVIEW" else "NUMEROLOGY"
        system_instruction = PROMPT_LIBRARY[prompt_key]["system"].format(
            name=display_name,
            name_context=name_context,
            birthdate=req.birthdate or "ไม่ระบุ",
            current_date=current_date_str,
            category=req.category,
            category_label=req.category_label,
            number_input=req.number_input,
            calculation_steps=steps_text,
            root_number=root_data["root"],
        )

        user_prompt = f"""
ผู้ใช้ถาม/ส่งเลขมาว่า: {req.question or req.number_input}

ช่วยวิเคราะห์เลขนี้ให้ตรงกับหมวด {req.category_label} โดยเริ่มตอบได้เลย ไม่ต้องอธิบายขั้นตอนระบบ
"""

        prediction = await generate_reading_text(system_instruction, user_prompt)

        return {
            "root_number": root_data["root"],
            "calculation_steps": root_data["steps"],
            "prediction": prediction,
            "status": "success",
        }
    except HTTPException:
        raise
    except Exception as e:
        raise reading_http_error("Numerology", e) from e

@app.post("/api/v1/lucky-color", response_model=None)
async def get_lucky_color(req: ColorRequest) -> dict[str, object]:
    try:
        display_name = get_display_name(req.name, req.full_name, req.nickname)
        name_context = get_name_context(req.name, req.full_name, req.nickname)
        birthdate_text = req.birthdate or "ไม่ระบุ"
        zodiac = get_thai_zodiac(req.birthdate) if req.birthdate else "ไม่ระบุ"

        now = datetime.now(config.THAILAND_TIMEZONE)
        current_date_str = format_thai_prompt_date(now.date())

        prompt_key = "COLOR_OVERVIEW" if req.mode == "COLOR_OVERVIEW" else "LUCKY_COLOR"
        system_instruction = PROMPT_LIBRARY[prompt_key]["system"].format(
            name=display_name,
            name_context=name_context,
            birthdate=birthdate_text,
            zodiac=zodiac,
            current_date=current_date_str,
            category=req.category,
            category_label=req.category_label,
        )

        if req.mode == "COLOR_OVERVIEW":
            user_prompt = f"""
ข้อมูล/บริบทสำหรับ Overview ครั้งแรก: {req.question}

ช่วยเปิดภาพรวมสีของหมวด {req.category_label} ให้ครบตามโครงสร้างของ COLOR_OVERVIEW
"""
        else:
            user_prompt = f"""
ผู้ใช้ถามต่อในหมวด {req.category_label}: {req.question}

ให้ตอบแบบบทสนทนาปกติหลังจาก Overview แล้ว:
- ห้ามสรุป Overview ซ้ำ
- ห้ามใช้หัวข้อคงที่เดิมทุกครั้ง
- ตอบให้ตรงคำถามล่าสุดเท่านั้น
- ใช้ Markdown ได้แบบยืดหยุ่น
- ห้ามเริ่มด้วยคำทักทาย
"""

        prediction = await generate_reading_text(system_instruction, user_prompt)

        return {
            "prediction": prediction,
            "status": "success",
            "category": req.category,
            "category_label": req.category_label,
            "zodiac": zodiac,
        }
    except Exception as e:
        raise reading_http_error("Lucky color", e) from e

@app.post("/api/v1/thai-astrology", response_model=None)
async def get_thai_astrology(req: ThaiAstrologyRequest) -> dict[str, object]:
    try:
        display_name = get_display_name(req.name, req.full_name, req.nickname)
        name_context = get_name_context(req.name, req.full_name, req.nickname)
        zodiac = get_thai_zodiac(req.birthdate)
        now = datetime.now(config.THAILAND_TIMEZONE)
        current_date_str = req.current_date or now.strftime("%Y-%m-%d")
        try:
            transit_date = datetime.strptime(current_date_str.replace("/", "-"), "%Y-%m-%d").date()
            prompt_date = format_thai_prompt_date(transit_date)
        except ValueError:
            prompt_date = "ไม่ระบุ"
        current_time_str = req.current_time or now.strftime("%H:%M")
        natal_chart_context = get_natal_chart_context(req)
        current_planets_data = get_current_transits(
            current_date_str,
            current_time_str,
            sidereal=True,
        )

        prompt_key = "THAI_ASTROLOGY_OVERVIEW" if req.mode == "THAI_ASTROLOGY_OVERVIEW" else "THAI_ASTROLOGY"
        birthtime_text = "ไม่ระบุเวลาเกิด" if req.birthtime_unknown or not req.birthtime else req.birthtime
        system_instruction = PROMPT_LIBRARY[prompt_key]["system"].format(
            name=display_name,
            name_context=name_context,
            birthdate=req.birthdate,
            birthtime=birthtime_text,
            birth_location=req.birth_location,
            birth_lat=req.birth_lat or "ไม่ระบุ",
            birth_lon=req.birth_lon or "ไม่ระบุ",
            zodiac=zodiac,
            current_date=prompt_date,
            current_time=current_time_str,
            current_location=req.current_location,
            current_lat=req.current_lat or "ไม่ระบุ",
            current_lon=req.current_lon or "ไม่ระบุ",
            current_planets_data=current_planets_data,
            natal_chart_context=natal_chart_context,
        )

        if req.mode == "THAI_ASTROLOGY_OVERVIEW":
            user_prompt = f"""
ผู้ใช้ขอเริ่มผูกดวง/อ่านภาพรวมว่า: {req.question}

ให้ตอบเป็น Overview ตามโครงสร้างของ THAI_ASTROLOGY_OVERVIEW โดยยึดหลักโหราศาสตร์ไทยเท่าที่ข้อมูลระบบมี
หากยังไม่มีค่าลัคนา ภพ หรือดาวเจ้าเรือนที่คำนวณจริง ให้แจ้งข้อจำกัดอย่างสั้น ๆ และห้ามอ้างแบบฟันธง
"""
        else:
            user_prompt = f"""
ผู้ใช้ถามต่อว่า: {req.question}

ให้ตอบคำถามล่าสุดแบบบทสนทนาต่อเนื่องหลัง Overview:
- ห้ามเล่าพื้นดวงใหม่ทั้งชุด
- ใช้หลักโหราศาสตร์ไทยเฉพาะจุดที่ช่วยตอบคำถาม
- ถ้าข้อมูลไม่พอสำหรับลัคนา/ภพ/เจ้าเรือน ให้บอกข้อจำกัดสั้น ๆ
- ตอบให้ตรงคำถามและนำไปใช้ได้จริง
"""

        prediction = await generate_reading_text(system_instruction, user_prompt)

        return {
            "zodiac": zodiac,
            "prediction": prediction,
            "status": "success",
            "transits": current_planets_data,
            "natal_chart": natal_chart_context,
        }
    except Exception as e:
        raise reading_http_error("Thai astrology", e) from e

@app.post("/api/v1/tarot-reading", response_model=None)
async def get_tarot_reading(req: TarotRequest) -> dict[str, object]:
    try:
        display_name = get_display_name(req.name, req.full_name, req.nickname)
        name_context = get_name_context(req.name, req.full_name, req.nickname)
        cards_context = "\n".join([
            f"- {card.position or f'ใบที่ {idx + 1}'}: {card.name} ({card.type or 'ไม่ระบุชุดไพ่'}) - {card.meaning or 'ไม่มีคำอธิบายตั้งต้น'}"
            for idx, card in enumerate(req.cards)
        ]) or "- ยังไม่มีไพ่ที่เปิด"
        prompt_key = "TAROT_FOLLOWUP" if req.mode == "TAROT_FOLLOWUP" else "TAROT_READING"
        today = datetime.now(config.THAILAND_TIMEZONE).date()
        system_instruction = PROMPT_LIBRARY[prompt_key]["system"].format(
            name=display_name,
            name_context=name_context,
            birthdate=req.birthdate or "ไม่ระบุ",
            current_date=format_thai_prompt_date(today),
            category=req.category,
            category_label=req.category_label,
            subcategory_label=req.subcategory_label or "ไม่มี",
            spread_type=req.spread_type,
            cards_context=cards_context,
        )

        if req.mode == "TAROT_FOLLOWUP":
            user_prompt = f"""
ผู้ใช้ถามต่อจากไพ่ชุดเดิมว่า: {req.question}

ช่วยตอบแบบบทสนทนาต่อเนื่องโดยอิงจากไพ่ชุดเดิมเท่านั้น
"""
        else:
            user_prompt = f"""
คำถาม/เจตนาของผู้ใช้: {req.question}

ช่วยอ่านไพ่ให้ตรงกับหมวด {req.category_label} และรูปแบบ {req.subcategory_label or req.spread_type}
"""

        prediction = await generate_reading_text(system_instruction, user_prompt)

        return {
            "prediction": prediction,
            "status": "success",
            "category": req.category,
            "category_label": req.category_label,
            "cards": [card.model_dump() for card in req.cards],
        }
    except Exception as e:
        raise reading_http_error("Tarot reading", e) from e

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=int(config.PYTHON_PORT))
