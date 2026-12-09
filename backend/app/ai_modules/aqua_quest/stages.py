from collections import deque
import random
from typing import Any

# Difficulty tiers & labels
DIFFICULTY_ORDER = ("easy", "normal", "hard", "master")
DIFFICULTY_LABELS = {
    "easy": "쉬움",
    "normal": "보통",
    "hard": "어려움",
    "master": "최고 난이도",
}

# Tile symbols in grid:
# 'W' = Permanent Water (original water)
# '#' = Wall (impassable)
# '.' = Empty dry space (player creates 3s temporary trail water, max 10 dry steps)
# Treasures, player start, and enemies are returned as explicit structured coordinates
# on top of the base grid ('W', '#', '.') so underneath tiles are unambiguous.

DIRS = [(-1, 0), (0, 1), (1, 0), (0, -1)]  # 0=UP, 1=RIGHT, 2=DOWN, 3=LEFT (clockwise)


def _blank_grid(rows: int, cols: int, fill: str = ".") -> list[list[str]]:
    return [[fill for _ in range(cols)] for _ in range(rows)]


def _add_border_walls(grid: list[list[str]]) -> None:
    rows, cols = len(grid), len(grid[0])
    for r in range(rows):
        grid[r][0] = "#"
        grid[r][cols - 1] = "#"
    for c in range(cols):
        grid[0][c] = "#"
        grid[rows - 1][c] = "#"


def _paint_rect(grid: list[list[str]], r1: int, c1: int, r2: int, c2: int, ch: str) -> None:
    rows, cols = len(grid), len(grid[0])
    for r in range(max(1, r1), min(rows - 1, r2 + 1)):
        for c in range(max(1, c1), min(cols - 1, c2 + 1)):
            grid[r][c] = ch


def _paint_line(grid: list[list[str]], r1: int, c1: int, r2: int, c2: int, ch: str) -> None:
    if r1 == r2:
        for c in range(min(c1, c2), max(c1, c2) + 1):
            if 0 < r1 < len(grid) - 1 and 0 < c < len(grid[0]) - 1:
                grid[r1][c] = ch
    elif c1 == c2:
        for r in range(min(r1, r2), max(r1, r2) + 1):
            if 0 < r < len(grid) - 1 and 0 < c1 < len(grid[0]) - 1:
                grid[r][c1] = ch


def _paint_ring(grid: list[list[str]], r1: int, c1: int, r2: int, c2: int, ch: str) -> None:
    _paint_line(grid, r1, c1, r1, c2, ch)
    _paint_line(grid, r2, c1, r2, c2, ch)
    _paint_line(grid, r1, c1, r2, c1, ch)
    _paint_line(grid, r1, c2, r2, c2, ch)


def compute_min_dry_distances_from_water(grid: list[list[str]]) -> dict[tuple[int, int], int]:
    """BFS distance from any 'W' cell through passable non-wall cells."""
    rows, cols = len(grid), len(grid[0])
    dist: dict[tuple[int, int], int] = {}
    q: deque[tuple[int, int]] = deque()
    for r in range(rows):
        for c in range(cols):
            if grid[r][c] == "W":
                dist[(r, c)] = 0
                q.append((r, c))
    while q:
        r, c = q.popleft()
        d = dist[(r, c)]
        for dr, dc in DIRS:
            nr, nc = r + dr, c + dc
            if 0 <= nr < rows and 0 <= nc < cols and grid[nr][nc] != "#":
                if (nr, nc) not in dist:
                    dist[(nr, nc)] = d + 1
                    q.append((nr, nc))
    return dist


def compute_reachable_with_max_dry_steps(
    grid: list[list[str]],
    start: tuple[int, int],
    max_dry: int = 10,
) -> set[tuple[int, int]]:
    """Return all cells reachable from start without ever exceeding max_dry consecutive non-W steps."""
    rows, cols = len(grid), len(grid[0])
    best_dry: dict[tuple[int, int], int] = {start: 0}
    q: deque[tuple[int, int, int]] = deque([(start[0], start[1], 0)])

    while q:
        r, c, dry = q.popleft()
        if dry > best_dry.get((r, c), max_dry + 1):
            continue
        for dr, dc in DIRS:
            nr, nc = r + dr, c + dc
            if not (0 <= nr < rows and 0 <= nc < cols):
                continue
            ch = grid[nr][nc]
            if ch == "#":
                continue
            nd = 0 if ch == "W" else dry + 1
            if nd > max_dry:
                continue
            if nd < best_dry.get((nr, nc), max_dry + 1):
                best_dry[(nr, nc)] = nd
                q.append((nr, nc, nd))
    return set(best_dry.keys())


