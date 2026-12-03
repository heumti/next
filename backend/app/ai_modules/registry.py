from typing import Any, Awaitable, Callable

from app.ai_modules.story_tree.handler import run_story_tree

ServiceHandler = Callable[[dict[str, Any], int], Awaitable[dict[str, Any]]]

# Each independent AI service registers its async handler here:
SERVICE_HANDLERS: dict[str, ServiceHandler] = {
    "app-01": run_story_tree,
}
