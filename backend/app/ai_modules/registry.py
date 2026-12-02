from typing import Any, Awaitable, Callable

ServiceHandler = Callable[[dict[str, Any], int], Awaitable[dict[str, Any]]]

# Each independent AI service registers its async handler here:
# SERVICE_HANDLERS["doc-summary"] = run_doc_summary
SERVICE_HANDLERS: dict[str, ServiceHandler] = {}