def is_stage_solvable(stage: dict[str, Any], max_dry: int = 10) -> bool:
    """Verify every treasure is reachable from player start and safely returnable to water within max_dry steps."""
    grid = [list(row) for row in stage["grid"]]
    rows, cols = len(grid), len(grid[0])
    if rows < 20 or cols < 20:
        return False
    pr, pc = stage["player_start"]["r"], stage["player_start"]["c"]
    if grid[pr][pc] != "W":
        return False

    reachable = compute_reachable_with_max_dry_steps(grid, (pr, pc), max_dry=max_dry)
    water_dist = compute_min_dry_distances_from_water(grid)

    if not stage["treasures"]:
        return False

    for t in stage["treasures"]:
        pos = (t["r"], t["c"])
        if grid[pos[0]][pos[1]] == "#":
            return False
        if pos not in reachable:
            return False
        # Must be able to step back onto permanent water safely (round-trip or oasis within max_dry)
        if water_dist.get(pos, 999) > max_dry // 2:
            # Check if a dry path through pos connects two water cells within max_dry total steps
            if water_dist.get(pos, 999) > max_dry - 1:
                return False
    return True


def validate_and_repair_stage(stage: dict[str, Any]) -> dict[str, Any]:
    """Guarantee >=20x20 bounds, safe spawns, valid enemies on water, and 100% treasure solvability."""
    raw_grid = stage.get("grid") or []
    rows = max(20, len(raw_grid))
    cols = max(20, len(raw_grid[0]) if raw_grid else 20)

    grid: list[list[str]] = []
    for r in range(rows):
        if r < len(raw_grid):
            row_str = str(raw_grid[r])
            chars = [ch if ch in ("W", "#", ".") else "." for ch in row_str[:cols]]
            while len(chars) < cols:
                chars.append(".")
        else:
            chars = ["." for _ in range(cols)]
        grid.append(chars)
    _add_border_walls(grid)

    # Player start on permanent water
    ps = stage.get("player_start") or {"r": 2, "c": 2}
    pr = max(1, min(rows - 2, int(ps.get("r", 2))))
    pc = max(1, min(cols - 2, int(ps.get("c", 2))))
    grid[pr][pc] = "W"
    # Give player at least a 2-tile permanent water starting pool so they aren't trapped on turn 0
    for dr, dc in ((0, 1), (1, 0)):
        nr, nc = pr + dr, pc + dc
        if 1 <= nr < rows - 1 and 1 <= nc < cols - 1 and grid[nr][nc] != "#":
            grid[nr][nc] = "W"

    # Normalize treasures (must sit on '.' empty space so collecting leaves empty space)
    seen_t: set[tuple[int, int]] = set()
    treasures: list[dict[str, int]] = []
    for t in stage.get("treasures") or []:
        tr = max(1, min(rows - 2, int(t.get("r", 3))))
        tc = max(1, min(cols - 2, int(t.get("c", 3))))
        if (tr, tc) == (pr, pc) or (tr, tc) in seen_t:
            continue
        if grid[tr][tc] == "#":
            grid[tr][tc] = "."
        if grid[tr][tc] == "W":
            grid[tr][tc] = "."
        seen_t.add((tr, tc))
        treasures.append({"r": tr, "c": tc})

    if not treasures:
        grid[rows - 3][cols - 3] = "."
        treasures.append({"r": rows - 3, "c": cols - 3})

    # Repair reachability: if any treasure cannot be reached & returned within 10 dry steps,
    # place stepping-stone permanent water pools along a direct carved path from nearest water.
    for _attempt in range(30):
        reachable = compute_reachable_with_max_dry_steps(grid, (pr, pc), max_dry=10)
        water_dist = compute_min_dry_distances_from_water(grid)
        bad_treasures = [
            t
            for t in treasures
            if (t["r"], t["c"]) not in reachable or water_dist.get((t["r"], t["c"]), 99) > 5
        ]
        if not bad_treasures:
            break
        target = bad_treasures[0]
        tr, tc = target["r"], target["c"]
        # Find nearest reachable permanent water cell
        water_cells = [
            (r, c)
            for r in range(1, rows - 1)
            for c in range(1, cols - 1)
            if grid[r][c] == "W" and (r, c) in reachable
        ]
        if not water_cells:
            water_cells = [(pr, pc)]
        wr, wc = min(water_cells, key=lambda p: abs(p[0] - tr) + abs(p[1] - tc))
        # Walk from (wr, wc) toward (tr, tc), clearing walls and dropping a 'W' oasis every 4 steps
        cr, cc = wr, wc
        step_idx = 0
        while (cr, cc) != (tr, tc):
            if abs(tr - cr) >= abs(tc - cc) and cr != tr:
                cr += 1 if tr > cr else -1
            elif cc != tc:
                cc += 1 if tc > cc else -1
            step_idx += 1
            if (cr, cc) == (tr, tc):
                grid[cr][cc] = "."
                break
            if grid[cr][cc] == "#":
                grid[cr][cc] = "."
            if step_idx % 4 == 0 and (cr, cc) not in seen_t:
                grid[cr][cc] = "W"
        # Ensure at least one water cell within 4 steps of treasure
        if abs(tr - wr) + abs(tc - wc) > 4:
            adj_r = tr + (-1 if wr < tr else 1 if wr > tr else 0)
            adj_c = tc + (-1 if wc < tc else 1 if wc > tc else 0)
            if 1 <= adj_r < rows - 1 and 1 <= adj_c < cols - 1 and (adj_r, adj_c) not in seen_t:
                grid[adj_r][adj_c] = "W"

    # Normalize enemies: must spawn on permanent water 'W' at safe distance (>=4) from player
    water_candidates = [
        (r, c)
        for r in range(1, rows - 1)
        for c in range(1, cols - 1)
        if grid[r][c] == "W" and abs(r - pr) + abs(c - pc) >= 5 and (r, c) not in seen_t
    ]
    enemies: list[dict[str, int]] = []
    used_e: set[tuple[int, int]] = set()
    for idx, e in enumerate(stage.get("enemies") or []):
        er = max(1, min(rows - 2, int(e.get("r", rows - 3))))
        ec = max(1, min(cols - 2, int(e.get("c", cols - 3))))
        edir = int(e.get("dir", idx % 4)) % 4
        if (
            grid[er][ec] != "W"
            or abs(er - pr) + abs(ec - pc) < 4
            or (er, ec) in used_e
            or (er, ec) in seen_t
        ):
            # Pick nearest valid permanent water cell
            avail = [p for p in water_candidates if p not in used_e]
            if avail:
                er, ec = min(avail, key=lambda p: abs(p[0] - er) + abs(p[1] - ec))
            else:
                continue
        used_e.add((er, ec))
        enemies.append({"id": f"e{len(enemies) + 1}", "r": er, "c": ec, "dir": edir})

    if not enemies and water_candidates:
        er, ec = water_candidates[-1]
        enemies.append({"id": "e1", "r": er, "c": ec, "dir": 1})

    difficulty = str(stage.get("difficulty") or "easy").lower()
    if difficulty not in DIFFICULTY_LABELS:
        difficulty = "easy"

    target_sec = int(stage.get("target_clear_seconds", 45))
    base_limit_by_diff = {"easy": 75, "normal": 90, "hard": 115, "master": 135}
    default_limit = base_limit_by_diff.get(difficulty, 90) + max(0, len(treasures) - 8) * 5
    raw_limit = stage.get("time_limit_seconds")
    time_limit_seconds = max(30, min(240, int(raw_limit) if raw_limit is not None else default_limit))

    return {
        "stage_number": int(stage.get("stage_number", 1)),
        "preset_id": stage.get("preset_id"),
        "title": str(stage.get("title") or "개구리 초원 미로").strip()[:120],
        "subtitle": str(stage.get("subtitle") or "").strip()[:200],
        "difficulty": difficulty,
        "difficulty_label": DIFFICULTY_LABELS[difficulty],
        "source": str(stage.get("source") or "preset"),
        "rows": rows,
        "cols": cols,
        "grid": ["".join(r) for r in grid],
        "player_start": {"r": pr, "c": pc},
        "treasures": treasures,
        "enemies": enemies,
        "target_clear_seconds": target_sec,
        "time_limit_seconds": time_limit_seconds,
        "max_dry_steps": 10,
        "trail_duration_ms": 3000,
        "player_step_ms": 216,
        "enemy_step_ms": 180,  # Exact 1.2x player speed (216 / 180 = 1.2)
        "ai_note": str(stage.get("ai_note") or "").strip(),
    }


