"""Quest definitions and saved progress: stable structures, no new quest IDs.

2026 optional-challenge patch:
- Keep both official electrical evaluations intact.
- Allow main story to bypass those *optional* side circuits.
- Show them separately in the quest book.
- A canonical NAND package may be granted at the authored narrative hand-off,
  without fabricating an official circuit score or attempt.
"""
from __future__ import annotations
from typing import Literal, NotRequired, TypedDict

QuestStatus = Literal['not-accepted', 'accepted', 'completed', 'submitted']
StepStatus = Literal['pending', 'current', 'done', 'skipped']
CompletionMode = Literal['official-circuit', 'test-only', 'not-implemented']
STATUSES = frozenset(('not-accepted', 'accepted', 'completed', 'submitted'))
STEP_STATUSES = frozenset(('pending', 'current', 'done', 'skipped'))
TRANSITIONS = {
    'not-accepted': frozenset(('accepted',)),
    'accepted': frozenset(('completed',)),
    'completed': frozenset(('submitted',)),
    'submitted': frozenset(),
}
class QuestStepDefinition(TypedDict):
    id: str
    title: str
    description: str
    condition: dict | None
class QuestCompletion(TypedDict):
    mode: CompletionMode
    levelIds: list[str]
    requireAllSteps: NotRequired[bool]
class QuestDefinition(TypedDict):
    id: str
    type: Literal['main', 'side']
    title: str
    description: str
    hint: str
    chapterId: str
    locationId: str | None
    steps: list[QuestStepDefinition]
    prerequisites: list[str]
    rewards: list[dict]
    tags: list[str]
    completion: QuestCompletion
class QuestStepProgress(TypedDict):
    status: StepStatus
    updatedAt: str | None
    evidence: dict | None
class QuestProgress(TypedDict):
    status: QuestStatus
    steps: dict[str, QuestStepProgress]
    acceptedAt: str | None
    completedAt: str | None
    submittedAt: str | None
    updatedAt: str | None
class QuestCollection(TypedDict):
    schemaVersion: int
    main: QuestProgress
    side: dict[str, QuestProgress]

def blank_progress(definition: QuestDefinition | None = None) -> QuestProgress:
    return {
        'status': 'not-accepted',
        'steps': {step['id']: {'status': 'pending', 'updatedAt': None, 'evidence': None}
                  for step in (definition or {}).get('steps', [])},
        'acceptedAt': None, 'completedAt': None, 'submittedAt': None,
        'updatedAt': None,
    }

def normalize_progress(progress: dict | None, definition: QuestDefinition | None = None) -> QuestProgress:
    """Bring minimal legacy {status} snapshots into the current stable shape."""
    result = blank_progress(definition)
    if not isinstance(progress, dict):
        return result
    if progress.get('status') in STATUSES:
        result['status'] = progress['status']
    existing = progress.get('steps') if isinstance(progress.get('steps'), dict) else {}
    for key, default in result['steps'].items():
        value = existing.get(key)
        if isinstance(value, dict) and value.get('status') in STEP_STATUSES:
            default['status'] = value['status']
            default['updatedAt'] = value.get('updatedAt') if isinstance(value.get('updatedAt'), str) else None
            default['evidence'] = value.get('evidence') if isinstance(value.get('evidence'), dict) else None
    for key in ('acceptedAt', 'completedAt', 'submittedAt', 'updatedAt'):
        value = progress.get(key)
        result[key] = value if isinstance(value, str) else None
    return result

# These are story-routing changes, NOT formal evaluation changes.
_OPTIONAL_QUESTS = {'taosi-nand-first': '丑', 'yin-cla': '寅'}
_BYPASSES = {
    'yangcheng-army-not': ('taosi-nand-first', 'taosi-chou-handoff'),
    'yin-final-exam': ('yin-cla', 'yin-ripple'),
}
_LOCATION_BYPASSES = {
    'yangcheng-valley-deception': ('taosi-nand-first', 'taosi-chou-handoff'),
    'yin-zhenxun-hq-exam': ('yin-cla', 'yin-ripple'),
}

def _replace_dependency(requires, obsolete, alternative):
    """Replace only the obsolete link; preserve unrelated new dependencies."""
    if not isinstance(requires, list):
        return requires
    output = []
    for item in requires:
        value = alternative if item == obsolete else item
        if value not in output:
            output.append(value)
    return output

