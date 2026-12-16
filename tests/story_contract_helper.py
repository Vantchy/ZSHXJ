"""Shared assertions for the current dialogue-only story and revised quizzes."""
import copy
import json
from pathlib import Path

from backend.chapters import BY_ID, STORY_ROUTES
from backend.story_board_rules import REVIEWED_QUIZ, valid_board_answers
from backend.story_step_evidence import validate_ordered_evidence

ROOT = Path(__file__).resolve().parents[1]


def assert_story_contract(case, quest_id, expected_steps):
    chapter = BY_ID['ch1']
    quest = next(q for q in chapter['quests']['side'] if q['id'] == quest_id)
    case.assertEqual([s['id'] for s in quest['steps']], expected_steps)
    case.assertEqual(quest['completion']['levelIds'], [])
    route = STORY_ROUTES['ch1']['questTargets'][quest_id]
    dialogues = {d['id']: d for d in STORY_ROUTES['ch1']['dialogues']}
    case.assertEqual(set(route['steps']), set(expected_steps))
    for step in quest['steps']:
        condition = step['condition']
        case.assertEqual(condition['type'], 'dialogue-finished')
        case.assertNotIn('boardId', condition)
        case.assertEqual(route['steps'][step['id']]['type'], 'dialogue')
        case.assertEqual(route['steps'][step['id']]['id'], condition['dialogueId'])
        case.assertTrue(dialogues[condition['dialogueId']]['lines'])
        evidence = {'type': 'dialogue-finished', 'dialogueId': condition['dialogueId']}
        progress = {'steps': {step['id']: {'status': 'done', 'evidence': evidence}}}
        validate_ordered_evidence(quest, progress)
        broken = copy.deepcopy(progress)
        broken['steps'][step['id']]['evidence']['dialogueId'] = 'wrong-ending'
        with case.assertRaises(ValueError):
            validate_ordered_evidence(quest, broken)
        with case.assertRaises(ValueError):
            validate_ordered_evidence(quest, broken, progress)
    case.assertEqual(route['scene']['actions'][expected_steps[-1]][0]['action'], 'complete-and-submit')


def assert_quiz_contract(case, board_ids):
    for board_id in board_ids:
        questions = REVIEWED_QUIZ['boards'][board_id]['questions']
        answer = {'schemaVersion': 2, 'boardId': board_id,
                  'choices': [q['correct'] for q in questions]}
        case.assertTrue(valid_board_answers(board_id, answer))
        for i in range(len(questions)):
            bad = copy.deepcopy(answer)
            bad['choices'][i] = (bad['choices'][i] + 1) % 4
            case.assertFalse(valid_board_answers(board_id, bad))
        for bad in ({**answer, 'isPassed': True}, {**answer, 'boardId': 'unknown'},
                    {**answer, 'choices': []}, {**answer, 'schemaVersion': True}):
            case.assertFalse(valid_board_answers(board_id, bad))


def assert_scene_art(case, names):
    manifest = json.loads((ROOT / 'tools/asset-manifest.json').read_text(encoding='utf-8'))
    assets = {a['to']: a for a in manifest['active_assets']}
    import hashlib
    for name in names:
        url = '/assets/scenes/' + name + '.webp'
        image = ROOT / 'public' / url.lstrip('/')
        case.assertTrue(image.is_file(), url)
        case.assertEqual(image.read_bytes()[:4], b'RIFF')
        if url in assets:
            case.assertEqual(hashlib.sha256(image.read_bytes()).hexdigest(), assets[url]['sha256'])