def _build_preset_stage(
    *,
    stage_number: int,
    difficulty: str,
    title: str,
    subtitle: str,
    rows: int,
    cols: int,
    target_clear_seconds: int,
    builder_fn,
) -> dict[str, Any]:
    grid = _blank_grid(rows, cols, ".")
    _add_border_walls(grid)
    player_start, treasures, enemies = builder_fn(grid, rows, cols)
    raw = {
        "stage_number": stage_number,
        "preset_id": f"preset-{stage_number:02d}",
        "title": title,
        "subtitle": subtitle,
        "difficulty": difficulty,
        "source": "preset",
        "grid": ["".join(r) for r in grid],
        "player_start": player_start,
        "treasures": treasures,
        "enemies": enemies,
        "target_clear_seconds": target_clear_seconds,
    }
    return validate_and_repair_stage(raw)


# ============================================================
# 11 Built-in Preset Stages (NO AI API needed!)
# Easy: 3 | Normal: 3 | Hard: 2 | Master: 3
# ============================================================

def _easy_1(g, rows, cols):
    # Stage 1 (Easy 1/3): Calm Coral Canals — wide outer water ring + central cross
    _paint_ring(g, 2, 2, rows - 3, cols - 3, "W")
    _paint_line(g, rows // 2, 2, rows // 2, cols - 3, "W")
    _paint_line(g, 2, cols // 2, rows - 3, cols // 2, "W")
    # Decorative coral walls inside quadrants
    _paint_rect(g, 5, 5, 6, 7, "#")
    _paint_rect(g, 5, cols - 8, 6, cols - 6, "#")
    _paint_rect(g, rows - 7, 5, rows - 6, 7, "#")
    _paint_rect(g, rows - 7, cols - 8, rows - 6, cols - 6, "#")
    player = {"r": 2, "c": 2}
    treasures = [
        {"r": 4, "c": 8},
        {"r": 8, "c": 15},
        {"r": 14, "c": 6},
        {"r": 15, "c": 14},
    ]
    enemies = [{"r": rows - 3, "c": cols - 3, "dir": 3}]
    return player, treasures, enemies


def _easy_2(g, rows, cols):
    # Stage 2 (Easy 2/3): Twin Ponds & Treasure Isle
    _paint_ring(g, 2, 2, rows - 3, 8, "W")
    _paint_ring(g, 2, cols - 9, rows - 3, cols - 3, "W")
    _paint_rect(g, 9, 9, 10, 10, "W")  # Central oasis
    _paint_line(g, 5, 5, 8, 5, "#")
    _paint_line(g, 11, 14, 14, 14, "#")
    player = {"r": 2, "c": 2}
    treasures = [
        {"r": 5, "c": 10},
        {"r": 14, "c": 10},
        {"r": 6, "c": 4},
        {"r": 13, "c": 15},
        {"r": 10, "c": 12},
    ]
    enemies = [
        {"r": rows - 3, "c": 8, "dir": 0},
        {"r": 2, "c": cols - 3, "dir": 2},
    ]
    return player, treasures, enemies


def _easy_3(g, rows, cols):
    # Stage 3 (Easy 3/3): Four Corners Pearl Garden
    _paint_ring(g, 4, 4, rows - 5, cols - 5, "W")
    _paint_rect(g, 2, 2, 3, 3, "W")
    _paint_rect(g, 2, cols - 4, 3, cols - 3, "W")
    _paint_rect(g, rows - 4, 2, rows - 3, 3, "W")
    _paint_rect(g, rows - 4, cols - 4, rows - 3, cols - 3, "W")
    _paint_rect(g, 9, 9, 10, 10, "#")
    _paint_line(g, 7, 7, 7, 12, "#")
    _paint_line(g, 12, 7, 12, 12, "#")
    player = {"r": 2, "c": 2}
    treasures = [
        {"r": 2, "c": 10},
        {"r": 10, "c": 2},
        {"r": 10, "c": cols - 3},
        {"r": rows - 3, "c": 10},
        {"r": 6, "c": 10},
        {"r": 13, "c": 10},
    ]
    enemies = [
        {"r": 4, "c": cols - 5, "dir": 2},
        {"r": rows - 5, "c": 4, "dir": 0},
    ]
    return player, treasures, enemies


def _normal_1(g, rows, cols):
    # Stage 4 (Normal 1/3): Guardians of the Cross Canal
    _paint_ring(g, 2, 2, rows - 3, cols - 3, "W")
    _paint_ring(g, 7, 7, rows - 8, cols - 8, "W")
    _paint_line(g, 2, 10, 7, 10, "W")
    _paint_line(g, rows - 8, 10, rows - 3, 10, "W")
    # Wall barriers creating tactical routes
    _paint_line(g, 5, 4, 5, 8, "#")
    _paint_line(g, 5, 12, 5, 15, "#")
    _paint_line(g, 14, 4, 14, 8, "#")
    _paint_line(g, 14, 12, 14, 15, "#")
    player = {"r": 2, "c": 2}
    treasures = [
        {"r": 4, "c": 5},
        {"r": 4, "c": 14},
        {"r": 10, "c": 4},
        {"r": 10, "c": 15},
        {"r": 15, "c": 6},
        {"r": 10, "c": 10},
    ]
    enemies = [
        {"r": 2, "c": cols - 3, "dir": 2},
        {"r": rows - 3, "c": 2, "dir": 1},
        {"r": 7, "c": cols - 8, "dir": 2},
    ]
    return player, treasures, enemies


def _normal_2(g, rows, cols):
    # Stage 5 (Normal 2/3): Spiral Stone Labyrinth
    _paint_ring(g, 2, 2, rows - 3, cols - 3, "W")
    _paint_ring(g, 6, 6, rows - 7, cols - 7, "#")
    # Open four gates in inner stone wall
    g[6][10] = "."
    g[rows - 7][10] = "."
    g[10][6] = "."
    g[10][cols - 7] = "."
    _paint_ring(g, 8, 8, rows - 9, cols - 9, "W")
    # Additional pillars between rings
    _paint_rect(g, 4, 4, 4, 5, "#")
    _paint_rect(g, 4, 14, 4, 15, "#")
    _paint_rect(g, 15, 4, 15, 5, "#")
    _paint_rect(g, 15, 14, 15, 15, "#")
    player = {"r": 2, "c": 10}
    treasures = [
        {"r": 4, "c": 8},
        {"r": 4, "c": 12},
        {"r": 10, "c": 4},
        {"r": 10, "c": 15},
        {"r": 15, "c": 10},
        {"r": 9, "c": 10},
        {"r": 10, "c": 9},
    ]
    enemies = [
        {"r": rows - 3, "c": 10, "dir": 3},
        {"r": 10, "c": cols - 3, "dir": 2},
        {"r": 8, "c": 8, "dir": 1},
    ]
    return player, treasures, enemies


def _normal_3(g, rows, cols):
    # Stage 6 (Normal 3/3): Stepping-Stone Reef (oases + dry hops)
    _paint_rect(g, 2, 2, 4, 4, "W")
    _paint_rect(g, 2, 15, 4, 17, "W")
    _paint_rect(g, 15, 2, 17, 4, "W")
    _paint_rect(g, 15, 15, 17, 17, "W")
    _paint_ring(g, 8, 8, 11, 11, "W")
    _paint_line(g, 2, 9, 4, 9, "W")
    _paint_line(g, 15, 10, 17, 10, "W")
    _paint_line(g, 9, 2, 9, 4, "W")
    _paint_line(g, 10, 15, 10, 17, "W")
    # Reef wall ridges
    _paint_line(g, 6, 3, 6, 7, "#")
    _paint_line(g, 6, 12, 6, 16, "#")
    _paint_line(g, 13, 3, 13, 7, "#")
    _paint_line(g, 13, 12, 13, 16, "#")
    player = {"r": 2, "c": 2}
    treasures = [
        {"r": 3, "c": 7},
        {"r": 3, "c": 13},
        {"r": 7, "c": 10},
        {"r": 12, "c": 10},
        {"r": 16, "c": 7},
        {"r": 16, "c": 13},
        {"r": 10, "c": 6},
    ]
    enemies = [
        {"r": 8, "c": 8, "dir": 1},
        {"r": 2, "c": 17, "dir": 2},
        {"r": 17, "c": 2, "dir": 1},
    ]
    return player, treasures, enemies


def _hard_1(g, rows, cols):
    # Stage 7 (Hard 1/2): Deep-Sea Patrol Fortress (22x22)
    _paint_ring(g, 2, 2, rows - 3, cols - 3, "W")
    _paint_ring(g, 6, 6, rows - 7, cols - 7, "W")
    _paint_line(g, 11, 2, 11, 6, "W")
    _paint_line(g, 11, cols - 7, 11, cols - 3, "W")
    _paint_rect(g, 10, 10, 11, 11, "W")
    # Fortress walls forcing careful detours
    _paint_line(g, 4, 4, 4, 9, "#")
    _paint_line(g, 4, 12, 4, 17, "#")
    _paint_line(g, rows - 5, 4, rows - 5, 9, "#")
    _paint_line(g, rows - 5, 12, rows - 5, 17, "#")
    _paint_line(g, 8, 8, 13, 8, "#")
    _paint_line(g, 8, cols - 9, 13, cols - 9, "#")
    g[10][8] = "."
    g[11][cols - 9] = "."
    player = {"r": 2, "c": 2}
    treasures = [
        {"r": 3, "c": 10},
        {"r": 5, "c": 5},
        {"r": 5, "c": 16},
        {"r": 9, "c": 10},
        {"r": 12, "c": 11},
        {"r": 16, "c": 5},
        {"r": 16, "c": 16},
        {"r": rows - 4, "c": 11},
    ]
    enemies = [
        {"r": 2, "c": cols - 3, "dir": 2},
        {"r": rows - 3, "c": 2, "dir": 0},
        {"r": 6, "c": 6, "dir": 1},
        {"r": rows - 7, "c": cols - 7, "dir": 3},
    ]
    return player, treasures, enemies


def _hard_2(g, rows, cols):
    # Stage 8 (Hard 2/2): Split Strait & Golden Cavern (22x22)
    _paint_ring(g, 2, 2, rows - 3, 9, "W")
    _paint_ring(g, 2, 12, rows - 3, cols - 3, "W")
    _paint_line(g, 6, 2, 6, 9, "W")
    _paint_line(g, 15, 12, 15, cols - 3, "W")
    # Central dry cavern with wall chambers
    _paint_line(g, 4, 10, 4, 11, "#")
    _paint_line(g, 9, 10, 9, 11, "#")
    _paint_line(g, 13, 10, 13, 11, "#")
    _paint_line(g, 17, 10, 17, 11, "#")
    _paint_rect(g, 9, 5, 12, 6, "#")
    _paint_rect(g, 9, 15, 12, 16, "#")
    player = {"r": 2, "c": 2}
    treasures = [
        {"r": 3, "c": 10},
        {"r": 7, "c": 11},
        {"r": 11, "c": 10},
        {"r": 15, "c": 11},
        {"r": 18, "c": 10},
        {"r": 4, "c": 5},
        {"r": 17, "c": 5},
        {"r": 4, "c": 16},
        {"r": 18, "c": 16},
    ]
    enemies = [
        {"r": 6, "c": 9, "dir": 2},
        {"r": rows - 3, "c": 2, "dir": 1},
        {"r": 2, "c": cols - 3, "dir": 2},
        {"r": 15, "c": 12, "dir": 1},
        {"r": rows - 3, "c": 12, "dir": 0},
    ]
    return player, treasures, enemies


def _master_1(g, rows, cols):
    # Stage 9 (Master 1/3): Atlantis Royal Vault (22x22)
    _paint_ring(g, 2, 2, rows - 3, cols - 3, "W")
    _paint_ring(g, 6, 6, rows - 7, cols - 7, "W")
    _paint_ring(g, 10, 10, 11, 11, "W")
    # Heavy wall maze between rings
    _paint_line(g, 4, 3, 4, 18, "#")
    g[4][7] = "."
    g[4][14] = "."
    _paint_line(g, rows - 5, 3, rows - 5, 18, "#")
    g[rows - 5][7] = "."
    g[rows - 5][14] = "."
    _paint_line(g, 8, 8, 8, 13, "#")
    g[8][10] = "."
    _paint_line(g, 13, 8, 13, 13, "#")
    g[13][11] = "."
    player = {"r": 2, "c": 2}
    treasures = [
        {"r": 3, "c": 6},
        {"r": 3, "c": 15},
        {"r": 5, "c": 10},
        {"r": 7, "c": 10},
        {"r": 10, "c": 4},
        {"r": 11, "c": 17},
        {"r": 14, "c": 11},
        {"r": 16, "c": 10},
        {"r": 18, "c": 6},
        {"r": 18, "c": 15},
    ]
    enemies = [
        {"r": 2, "c": 11, "dir": 1},
        {"r": 2, "c": cols - 3, "dir": 2},
        {"r": rows - 3, "c": 11, "dir": 3},
        {"r": rows - 3, "c": 2, "dir": 0},
        {"r": 6, "c": 6, "dir": 1},
        {"r": rows - 7, "c": cols - 7, "dir": 3},
    ]
    return player, treasures, enemies


def _master_2(g, rows, cols):
    # Stage 10 (Master 2/3): Mirror Maze & Abyssal Sharks (24x24)
    _paint_ring(g, 2, 2, 10, 10, "W")
    _paint_ring(g, 2, 13, 10, cols - 3, "W")
    _paint_ring(g, 13, 2, rows - 3, 10, "W")
    _paint_ring(g, 13, 13, rows - 3, cols - 3, "W")
    _paint_rect(g, 11, 11, 12, 12, "W")  # Central nexus pool
    # Symmetrical wall obstacles
    for br, bc in ((5, 5), (5, 16), (16, 5), (16, 16)):
        _paint_rect(g, br, bc, br + 2, bc + 2, "#")
        g[br + 1][bc + 1] = "."
    _paint_line(g, 4, 11, 8, 11, "#")
    _paint_line(g, 15, 12, 19, 12, "#")
    player = {"r": 2, "c": 2}
    treasures = [
        {"r": 4, "c": 4},
        {"r": 4, "c": 19},
        {"r": 8, "c": 8},
        {"r": 8, "c": 15},
        {"r": 6, "c": 12},
        {"r": 11, "c": 6},
        {"r": 12, "c": 17},
        {"r": 17, "c": 11},
        {"r": 15, "c": 8},
        {"r": 19, "c": 4},
        {"r": 19, "c": 19},
    ]
    enemies = [
        {"r": 10, "c": 10, "dir": 3},
        {"r": 2, "c": cols - 3, "dir": 2},
        {"r": 10, "c": 13, "dir": 0},
        {"r": rows - 3, "c": 2, "dir": 1},
        {"r": 13, "c": 10, "dir": 2},
        {"r": rows - 3, "c": cols - 3, "dir": 3},
    ]
    return player, treasures, enemies


def _master_3(g, rows, cols):
    # Stage 11 (Master 3/3): Poseidon's Final Trial (24x24)
    _paint_ring(g, 2, 2, rows - 3, cols - 3, "W")
    _paint_ring(g, 6, 6, rows - 7, cols - 7, "W")
    _paint_ring(g, 10, 10, rows - 11, cols - 11, "W")
    _paint_line(g, 12, 2, 12, 6, "W")
    _paint_line(g, 12, cols - 7, 12, cols - 3, "W")
    _paint_line(g, 2, 12, 6, 12, "W")
    _paint_line(g, rows - 7, 12, rows - 3, 12, "W")
    # Precision wall corridors
    _paint_line(g, 4, 4, 4, 10, "#")
    _paint_line(g, 4, 14, 4, 19, "#")
    _paint_line(g, 19, 4, 19, 10, "#")
    _paint_line(g, 19, 14, 19, 19, "#")
    _paint_line(g, 8, 8, 8, 15, "#")
    g[8][12] = "."
    _paint_line(g, 15, 8, 15, 15, "#")
    g[15][11] = "."
    _paint_line(g, 9, 8, 14, 8, "#")
    g[11][8] = "."
    _paint_line(g, 9, 15, 14, 15, "#")
    g[12][15] = "."
    player = {"r": 2, "c": 2}
    treasures = [
        {"r": 3, "c": 7},
        {"r": 3, "c": 16},
        {"r": 5, "c": 10},
        {"r": 5, "c": 14},
        {"r": 7, "c": 12},
        {"r": 11, "c": 4},
        {"r": 12, "c": 19},
        {"r": 11, "c": 11},
        {"r": 12, "c": 12},
        {"r": 16, "c": 11},
        {"r": 20, "c": 7},
        {"r": 20, "c": 16},
    ]
    enemies = [
        {"r": 2, "c": 12, "dir": 1},
        {"r": 2, "c": cols - 3, "dir": 2},
        {"r": rows - 3, "c": cols - 3, "dir": 3},
        {"r": rows - 3, "c": 2, "dir": 0},
        {"r": 6, "c": 6, "dir": 1},
        {"r": rows - 7, "c": cols - 7, "dir": 3},
        {"r": 10, "c": 13, "dir": 2},
    ]
    return player, treasures, enemies


PRESET_STAGE_SPECS = [
    # Easy (3)
    (1, "easy", "잔잔한 산호 수로", "넓은 원래 물 수로를 따라 첫 보물 탐색을 익히는 입문 스테이지", 20, 20, 40, _easy_1),
    (2, "easy", "쌍둥이 연못과 보물섬", "두 수로 사이 중앙 오아시스를 활용해 최대 10칸 이동 규칙을 익힙니다", 20, 20, 45, _easy_2),
    (3, "easy", "네 모퉁이 진주 정원", "사방으로 열린 물웅덩이와 시계방향 순찰 적의 리듬을 파악하세요", 20, 20, 50, _easy_3),
    # Normal (3)
    (4, "normal", "교차 수로의 파수꾼", "이중 수로와 벽 기둥 사이로 3기의 적이 순찰하는 표준 미궁", 20, 20, 55, _normal_1),
    (5, "normal", "소용돌이 석조 미궁", "석조 성벽의 네 관문을 통과해 내부 수로 보물을 회수하세요", 20, 20, 60, _normal_2),
    (6, "normal", "징검다리 산호초", "떨어진 물 오아시스를 임시 물길로 이어가며 보물을 모으는 도전", 20, 20, 65, _normal_3),
    # Hard (2)
    (7, "hard", "심해 순찰 요새", "22×22 대형 요새에서 4기의 적을 피해 좁은 벽 통로를 돌파하세요", 22, 22, 75, _hard_1),
    (8, "hard", "갈라진 해협과 황금 동굴", "당신이 만든 임시 물길을 타고 적이 건너올 수 있으니 동선을 설계하세요", 22, 22, 80, _hard_2),
    # Master (3)
    (9, "master", "아틀란티스 왕실 금고", "6기의 고속 순찰자와 다중 성벽을 뚫는 상급 보물 탐색", 22, 22, 90, _master_1),
    (10, "master", "거울 미로와 심연의 상어", "24×24 사분면 수로 요새에서 11개의 보물을 정밀하게 회수하세요", 24, 24, 100, _master_2),
    (11, "master", "포세이돈의 최종 시련", "24×24 삼중 수로와 7기의 적이 지키는 최고 난이도 최종 스테이지", 24, 24, 115, _master_3),
]

_PRESET_CACHE: list[dict[str, Any]] | None = None


def get_preset_stages() -> list[dict[str, Any]]:
    global _PRESET_CACHE
    if _PRESET_CACHE is None:
        _PRESET_CACHE = [
            _build_preset_stage(
                stage_number=num,
                difficulty=diff,
                title=title,
                subtitle=sub,
                rows=r,
                cols=c,
                target_clear_seconds=tsec,
                builder_fn=fn,
            )
            for (num, diff, title, sub, r, c, tsec, fn) in PRESET_STAGE_SPECS
        ]
    return _PRESET_CACHE


def get_preset_stage_by_number(stage_number: int) -> dict[str, Any]:
    stages = get_preset_stages()
    idx = max(0, min(len(stages) - 1, int(stage_number) - 1))
    return stages[idx]


def build_procedural_stage(
    *,
    stage_number: int,
    difficulty: str,
    title: str,
    subtitle: str,
    ai_note: str,
    seed_val: int,
    rows: int = 20,
    cols: int = 20,
    enemy_count: int = 2,
    treasure_count: int = 6,
    wall_clusters: int = 6,
    wall_cluster_size: str = "normal",
    extra_oases: int = 2,
) -> dict[str, Any]:
    """Deterministic procedural stage generator that always produces rich, varied >=20x20 maps."""
    rng = random.Random(seed_val)
    rows = max(20, min(26, rows))
    cols = max(20, min(26, cols))
    grid = _blank_grid(rows, cols, ".")
    _add_border_walls(grid)

    # Outer water canal ring
    _paint_ring(grid, 2, 2, rows - 3, cols - 3, "W")

    # Choose layout archetype based on seed
    archetype = seed_val % 4
    mid_r, mid_c = rows // 2, cols // 2
    if archetype == 0:
        _paint_ring(grid, 6, 6, rows - 7, cols - 7, "W")
        _paint_line(grid, mid_r, 2, mid_r, 6, "W")
        _paint_line(grid, mid_r, cols - 7, mid_r, cols - 3, "W")
    elif archetype == 1:
        _paint_line(grid, mid_r, 2, mid_r, cols - 3, "W")
        _paint_line(grid, 2, mid_c, rows - 3, mid_c, "W")
        _paint_rect(grid, mid_r - 2, mid_c - 2, mid_r + 2, mid_c + 2, "W")
    elif archetype == 2:
        _paint_ring(grid, 2, 2, rows - 3, mid_c - 1, "W")
        _paint_ring(grid, 2, mid_c + 1, rows - 3, cols - 3, "W")
        _paint_rect(grid, mid_r - 1, mid_c - 1, mid_r + 1, mid_c + 1, "W")
    else:
        _paint_ring(grid, 5, 5, rows - 6, cols - 6, "W")
        _paint_rect(grid, mid_r - 1, mid_c - 1, mid_r + 1, mid_c + 1, "W")

    # Extra stepping-stone oases (especially helpful after dry_steps/evaporation gameover)
    for _ in range(extra_oases):
        orr = rng.randint(4, rows - 5)
        occ = rng.randint(4, cols - 5)
        _paint_rect(grid, orr, occ, orr + 1, occ + 1, "W")

    # Place wall clusters on non-water dry cells respecting requested obstacle size (small / normal / large)
    size_mode = wall_cluster_size if wall_cluster_size in ("small", "normal", "large") else "normal"
    for _ in range(wall_clusters):
        wr = rng.randint(3, rows - 5)
        wc = rng.randint(3, cols - 5)
        horiz = rng.choice([True, False])
        if size_mode == "small":
            length = rng.randint(1, 2)
            thickness = 1
        elif size_mode == "large":
            length = rng.randint(4, 6)
            thickness = 2
        else:
            length = rng.randint(2, 4)
            thickness = 1
        for k in range(length):
            for t_off in range(thickness):
                rr = wr + (t_off if horiz else k)
                cc = wc + (k if horiz else t_off)
                if 3 <= rr < rows - 3 and 3 <= cc < cols - 3 and grid[rr][cc] == ".":
                    grid[rr][cc] = "#"

    player_start = {"r": 2, "c": 2}
    grid[2][2] = "W"

    # Select well-spread dry cells near water (distance 1..5) for prey
    water_dist = compute_min_dry_distances_from_water(grid)
    max_t_dist = 3 if difficulty == "easy" else 4 if difficulty == "normal" else 5
    candidates = [
        (r, c)
        for r in range(2, rows - 2)
        for c in range(2, cols - 2)
        if grid[r][c] == "." and 1 <= water_dist.get((r, c), 99) <= max_t_dist
        and abs(r - 2) + abs(c - 2) >= 4
    ]
    rng.shuffle(candidates)
    treasures: list[dict[str, int]] = []
    for min_gap in (3, 2, 1):
        if len(treasures) >= treasure_count:
            break
        for r, c in candidates:
            if any(t["r"] == r and t["c"] == c for t in treasures):
                continue
            if all(abs(r - t["r"]) + abs(c - t["c"]) >= min_gap for t in treasures):
                treasures.append({"r": r, "c": c})
                if len(treasures) >= treasure_count:
                    break

    # Place cobras on permanent water well away from player start
    water_cells = [
        (r, c)
        for r in range(2, rows - 2)
        for c in range(2, cols - 2)
        if grid[r][c] == "W" and abs(r - 2) + abs(c - 2) >= 7
    ]
    rng.shuffle(water_cells)
    enemies: list[dict[str, int]] = []
    for min_gap in (5, 3, 2):
        if len(enemies) >= enemy_count:
            break
        for r, c in water_cells:
            if any(e["r"] == r and e["c"] == c for e in enemies):
                continue
            if all(abs(r - e["r"]) + abs(c - e["c"]) >= min_gap for e in enemies):
                enemies.append({"r": r, "c": c, "dir": rng.randint(0, 3)})
                if len(enemies) >= enemy_count:
                    break

    target_sec = {"easy": 45, "normal": 60, "hard": 80, "master": 100}.get(difficulty, 60)
    return validate_and_repair_stage(
        {
            "stage_number": stage_number,
            "preset_id": None,
            "title": title,
            "subtitle": subtitle,
            "difficulty": difficulty,
            "source": "ai",
            "grid": ["".join(row) for row in grid],
            "player_start": player_start,
            "treasures": treasures,
            "enemies": enemies,
            "target_clear_seconds": target_sec,
            "ai_note": ai_note,
        }
    )