def _apply_optional_story_routes(chapter: dict) -> None:
    """Idempotent runtime migration of authored definitions before validation.

    The public main branch already stores nearly all story missions in the
    'side' serialization slot. Do NOT move between main/side save slots here.
    Use displayRoute exclusively for the quest-book UI.
    """
    if chapter.get('id') != 'ch1':
        return
    quests = chapter.get('quests') or {}
    by_id = {q['id']: q for q in quests.get('side') or []}
    if not all(key in by_id for key in (*_OPTIONAL_QUESTS, *_BYPASSES)):
        raise ValueError('Updated ZSHXJ chapter missing expected optional quest IDs')
    for quest_id, branch in _OPTIONAL_QUESTS.items():
        quest = by_id[quest_id]
        quest['displayRoute'] = 'side'
        quest['displayBranch'] = branch
    for quest_id, (old, new) in _BYPASSES.items():
        # Keep quest steps, ID, level requirements and scores exactly as-is.
        quest = by_id[quest_id]
        quest['prerequisites'] = _replace_dependency(quest.get('prerequisites', []), old, new)
    locations = {loc['id']: loc for loc in chapter.get('locations') or []}
    for location_id, (old, new) in _LOCATION_BYPASSES.items():
        if location_id not in locations:
            raise ValueError(f'Expected route location missing: {location_id}')
        room = locations[location_id]
        room['entryPrerequisites'] = _replace_dependency(
            room.get('entryPrerequisites', []), old, new)
    _install_story_package_policy()

def _install_story_package_policy() -> None:
    """Expose a reviewed NAND gate after the narrative hand-off is submitted.

    Official level scores/grades remain untouched. The key and graph use the
    *same* factory as the existing official_components.py; never mint custom
    user packages from student designs.
    """
    import official_components as policy
    if getattr(policy, '_zshxj_story_nand_enabled', False):
        return
    import hashlib
    import json
    from pathlib import Path
    original = policy.official_packages
    symbol = 'cmos_nand'
    type_id = f'pkg:{symbol}@{policy.FIXED_VERSION}'
    spec_path = Path(__file__).resolve().parent / 'levels' / 'ch1_cmos_nand_v1.json'

    def with_story_gate(con, user_id):
        result = original(con, user_id)
        if type_id in result:
            return result  # already earned by actual official evaluation
        # Support the current deployed progress tables without assuming that
        # all saved users have a valid chapter-1 state yet.
        try:
            record = con.execute(
                'SELECT state_json FROM progress WHERE user_id=? AND chapter_id=?',
                (user_id, 'ch1')).fetchone()
        except Exception:
            # The current database schema may vary during migrations.
            return result
        if record is None:
            return result
        try:
            raw = record['state_json'] if hasattr(record, 'keys') else record[0]
            state = json.loads(raw)
            handoff = state.get('tasks', {}).get('side', {}).get('taosi-chou-handoff', {})
            if handoff.get('status') not in ('completed', 'submitted'):
                return result
            spec = json.loads(spec_path.read_text(encoding='utf-8'))
            if (spec.get('id') != 'ch1_cmos_nand' or
                    spec.get('award', {}).get('symbol') != symbol):
                return result
            interface = spec['interface']
            graph = policy._build(symbol, interface)
            policy.engine.validate_graph(graph, allowed=None, interface=interface)
            digest = hashlib.sha256(json.dumps(
                {'interface': interface, 'graph': graph},
                sort_keys=True, ensure_ascii=False, separators=(',', ':')
            ).encode('utf-8')).hexdigest()
            record_level_version = spec.get('version', 1)
            result[type_id] = {
                'type': type_id, 'symbol': symbol, 'name': policy.FIXED_NAMES[symbol],
                'version': policy.FIXED_VERSION, 'levelId': 'ch1_cmos_nand',
                'levelVersion': record_level_version,
                'interface': interface, 'graph': graph, 'digest': digest,
            }
        except (KeyError, TypeError, ValueError, OSError) as error:
            # Do not fabricate a package when a migrated save or spec is malformed.
            import logging
            logging.getLogger(__name__).warning('Cannot grant story NAND: %s', error)
        return result

    policy.official_packages = with_story_gate
    policy._zshxj_story_nand_enabled = True

