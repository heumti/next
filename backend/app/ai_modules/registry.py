from typing import Any, Awaitable, Callable

from app.ai_modules.aqua_quest.handler import run_aqua_quest
from app.ai_modules.art_docent.handler import run_art_docent
from app.ai_modules.brain_check.team_entry import run_team as run_brain_check
from app.ai_modules.daily_pause.team_entry import run_team as run_daily_pause
from app.ai_modules.eda_tool.handler import run_eda_tool
from app.ai_modules.english_study.handler import run_english_study
from app.ai_modules.formeter.handler import run_formeter
from app.ai_modules.french_study.handler import run_french_study
from app.ai_modules.japanese_study.handler import run_japanese_study
from app.ai_modules.life_doc.handler import run_life_doc
from app.ai_modules.next_buddytrip.handler import run_next_buddytrip
from app.ai_modules.next_careermate.handler import run_next_careermate
from app.ai_modules.next_greenways.handler import run_next_greenways
from app.ai_modules.next_pickit.handler import run_next_pickit
from app.ai_modules.penguin_land.handler import run_penguin_land
from app.ai_modules.spanish_study.handler import run_spanish_study
from app.ai_modules.smart_scheduler.handler import run_smart_scheduler
from app.ai_modules.interview_coach.team_entry import run_team as run_interview_coach
from app.ai_modules.picture_diary.handler import run_picture_diary
from app.ai_modules.plana.handler import run_plana
from app.ai_modules.reading_club.handler import run_reading_club
from app.ai_modules.ssh_terminal.handler import run_ssh_terminal
from app.ai_modules.stock_check.team_entry import run_team as run_stock_check
from app.ai_modules.story_tree.handler import run_story_tree

ServiceHandler = Callable[[dict[str, Any], int], Awaitable[dict[str, Any]]]

# Each independent AI service registers its async handler here:
SERVICE_HANDLERS: dict[str, ServiceHandler] = {
    "app-01": run_story_tree,
    "app-02": run_art_docent,
    "app-03": run_stock_check,
    "app-04": run_interview_coach,
    "app-05": run_smart_scheduler,
    "app-06": run_daily_pause,
    "app-08": run_aqua_quest,
    "app-09": run_picture_diary,
    "app-10": run_reading_club,
    "app-11": run_english_study,
    "app-12": run_brain_check,
    "app-13": run_french_study,
    "app-14": run_japanese_study,
    "app-15": run_spanish_study,
    "app-16": run_plana,
    "app-17": run_life_doc,
    "app-18": run_formeter,
    "app-19": run_ssh_terminal,
    "app-20": run_eda_tool,
    "next-pickit": run_next_pickit,
    "next-greenways": run_next_greenways,
    "next-careermate": run_next_careermate,
    "next-buddytrip": run_next_buddytrip,
    "next-penguin-land": run_penguin_land,
}
