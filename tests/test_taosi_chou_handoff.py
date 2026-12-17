from story_contract_helper import assert_story_contract, assert_quiz_contract, assert_scene_art
"""丑返旧学舍：与老妇对白、书案引导板、正式主线交接。"""
import ast
import copy
import json
from pathlib import Path
import sys
import unittest

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from backend.story_board_rules import valid_board_answers
from backend.story_step_evidence import validate_ordered_evidence


def quest():
    tree=ast.parse((ROOT/'backend/chapters.py').read_text('utf-8'))
    definitions=[node for node in tree.body if isinstance(node,ast.FunctionDef) and node.name=='taosi_chou_handoff_quest']
    assert len(definitions)==1
    scope={}
    exec(compile(ast.Module(body=definitions,type_ignores=[]),'chapters.py','exec'),scope)
    return scope['taosi_chou_handoff_quest']()

class TestTaosiChouHandoff(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.story=json.loads((ROOT/'public/story/ch1.json').read_text('utf-8'))
        cls.dialogues={d['id']:d for d in cls.story['dialogues']}

    def test_story_quest_shape(self):
        assert_story_contract(self, 'taosi-chou-handoff', ['chou-meet-old-woman', 'chou-take-responsibility'])
        self.assertEqual(quest()['prerequisites'], ['yanwei-night-five-six'])

    def test_chapters_registry_contains_every_story_location(self):
        from backend.chapters import BY_ID
        chapter = BY_ID['ch1']
        locations = {loc['id']: loc for loc in chapter['locations']}
        self.assertTrue({loc['id'] for loc in self.story['locations']} <= locations.keys())
        self.assertEqual(locations['taosi-old-academy-return']['entryPrerequisites'], ['yanwei-night-five-six'])
        assert_scene_art(self, ['taosi-old-academy-day'])

    def test_board_validation_and_evidence(self):
        assert_quiz_contract(self, ['taosi-handoff-board'])
        assert_story_contract(self, 'taosi-chou-handoff', ['chou-meet-old-woman', 'chou-take-responsibility'])

if __name__=='__main__':
    unittest.main()