def validate_chapter_definitions(chapters: tuple[dict, ...]) -> None:
    """Fail fast on contradictory content rather than fabricating missing data."""
    for chapter in chapters:
        _apply_optional_story_routes(chapter)
        container = chapter.get('quests') or {}
        quests = ([container['main']] if container.get('main') else []) + list(container.get('side') or [])
        seen = set()
        for task in quests:
            if task['id'] in seen or not task.get('id') or task.get('chapterId') != chapter['id']:
                raise ValueError('Duplicate/invalid quest identifier')
            seen.add(task['id'])
            if task.get('type') not in ('main', 'side'):
                raise ValueError('Invalid quest category')
            if task['type'] == 'main' and task is not container.get('main'):
                raise ValueError('Main quest must use the main slot')
            steps = task.get('steps')
            if not isinstance(steps, list) or len({s['id'] for s in steps}) != len(steps):
                raise ValueError('Quest steps must have unique identifiers')
            if task.get('completion', {}).get('mode') not in ('official-circuit', 'test-only', 'not-implemented'):
                raise ValueError('Quest completion strategy missing')
        definitions = {quest['id']: quest for quest in quests}
        for quest in quests:
            requires = quest.get('prerequisites', [])
            if (not isinstance(requires, list) or
                    any(not isinstance(dep, str) for dep in requires) or
                    len(requires) != len(set(requires))):
                raise ValueError('任务前置条件必须是无重复 ID 的数组')
            if any(not isinstance(dep, str) or dep not in definitions or dep == quest['id']
                   for dep in requires):
                raise ValueError('任务前置条件引用了未知任务或自身')
        visiting, visited = set(), set()
        def visit(quest_id):
            if quest_id in visiting:
                raise ValueError('任务前置条件存在循环依赖')
            if quest_id in visited:
                return
            visiting.add(quest_id)
            for dep in definitions[quest_id].get('prerequisites', []):
                visit(dep)
            visiting.remove(quest_id)
            visited.add(quest_id)
        for quest_id in definitions:
            visit(quest_id)

def validate_quest_state(chapter: dict, state: dict) -> None:
    """Validate persistence shapes without forcing unfinished features to have data.
    A legacy snapshot with only `{status:...}` remains valid. Unknown task/step
    keys are rejected to prevent accidental phantom quests in new saves.
    """
    tasks = state.get('tasks')
    if tasks is None:
        return
    if not isinstance(tasks, dict):
        raise ValueError('tasks must be an object')
    if 'schemaVersion' in tasks and (type(tasks['schemaVersion']) is not int or tasks['schemaVersion'] != 1):
        raise ValueError('Unsupported quest progress schema version')
    defined = chapter.get('quests') or {}
    allowed_side = {task['id']: task for task in defined.get('side') or []}
    side = tasks.get('side', {})
    if not isinstance(side, dict) or set(side) - set(allowed_side):
        raise ValueError('Unknown or malformed side quest progress')
    main = tasks.get('main')
    if main is not None:
        if defined.get('main') is None and main not in ({}, {'status': 'not-accepted'}):
            raise ValueError('No main quest is defined')
        if not isinstance(main, dict):
            raise ValueError('Malformed main quest progress')
        _check_progress(main, defined.get('main'))
    for key, progress in side.items():
        _check_progress(progress, allowed_side[key])

def _check_progress(progress: dict, definition: dict | None) -> None:
    if not isinstance(progress, dict) or progress.get('status', 'not-accepted') not in STATUSES:
        raise ValueError('Invalid quest status')
    steps = progress.get('steps', {})
    defined_ids = {step['id'] for step in (definition or {}).get('steps', [])}
    if not isinstance(steps, dict) or set(steps) - defined_ids:
        raise ValueError('Unknown/malformed quest steps')
    for value in steps.values():
        if not isinstance(value, dict) or value.get('status') not in STEP_STATUSES:
            raise ValueError('Invalid step progress')
        if value.get('evidence') is not None and not isinstance(value['evidence'], dict):
            raise ValueError('Step evidence must be an object or null')
    for key in ('acceptedAt', 'completedAt', 'submittedAt', 'updatedAt'):
        if key in progress and progress[key] is not None and not isinstance(progress[key], str):
            raise ValueError('Quest timestamp must be a string or null')
